import { describe, it, expect } from 'vitest';
import {
  continentalCup, intercontinentalCup, worldCup, hpLeague, playerRace, submitResult, standings,
  seededRng, simulatedChampions, isFinished,
} from '../src/core/tournament';
import { driversOf } from '../src/data/roster';

describe('continental cup', () => {
  it('Africa: 5-car wildcard heat eliminates 5th, semis are 1v4 and 2v3, final in Algiers', () => {
    const rng = seededRng(1);
    const t = continentalCup('africa', 'amine');
    const heat = playerRace(t)!;
    expect(heat.entrants.sort()).toEqual(['amine', 'dread', 'echo', 'samy', 'sol']);
    expect(heat.advance).toBe(4);
    submitResult(t, heat.id, ['samy', 'amine', 'sol', 'echo', 'dread'], rng);
    const sf = t.rounds[1].races;
    expect(sf.map((r) => r.entrants)).toEqual([['samy', 'echo'], ['amine', 'sol']]);
    const mine = playerRace(t)!;
    expect(mine.entrants).toEqual(['amine', 'sol']);
    submitResult(t, mine.id, ['amine', 'sol'], rng);
    const final = playerRace(t)!;
    expect(final.track).toBe('algiers');
    expect(final.entrants).toContain('amine');
    submitResult(t, final.id, ['amine', final.entrants.find((e) => e !== 'amine')!], rng);
    expect(t.champion).toBe('amine');
  });

  it('6-driver continents run a 6-car heat with top 4 advancing', () => {
    const t = continentalCup('europe', 'mila');
    expect(playerRace(t)!.entrants).toHaveLength(6);
    expect(driversOf('asia')).toHaveLength(6);
    expect(driversOf('americas')).toHaveLength(5);
  });

  it('a player eliminated in the heat still gets a champion resolved', () => {
    const rng = seededRng(2);
    const t = continentalCup('africa', 'amine');
    submitResult(t, 'r1', ['samy', 'sol', 'echo', 'dread', 'amine'], rng);
    expect(isFinished(t)).toBe(true);
    expect(t.playerOutRound).toMatch(/Wildcard/);
    expect(t.champion).not.toBe('amine');
  });

  it('rejects a driver from another continent', () => {
    expect(() => continentalCup('africa', 'mila')).toThrow();
  });
});

describe('intercontinental', () => {
  it('4 champions → top 2 → 1v1 grand final', () => {
    const rng = seededRng(3);
    const champs = simulatedChampions('europe', 'mila', rng);
    expect(Object.values(champs)).toContain('mila');
    const t = intercontinentalCup('mila', champs);
    const sf = playerRace(t)!;
    expect(sf.entrants).toHaveLength(4);
    submitResult(t, sf.id, ['mila', ...sf.entrants.filter((e) => e !== 'mila')], rng);
    const gf = playerRace(t)!;
    expect(gf.entrants).toHaveLength(2);
    submitResult(t, gf.id, ['mila', gf.entrants[1]], rng);
    expect(t.champion).toBe('mila');
  });
});

describe('world cup', () => {
  it('16 → 4 heats of 4 → 2 heats → 1 heat → 1v1 final', () => {
    const rng = seededRng(4);
    const t = worldCup('teko', rng);
    const r16 = t.rounds[0].races;
    expect(r16).toHaveLength(4);
    expect(new Set(r16.flatMap((r) => r.entrants)).size).toBe(16);
    const sizes: number[] = [];
    while (!isFinished(t)) {
      const race = playerRace(t)!;
      sizes.push(t.rounds[t.current].races.length);
      submitResult(t, race.id, ['teko', ...race.entrants.filter((e) => e !== 'teko')], rng);
    }
    expect(sizes).toEqual([4, 2, 1, 1]);
    expect(t.rounds[3].races[0].entrants).toHaveLength(2);
    expect(t.champion).toBe('teko');
  });
});

describe('hp league', () => {
  it('awards 10-8-6-5-4-3-2-1 points and crowns the leader', () => {
    const rng = seededRng(5);
    const t = hpLeague('rook', 500, 4, ['tokyo', 'rocky', 'london', 'cape'], rng);
    expect(t.league!.field).toHaveLength(8);
    expect(t.rounds).toHaveLength(4);
    for (let i = 0; i < 4; i++) {
      const race = playerRace(t)!;
      const order = ['rook', ...race.entrants.filter((e) => e !== 'rook')];
      submitResult(t, race.id, order, rng);
    }
    const table = standings(t);
    expect(table[0]).toEqual(['rook', 40]);
    expect(t.champion).toBe('rook');
    const total = table.reduce((n, [, p]) => n + p, 0);
    expect(total).toBe(4 * (10 + 8 + 6 + 5 + 4 + 3 + 2 + 1));
  });
});
