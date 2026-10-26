// Difficulty curve: bosses and late-section races must be winnable with sensible upgrades.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { Race, type Format } from '../src/game/race';
import { AIDriver } from '../src/game/ai';
import { trackById } from '../src/data/tracks';
import { SECTIONS, sectionRaces, bossRamp } from '../src/data/campaign';
import { aiSetup, playerSetup, rivals } from '../src/game/setup';
import { noControls } from '../src/game/kart';
import { newProfile } from '../src/core/profile';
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
  for (let t = 0; t < 420 && !race.done; t += 1 / 60) { race.update(1 / 60, race.phase === 'countdown' ? { ...noControls(), throttle: 1 } : pilot.think(1 / 60)); race.events = []; }
  return race.outcome!;
}

function bossWins(section: number, level: number, n: number): number {
  const s = SECTIONS[section - 1];
  let wins = 0;
  for (let i = 0; i < n; i++) {
    seedRandom(section * 100 + i + 1);
    const p = newProfile();
    const me = { ...playerSetup(p, s.track, s.cls), levels: lv(level) };
    const boss = aiSetup(s.boss === p.selected.driver ? 'rook' : s.boss, s.cls, s.track, bossRamp(s), true);
    if (run(s.track, 'boss', [me, boss], 5 + i * 7, false, bossRamp(s) * 0.5).playerPlace === 1) wins++;
  }
  return wins;
}

describe('difficulty curve', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('first boss of a class is beatable with light upgrades', () => {
    expect(bossWins(1, 2, 8)).toBeGreaterThanOrEqual(5);
    expect(bossWins(6, 2, 8)).toBeGreaterThanOrEqual(5);
  }, 300000);

  it('last boss of a class needs real upgrades but is beatable', () => {
    expect(bossWins(5, 0, 8)).toBeLessThanOrEqual(2);
    expect(bossWins(5, 4, 8)).toBeGreaterThanOrEqual(3);
  }, 300000);

  it('Samy is hard but beatable with the required fully upgraded 1200 HP car', () => {
    const w = bossWins(20, 5, 30);
    expect(w).toBeGreaterThanOrEqual(6);
    expect(w).toBeLessThanOrEqual(24);
  }, 300000);

  it('late races of a section are winnable after upgrading within the class', () => {
    for (const [si, L] of [[1, 2], [10, 4]] as const) {
      const s = SECTIONS[si - 1];
      const late = sectionRaces(s).filter((r) => r.format === 'standard').slice(-1)[0];
      let podiums = 0;
      for (let i = 0; i < 8; i++) {
        seedRandom(si * 1000 + i);
        const p = newProfile();
        const me = { ...playerSetup(p, late.track, s.cls), levels: lv(L) };
        const field = rivals(p.selected.driver, 7).map((id) => aiSetup(id, s.cls, late.track, late.ramp));
        if (run(late.track, 'standard', [me, ...field], 3 + i, late.reverse, late.ramp).playerPlace <= 3) podiums++;
      }
      expect(podiums, `S${si} race ${late.index}`).toBeGreaterThanOrEqual(5);
    }
  }, 300000);
});
