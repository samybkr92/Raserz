import { describe, it, expect } from 'vitest';
import {
  continentalCup, intercontinentalCup, worldCup, hpLeague, playerRace, submitResult, standings,
  seededRng, simulatedChampions, isFinished, tourTracks,
} from '../src/core/tournament';
import { trackById, CONTINENTS, type Continent } from '../src/data/tracks';

describe('continental cup', () => {
  it('Africa: 6-car wildcard heat on an African place, semis 1v4 and 2v3, final in Algiers', () => {
    const rng = seededRng(1);
    const t = continentalCup('africa', 'leo', rng);
    const heat = playerRace(t)!;
    expect(heat.entrants).toHaveLength(6);
    expect(heat.entrants).toContain('leo');
    expect(heat.entrants).not.toContain('eva');
    expect(trackById(heat.track).continent).toBe('africa');
    expect(heat.advance).toBe(4);
    const [a, b, c, d, e] = heat.entrants.filter((x) => x !== 'leo');
    submitResult(t, heat.id, [a, 'leo', b, c, d, e], rng);
    const sf = t.rounds[1].races;
    expect(sf.map((r) => r.entrants)).toEqual([[a, c], ['leo', b]]);
    for (const r of sf) expect(trackById(r.track).continent).toBe('africa');
    const mine = playerRace(t)!;
    submitResult(t, mine.id, ['leo', b], rng);
    const final = playerRace(t)!;
    expect(final.track).toBe('algiers');
    submitResult(t, final.id, ['leo', final.entrants.find((x) => x !== 'leo')!], rng);
    expect(t.champion).toBe('leo');
  });

  it('every continent has its own cup and never visits Bejaia', () => {
    for (const c of Object.keys(CONTINENTS) as Continent[]) {
      const t = continentalCup(c, 'eva', seededRng(7));
      expect(t.tracks.every((id) => trackById(id).continent === c)).toBe(true);
      expect(t.tracks).not.toContain('bejaia');
    }
    expect(tourTracks()).not.toContain('bejaia');
  });

  it('a player eliminated in the heat still gets a champion resolved', () => {
    const rng = seededRng(2);
    const t = continentalCup('europe', 'leo', rng);
    const others = playerRace(t)!.entrants.filter((x) => x !== 'leo');
    submitResult(t, 'r1', [...others, 'leo'], rng);
    expect(isFinished(t)).toBe(true);
    expect(t.playerOutRound).toMatch(/Wildcard/);
    expect(t.champion).not.toBe('leo');
  });
});

describe('intercontinental', () => {
  it('4 champions → top 2 → 1v1 grand final', () => {
    const rng = seededRng(3);
    const champs = simulatedChampions('mila', rng);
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
