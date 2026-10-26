// Regression: Samy's own traps keep running during Time Stop, but must never act on frozen karts
// (impulses used to pile up on a frozen kart and fling it through the wall when time resumed).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Race } from '../src/game/race';
import { trackById } from '../src/data/tracks';
import { aiSetup } from '../src/game/setup';
import { noControls } from '../src/game/kart';
import { TIME_STOP_FREEZE } from '../src/game/ultimates';

describe('time stop', () => {
  it('freezes rivals for the full 5 s and Samy\'s gravity well cannot move them', () => {
    const entrants = [{ ...aiSetup('teko', 250, 'riyadh', 0.5), isPlayer: true, skill: 1 }, aiSetup('samy', 250, 'riyadh', 1, true)];
    const race = new Race({ track: trackById('riyadh'), reverse: false, laps: 2, format: 'boss', pods: true, entrants });
    for (let t = 0; t < 8; t += 1 / 60) { race.update(1 / 60, { ...noControls(), throttle: 1 }); race.events = []; }
    const [me, samy] = race.karts;
    expect(TIME_STOP_FREEZE).toBe(5);
    race.timeStop = { by: samy, t: TIME_STOP_FREEZE };
    race.spawn('well', me.pos.clone(), new THREE.Vector3(), { owner: samy, life: 10, radius: 12 });
    const before = me.pos.clone();
    for (let t = 0; t < 4.9; t += 1 / 60) { race.update(1 / 60, { ...noControls(), throttle: 1 }); race.events = []; }
    expect(me.has('timestop')).toBe(true);
    expect(me.pos.distanceTo(before)).toBeLessThan(0.01);
    expect(Math.hypot(me.vel.x, me.vel.z)).toBeLessThan(60);
    for (let t = 0; t < 2; t += 1 / 60) { race.update(1 / 60, { ...noControls(), throttle: 1 }); race.events = []; }
    expect(race.timeStop).toBeNull();
    expect(Math.abs(me.hit.lateral)).toBeLessThan(race.track.wallAt(me.hit.index) + 0.5);
  });
});
