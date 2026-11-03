// Rewind: holding it rolls the whole race back (karts, pods, timers); letting go resumes from that moment.
import { describe, it, expect } from 'vitest';
import { Race } from '../src/game/race';
import { trackById } from '../src/data/tracks';
import { aiSetup } from '../src/game/setup';
import { AIDriver } from '../src/game/ai';
import { Rewind, REWINDS } from '../src/game/rewind';

const DT = 1 / 60;

function race(track = 'london') {
  const entrants = ['teko', 'rook', 'sol', 'luna'].map((id, i) => ({ ...aiSetup(id, 500, 0.5), isPlayer: i === 0, skill: 1 }));
  const r = new Race({ track: trackById(track), reverse: false, laps: 2, format: 'standard', entrants, pods: true });
  const pilot = new AIDriver(r.player, r, 3);
  const rw = new Rewind(r);
  const drive = (secs: number) => {
    for (let t = 0; t < secs; t += DT) {
      r.update(DT, r.phase === 'countdown' ? { throttle: 1, steer: 0, drift: false, nitro: false, item: false, ult: false } : pilot.think(DT));
      r.events = [];
      rw.record(DT);
    }
  };
  return { r, rw, drive };
}

describe('rewind', () => {
  it('rolls the race back and resumes from there', () => {
    const { r, rw, drive } = race();
    drive(8);
    const time0 = r.time, s0 = r.player.raceDist, pos0 = r.player.pos.clone();
    drive(4);
    expect(r.player.raceDist).toBeGreaterThan(s0 + 40);
    expect(rw.start()).toBe(true);
    // Two seconds held = four seconds of race undone.
    for (let t = 0; t < 2; t += DT) rw.step(DT, r.events);
    rw.release();
    expect(Math.abs(r.time - time0)).toBeLessThan(0.25);
    expect(Math.abs(r.player.raceDist - s0)).toBeLessThan(8);
    expect(r.player.pos.distanceTo(pos0)).toBeLessThan(8);
    expect(r.events.every((e) => e.type === 'spawn' || e.type === 'remove')).toBe(true);
    r.events = [];
    // The race runs on normally afterwards.
    drive(4);
    expect(r.player.raceDist).toBeGreaterThan(s0 + 40);
    expect(Number.isFinite(r.player.pos.x)).toBe(true);
  });

  it('allows a limited number per race and none before the start', () => {
    const { rw, drive } = race('tokyo');
    expect(rw.start()).toBe(false);
    drive(7);
    for (let i = 0; i < REWINDS; i++) {
      expect(rw.start()).toBe(true);
      rw.step(0.2, []);
      rw.release();
      drive(1);
    }
    expect(rw.start()).toBe(false);
    expect(rw.left).toBe(0);
  });
});
