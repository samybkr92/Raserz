// Difficulty curve: chapter rivals, Samy and late-chapter races must be winnable with sensible upgrades.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { Race, type Format } from '../src/game/race';
import { AIDriver } from '../src/game/ai';
import { trackById } from '../src/data/tracks';
import { CHAPTERS, chapterRaces, bossRamp, raceDifficulty } from '../src/data/campaign';
import { aiSetup, playerSetup, rivals, storyField } from '../src/game/setup';
import { noControls } from '../src/game/kart';
import { newProfile, newCarState } from '../src/core/profile';
import type { StatKey } from '../src/data/economy';

const lv = (n: number): Record<StatKey, number> => ({ speed: n, accel: n, handling: n, armor: n });

/** Pod rolls use Math.random: give every race its own reproducible stream. */
function seedRandom(n: number): void {
  let a = Math.imul(n, 2654435761);
  vi.spyOn(Math, 'random').mockImplementation(() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  });
}

function run(track: string, format: Format, entrants: ReturnType<typeof playerSetup>[], seed: number, reverse = false, difficulty = 0) {
  const race = new Race({ track: trackById(track), reverse, laps: 2, format, pods: true, entrants, difficulty });
  const pilot = new AIDriver(race.player, race, seed);
  for (let t = 0; t < (race.track.closed ? 420 : 1500) && !race.done; t += 1 / 60) { race.update(1 / 60, race.phase === 'countdown' ? { ...noControls(), throttle: 1 } : pilot.think(1 / 60)); race.events = []; }
  return race.outcome!;
}

/** Chapter final 1v1s won out of n, with every stat at `level` (Samy's chapters in a 1000 HP car). */
function bossWins(chapter: number, level: number, n: number): number {
  const s = CHAPTERS[chapter - 1];
  const final = chapterRaces(s).at(-1)!;
  let wins = 0;
  for (let i = 0; i < n; i++) {
    seedRandom(chapter * 100 + i + 1);
    const p = newProfile();
    // Nobody takes Samy on in the starter car: by then the garage holds a hypercar.
    if (s.rival === 'samy') { p.cars['vortex-16'] = newCarState(1000); p.selected.car = 'vortex-16'; }
    const me = { ...playerSetup(p, s.cls), levels: lv(level) };
    const boss = aiSetup(s.rival!, s.cls, bossRamp(s), true);
    if (run(s.track, 'boss', [me, boss], 5 + i * 7, false, raceDifficulty(s, final)).playerPlace === 1) wins++;
  }
  return wins;
}

describe('difficulty curve', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('first rival of a class is beatable with light upgrades', () => {
    expect(bossWins(1, 2, 8)).toBeGreaterThanOrEqual(5);
    expect(bossWins(8, 2, 8)).toBeGreaterThanOrEqual(5);
  }, 300000);

  it('last rival of a class needs real upgrades but is beatable', () => {
    expect(bossWins(6, 0, 8)).toBeLessThanOrEqual(2);
    expect(bossWins(6, 4, 8)).toBeGreaterThanOrEqual(3);
  }, 300000);

  it('Samy in Algiers is medium-hard with the required fully upgraded 1200 HP car', () => {
    const w = bossWins(30, 5, 30);
    expect(w).toBeGreaterThanOrEqual(10);
    expect(w).toBeLessThanOrEqual(26);
  }, 300000);

  it('Samy in Bejaia is very hard but still beatable', () => {
    const w = bossWins(31, 5, 30);
    expect(w).toBeGreaterThanOrEqual(3);
    expect(w).toBeLessThan(bossWins(30, 5, 30));
  }, 300000);

  it('late races of a chapter are winnable after upgrading within the class', () => {
    for (const [si, L] of [[1, 2], [12, 4]] as const) {
      const s = CHAPTERS[si - 1];
      const late = chapterRaces(s).filter((r) => r.format === 'standard').slice(-1)[0];
      let podiums = 0;
      for (let i = 0; i < 8; i++) {
        seedRandom(si * 1000 + i);
        const p = newProfile();
        const me = { ...playerSetup(p, s.cls), levels: lv(L) };
        const field = storyField(rivals(p.selected.driver, 11), s.cls, late.ramp);
        if (run(late.track, 'standard', [me, ...field], 3 + i, late.reverse, late.ramp).playerPlace <= 3) podiums++;
      }
      expect(podiums, `Ch${si} race ${late.index}`).toBeGreaterThanOrEqual(5);
    }
  }, 300000);
});
