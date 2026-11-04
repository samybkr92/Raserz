import { describe, it, expect } from 'vitest';
import { Race, type Format } from '../src/game/race';
import { AIDriver } from '../src/game/ai';
import { trackById, TRACKS } from '../src/data/tracks';
import { aiSetup } from '../src/game/setup';
import { noControls } from '../src/game/kart';
import type { PowerClass } from '../src/data/economy';

function runRace(opts: { track: string; format: Format; drivers: string[]; cls?: PowerClass; reverse?: boolean; laps?: number; maxTime?: number }) {
  const cls = opts.cls ?? 250;
  const entrants = opts.drivers.map((id, i) => ({ ...aiSetup(id, cls, 0.5, opts.format === 'boss' && i > 0), isPlayer: i === 0, skill: 1 }));
  const race = new Race({ track: trackById(opts.track), reverse: !!opts.reverse, laps: opts.laps ?? 2, format: opts.format, entrants, pods: true });
  const pilot = new AIDriver(race.player, race, 7);
  const dt = 1 / 60;
  const stats = { pods: 0, ults: 0, busts: 0, nan: false, stuckMax: 0, ultBy: new Set<string>(), offWall: 0, airtime: 0 };
  const still = new Map<number, number>();
  let t = 0;
  // A point-to-point stage is a whole route (up to ~10 min), not a short lap.
  while (!race.done && t < (race.track.closed ? (opts.maxTime ?? 400) : 1500)) {
    const c = race.phase === 'countdown' ? { ...noControls(), throttle: 1 } : pilot.think(dt);
    race.update(dt, c);
    for (const ev of race.events) {
      if (ev.type === 'bust') stats.busts++;
      if (ev.type === 'ult') { stats.ults++; stats.ultBy.add(ev.kart.driver.id); }
    }
    race.events = [];
    t += dt;
    for (const k of race.karts) {
      if (!Number.isFinite(k.pos.x + k.pos.y + k.pos.z + k.speed)) stats.nan = true;
      stats.offWall = Math.max(stats.offWall, Math.abs(k.hit.lateral) - race.track.wallAt(k.hit.index));
      if (k.airborne && k.airTime > stats.airtime) stats.airtime = k.airTime;
      if (race.phase === 'racing' && !k.finished && !k.eliminated && !k.busted && !k.has('timestop') && !k.has('zerog') && Math.abs(k.speed) < 3) {
        still.set(k.id, (still.get(k.id) ?? 0) + dt);
        stats.stuckMax = Math.max(stats.stuckMax, still.get(k.id)!);
      } else still.set(k.id, 0);
    }
  }
  return { race, stats, t };
}

describe('race engine', () => {
  // A circuit race (Algiers is now a point-to-point stage, covered by the stage tests).
  it('standard 8-car race on Marrakech finishes cleanly with pods, ultimates and jumps', () => {
    const { race, stats } = runRace({ track: 'marrakech', format: 'standard', drivers: ['amine', 'teko', 'rook', 'mila', 'ox', 'gena', 'vera', 'dread'] });
    const res = race.outcome!;
    expect(race.done).toBe(true);
    expect(stats.nan).toBe(false);
    expect(stats.offWall).toBeLessThan(0.5);
    expect(stats.stuckMax).toBeLessThan(4);
    expect(stats.ults).toBeGreaterThan(4);
    expect(stats.airtime).toBeGreaterThan(0.3);
    expect(res.entries).toHaveLength(8);
    const lap = race.player.lapTimes[0];
    expect(lap).toBeGreaterThan(40);
    expect(lap).toBeLessThan(130);
  }, 120000);

  it('elimination drops the last car every 15 s until one remains', () => {
    const { race } = runRace({ track: 'tokyo', format: 'elimination', drivers: ['teko', 'rook', 'mila', 'ox', 'gena', 'amine', 'dread', 'vera'], maxTime: 200 });
    const out = race.outcome!;
    const elim = out.entries.filter((e) => e.eliminated);
    expect(race.done).toBe(true);
    // Either the player went out (race ends) or 7 were eliminated.
    if (!race.player.eliminated) expect(elim).toHaveLength(7);
    for (const e of elim) expect(Math.abs((e.time / 15) - Math.round(e.time / 15))).toBeLessThan(0.05);
  }, 120000);

  it('chronometer: gates add time and a clean run beats the clock', () => {
    const { race } = runRace({ track: 'autobahn', format: 'chrono', drivers: ['ox'], cls: 500 });
    const out = race.outcome!;
    expect(out.success).toBe(true);
    expect(out.chronoLeft!).toBeGreaterThan(0);
  }, 120000);

  it('Samy decision tree: intercept, apex freeze, Kasbah clutch — and not when far away', () => {
    const make = () => {
      const entrants = ['amine', 'samy'].map((id, i) => ({ ...aiSetup(id, 1000, 1, i > 0), isPlayer: i === 0, skill: 1 }));
      const race = new Race({ track: trackById('algiers'), reverse: false, laps: 2, format: 'boss', entrants, pods: true });
      for (let i = 0; i < 300; i++) race.update(1 / 60, noControls());
      const samy = race.karts.find((k) => k.driver.id === 'samy')!;
      const ai = race.ais.find((a) => a.kart === samy)!;
      samy.ult = 1;
      return { race, samy, ai, t: race.track };
    };
    const at = (race: Race, k: any, s: number) => { k.placeAt(race.track, s, 0); };
    // Far apart on a straight: hold it.
    { const { race, samy, ai, t } = make(); at(race, samy, t.length * 0.02); at(race, race.player, t.length * 0.3); expect(ai.think(1 / 60).ult).toBe(false); }
    // 1. Defensive intercept: homing missile within 30 m.
    { const { race, samy, ai, t } = make(); at(race, samy, t.length * 0.02); at(race, race.player, t.length * 0.3);
      race.spawn('seeker', samy.pos.clone().addScaledVector(samy.forward, -15), samy.forward, { target: samy, owner: race.player, life: 5 });
      expect(ai.think(1 / 60).ult).toBe(true); }
    // 2. Apex gap-freezer: tight bend ahead and the player close.
    { const { race, samy, ai, t } = make();
      let bendS = 0;
      for (let s = 100; s < t.length - 100; s += 5) if (Math.abs(t.curvature[t.indexAt(s + 25)]) > 0.022) { bendS = s; break; }
      expect(bendS).toBeGreaterThan(0);
      at(race, samy, bendS); at(race, race.player, bendS + 15);
      expect(ai.think(1 / 60).ult).toBe(true); }
    // 3. End game, trailing: in the run-in of the Algiers stage (the last fifth)...
    { const { race, samy, ai, t } = make();
      if (!t.closed) {
        const sIn = t.startS + t.lapLength * 0.9;
        at(race, samy, sIn); at(race, race.player, sIn + 120);
        expect(ai.think(1 / 60).ult).toBe(true);
        // ...but not halfway down the stage when the player is far ahead on a straight.
        const sMid = t.startS + t.lapLength * 0.5;
        at(race, samy, sMid); at(race, race.player, sMid + 400);
        expect(ai.think(1 / 60).ult).toBe(false);
        return;
      }
      const kasbah = t.sectors.findIndex((x) => x.name === 'Kasbah');
      // Real-street Algiers has no "Kasbah" sector: Samy then uses the middle of the lap.
      const sIn = kasbah >= 0 ? t.dist[t.sectorAt.findIndex((x, i) => x === kasbah && i > 0)] + 40 : t.length * 0.5;
      at(race, samy, sIn); at(race, race.player, sIn + 120);
      samy.raceDist = t.length + sIn; race.player.raceDist = t.length + sIn + 120;
      expect(ai.think(1 / 60).ult).toBe(true); }
  }, 120000);

  it('every track runs a short race without anyone getting stuck', () => {
    for (const def of TRACKS) {
      const { race, stats } = runRace({ track: def.id, format: 'standard', drivers: ['teko', 'rook', 'mila', 'vali'], laps: 1, reverse: def.id.length % 2 === 0, maxTime: 200 });
      expect(race.done, def.id).toBe(true);
      expect(stats.nan, def.id).toBe(false);
      expect(stats.stuckMax, def.id).toBeLessThan(4);
      expect(stats.offWall, def.id).toBeLessThan(0.5);
    }
  }, 600000);
});
