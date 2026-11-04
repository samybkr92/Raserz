// Stunts: ramps launch the car, air tricks pay nitro and a clean-landing boost, a botched landing costs speed.
import { describe, it, expect } from 'vitest';
import { Race } from '../src/game/race';
import { trackById } from '../src/data/tracks';
import { REAL_TRACKS } from '../src/data/realTracks';
import { aiSetup } from '../src/game/setup';
import { noControls, type Controls } from '../src/game/kart';

const DT = 1 / 60;

function stageRace(id: string) {
  const path: number[] = [], elev: number[] = [], half: number[] = [], surface: ('asphalt')[] = [];
  for (let s = 0; s <= 5000; s += 20) { path.push(s, Math.sin(s / 900) * 40); elev.push(0); half.push(9); surface.push('asphalt'); }
  REAL_TRACKS[id] = { center: [0, 0], path, elev, half, surface, sectors: [{ at: 0, name: 'Coast' }], open: true };
  const entrants = ['teko', 'rook'].map((d, i) => ({ ...aiSetup(d, 500, 0.5), isPlayer: i === 0, skill: 1 }));
  const r = new Race({ track: { ...trackById('riyadh'), id }, reverse: false, laps: 1, format: 'standard', entrants, pods: false });
  for (const ai of r.ais) ai.think = () => noControls();
  for (let t = 0; t < 3; t += DT) { r.update(DT, noControls()); r.events = []; }
  return r;
}

/** Put the player 30 m before ramp `n` at speed, on its line. */
function lineUp(r: Race, n: number) {
  const ramp = r.track.ramps[n], k = r.player;
  k.placeAt(r.track, ramp.s - 30, ramp.lat);
  k.speed = 40;
  k.vel.set(Math.sin(k.heading) * 40, 0, Math.cos(k.heading) * 40);
  return ramp;
}

describe('stunts', () => {
  it('stages get ramps, kickers and roll ramps in turn', () => {
    const r = stageRace('stunt-a');
    expect(r.track.ramps.length).toBeGreaterThanOrEqual(4);
    expect(r.track.ramps.some((x) => x.kind === 'roll')).toBe(true);
    expect(r.track.ramps.some((x) => x.kind === 'kicker')).toBe(true);
  });

  it('a ramp launches the car; a 360 in the air pays nitro and lands clean', () => {
    const r = stageRace('stunt-b');
    const n = r.track.ramps.findIndex((x) => x.kind === 'kicker');
    lineUp(r, n);
    const k = r.player;
    k.nitro = 0;
    let air = 0, msgs: string[] = [], tapped = false;
    for (let t = 0; t < 4; t += DT) {
      const c: Controls = { ...noControls(), throttle: 1 };
      if (k.airborne) { air += DT; if (k.airTime > 0.15 && !tapped) { c.drift = true; tapped = true; } }
      r.update(DT, c);
      msgs.push(...r.events.filter((e) => e.type === 'msg').map((e) => (e as { text: string }).text));
      r.events = [];
    }
    expect(air).toBeGreaterThan(0.9);
    expect(msgs).toContain('360 SPIN');
    expect(msgs).toContain('CLEAN LANDING');
    expect(k.nitro).toBeGreaterThan(0.15);
  });

  it('a roll ramp throws a barrel roll on its own', () => {
    const r = stageRace('stunt-c');
    const n = r.track.ramps.findIndex((x) => x.kind === 'roll');
    lineUp(r, n);
    const msgs: string[] = [];
    for (let t = 0; t < 4; t += DT) { r.update(DT, { ...noControls(), throttle: 1 }); msgs.push(...r.events.filter((e) => e.type === 'msg').map((e) => (e as { text: string }).text)); r.events = []; }
    expect(msgs).toContain('BARREL ROLL');
  });

  it('landing in the middle of a trick costs speed', () => {
    const r = stageRace('stunt-d');
    const n = r.track.ramps.findIndex((x) => x.kind === 'kicker');
    lineUp(r, n);
    const k = r.player;
    const msgs: string[] = [];
    let before = 0;
    for (let t = 0; t < 4; t += DT) {
      const c: Controls = { ...noControls(), throttle: 1 };
      // Tap far too late: there is no time left to finish the spin.
      if (k.airborne && k.vy < -6 && !k.trick) { c.drift = true; before = k.speed; }
      r.update(DT, c);
      msgs.push(...r.events.filter((e) => e.type === 'msg').map((e) => (e as { text: string }).text));
      r.events = [];
    }
    expect(msgs).toContain('BAD LANDING');
    expect(before).toBeGreaterThan(20);
  });
});
