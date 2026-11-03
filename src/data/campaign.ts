// Story mode: Leo / Eva wants to be the greatest driver. 29 chapters, one per place; 20 of them end in a duel
// with a rival who joins the crew when beaten, the other 9 in an elimination showdown. Then the boss, Samy:
// Algiers (medium-hard), and the final test in Bejaia (very hard) — the only race ever run in Bejaia.
import type { PowerClass } from './economy';

export type RaceFormat = 'standard' | 'elimination' | 'chrono' | 'boss';

export interface StoryAct {
  id: number; // 1..5
  code: string;
  title: string;
  subtitle: string;
  cls: PowerClass | 1200;
  chapters: [number, number];
  accentHex: string;
  synopsis: string;
  rewardLabel: string;
}

export const STORY_ACTS: StoryAct[] = [
  {
    id: 1,
    code: 'ACT I',
    title: 'UNDERGROUND IGNITION',
    subtitle: '250 HP STREET SPEC · CHAPTERS 01–07',
    cls: 250,
    chapters: [1, 7],
    accentHex: '#00e5ff',
    synopsis: 'Prove your racecraft on neon-soaked city loops and mountain switchbacks to earn your street licence and recruit your first factory crew.',
    rewardLabel: 'UNLOCKS 500 HP POWERTRAIN & 5 CREW PILOTS',
  },
  {
    id: 2,
    code: 'ACT II',
    title: 'CONTINENTAL CONTENDER',
    subtitle: '500 HP TOURING SPEC · CHAPTERS 08–14',
    cls: 500,
    chapters: [8, 14],
    accentHex: '#ff1e38',
    synopsis: 'Cross North Africa, the Bosphorus, and the Arabian skyline against high-torque touring specialists and relentless elimination grids.',
    rewardLabel: 'UNLOCKS 750 HP SUPERCAR CLASS & 6 CREW PILOTS',
  },
  {
    id: 3,
    code: 'ACT III',
    title: 'HYPER SERIES PRO',
    subtitle: '750 HP SUPERCAR SPEC · CHAPTERS 15–22',
    cls: 750,
    chapters: [15, 22],
    accentHex: '#38bdf8',
    synopsis: 'High-downforce street circuits across Rio, the Paris Riviera, Seoul, Dubai, and Times Square where a single missed braking marker costs the podium.',
    rewardLabel: 'UNLOCKS 1000 HP HYPERCAR CLASS & 5 CREW PILOTS',
  },
  {
    id: 4,
    code: 'ACT IV',
    title: 'WORLD CHAMPIONSHIP',
    subtitle: '1000 HP HYPERCAR SPEC · CHAPTERS 23–29',
    cls: 1000,
    chapters: [23, 29],
    accentHex: '#e11d48',
    synopsis: 'Face the elite factory legends of Singapore, Rome, Santorini, and Monte-Carlo to qualify for Samy’s invitational title defense.',
    rewardLabel: 'UNLOCKS ALGIERS INVITATIONAL VS SAMY',
  },
  {
    id: 5,
    code: 'ACT V',
    title: 'THE CROWN OF BEJAIA',
    subtitle: '1200 HP FINALE SPEC · CHAPTERS 30–31',
    cls: 1200,
    chapters: [30, 31],
    accentHex: '#ffffff',
    synopsis: 'Two legendary North African coastal showdowns against undefeated World Champion Samy: first on the boulevards of Algiers, then the ultimate 1v1 cliff run in Bejaia.',
    rewardLabel: 'UNLOCKS SAMY, PHANTOM STAGE 3 & CHRONO RELIC',
  },
];

export function actForChapter(chapterIndex: number): StoryAct {
  return (
    STORY_ACTS.find((a) => chapterIndex >= a.chapters[0] && chapterIndex <= a.chapters[1]) ??
    STORY_ACTS[0]
  );
}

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
  C(17, 'shanghai', 750, 'Lujiazui Lights', 'taro'),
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

export const RIVAL_TITLES: Record<string, { role: string; style: string }> = {
  teko: { role: 'SHIBUYA APEX KING', style: 'Late-braking hairpin specialist on wet neon tarmac' },
  rook: { role: 'ROCKY RIDGE ENFORCER', style: 'Heavy chassis defender who punishes wide corner entries' },
  mila: { role: 'THAMES RAIN PHANTOM', style: 'High-speed slipstream runner in low-grip rain conditions' },
  ox: { role: 'AUTOBAHN INTERCEPTOR', style: 'Top-velocity draft bully on long derestricted straights' },
  gena: { role: 'CALDERA TRAILBLAZER', style: 'Aggressive apex cutter across elevation drops and chicanes' },
  amine: { role: 'ATLAS MEDINA CAPTAIN', style: 'Precision street tactician through narrow old-wall alleys' },
  dread: { role: 'ATLANTIC CLIFF RAIDER', style: 'Combat-focused frontrunner along coastal hairpins' },
  vera: { role: 'STEPPE AERO ENGINEER', style: 'Clean racing-line purist with relentless exit traction' },
  ramzi: { role: 'KINGDOM TOWER ACE', style: 'High-output turbo sprinter under desert floodlights' },
  echo: { role: 'HIGHLAND TELEMETRY GHOST', style: 'Mirrors your braking points and strikes on lap 3' },
  kayo: { role: 'PLAZA DRIFT VIRTUOSO', style: 'Chains triple-tier drift boosts through technical S-bends' },
  cruz: { role: 'GUANABARA BAY LEGEND', style: 'High-speed coastal sweeper specialist' },
  taro: { role: 'FORTRESS RIDGE DUELIST', style: 'Zero-margin technical cornering along stone parapets' },
  skye: { role: 'SEINE MIDNIGHT AUTEUR', style: 'Smooth, surgical overtakes on wet cobblestone boulevards' },
  vali: { role: 'MARINA HYPER VIP', style: 'Maximum straight-line nitro deployment between chicanes' },
  zane: { role: 'MANHATTAN GRID TITAN', style: '90-degree intersection dive-bomber under Midtown lights' },
  blitz: { role: 'COLOSSEUM CENTURION', style: 'Unforgiving 1000 HP pace over ancient stone sectors' },
  luna: { role: 'AEGEAN CLIFF SIREN', style: 'Pinpoint throttle control along blind caldera switchbacks' },
  nyx: { role: 'CATALAN NIGHT STALKER', style: 'High-G coastal cornering with zero traction loss' },
  sol: { role: 'GIZA GOLDEN SOVEREIGN', style: 'Final 1000 HP gatekeeper before Samy’s North African crown' },
  samy: { role: 'UNDEFEATED WORLD CHAMPION', style: '1200 HP Phantom Stage 3 master of Algiers & Bejaia' },
};

export const CHAPTER_LORE: Record<number, string> = {
  1: 'Midnight in Shibuya. Neon reflections shimmer across damp asphalt as Teko locks down the expressway entry.',
  2: 'Climb into thin alpine air where cold tires and steep hairpins separate street rookies from mountain racers.',
  3: 'Standing water pools along the Thames Embankment. Keep the chassis balanced through blind wet chicanes.',
  4: 'Four elimination rounds across red desert straights—stay ahead of the cutoff timer every lap.',
  5: 'Long German boulevards reward slipstream patience before diving into tight urban 90-degree junctions.',
  6: 'Volcanic elevation changes and technical S-bends test your suspension damping and drift boost timing.',
  7: 'The final 250 HP elimination trial around Lake Wakatipu to earn your 500 HP Touring license.',
  8: 'Enter the terracotta walls of Marrakech where Amine guards the North African street circuit.',
  9: 'Shear ocean cliffs on one side, granite rockface on the other—Dread gives zero room on the outside line.',
  10: 'Fast sweeping corners across the open steppe demand early turn-in and full-throttle apex exits.',
  11: 'Cross the Bosphorus waterfront in a high-speed elimination gauntlet between two continents.',
  12: 'Floodlit desert highways in Riyadh where 500 HP turbos hit terminal velocity before the chicane splitters.',
  13: 'High-altitude switchbacks in the Simien peaks against Echo, who has studied every lap of your career.',
  14: 'Close out Act II under the festival lights against Kayo to unlock 750 HP Supercar machinery.',
  15: 'Welcome to the 750 HP Pro Series—survive the Obelisk Boulevard elimination opener in Buenos Aires.',
  16: 'Sweep around Sugarloaf Bay at over 260 km/h and out-brake Cruz into the beachfront hairpin.',
  17: 'Narrow stone parapets and relentless chicanes make Taro’s home circuit a test of pure steering precision.',
  18: 'Night falls over Paris. Skye awaits along the illuminated Seine quays and cobblestone tight corners.',
  19: 'Monsoon spray hammers the Mumbai Marine Drive seawall in a high-attrition elimination clash.',
  20: 'Cybernetic neon towers light up Seoul’s technical downtown grid—last car each lap is eliminated.',
  21: 'Hypercar territory in Dubai Marina. Match Vali’s blistering straight-line speed and brake deep at the 50m board.',
  22: 'Conquer Zane in the heart of Midtown Manhattan to secure your 1000 HP World Championship superlicense.',
  23: '1000 HP hypercars under the Singapore night sky—concrete barriers sit inches from your mirrors.',
  24: 'Ancient Roman arches and Colosseum cobbles test your traction control against Blitz.',
  25: 'Cold Norwegian fjord air and slick harbor turns in Bergen’s high-stakes elimination round.',
  26: 'Whitewashed cliffside hairpins above the Aegean caldera in a 1v1 duel against Luna.',
  27: 'Twisting Mediterranean coast roads at dusk where Nyx pushes cornering G-forces to the limit.',
  28: 'The crown jewel of street racing: Monte-Carlo harbor chicanes and casino square hairpins.',
  29: 'Race beneath the Great Pyramids against Sol to earn your invitation to challenge Samy.',
  30: 'Algiers—Samy’s home boulevard overlooking the Mediterranean bay. Beat him here to unlock the secret road to Bejaia.',
  31: 'Bejaia—one race, 1200 HP required, no second chances. Defeat Samy on the coastal cliffs to become the Greatest Driver.',
};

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
/** Bejaia is raced once in the story (the finale) and is open in Quick Race; cups and leagues never draw it. */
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
