// Story mode: Leo / Eva wants to be the greatest driver. 29 chapters, one per place; 20 of them end in a duel
// with a rival who joins the crew when beaten, the other 9 in an elimination showdown. Then the boss, Samy:
// Algiers (medium-hard), and the final test in Bejaia (very hard) — the only race ever run in Bejaia.
import type { PowerClass } from './economy';

export type RaceFormat = 'standard' | 'elimination' | 'chrono' | 'boss';

export interface ChapterDef {
  index: number; // 1..31
  title: string;
  track: string;
  cls: PowerClass;
  races: number; // including the chapter final
  /** The rival waiting at the end (joins the crew when beaten); none = elimination showdown. */
  rival?: string;
}

const C = (index: number, track: string, cls: PowerClass, title: string, rival?: string): ChapterDef =>
  ({ index, title, track, cls, races: track === 'algiers' || track === 'bejaia' ? 1 : 5, rival });

export const CHAPTERS: ChapterDef[] = [
  C(1, 'tokyo', 250, 'First Night Out', 'teko'),
  C(2, 'rocky', 250, 'Mountain Pass', 'rook'),
  C(3, 'london', 250, 'Rain City', 'mila'),
  C(4, 'outback', 250, 'Red Dust Showdown'),
  C(5, 'autobahn', 250, 'Boulevard Sprint', 'ox'),
  C(6, 'jungle', 250, 'Volcano Road', 'gena'),
  C(7, 'queenstown', 250, 'Lakeside Showdown'),
  C(8, 'marrakech', 500, 'Medina Run', 'amine'),
  C(9, 'cape', 500, 'Cape Cliffs', 'dread'),
  C(10, 'steppe', 500, 'Steppe Wind', 'vera'),
  C(11, 'istanbul', 500, 'Bosphorus Showdown'),
  C(12, 'riyadh', 500, 'Skyline Duel', 'ramzi'),
  C(13, 'simien', 500, 'Highland Heights', 'echo'),
  C(14, 'fiesta', 500, 'Plaza Lights', 'kayo'),
  C(15, 'buenos-aires', 750, 'Obelisk Showdown'),
  C(16, 'rio', 750, 'Sugarloaf Bay', 'cruz'),
  C(17, 'great-wall', 750, 'The Wall', 'taro'),
  C(18, 'riviera', 750, 'Paris Nights', 'skye'),
  C(19, 'mumbai', 750, 'Sea Wall Showdown'),
  C(20, 'seoul', 750, 'Neon Showdown'),
  C(21, 'dubai', 750, 'Supercar Strip', 'vali'),
  C(22, 'new-york', 750, 'Times Square', 'zane'),
  C(23, 'singapore', 1000, 'Marina Showdown'),
  C(24, 'colosseum', 1000, 'Eternal City', 'blitz'),
  C(25, 'bergen', 1000, 'Fjord Showdown'),
  C(26, 'santorini', 1000, 'Caldera Edge', 'luna'),
  C(27, 'costa-brava', 1000, 'Cliff Coast', 'nyx'),
  C(28, 'monaco', 1000, 'Monte-Carlo Showdown'),
  C(29, 'pharaohs', 1000, 'Shadow of the Pyramids', 'sol'),
  C(30, 'algiers', 1000, 'Samy: Algiers', 'samy'),
  C(31, 'bejaia', 1000, 'Samy: The Final Test', 'samy'),
];

/** What each rival says on the start line of their duel (Samy has one line per race). */
export const RIVAL_LINES: Record<string, string> = {
  teko: 'Nice car. Shame about the driver.',
  rook: 'I push tyres all day. I can push you off the road too.',
  mila: 'Keep up — the beat drops at turn one.',
  ox: 'One round. Then you go home.',
  gena: 'I checked your tyres. You won\u2019t need them for long.',
  amine: 'Sit back and watch. I\u2019ll tell you how it went.',
  dread: 'Hit hard, hit first. That\u2019s the whole plan.',
  vera: 'New parts, new car. You\u2019re still the old you.',
  ramzi: 'I briefed my crew on you. It was a short briefing.',
  echo: 'I\u2019ve watched you all season. I know every mistake you make.',
  kayo: 'Right tool for the job. You\u2019re not it.',
  cruz: 'Warm up while you can.',
  taro: 'En garde. You\u2019re already late.',
  skye: 'I drew this race last night. You finish second.',
  vali: 'Smile for the cameras. They\u2019re here for me.',
  zane: 'Nothing but net. Nothing but my tail lights.',
  blitz: 'Finish my coffee, then finish you.',
  luna: 'I\u2019ll get a nice shot of you in my mirror.',
  nyx: 'Bring a lamp. You\u2019ll be in my dark.',
  sol: 'My sponsor wants a win. I don\u2019t disappoint sponsors.',
};
export const SAMY_LINES = {
  algiers: 'Algiers is my home. Win here and I\u2019ll show you where the real test is.',
  bejaia: 'Bejaia. One race, never again. Show me you\u2019re the greatest.',
};

export const ALGIERS_CHAPTER = 30;
export const FINAL_CHAPTER = 31;
/** Bejaia is raced once, in the finale: never offered anywhere else. */
export const STORY_ONLY_TRACKS = ['bejaia'];

/** How hard the chapter's final rival is within its class group (the first of a class is the gentlest);
 *  Samy is medium-hard in Algiers and flat out in Bejaia. */
export function bossRamp(ch: ChapterDef): number {
  if (ch.index === ALGIERS_CHAPTER) return 0.75;
  if (ch.index === FINAL_CHAPTER) return 1;
  const group = CHAPTERS.filter((c) => c.cls === ch.cls && c.index < ALGIERS_CHAPTER);
  return group.length > 1 ? group.indexOf(ch) / (group.length - 1) : 0.5;
}

export const TOTAL_STORY_RACES = CHAPTERS.reduce((n, c) => n + c.races, 0);

export interface CampaignRace {
  section: number; // chapter index
  index: number; // 1-based within the chapter
  format: RaceFormat;
  track: string;
  /** 0..1 difficulty ramp within the chapter. */
  ramp: number;
  /** Required finishing place to clear (standard/elimination); chrono needs time left > 0. */
  needPlace: number;
  /** Drive the loop in the opposite direction. */
  reverse: boolean;
}

const FORMATS: RaceFormat[] = ['standard', 'elimination', 'chrono'];

/** Four races rotating the formats on this place and the last ones reached (some reversed), then the final:
 *  a 1v1 against the rival, or an elimination showdown that only a win clears. */
export function chapterRaces(ch: ChapterDef): CampaignRace[] {
  if (ch.races === 1) return [{ section: ch.index, index: 1, format: 'boss', track: ch.track, ramp: 1, needPlace: 1, reverse: false }];
  const reached = CHAPTERS.filter((x) => x.index <= ch.index && !STORY_ONLY_TRACKS.includes(x.track)).map((x) => x.track);
  const recent = reached.slice(-3);
  const out: CampaignRace[] = [];
  for (let i = 1; i <= ch.races; i++) {
    const final = i === ch.races;
    const ramp = (i - 1) / Math.max(1, ch.races - 1);
    const track = final || i % 2 === 1 ? ch.track : recent[(i + ch.index) % recent.length];
    const format: RaceFormat = final ? (ch.rival ? 'boss' : 'elimination') : FORMATS[(i - 1) % 3];
    out.push({ section: ch.index, index: i, format, track, ramp, needPlace: final ? 1 : 3, reverse: !final && i % 2 === 0 });
  }
  return out;
}

/** AI difficulty for a story race: the chapter ramp; rival finals by their place in the class group;
 *  Samy medium-hard in Algiers and flat out in Bejaia. */
export function raceDifficulty(ch: ChapterDef, r: CampaignRace): number {
  if (r.format !== 'boss') return r.ramp;
  return ch.index === FINAL_CHAPTER ? 1 : bossRamp(ch) * 0.5;
}

/** Samy only races a fully upgraded 1000 HP car (1200 HP). */
export const SAMY_FINALE_HP = 1200;
