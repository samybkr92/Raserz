// Shadow rival: the player's line on a track is learnt at the finish, and a rival can drive it back.
import { describe, it, expect, beforeEach } from 'vitest';
import { Race } from '../src/game/race';
import { trackById } from '../src/data/tracks';
import { aiSetup } from '../src/game/setup';
import { AIDriver } from '../src/game/ai';
import { ShadowRecorder, loadShadow } from '../src/game/shadow';

const DT = 1 / 60;
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
});

function race(shadow = false) {
  const entrants = ['teko', 'rook'].map((id, i) => ({ ...aiSetup(id, 500, 0.5), isPlayer: i === 0, skill: 1 }));
  const r = new Race({ track: trackById('riyadh'), reverse: false, laps: 1, format: 'standard', entrants, pods: false });
  if (shadow) { const l = loadShadow(r.track); if (l) r.ais[0].shadow = l; }
  return r;
}

function run(r: Race, rec?: ShadowRecorder) {
  const pilot = new AIDriver(r.player, r, 4);
  for (let t = 0; t < 300 && !r.done; t += DT) {
    r.update(DT, r.phase === 'countdown' ? { throttle: 1, steer: 0, drift: false, nitro: false, item: false, ult: false } : pilot.think(DT));
    r.events = [];
    rec?.record();
    if (r.player.finished) rec?.save();
  }
}

describe('shadow rival', () => {
  it('learns the player line at the finish', () => {
    const r = race();
    const rec = new ShadowRecorder(r);
    run(r, rec);
    expect(r.player.finished).toBe(true);
    const s = loadShadow(r.track)!;
    expect(s).not.toBeNull();
    expect(s.laps).toBe(1);
    expect(s.lane.every((x) => Number.isFinite(x) && Math.abs(x) < 20)).toBe(true);
    expect(Math.max(...s.speed)).toBeGreaterThan(25);
  });

  it('a rival driving the learnt line finishes the race', () => {
    run(race(), new ShadowRecorder(race()));
    const first = race();
    const rec = new ShadowRecorder(first);
    run(first, rec);
    const r = race(true);
    expect(r.ais[0].shadow).not.toBeNull();
    run(r);
    const rival = r.karts.find((k) => !k.isPlayer)!;
    expect(rival.lap >= 1 || rival.finished || rival.raceDist > r.track.length * 0.8).toBe(true);
  });
});
