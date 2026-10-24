import { describe, it, expect } from 'vitest';
import { Track, SAMPLES } from '../src/game/track';
import { TRACKS } from '../src/data/tracks';
import { minLoopRadius } from '../src/path';

describe('tracks', () => {
  for (const def of TRACKS) {
    it(`${def.id}: valid loop, sane length, no self-overlap, corners wider than walls`, () => {
      for (const reverse of [false, true]) {
        const t = new Track(def, reverse);
        expect(t.length).toBeGreaterThan(1450);
        expect(t.length).toBeLessThan(2600);
        const maxWall = Math.max(...t.width) + 6.5;
        expect(minLoopRadius(t.points)).toBeGreaterThan(maxWall);
        // Points far apart along the lap must be far apart in space.
        const step = t.length / SAMPLES;
        let minGap = Infinity;
        for (let i = 0; i < SAMPLES; i += 4) for (let j = i + 4; j < SAMPLES; j += 4) {
          const ds = Math.min(j - i, SAMPLES - (j - i)) * step;
          if (ds < maxWall * 5) continue;
          const a = t.points[i], b = t.points[j];
          minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.z - b.z));
        }
        expect(minGap).toBeGreaterThan(maxWall * 2 + 6);
        // Query round-trips.
        const p = t.sample(t.length * 0.37, 3);
        const h = t.query(p.x, p.z);
        expect(Math.abs(h.lateral - 3)).toBeLessThan(0.6);
        expect(Math.abs(t.deltaS(h.s, t.length * 0.37))).toBeLessThan(1.5);
      }
    });
  }
});
