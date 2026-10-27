// Master Spec §4: every track's time of day, weather and road wetness.
import { describe, it, expect } from 'vitest';
import { TRACKS } from '../src/data/tracks';
import { ATMOS, TIME, atmosphereFor } from '../src/data/atmosphere';

const SPEC: Record<string, string> = {
  algiers: 'sunset', marrakech: 'sunset', riyadh: 'night', dubai: 'midday', pharaohs: 'sunset', cape: 'golden', simien: 'sunrise',
  tokyo: 'night', 'great-wall': 'sunset', steppe: 'afternoon', outback: 'midday', autobahn: 'dusk', london: 'night', riviera: 'sunset',
  colosseum: 'midday', santorini: 'golden', 'costa-brava': 'sunset', rocky: 'snowday', 'grand-canyon': 'night', fiesta: 'night',
  rio: 'midday', jungle: 'morning',
};

describe('atmosphere matrix', () => {
  it('covers all 22 tracks with the spec time of day', () => {
    expect(TRACKS).toHaveLength(22);
    for (const t of TRACKS) {
      expect(ATMOS[t.id], t.id).toBeDefined();
      expect(atmosphereFor(t.id).time, t.id).toBe(SPEC[t.id]);
      expect(t.palette.night, t.id).toBe(!!TIME[SPEC[t.id] as keyof typeof TIME].night);
    }
  });
  it('weather and surfaces follow the spec', () => {
    expect(atmosphereFor('tokyo').weather).toContain('rain');
    expect(atmosphereFor('london').weather).toContain('rain');
    expect(atmosphereFor('rocky').weather).toContain('snow');
    expect(atmosphereFor('rio').weather).toContain('confetti');
    expect(atmosphereFor('pharaohs').weather).toContain('sand');
    for (const id of ['algiers', 'tokyo', 'london', 'autobahn']) expect(atmosphereFor(id).wet, id).toBeGreaterThanOrEqual(0.8);
    for (const id of ['dubai', 'outback']) expect(atmosphereFor(id).heatHaze, id).toBe(true);
  });
});
