import { describe, it, expect } from 'vitest';
import { Track } from '../src/game/track';
import { TRACKS } from '../src/data/tracks';
import { minLoopRadius } from '../src/path';

describe('tracks', () => {
  for (const def of TRACKS) {
    it(`${def.id}: valid loop, sane length, no self-overlap, corners wider than walls`, () => {
      for (const reverse of [false, true]) {
        const t = new Track(def, reverse);
        const N = t.n;
        expect(t.length).toBeGreaterThan(1450);
        // Loops are ~2 km laps; point-to-point stages run a whole route.
        expect(t.length).toBeLessThan(t.closed ? 2600 : 30000);
        const maxWall = Math.max(...t.width) + 6.5;
        expect(minLoopRadius(t.points, 6, !t.closed)).toBeGreaterThan(maxWall);
        // Points far apart along the route must be far apart in space (stages: their roads never overlap and
        // their barriers stop halfway between two parts of the route that run side by side).
        const step = t.length / N;
        let minGap = Infinity;
        // Long stages are checked every few metres rather than every sample (an all-pairs scan of ~10k samples is slow).
        const st = t.closed ? 4 : Math.max(4, Math.round(N / 1200));
        for (let i = 0; i < N; i += st) for (let j = i + st; j < N; j += st) {
          const ds = (t.closed ? Math.min(j - i, N - (j - i)) : j - i) * step;
          if (ds < maxWall * 5) continue;
          const a = t.points[i], b = t.points[j];
          const d = Math.hypot(a.x - b.x, a.z - b.z);
          minGap = Math.min(minGap, d);
          if (!t.closed) expect(t.wallAt(i) + t.wallAt(j)).toBeLessThanOrEqual(d + 0.5);
        }
        if (t.closed) expect(minGap).toBeGreaterThan(maxWall * 2 + 6);
        else expect(minGap).toBeGreaterThan(Math.max(...t.width) * 2);
        // Query round-trips.
        const p = t.sample(t.length * 0.37, 3);
        const h = t.query(p.x, p.z);
        expect(Math.abs(h.lateral - 3)).toBeLessThan(0.6);
        expect(Math.abs(t.deltaS(h.s, t.length * 0.37))).toBeLessThan(1.5);
      }
    });
  }
});
