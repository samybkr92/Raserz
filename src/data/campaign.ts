// Classic Campaign: 20 sections in 4 power-class groups (GDD 3.1, 5.2).
import type { PowerClass } from './economy';

export type RaceFormat = 'standard' | 'elimination' | 'chrono' | 'boss';

export interface SectionDef {
  index: number; // 1..20
  name: string;
  cls: PowerClass;
  races: number; // including the final boss race
  boss: string; // driver id
  track: string; // featured track
  reward: string; // human-readable unlock text
}

export const SECTIONS: SectionDef[] = [
  { index: 1, name: 'Rookie Circuit', cls: 250, races: 10, boss: 'teko', track: 'tokyo', reward: 'Teko + Atom Runner' },
  { index: 2, name: 'Mountain Pass', cls: 250, races: 10, boss: 'rook', track: 'rocky', reward: 'Rook + Titan Breaker' },
  { index: 3, name: 'Rain City', cls: 250, races: 12, boss: 'mila', track: 'london', reward: 'Mila + Sonic Pulse GT' },
  { index: 4, name: 'Outback Dirt', cls: 250, races: 12, boss: 'puck', track: 'outback', reward: 'Puck in Shop (25,000)' },
  { index: 5, name: 'Jungle Canopy', cls: 250, races: 12, boss: 'gena', track: 'jungle', reward: 'Gena in Shop (25,000)' },
  { index: 6, name: 'Autobahn Sprint', cls: 500, races: 14, boss: 'ox', track: 'autobahn', reward: 'Ox in Shop (75,000)' },
  { index: 7, name: 'Medina Trails', cls: 500, races: 14, boss: 'amine', track: 'marrakech', reward: 'Amine in Shop (75,000)' },
  { index: 8, name: 'Cape Cliffs', cls: 500, races: 15, boss: 'dread', track: 'cape', reward: 'Dread in Shop (75,000)' },
  { index: 9, name: 'Steppe Wind', cls: 500, races: 15, boss: 'vera', track: 'steppe', reward: 'Vera in Shop (75,000)' },
  { index: 10, name: 'Riyadh Skyline', cls: 500, races: 15, boss: 'ramzi', track: 'riyadh', reward: 'Ramzi in Shop (75,000)' },
  { index: 11, name: 'Simien Heights', cls: 750, races: 16, boss: 'echo', track: 'simien', reward: 'Echo in Shop (200,000 / 600 Gold)' },
  { index: 12, name: 'Fiesta Street', cls: 750, races: 16, boss: 'kayo', track: 'fiesta', reward: 'Kayo in Shop (200,000 / 600 Gold)' },
  { index: 13, name: 'Rio Carnival', cls: 750, races: 18, boss: 'cruz', track: 'rio', reward: 'Cruz in Shop (200,000 / 600 Gold)' },
  { index: 14, name: 'Great Wall', cls: 750, races: 18, boss: 'taro', track: 'great-wall', reward: 'Taro in Shop (200,000 / 600 Gold)' },
  { index: 15, name: 'Riviera Sunset', cls: 750, races: 18, boss: 'skye', track: 'riviera', reward: 'Skye in Shop (200,000 / 600 Gold)' },
  { index: 16, name: 'Dubai Marina', cls: 1000, races: 19, boss: 'vali', track: 'dubai', reward: 'Vali in Shop (500,000 / 1,500 Gold)' },
  { index: 17, name: 'Grand Canyon', cls: 1000, races: 19, boss: 'zane', track: 'grand-canyon', reward: 'Zane in Shop (500,000 / 1,500 Gold)' },
  { index: 18, name: 'Colosseum Drift', cls: 1000, races: 20, boss: 'blitz', track: 'colosseum', reward: 'Blitz in Shop (500,000 / 1,500 Gold)' },
  { index: 19, name: 'Santorini Drop', cls: 1000, races: 20, boss: 'luna', track: 'santorini', reward: 'Luna in Shop (500,000 / 1,500 Gold)' },
  { index: 20, name: 'Algiers Finale', cls: 1000, races: 20, boss: 'samy', track: 'algiers', reward: 'SAMY + Chrono Phantom' },
];

/** Boss strength within its power-class group: the first boss of a class is the gentlest. */
export const bossRamp = (s: SectionDef): number => (s.boss === 'samy' ? 1 : ((s.index - 1) % 5) / 4);

export const TOTAL_CAMPAIGN_RACES = SECTIONS.reduce((n, s) => n + s.races, 0);
export const SAMY_EARLY_SECTION = 16;

export interface CampaignRace {
  section: number;
  index: number; // 1-based within section
  format: RaceFormat;
  track: string;
  /** 0..1 difficulty ramp within the section. */
  ramp: number;
  /** Required finishing place to clear (standard/elimination); chrono needs time left > 0. */
  needPlace: number;
  /** Drive the loop in the opposite direction. */
  reverse: boolean;
}

const FORMATS: RaceFormat[] = ['standard', 'elimination', 'chrono'];

/** Races alternate the three formats; tracks rotate through circuits already reached (incl. reversed). */
export function sectionRaces(s: SectionDef): CampaignRace[] {
  const reached = SECTIONS.filter((x) => x.index <= s.index).map((x) => x.track);
  const recent = reached.slice(-3);
  const out: CampaignRace[] = [];
  for (let i = 1; i <= s.races; i++) {
    const boss = i === s.races;
    const ramp = (i - 1) / Math.max(1, s.races - 1);
    const track = boss || i % 3 === 1 ? s.track : recent[(Math.floor(i / 2) + s.index) % recent.length];
    const reverse = !boss && i % 2 === 0;
    out.push({ section: s.index, index: i, format: boss ? 'boss' : FORMATS[(i - 1) % 3], track, ramp, needPlace: boss ? 1 : 3, reverse });
  }
  return out;
}

/** GDD 6.1: Samy's standard unlock needs a fully upgraded 1000 HP class car (1200 HP). */
export const SAMY_FINALE_HP = 1200;
