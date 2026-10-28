// Tournament engine (GDD 3.2–3.5): continental cups (incl. 5-car wildcard heat), intercontinental
// cup of champions, 16-player world cup and point-based horsepower leagues. Pure logic: race
// outcomes are fed in, and AI-only races are resolved by a rating-based simulation.
// Drivers have no nationality: a cup belongs to a continent's places, and anyone can enter it.
import { RIVALS, driverById } from '../data/roster';
import { TRACKS, type Continent } from '../data/tracks';
import { STORY_ONLY_TRACKS } from '../data/campaign';
import { LEAGUE_POINTS, type PowerClass } from '../data/economy';

export type Rng = () => number;

export interface RaceSpec {
  id: string;
  label: string;
  track: string;
  entrants: string[]; // driver ids
  /** How many advance (heats) — 1 for a final. */
  advance: number;
  /** Finishing order once run. */
  result?: string[];
}

export interface Round {
  name: string;
  races: RaceSpec[];
}

export interface Tournament {
  kind: 'continental' | 'intercontinental' | 'worldcup' | 'league';
  title: string;
  player: string;
  rounds: Round[];
  /** Index of the round in progress. */
  current: number;
  champion?: string;
  continent?: Continent;
  /** Places the rounds are drawn from, in order. */
  tracks: string[];
  league?: { cls: PowerClass; tracks: string[]; points: Record<string, number>; field: string[] };
  /** Round in which the player was knocked out, if any. */
  playerOutRound?: string;
}

/** Rating used to simulate AI races: driver tier + noise. */
export function simulateOrder(entrants: string[], rng: Rng): string[] {
  const score = new Map(entrants.map((id) => [id, driverById(id).stat + rng() * 26]));
  return [...entrants].sort((a, b) => score.get(b)! - score.get(a)!);
}

const FINAL_TRACK: Record<Continent, string> = { africa: 'algiers', americas: 'new-york', asia: 'tokyo', europe: 'monaco', oceania: 'outback' };

/** Places a tournament may visit (Bejaia is kept for the story finale). */
export const tourTracks = (continent?: Continent): string[] =>
  TRACKS.filter((t) => (!continent || t.continent === continent) && !STORY_ONLY_TRACKS.includes(t.id)).map((t) => t.id);

const shuffle = <T,>(a: T[], rng: Rng): T[] => a.map((v) => ({ v, k: rng() })).sort((x, y) => x.k - y.k).map((x) => x.v);

/** Rivals to fill a field: never the other hero, Samy only in the World Cup. */
const fieldFor = (player: string, n: number, rng: Rng, withSamy = false): string[] =>
  shuffle([...RIVALS, ...(withSamy ? ['samy'] : [])].filter((id) => id !== player), rng).slice(0, n);

/** Continental Cup: 6-car wildcard heat (5th+ eliminated) → 1v1 semis (1v4, 2v3) → 1v1 final. */
export function continentalCup(continent: Continent, player: string, rng: Rng): Tournament {
  const roster = [player, ...fieldFor(player, 5, rng)];
  const tracks = shuffle(tourTracks(continent).filter((id) => id !== FINAL_TRACK[continent]), rng);
  return {
    kind: 'continental',
    title: `${continent[0].toUpperCase() + continent.slice(1)} Cup`,
    player,
    continent,
    tracks: [...tracks, FINAL_TRACK[continent]],
    current: 0,
    rounds: [
      { name: `Round 1 — ${roster.length}-Car Wildcard Heat`, races: [{ id: 'r1', label: 'Wildcard Heat', track: tracks[0], entrants: roster, advance: 4 }] },
      { name: 'Semi-Finals', races: [] },
      { name: 'Continental Final', races: [] },
    ],
  };
}

/** Intercontinental Cup of Champions: 4-car semi (top 2) → 1v1 grand final. */
export function intercontinentalCup(player: string, champions: Record<Continent, string>): Tournament {
  const field = [...new Set(Object.values(champions))].slice(0, 4);
  if (!field.includes(player)) field[0] = player;
  return {
    kind: 'intercontinental',
    title: 'Intercontinental Cup of Champions',
    player,
    tracks: ['dubai', 'algiers'],
    current: 0,
    rounds: [
      { name: 'Semi-Final — 4 Champions', races: [{ id: 'sf', label: 'Champions Heat', track: 'dubai', entrants: field, advance: 2 }] },
      { name: 'Grand Final', races: [] },
    ],
  };
}

/** Champions of the continents for the Intercontinental Cup: the player holds one title, the rest are simulated. */
export function simulatedChampions(player: string, rng: Rng): Record<Continent, string> {
  const champs = fieldFor(player, 3, rng);
  return { africa: player, americas: champs[0], asia: champs[1], europe: champs[2], oceania: champs[0] };
}

/** World Cup: 16 drivers → 4 heats of 4 (top 2) → 2 heats (top 2) → 1 heat (top 2) → 1v1 final. */
export function worldCup(player: string, rng: Rng): Tournament {
  const others = [...RIVALS, 'samy'].filter((id) => id !== player);
  // Highest-rated 15 rivals, with a shuffle among ties so fields vary.
  const field = [player, ...others.sort((a, b) => driverById(b).stat - driverById(a).stat + (rng() - 0.5) * 6).slice(0, 15)];
  const shuffled = shuffle(field, rng);
  const tracks = shuffle(tourTracks(), rng);
  const heats: RaceSpec[] = [0, 1, 2, 3].map((h) => ({
    id: `r16-${h}`, label: `Heat ${h + 1}`, track: tracks[h], entrants: shuffled.slice(h * 4, h * 4 + 4), advance: 2,
  }));
  return {
    kind: 'worldcup',
    title: 'World Cup',
    player,
    tracks,
    current: 0,
    rounds: [
      { name: 'Round of 16', races: heats },
      { name: 'Quarter-Finals', races: [] },
      { name: 'Semi-Finals', races: [] },
      { name: 'Grand Final', races: [] },
    ],
  };
}

/** Apex Horsepower League: 8 drivers, N tracks, 10-8-6-5-4-3-2-1 points. */
export function hpLeague(player: string, cls: PowerClass, trackCount: 4 | 6 | 8 | 10, tracks: string[], rng: Rng): Tournament {
  const field = [player, ...fieldFor(player, 7, rng)];
  const pool = tracks.filter((id) => !STORY_ONLY_TRACKS.includes(id));
  const chosen = Array.from({ length: trackCount }, (_, i) => pool[i % pool.length]);
  return {
    kind: 'league',
    title: `${cls} HP League`,
    player,
    tracks: chosen,
    current: 0,
    league: { cls, tracks: chosen, points: Object.fromEntries(field.map((id) => [id, 0])), field },
    rounds: chosen.map((track, i) => ({ name: `Race ${i + 1} of ${trackCount}`, races: [{ id: `l${i}`, label: track, track, entrants: field, advance: field.length }] })),
  };
}

/** The race the player must run next in the current round (or null if the round is done). */
export function playerRace(t: Tournament): RaceSpec | null {
  const round = t.rounds[t.current];
  return round?.races.find((r) => !r.result && r.entrants.includes(t.player)) ?? null;
}

/** Feed a race result; resolve other races in the round by simulation; build the next round. */
export function submitResult(t: Tournament, raceId: string, order: string[], rng: Rng): void {
  const round = t.rounds[t.current];
  const race = round.races.find((r) => r.id === raceId);
  if (!race) throw new Error('unknown race ' + raceId);
  race.result = order;
  for (const r of round.races) if (!r.result) r.result = simulateOrder(r.entrants, rng);
  if (t.kind === 'league') {
    order.forEach((id, i) => { t.league!.points[id] += LEAGUE_POINTS[i] ?? 0; });
  }
  advance(t, rng);
}

/** Drivers that advanced from the current round. */
function qualifiers(round: Round): string[] {
  return round.races.flatMap((r) => r.result!.slice(0, r.advance));
}

function advance(t: Tournament, _rng: Rng): void {
  const round = t.rounds[t.current];
  const q = qualifiers(round);
  const next = t.rounds[t.current + 1];
  if (t.kind === 'league') {
    if (!next) {
      const table = standings(t);
      t.champion = table[0][0];
    }
    t.current++;
    return;
  }
  if (!next) {
    t.champion = round.races[0].result![0];
    t.current++;
    return;
  }
  if (q.length === 2) {
    const final = finalTrack(t);
    next.races = [{ id: `final`, label: 'Final 1v1', track: final, entrants: q, advance: 1 }];
  } else if (t.kind === 'continental' && q.length === 4) {
    // Seeded by heat finish: 1st vs 4th, 2nd vs 3rd.
    next.races = [
      { id: 'sf1', label: 'Semi-Final 1 (1st vs 4th)', track: nthTrack(t, 1), entrants: [q[0], q[3]], advance: 1 },
      { id: 'sf2', label: 'Semi-Final 2 (2nd vs 3rd)', track: nthTrack(t, 2), entrants: [q[1], q[2]], advance: 1 },
    ];
  } else {
    // World cup: regroup qualifiers into heats of 4 alternating heat winners and runners-up.
    const winners = q.filter((_, i) => i % 2 === 0), runners = q.filter((_, i) => i % 2 === 1);
    const mixed: string[] = [];
    for (let i = 0; i < winners.length; i++) mixed.push(winners[i], runners[(i + 1) % runners.length]);
    const heats = mixed.length / 4;
    next.races = Array.from({ length: heats }, (_, h) => ({
      id: `${t.current + 1}-${h}`, label: heats === 1 ? 'Semi-Final Heat' : `Heat ${h + 1}`,
      track: nthTrack(t, 4 + t.current * 2 + h), entrants: mixed.slice(h * 4, h * 4 + 4), advance: 2,
    }));
  }
  t.current++;
  // If the player was knocked out, the rest of the tournament resolves without them.
  if (!next.races.some((r) => r.entrants.includes(t.player))) {
    t.playerOutRound ??= round.name;
    while (t.current < t.rounds.length && !t.champion) {
      const r = t.rounds[t.current];
      for (const race of r.races) if (!race.result) race.result = simulateOrder(race.entrants, _rng);
      advance(t, _rng);
    }
  }
}

const nthTrack = (t: Tournament, i: number): string => t.tracks[i % t.tracks.length];

function finalTrack(t: Tournament): string {
  if (t.kind === 'continental') return FINAL_TRACK[t.continent!];
  if (t.kind === 'intercontinental') return 'algiers';
  return nthTrack(t, 9);
}

export function standings(t: Tournament): [string, number][] {
  return Object.entries(t.league!.points).sort((a, b) => b[1] - a[1]);
}

export const isFinished = (t: Tournament): boolean => t.champion !== undefined;
export const playerEliminated = (t: Tournament): boolean => t.playerOutRound !== undefined;

export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
