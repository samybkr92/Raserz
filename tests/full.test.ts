// Every format on every track (and every section boss) simulated end to end.
import { describe, it, expect } from 'vitest';
import { Race, type Format } from '../src/game/race';
import { AIDriver } from '../src/game/ai';
import { TRACKS, trackById } from '../src/data/tracks';
import { SECTIONS } from '../src/data/campaign';
import { aiSetup } from '../src/game/setup';
import { noControls } from '../src/game/kart';
import type { PowerClass } from '../src/data/economy';

function sim(track: string, format: Format, cls: PowerClass, drivers: string[], reverse = false, laps = 2) {
  const entrants = drivers.map((id, i) => ({ ...aiSetup(id, cls, track, 0.5, format === 'boss' && i > 0), isPlayer: i === 0, skill: 1, levels: i === 0 ? { speed: 3, accel: 3, handling: 3, armor: 3 } : aiSetup(id, cls, track, 0.5, format === 'boss' && i > 0).levels }));
  const race = new Race({ track: trackById(track), reverse, laps, format, entrants, pods: true });
  const pilot = new AIDriver(race.player, race, 11);
  let t = 0, stuck = 0, maxStuck = 0, nan = false, out = 0;
  while (!race.done && t < 420) {
    race.update(1 / 60, race.phase === 'countdown' ? { ...noControls(), throttle: 1 } : pilot.think(1 / 60));
    race.events = [];
    t += 1 / 60;
    const p = race.player;
    if (!Number.isFinite(p.pos.x + p.pos.y + p.pos.z)) nan = true;
    out = Math.max(out, Math.abs(p.hit.lateral) - race.track.wallAt(p.hit.index));
    if (race.phase === 'racing' && !p.finished && !p.eliminated && !p.busted && !p.has('timestop') && !p.has('zerog') && Math.abs(p.speed) < 3) { stuck += 1 / 60; maxStuck = Math.max(maxStuck, stuck); } else stuck = 0;
  }
  return { race, t, maxStuck, nan, out };
}

describe('all tracks × all formats', () => {
  for (const def of TRACKS) {
    it(`${def.id}`, () => {
      const field = ['teko', 'rook', 'mila', 'ox', 'gena', 'puck', 'dread', 'vera'];
      for (const format of ['standard', 'elimination', 'boss'] as Format[]) {
        const drivers = format === 'boss' ? ['teko', 'samy'] : field;
        const r = sim(def.id, format, 250, drivers, format === 'standard', format === 'standard' ? 1 : 2);
        expect(r.race.done, `${def.id} ${format} finished`).toBe(true);
        expect(r.nan).toBe(false);
        expect(r.maxStuck, `${def.id} ${format} stuck`).toBeLessThan(4);
        expect(r.out, `${def.id} ${format} through wall`).toBeLessThan(0.5);
        const res = r.race.outcome!;
        expect(res.entries).toHaveLength(drivers.length);
        expect(res.playerPlace).toBeGreaterThanOrEqual(1);
        if (format === 'elimination' && !r.race.player.eliminated) expect(res.entries.filter((e) => e.eliminated)).toHaveLength(7);
      }
      // Chronometer must be beatable by a clean driver at both ends of the power range.
      for (const cls of [250, 1000] as PowerClass[]) {
        const r = sim(def.id, 'chrono', cls, ['teko']);
        expect(r.race.done).toBe(true);
        expect(r.race.outcome!.success, `${def.id} chrono ${cls} HP beatable (left ${r.race.chronoLeft.toFixed(1)})`).toBe(true);
        expect(r.race.outcome!.chronoLeft!).toBeLessThan(25); // not trivially easy either
      }
    }, 300000);
  }
});

describe('every section boss race runs', () => {
  it('20 bosses', () => {
    for (const s of SECTIONS) {
      const r = sim(s.track, 'boss', s.cls, ['amine', s.boss === 'amine' ? 'teko' : s.boss]);
      expect(r.race.done, s.name).toBe(true);
      expect(r.maxStuck, s.name).toBeLessThan(4);
    }
  }, 600000);
});
