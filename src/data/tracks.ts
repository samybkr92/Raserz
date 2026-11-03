// The 31 places: Algiers and Bejaia, then one per country (GDD section 2). Layouts are generated from a few shape numbers so
// every loop is closed, non-self-intersecting and ~1.6–2.1 km (≈75 s laps).

export type Surface = 'asphalt' | 'cobble' | 'dirt' | 'sand' | 'snow' | 'wet';
export type Scenery =
  | 'palms' | 'pines' | 'jungle' | 'desert' | 'steppe' | 'city' | 'neon' | 'mediterranean' | 'canyon' | 'snowy' | 'savanna' | 'highland';

export interface Sector {
  /** Fraction of lap where the sector starts. */
  at: number;
  name: string;
  /** Road half-width override (narrow alleys etc.). */
  halfWidth?: number;
  surface?: Surface;
}

export interface Palette {
  skyTop: number; skyHorizon: number; fog: number; sun: number; sunIntensity: number;
  ground: number; ground2: number; shoulder: number; road: number; line: number;
  curbA: number; curbB: number; wall: number; water: number; ambient: number;
  night?: boolean; rain?: boolean; snow?: boolean;
  /** Ambient (hemisphere) strength and tone-mapping exposure for the time of day. */
  hemi?: number; exposure?: number;
}

export type Continent = 'africa' | 'americas' | 'asia' | 'europe' | 'oceania';
export const CONTINENTS: Record<Continent, { name: string }> = {
  africa: { name: 'Africa' }, americas: { name: 'Americas' }, asia: { name: 'Asia' }, europe: { name: 'Europe' }, oceania: { name: 'Oceania' },
};

export interface TrackDef {
  id: string;
  name: string;
  country: string;
  flag: string;
  continent: Continent;
  city: string;
  /** Loop radius (m) and lobes: r(θ) = R·(1 + Σ a·sin(kθ + φ)). */
  radius: number;
  lobes: [k: number, amp: number, phase: number][];
  /** Elevation: amplitude (m) and number of hills per lap. */
  hills: { amp: number; count: number; phase: number };
  /** Jumps: fraction of lap and launch height (m). */
  jumps: number[];
  halfWidth: number;
  surface: Surface;
  sectors: Sector[];
  scenery: Scenery;
  landmarks: string[];
  hazards?: ('containers' | 'tumbleweed' | 'geysers')[];
  water: boolean;
  palette: Palette;
}

import { applyAtmosphere } from './atmosphere';

const P = (p: Palette) => p;

export const TRACKS: TrackDef[] = [
  {
    id: 'algiers', name: 'Algiers Capital Clash', country: 'Algeria', flag: 'DZ', continent: 'africa', city: 'Algiers',
    radius: 300, lobes: [[2, 0.18, 0.4], [3, 0.12, 1.9], [5, 0.05, 0.7]],
    hills: { amp: 9, count: 1, phase: 1.2 }, jumps: [0.86], halfWidth: 9, surface: 'asphalt',
    sectors: [
      { at: 0, name: 'Port of Algiers' },
      { at: 0.36, name: 'Kasbah', halfWidth: 6.5, surface: 'cobble' },
      { at: 0.7, name: 'Maqam Echahid' },
    ],
    scenery: 'mediterranean', landmarks: ['maqam-echahid', 'port-cranes', 'kasbah'], hazards: ['containers'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xcfe9ff, fog: 0xd6ecff, sun: 0xfff1d6, sunIntensity: 3.2, ground: 0x8fbf5a, ground2: 0xd9c79a,
      shoulder: 0xe6d3a3, road: 0x4b5263, line: 0xffffff, curbA: 0x1f9e4a, curbB: 0xffffff, wall: 0xd21f2b, water: 0x1fa3d9, ambient: 0xbfdcff }),
  },
  {
    id: 'tokyo', name: 'Neon Tokyo Drift', country: 'Japan', flag: 'JP', continent: 'asia', city: 'Tokyo',
    radius: 270, lobes: [[3, 0.2, 0.2], [4, 0.08, 2.0]], hills: { amp: 4, count: 2, phase: 0 }, jumps: [], halfWidth: 9.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Shibuya Lights' }, { at: 0.5, name: 'Bay Bridge' }],
    scenery: 'neon', landmarks: ['tokyo-tower', 'neon-signs', 'torii'], water: true,
    palette: P({ skyTop: 0x0b0b2a, skyHorizon: 0x4a2a8a, fog: 0x2a1a5a, sun: 0xb4c4ff, sunIntensity: 1.2, ground: 0x2a3050, ground2: 0x3a3a60,
      shoulder: 0x4a4f6a, road: 0x3a3f58, line: 0xff3fa4, curbA: 0xff3fa4, curbB: 0x2fe0ff, wall: 0xff3fa4, water: 0x1a2a6b, ambient: 0x6a5aff, night: true }),
  },
  {
    id: 'rocky', name: 'Rocky Mountain Freeze', country: 'Canada', flag: 'CA', continent: 'americas', city: 'Rockies',
    radius: 290, lobes: [[2, 0.22, 1.0], [3, 0.1, 0.3]], hills: { amp: 14, count: 2, phase: 0.6 }, jumps: [0.3, 0.72], halfWidth: 9, surface: 'snow',
    sectors: [{ at: 0, name: 'Lake Louise' }, { at: 0.45, name: 'Glacier Pass' }],
    scenery: 'snowy', landmarks: ['mountains', 'log-cabins'], water: true,
    palette: P({ skyTop: 0x5a9fe8, skyHorizon: 0xe6f2ff, fog: 0xeaf4ff, sun: 0xffffff, sunIntensity: 3, ground: 0xf2f7ff, ground2: 0xcfe0f0,
      shoulder: 0xe0ebf5, road: 0x5a6273, line: 0xd21f2b, curbA: 0xd21f2b, curbB: 0xffffff, wall: 0xd21f2b, water: 0x5fb4d9, ambient: 0xd0e4ff, snow: true }),
  },
  {
    id: 'london', name: 'London Rain & Castle', country: 'UK', flag: 'GB', continent: 'europe', city: 'London',
    radius: 275, lobes: [[2, 0.15, 2.2], [4, 0.1, 0.5]], hills: { amp: 5, count: 1, phase: 0 }, jumps: [0.55], halfWidth: 9, surface: 'wet',
    sectors: [{ at: 0, name: 'Thames Embankment' }, { at: 0.5, name: 'Castle Hill' }],
    scenery: 'city', landmarks: ['clock-tower', 'castle', 'red-buses'], water: true,
    palette: P({ skyTop: 0x5f6b80, skyHorizon: 0xaab4c4, fog: 0x9aa4b4, sun: 0xdfe6f0, sunIntensity: 1.6, ground: 0x4f8a4a, ground2: 0x6b7a5a,
      shoulder: 0x7a8070, road: 0x3a3f4a, line: 0xffffff, curbA: 0xd21f2b, curbB: 0x1f3a8a, wall: 0x1f3a8a, water: 0x4a5f6b, ambient: 0x9aa8bf, rain: true }),
  },
  {
    id: 'marrakech', name: 'Marrakech Medina Pass', country: 'Morocco', flag: 'MA', continent: 'africa', city: 'Marrakech',
    radius: 285, lobes: [[3, 0.16, 0.9], [5, 0.06, 0.1]], hills: { amp: 6, count: 2, phase: 1.5 }, jumps: [0.4], halfWidth: 8.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Medina Gates' }, { at: 0.4, name: 'Souk Alleys', halfWidth: 7 }, { at: 0.7, name: 'Atlas Foothills' }],
    scenery: 'desert', landmarks: ['medina-gate', 'clay-walls', 'palm-oasis'], water: false,
    palette: P({ skyTop: 0x3a8de8, skyHorizon: 0xffe0b8, fog: 0xf5d9b5, sun: 0xffe4b8, sunIntensity: 3.4, ground: 0xd98a4a, ground2: 0xe8a76b,
      shoulder: 0xe0a46b, road: 0x6b4a3a, line: 0xf8fafc, curbA: 0xc8442b, curbB: 0xf8fafc, wall: 0xc8442b, water: 0x2fa3c8, ambient: 0xffd9a8 }),
  },
  {
    id: 'autobahn', name: 'Autobahn Speed Circuit', country: 'Germany', flag: 'DE', continent: 'europe', city: 'Bavaria',
    radius: 330, lobes: [[2, 0.25, 0.0], [3, 0.05, 1.0]], hills: { amp: 6, count: 2, phase: 0.2 }, jumps: [], halfWidth: 10.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Bahn Straight' }, { at: 0.5, name: 'Black Forest' }],
    scenery: 'pines', landmarks: ['castle', 'windmills', 'gantry-signs'], water: false,
    palette: P({ skyTop: 0x3f8de8, skyHorizon: 0xd6ecff, fog: 0xd0e6f5, sun: 0xfff6e0, sunIntensity: 3, ground: 0x4f9f3f, ground2: 0x3a7a35,
      shoulder: 0x9fae7a, road: 0x40444f, line: 0xffffff, curbA: 0xd21f2b, curbB: 0xffffff, wall: 0xd21f2b, water: 0x3f8db4, ambient: 0xc0dcff }),
  },
  {
    id: 'jungle', name: 'Jungle Canopy Drift', country: 'Costa Rica', flag: 'CR', continent: 'americas', city: 'Arenal',
    radius: 265, lobes: [[3, 0.18, 0.3], [4, 0.1, 1.7]], hills: { amp: 10, count: 2, phase: 0.9 }, jumps: [0.25, 0.65], halfWidth: 8.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Volcano Base' }, { at: 0.5, name: 'Canopy Bridge' }],
    scenery: 'jungle', landmarks: ['volcano', 'waterfall', 'rope-bridge'], water: true,
    palette: P({ skyTop: 0x2f8fd9, skyHorizon: 0xcff5e0, fog: 0xbfe8d0, sun: 0xfff6d0, sunIntensity: 3, ground: 0x2fa83f, ground2: 0x1f7a2f,
      shoulder: 0x8a6a3a, road: 0x7a5a3a, line: 0xf8fafc, curbA: 0x06b6d4, curbB: 0x1f7a2f, wall: 0x8a5a2b, water: 0x2fb4a8, ambient: 0xbfffd0 }),
  },
  {
    id: 'outback', name: 'Outback Reef Circuit', country: 'Australia', flag: 'AU', continent: 'oceania', city: 'Northern Territory',
    radius: 310, lobes: [[2, 0.2, 1.4], [5, 0.06, 0.2]], hills: { amp: 7, count: 3, phase: 0.1 }, jumps: [0.2, 0.5, 0.8], halfWidth: 9.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Red Centre' }, { at: 0.55, name: 'Reef Coast' }],
    scenery: 'savanna', landmarks: ['red-rock', 'reef-coast'], hazards: ['tumbleweed'], water: true,
    palette: P({ skyTop: 0x2f8fe8, skyHorizon: 0xffe8c8, fog: 0xf5dcc0, sun: 0xffe8c0, sunIntensity: 3.5, ground: 0xc8603a, ground2: 0xd9844a,
      shoulder: 0xd97a4a, road: 0x8a4a2a, line: 0xf8fafc, curbA: 0x1fa3d9, curbB: 0xffffff, wall: 0xe11d48, water: 0x1fc8d9, ambient: 0xffd9b8 }),
  },
  {
    id: 'cape', name: 'Cape Coastal Canyon', country: 'South Africa', flag: 'ZA', continent: 'africa', city: 'Cape Town',
    radius: 300, lobes: [[3, 0.2, 2.4], [2, 0.08, 0.5]], hills: { amp: 12, count: 2, phase: 1.0 }, jumps: [0.45], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Table Mountain' }, { at: 0.5, name: 'Chapman’s Peak' }],
    scenery: 'canyon', landmarks: ['table-mountain', 'lighthouse'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xd8eaff, fog: 0xd0e4f5, sun: 0xfff4dc, sunIntensity: 3.2, ground: 0x7aa84a, ground2: 0xa89a6b,
      shoulder: 0xbfae80, road: 0x474c58, line: 0x38bdf8, curbA: 0x1f7a3f, curbB: 0xffffff, wall: 0x1f7a3f, water: 0x1f8fd0, ambient: 0xc8dcff }),
  },
  {
    id: 'steppe', name: 'Steppe Wind Speedway', country: 'Mongolia', flag: 'MN', continent: 'asia', city: 'Ulaanbaatar',
    radius: 340, lobes: [[2, 0.12, 0.6], [3, 0.1, 2.6]], hills: { amp: 8, count: 3, phase: 0.4 }, jumps: [0.35, 0.75], halfWidth: 10, surface: 'dirt',
    sectors: [{ at: 0, name: 'Endless Steppe' }, { at: 0.5, name: 'Nomad Camp' }],
    scenery: 'steppe', landmarks: ['yurts', 'stupa-hill'], water: false,
    palette: P({ skyTop: 0x2f7fff, skyHorizon: 0xdcecff, fog: 0xd8e8f8, sun: 0xffffff, sunIntensity: 3.2, ground: 0x9fc85a, ground2: 0xb8c87a,
      shoulder: 0xb8a070, road: 0x8a7050, line: 0xffffff, curbA: 0x1f5fd9, curbB: 0xd21f2b, wall: 0x1f5fd9, water: 0x3f8fd0, ambient: 0xd0e0ff }),
  },
  {
    id: 'riyadh', name: 'Riyadh Future City', country: 'Saudi Arabia', flag: 'SA', continent: 'asia', city: 'Riyadh',
    radius: 300, lobes: [[4, 0.12, 0.8], [2, 0.12, 0.2]], hills: { amp: 4, count: 1, phase: 0 }, jumps: [0.6], halfWidth: 10, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Skyline Boulevard' }, { at: 0.5, name: 'Dune Edge' }],
    scenery: 'city', landmarks: ['arch-tower', 'skyscrapers', 'dunes'], water: false,
    palette: P({ skyTop: 0x3a7fe8, skyHorizon: 0xffe8c8, fog: 0xf0dcc0, sun: 0xfff0d0, sunIntensity: 3.6, ground: 0xe0b878, ground2: 0xd0a060,
      shoulder: 0xe0c090, road: 0x3f4350, line: 0xffffff, curbA: 0x1f6b4a, curbB: 0xffffff, wall: 0x1f6b4a, water: 0x2fa3c8, ambient: 0xffe0c0 }),
  },
  {
    id: 'simien', name: 'Simien Mountain Heights', country: 'Ethiopia', flag: 'ET', continent: 'africa', city: 'Simien',
    radius: 280, lobes: [[3, 0.22, 1.3], [5, 0.05, 2.0]], hills: { amp: 16, count: 2, phase: 0.3 }, jumps: [0.28, 0.62], halfWidth: 8.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Highland Plateau' }, { at: 0.45, name: 'Cliff Edge', halfWidth: 7.5 }],
    scenery: 'highland', landmarks: ['jagged-peaks', 'stone-church'], water: false,
    palette: P({ skyTop: 0x3a8fe8, skyHorizon: 0xe0f0ff, fog: 0xd8e8f5, sun: 0xfff6e0, sunIntensity: 3.2, ground: 0x7aa84a, ground2: 0x8a9a5a,
      shoulder: 0xa8905a, road: 0x7a6040, line: 0x38bdf8, curbA: 0x2b8a3e, curbB: 0xf8fafc, wall: 0xd21f2b, water: 0x3f8fd0, ambient: 0xd0e8ff }),
  },
  {
    id: 'fiesta', name: 'Dia de los Muertos Fiesta', country: 'Mexico', flag: 'MX', continent: 'americas', city: 'Oaxaca',
    radius: 270, lobes: [[3, 0.15, 0.1], [4, 0.1, 1.2]], hills: { amp: 5, count: 2, phase: 0.6 }, jumps: [0.5], halfWidth: 9, surface: 'cobble',
    sectors: [{ at: 0, name: 'Zócalo' }, { at: 0.5, name: 'Marigold Lane' }],
    scenery: 'desert', landmarks: ['papel-picado', 'pyramid-step', 'marigolds'], water: false,
    palette: P({ skyTop: 0x2a1460, skyHorizon: 0xff8a4a, fog: 0xe07a5a, sun: 0xffb46b, sunIntensity: 2.4, ground: 0xc87a3a, ground2: 0xd99a4a,
      shoulder: 0xd99a5a, road: 0x5a4060, line: 0x06b6d4, curbA: 0xff3fa4, curbB: 0x38bdf8, wall: 0x9b2fff, water: 0x3f6fd0, ambient: 0xffb08a }),
  },
  {
    id: 'rio', name: 'Rio Favela & Carnival', country: 'Brazil', flag: 'BR', continent: 'americas', city: 'Rio de Janeiro',
    radius: 285, lobes: [[2, 0.2, 2.0], [5, 0.07, 0.9]], hills: { amp: 13, count: 2, phase: 1.4 }, jumps: [0.33, 0.7], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Copacabana' }, { at: 0.4, name: 'Favela Climb', halfWidth: 7.5 }, { at: 0.75, name: 'Sambadrome' }],
    scenery: 'palms', landmarks: ['sugarloaf', 'favela-houses', 'carnival-floats'], water: true,
    palette: P({ skyTop: 0x1f8fe8, skyHorizon: 0xd0f0ff, fog: 0xc8e8ff, sun: 0xfff4d0, sunIntensity: 3.4, ground: 0x3fb84f, ground2: 0xf0d89a,
      shoulder: 0xf0d89a, road: 0x454a56, line: 0x38bdf8, curbA: 0x1fbf6a, curbB: 0x38bdf8, wall: 0x1f3fd9, water: 0x1fb8e0, ambient: 0xc8f0ff }),
  },
  {
    id: 'shanghai', name: 'Shanghai Lujiazui Nights', country: 'China', flag: 'CN', continent: 'asia', city: 'Shanghai',
    radius: 300, lobes: [[3, 0.2, 0.6], [2, 0.08, 1.8]], hills: { amp: 2, count: 2, phase: 0.2 }, jumps: [], halfWidth: 9.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Lujiazui Ring' }, { at: 0.5, name: 'Century Avenue' }],
    scenery: 'neon', landmarks: ['oriental-pearl', 'shanghai-tower', 'jin-mao', 'swfc'], water: true,
    palette: P({ skyTop: 0x060a1c, skyHorizon: 0x2a2450, fog: 0x1c1a3c, sun: 0xa8b8ff, sunIntensity: 1.2, ground: 0x2a3040, ground2: 0x343a4a,
      shoulder: 0x4a4f5a, road: 0x34384a, line: 0xf8fafc, curbA: 0xde2910, curbB: 0xf8fafc, wall: 0x1e2230, water: 0x14203a, ambient: 0x6a70d0, night: true }),
  },
  {
    id: 'riviera', name: 'Riviera Sunset & Paris', country: 'France', flag: 'FR', continent: 'europe', city: 'Nice / Paris',
    radius: 290, lobes: [[2, 0.18, 0.9], [4, 0.08, 2.3]], hills: { amp: 8, count: 2, phase: 0.5 }, jumps: [], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Promenade' }, { at: 0.5, name: 'Champs Sprint' }],
    scenery: 'mediterranean', landmarks: ['lattice-tower', 'arc', 'yachts'], water: true,
    palette: P({ skyTop: 0x4a3a9f, skyHorizon: 0xffa07a, fog: 0xf0a088, sun: 0xffb08a, sunIntensity: 2.6, ground: 0x7ab85a, ground2: 0xd8c8a0,
      shoulder: 0xe0d0a8, road: 0x4a4658, line: 0xffffff, curbA: 0x2f4bff, curbB: 0xffffff, wall: 0xd21f2b, water: 0x3f6fc8, ambient: 0xffc0a8 }),
  },
  {
    id: 'dubai', name: 'Dubai Supercar Strip', country: 'UAE', flag: 'AE', continent: 'asia', city: 'Dubai',
    radius: 320, lobes: [[2, 0.22, 0.3], [4, 0.06, 1.1]], hills: { amp: 3, count: 1, phase: 0 }, jumps: [0.66], halfWidth: 11, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Marina Mile' }, { at: 0.5, name: 'Desert Highway' }],
    scenery: 'city', landmarks: ['needle-tower', 'sail-hotel', 'skyscrapers'], water: true,
    palette: P({ skyTop: 0x1f5fd9, skyHorizon: 0xffe0b0, fog: 0xf0d8b8, sun: 0xfff0d0, sunIntensity: 3.6, ground: 0xe8c890, ground2: 0xd8b070,
      shoulder: 0xe8d0a0, road: 0x3a3e4a, line: 0x38bdf8, curbA: 0x06b6d4, curbB: 0xffffff, wall: 0x1a1a1a, water: 0x1fb0d0, ambient: 0xffe8c8 }),
  },
  {
    id: 'colosseum', name: 'Colosseum & Amalfi Drop', country: 'Italy', flag: 'IT', continent: 'europe', city: 'Rome / Amalfi',
    radius: 295, lobes: [[3, 0.14, 2.8], [2, 0.12, 0.6]], hills: { amp: 14, count: 1, phase: 0.8 }, jumps: [0.58], halfWidth: 9, surface: 'cobble',
    sectors: [{ at: 0, name: 'Colosseum Ring' }, { at: 0.45, name: 'Amalfi Drop' }],
    scenery: 'mediterranean', landmarks: ['colosseum', 'cypress', 'cliff-village'], water: true,
    palette: P({ skyTop: 0x3a8fe8, skyHorizon: 0xffecd0, fog: 0xf5e4cc, sun: 0xfff0d0, sunIntensity: 3.3, ground: 0x8ab85a, ground2: 0xd8b888,
      shoulder: 0xe0c8a0, road: 0x5a5450, line: 0xffffff, curbA: 0x1f9e4a, curbB: 0xd21f2b, wall: 0x1f9e4a, water: 0x1f9fd9, ambient: 0xffe4c8 }),
  },
  {
    id: 'santorini', name: 'Santorini Cliffside Slide', country: 'Greece', flag: 'GR', continent: 'europe', city: 'Oia',
    radius: 270, lobes: [[3, 0.2, 0.5], [5, 0.06, 1.5]], hills: { amp: 14, count: 2, phase: 0.2 }, jumps: [0.38, 0.8], halfWidth: 8.5, surface: 'cobble',
    sectors: [{ at: 0, name: 'Caldera Edge' }, { at: 0.5, name: 'Blue Dome Alley', halfWidth: 7.5 }],
    scenery: 'mediterranean', landmarks: ['blue-domes', 'white-houses', 'windmills'], water: true,
    palette: P({ skyTop: 0x1f6fe8, skyHorizon: 0xd8f0ff, fog: 0xd0e8ff, sun: 0xffffff, sunIntensity: 3.4, ground: 0xe8e0d0, ground2: 0xb8a890,
      shoulder: 0xf0e8d8, road: 0x8a8478, line: 0x1f5fd9, curbA: 0x1f5fd9, curbB: 0xffffff, wall: 0x1f5fd9, water: 0x0f7fd9, ambient: 0xd8ecff }),
  },
  {
    id: 'costa-brava', name: 'Costa Brava Canyon', country: 'Spain', flag: 'ES', continent: 'europe', city: 'Girona coast',
    radius: 300, lobes: [[2, 0.16, 1.1], [3, 0.14, 2.9]], hills: { amp: 12, count: 2, phase: 1.1 }, jumps: [0.47, 0.9], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Cala Bay' }, { at: 0.5, name: 'Red Canyon' }],
    scenery: 'canyon', landmarks: ['sea-cliffs', 'bull-ring', 'windmills'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xffe8c8, fog: 0xf5dcc0, sun: 0xfff0d0, sunIntensity: 3.4, ground: 0xb8703a, ground2: 0x9a8a5a,
      shoulder: 0xd8a070, road: 0x4a4650, line: 0xf8fafc, curbA: 0xd21f2b, curbB: 0x38bdf8, wall: 0xd21f2b, water: 0x1f9fd0, ambient: 0xffe0c8 }),
  },
  {
    id: 'pharaohs', name: 'Valley of the Pharaohs', country: 'Egypt', flag: 'EG', continent: 'africa', city: 'Giza / Luxor',
    radius: 320, lobes: [[2, 0.2, 2.5], [3, 0.1, 0.9]], hills: { amp: 9, count: 2, phase: 0.4 }, jumps: [0.25, 0.6], halfWidth: 10, surface: 'sand',
    sectors: [{ at: 0, name: 'Giza Plateau' }, { at: 0.5, name: 'Valley of Kings' }],
    scenery: 'desert', landmarks: ['pyramids', 'obelisks', 'nile'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xfff0d0, fog: 0xf8e8c8, sun: 0xfff0c8, sunIntensity: 3.8, ground: 0xe8c078, ground2: 0xd8a85a,
      shoulder: 0xf0d090, road: 0x8a7458, line: 0x1f3a8a, curbA: 0x1f3a8a, curbB: 0x38bdf8, wall: 0xe11d48, water: 0x1fa3c8, ambient: 0xffeccc }),
  },
  {
    id: 'bejaia', name: 'Bejaia Final Test', country: 'Algeria', flag: 'DZ', continent: 'africa', city: 'Bejaia',
    radius: 290, lobes: [[3, 0.2, 0.7], [2, 0.1, 2.0]], hills: { amp: 14, count: 2, phase: 0.6 }, jumps: [], halfWidth: 9, surface: 'wet',
    sectors: [{ at: 0, name: 'Port of Bejaia' }, { at: 0.5, name: 'Gouraya Cliffs' }],
    scenery: 'mediterranean', landmarks: ['lighthouse', 'port-cranes'], water: true,
    palette: P({ skyTop: 0x05070c, skyHorizon: 0x2a3240, fog: 0x1a2028, sun: 0x9fb0d0, sunIntensity: 0.9, ground: 0x2c3628, ground2: 0x3a3e38,
      shoulder: 0x4a4e52, road: 0x2a2e34, line: 0xe8eaee, curbA: 0xb81c26, curbB: 0xd8dadc, wall: 0x3a3e44, water: 0x0e1a24, ambient: 0x4a5878, night: true }),
  },
  {
    id: 'new-york', name: 'New York Grand Prix', country: 'USA', flag: 'US', continent: 'americas', city: 'New York',
    radius: 300, lobes: [[2, 0.2, 0.4], [4, 0.08, 1.4]], hills: { amp: 2, count: 1, phase: 0 }, jumps: [], halfWidth: 10, surface: 'wet',
    sectors: [{ at: 0, name: 'Times Square' }, { at: 0.5, name: 'Seventh Avenue' }],
    scenery: 'neon', landmarks: ['neon-signs', 'skyscrapers'], water: false,
    palette: P({ skyTop: 0x0b0b2a, skyHorizon: 0x3a2a6a, fog: 0x2a2050, sun: 0xb4c4ff, sunIntensity: 1.2, ground: 0x2a2e3a, ground2: 0x3a3e4a,
      shoulder: 0x4a4e5a, road: 0x2e323c, line: 0xffffff, curbA: 0xd21f2b, curbB: 0xffffff, wall: 0x1a2a6b, water: 0x1a2a6b, ambient: 0x6a6aff }),
  },
  {
    id: 'monaco', name: 'Monte Carlo Harbour', country: 'Monaco', flag: 'MC', continent: 'europe', city: 'Monte Carlo',
    radius: 260, lobes: [[3, 0.18, 0.4], [5, 0.06, 1.1]], hills: { amp: 10, count: 2, phase: 0.3 }, jumps: [], halfWidth: 8.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Casino Square' }, { at: 0.5, name: 'Port Hercule' }],
    scenery: 'mediterranean', landmarks: ['yachts', 'casino'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xcfe9ff, fog: 0xd6ecff, sun: 0xfff1d6, sunIntensity: 3.2, ground: 0x7f9f5a, ground2: 0xd9c79a,
      shoulder: 0xe6d3a3, road: 0x45495a, line: 0xffffff, curbA: 0xd21f2b, curbB: 0xffffff, wall: 0xe8e2d6, water: 0x1f8ad9, ambient: 0xbfdcff }),
  },
  {
    id: 'bergen', name: 'Bergen Fjord Run', country: 'Norway', flag: 'NO', continent: 'europe', city: 'Bergen',
    radius: 280, lobes: [[2, 0.16, 1.2], [3, 0.1, 0.4]], hills: { amp: 12, count: 2, phase: 0.9 }, jumps: [], halfWidth: 9, surface: 'wet',
    sectors: [{ at: 0, name: 'Bryggen Wharf' }, { at: 0.5, name: 'Fløyen Slopes' }],
    scenery: 'pines', landmarks: ['wharf-houses', 'mountains'], water: true,
    palette: P({ skyTop: 0x4a6a90, skyHorizon: 0xd8e0e8, fog: 0xc8d2dc, sun: 0xfff0dc, sunIntensity: 2.4, ground: 0x4f6f3f, ground2: 0x6a7a5a,
      shoulder: 0x8a8e88, road: 0x3e424c, line: 0xffffff, curbA: 0xba0c2f, curbB: 0xffffff, wall: 0xc8ccd0, water: 0x2a5070, ambient: 0xc8d4e4 }),
  },
  {
    id: 'istanbul', name: 'Istanbul Bosphorus Sprint', country: 'Turkey', flag: 'TR', continent: 'asia', city: 'Istanbul',
    radius: 280, lobes: [[3, 0.16, 1.9], [2, 0.12, 0.3]], hills: { amp: 9, count: 2, phase: 0.2 }, jumps: [], halfWidth: 8.5, surface: 'cobble',
    sectors: [{ at: 0, name: 'Sultanahmet' }, { at: 0.5, name: 'Golden Horn' }],
    scenery: 'mediterranean', landmarks: ['domes', 'minarets'], water: true,
    palette: P({ skyTop: 0x34307e, skyHorizon: 0xff9a52, fog: 0xf2a070, sun: 0xffa458, sunIntensity: 2.8, ground: 0x7f8f5a, ground2: 0xc8b48a,
      shoulder: 0xd6c4a0, road: 0x484c58, line: 0xffffff, curbA: 0xe30a17, curbB: 0xffffff, wall: 0xe6dccc, water: 0x2a6a9a, ambient: 0xffc4a8 }),
  },
  {
    id: 'mumbai', name: "Mumbai Queen's Necklace", country: 'India', flag: 'IN', continent: 'asia', city: 'Mumbai',
    radius: 300, lobes: [[2, 0.2, 0.9], [4, 0.06, 2.2]], hills: { amp: 3, count: 1, phase: 0 }, jumps: [], halfWidth: 10, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Marine Drive' }, { at: 0.5, name: 'Churchgate' }],
    scenery: 'palms', landmarks: ['sea-wall', 'skyscrapers'], water: true,
    palette: P({ skyTop: 0x4a7ad0, skyHorizon: 0xffd29a, fog: 0xf6d6aa, sun: 0xffc274, sunIntensity: 3.1, ground: 0x7f9a50, ground2: 0xc8b48a,
      shoulder: 0xd6c4a0, road: 0x484c58, line: 0xffffff, curbA: 0xff9933, curbB: 0xffffff, wall: 0xe6dccc, water: 0x3a7a9a, ambient: 0xffe2c4 }),
  },
  {
    id: 'seoul', name: 'Seoul Night Drift', country: 'South Korea', flag: 'KR', continent: 'asia', city: 'Seoul',
    radius: 285, lobes: [[3, 0.18, 0.6], [4, 0.08, 1.8]], hills: { amp: 6, count: 2, phase: 0.4 }, jumps: [], halfWidth: 9.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Gwanghwamun' }, { at: 0.5, name: 'Jongno' }],
    scenery: 'neon', landmarks: ['palace-gate', 'neon-signs'], water: false,
    palette: P({ skyTop: 0x161c4c, skyHorizon: 0x8a6aa2, fog: 0x3e4262, sun: 0xffb284, sunIntensity: 1.2, ground: 0x3a4a3a, ground2: 0x4a4e5a,
      shoulder: 0x5a5e6a, road: 0x34384a, line: 0xffffff, curbA: 0xcd2e3a, curbB: 0xffffff, wall: 0x0047a0, water: 0x1a2a6b, ambient: 0x9ca2d4 }),
  },
  {
    id: 'singapore', name: 'Singapore Marina Night', country: 'Singapore', flag: 'SG', continent: 'asia', city: 'Singapore',
    radius: 290, lobes: [[2, 0.18, 1.6], [3, 0.1, 0.5]], hills: { amp: 2, count: 1, phase: 0 }, jumps: [], halfWidth: 10, surface: 'wet',
    sectors: [{ at: 0, name: 'Marina Bay' }, { at: 0.5, name: 'Esplanade' }],
    scenery: 'neon', landmarks: ['skyscrapers', 'ferris-wheel'], water: true,
    palette: P({ skyTop: 0x070b26, skyHorizon: 0x2a1f5e, fog: 0x1c1744, sun: 0x9fb4ff, sunIntensity: 1.6, ground: 0x2a3a2a, ground2: 0x3a3e4a,
      shoulder: 0x4a4e5a, road: 0x2e323c, line: 0xffffff, curbA: 0xef3340, curbB: 0xffffff, wall: 0x2a2a6b, water: 0x1a2a6b, ambient: 0x7a74e0 }),
  },
  {
    id: 'buenos-aires', name: 'Buenos Aires Obelisk', country: 'Argentina', flag: 'AR', continent: 'americas', city: 'Buenos Aires',
    radius: 300, lobes: [[2, 0.14, 0.2], [4, 0.1, 1.0]], hills: { amp: 2, count: 1, phase: 0 }, jumps: [], halfWidth: 10.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Avenida 9 de Julio' }, { at: 0.5, name: 'Plaza de Mayo' }],
    scenery: 'city', landmarks: ['obelisk', 'skyscrapers'], water: false,
    palette: P({ skyTop: 0x2a6ae0, skyHorizon: 0xd2e6ff, fog: 0xdde9f5, sun: 0xfff0d2, sunIntensity: 3.4, ground: 0x6f9a50, ground2: 0xb8b0a0,
      shoulder: 0xc8c0b0, road: 0x484c58, line: 0xffffff, curbA: 0x74acdf, curbB: 0xffffff, wall: 0xe6e0d4, water: 0x3a7fa0, ambient: 0xe8f0ff }),
  },
  {
    id: 'queenstown', name: 'Queenstown Lakeside', country: 'New Zealand', flag: 'NZ', continent: 'oceania', city: 'Queenstown',
    radius: 290, lobes: [[3, 0.2, 1.1], [2, 0.1, 0.2]], hills: { amp: 12, count: 2, phase: 0.5 }, jumps: [0.4], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Lake Wakatipu' }, { at: 0.5, name: 'Remarkables View' }],
    scenery: 'pines', landmarks: ['mountains', 'lake'], water: true,
    palette: P({ skyTop: 0x4a90e0, skyHorizon: 0xe2f2ea, fog: 0xd6e8de, sun: 0xfff0c8, sunIntensity: 2.7, ground: 0x5a7a3f, ground2: 0x8a8a6a,
      shoulder: 0x9a9a8a, road: 0x40444e, line: 0xffffff, curbA: 0x012169, curbB: 0xffffff, wall: 0xd8d8d0, water: 0x2a7a9a, ambient: 0xe0f2e2 }),
  },
];

export const trackById = (id: string): TrackDef => TRACKS.find((t) => t.id === id)!;

// Time of day, sky and weather come from the atmosphere matrix (Master Spec §4).
for (const t of TRACKS) applyAtmosphere(t.id, t.palette);
export { skyFor, type SkyKey } from './atmosphere';
