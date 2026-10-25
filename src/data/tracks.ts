// The 22 home circuits (GDD section 2). Layouts are generated from a few shape numbers so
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
}

export interface TrackDef {
  id: string;
  name: string;
  country: string;
  flag: string;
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

const P = (p: Palette) => p;

export const TRACKS: TrackDef[] = [
  {
    id: 'algiers', name: 'Algiers Capital Clash', country: 'Algeria', flag: '🇩🇿', city: 'Algiers',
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
    id: 'tokyo', name: 'Neon Tokyo Drift', country: 'Japan', flag: '🇯🇵', city: 'Tokyo',
    radius: 270, lobes: [[3, 0.2, 0.2], [4, 0.08, 2.0]], hills: { amp: 4, count: 2, phase: 0 }, jumps: [], halfWidth: 9.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Shibuya Lights' }, { at: 0.5, name: 'Bay Bridge' }],
    scenery: 'neon', landmarks: ['tokyo-tower', 'neon-signs', 'torii'], water: true,
    palette: P({ skyTop: 0x0b0b2a, skyHorizon: 0x4a2a8a, fog: 0x2a1a5a, sun: 0xb4c4ff, sunIntensity: 1.2, ground: 0x2a3050, ground2: 0x3a3a60,
      shoulder: 0x4a4f6a, road: 0x3a3f58, line: 0xff3fa4, curbA: 0xff3fa4, curbB: 0x2fe0ff, wall: 0xff3fa4, water: 0x1a2a6b, ambient: 0x6a5aff, night: true }),
  },
  {
    id: 'rocky', name: 'Rocky Mountain Freeze', country: 'Canada', flag: '🇨🇦', city: 'Rockies',
    radius: 290, lobes: [[2, 0.22, 1.0], [3, 0.1, 0.3]], hills: { amp: 14, count: 2, phase: 0.6 }, jumps: [0.3, 0.72], halfWidth: 9, surface: 'snow',
    sectors: [{ at: 0, name: 'Lake Louise' }, { at: 0.45, name: 'Glacier Pass' }],
    scenery: 'snowy', landmarks: ['mountains', 'log-cabins'], water: true,
    palette: P({ skyTop: 0x5a9fe8, skyHorizon: 0xe6f2ff, fog: 0xeaf4ff, sun: 0xffffff, sunIntensity: 3, ground: 0xf2f7ff, ground2: 0xcfe0f0,
      shoulder: 0xe0ebf5, road: 0x5a6273, line: 0xd21f2b, curbA: 0xd21f2b, curbB: 0xffffff, wall: 0xd21f2b, water: 0x5fb4d9, ambient: 0xd0e4ff, snow: true }),
  },
  {
    id: 'london', name: 'London Rain & Castle', country: 'UK', flag: '🇬🇧', city: 'London',
    radius: 275, lobes: [[2, 0.15, 2.2], [4, 0.1, 0.5]], hills: { amp: 5, count: 1, phase: 0 }, jumps: [0.55], halfWidth: 9, surface: 'wet',
    sectors: [{ at: 0, name: 'Thames Embankment' }, { at: 0.5, name: 'Castle Hill' }],
    scenery: 'city', landmarks: ['clock-tower', 'castle', 'red-buses'], water: true,
    palette: P({ skyTop: 0x5f6b80, skyHorizon: 0xaab4c4, fog: 0x9aa4b4, sun: 0xdfe6f0, sunIntensity: 1.6, ground: 0x4f8a4a, ground2: 0x6b7a5a,
      shoulder: 0x7a8070, road: 0x3a3f4a, line: 0xffffff, curbA: 0xd21f2b, curbB: 0x1f3a8a, wall: 0x1f3a8a, water: 0x4a5f6b, ambient: 0x9aa8bf, rain: true }),
  },
  {
    id: 'marrakech', name: 'Marrakech Medina Pass', country: 'Morocco', flag: '🇲🇦', city: 'Marrakech',
    radius: 285, lobes: [[3, 0.16, 0.9], [5, 0.06, 0.1]], hills: { amp: 6, count: 2, phase: 1.5 }, jumps: [0.4], halfWidth: 8.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Medina Gates' }, { at: 0.4, name: 'Souk Alleys', halfWidth: 7 }, { at: 0.7, name: 'Atlas Foothills' }],
    scenery: 'desert', landmarks: ['medina-gate', 'clay-walls', 'palm-oasis'], water: false,
    palette: P({ skyTop: 0x3a8de8, skyHorizon: 0xffe0b8, fog: 0xf5d9b5, sun: 0xffe4b8, sunIntensity: 3.4, ground: 0xd98a4a, ground2: 0xe8a76b,
      shoulder: 0xe0a46b, road: 0x6b4a3a, line: 0xfff1d6, curbA: 0xc8442b, curbB: 0xfff1d6, wall: 0xc8442b, water: 0x2fa3c8, ambient: 0xffd9a8 }),
  },
  {
    id: 'autobahn', name: 'Autobahn Speed Circuit', country: 'Germany', flag: '🇩🇪', city: 'Bavaria',
    radius: 330, lobes: [[2, 0.25, 0.0], [3, 0.05, 1.0]], hills: { amp: 6, count: 2, phase: 0.2 }, jumps: [], halfWidth: 10.5, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Bahn Straight' }, { at: 0.5, name: 'Black Forest' }],
    scenery: 'pines', landmarks: ['castle', 'windmills', 'gantry-signs'], water: false,
    palette: P({ skyTop: 0x3f8de8, skyHorizon: 0xd6ecff, fog: 0xd0e6f5, sun: 0xfff6e0, sunIntensity: 3, ground: 0x4f9f3f, ground2: 0x3a7a35,
      shoulder: 0x9fae7a, road: 0x40444f, line: 0xffffff, curbA: 0x1a1a1a, curbB: 0xffd23f, wall: 0xd21f2b, water: 0x3f8db4, ambient: 0xc0dcff }),
  },
  {
    id: 'jungle', name: 'Jungle Canopy Drift', country: 'Costa Rica', flag: '🇨🇷', city: 'Arenal',
    radius: 265, lobes: [[3, 0.18, 0.3], [4, 0.1, 1.7]], hills: { amp: 10, count: 2, phase: 0.9 }, jumps: [0.25, 0.65], halfWidth: 8.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Volcano Base' }, { at: 0.5, name: 'Canopy Bridge' }],
    scenery: 'jungle', landmarks: ['volcano', 'waterfall', 'rope-bridge'], water: true,
    palette: P({ skyTop: 0x2f8fd9, skyHorizon: 0xcff5e0, fog: 0xbfe8d0, sun: 0xfff6d0, sunIntensity: 3, ground: 0x2fa83f, ground2: 0x1f7a2f,
      shoulder: 0x8a6a3a, road: 0x7a5a3a, line: 0xfff1d6, curbA: 0xffd23f, curbB: 0x1f7a2f, wall: 0x8a5a2b, water: 0x2fb4a8, ambient: 0xbfffd0 }),
  },
  {
    id: 'outback', name: 'Outback Reef Circuit', country: 'Australia', flag: '🇦🇺', city: 'Northern Territory',
    radius: 310, lobes: [[2, 0.2, 1.4], [5, 0.06, 0.2]], hills: { amp: 7, count: 3, phase: 0.1 }, jumps: [0.2, 0.5, 0.8], halfWidth: 9.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Red Centre' }, { at: 0.55, name: 'Reef Coast' }],
    scenery: 'savanna', landmarks: ['red-rock', 'reef-coast'], hazards: ['tumbleweed'], water: true,
    palette: P({ skyTop: 0x2f8fe8, skyHorizon: 0xffe8c8, fog: 0xf5dcc0, sun: 0xffe8c0, sunIntensity: 3.5, ground: 0xc8603a, ground2: 0xd9844a,
      shoulder: 0xd97a4a, road: 0x8a4a2a, line: 0xfff1d6, curbA: 0x1fa3d9, curbB: 0xffffff, wall: 0xffb01f, water: 0x1fc8d9, ambient: 0xffd9b8 }),
  },
  {
    id: 'cape', name: 'Cape Coastal Canyon', country: 'South Africa', flag: '🇿🇦', city: 'Cape Town',
    radius: 300, lobes: [[3, 0.2, 2.4], [2, 0.08, 0.5]], hills: { amp: 12, count: 2, phase: 1.0 }, jumps: [0.45], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Table Mountain' }, { at: 0.5, name: 'Chapman’s Peak' }],
    scenery: 'canyon', landmarks: ['table-mountain', 'lighthouse'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xd8eaff, fog: 0xd0e4f5, sun: 0xfff4dc, sunIntensity: 3.2, ground: 0x7aa84a, ground2: 0xa89a6b,
      shoulder: 0xbfae80, road: 0x474c58, line: 0xffd23f, curbA: 0x1f7a3f, curbB: 0xffd23f, wall: 0x1f7a3f, water: 0x1f8fd0, ambient: 0xc8dcff }),
  },
  {
    id: 'steppe', name: 'Steppe Wind Speedway', country: 'Mongolia', flag: '🇲🇳', city: 'Ulaanbaatar',
    radius: 340, lobes: [[2, 0.12, 0.6], [3, 0.1, 2.6]], hills: { amp: 8, count: 3, phase: 0.4 }, jumps: [0.35, 0.75], halfWidth: 10, surface: 'dirt',
    sectors: [{ at: 0, name: 'Endless Steppe' }, { at: 0.5, name: 'Nomad Camp' }],
    scenery: 'steppe', landmarks: ['yurts', 'stupa-hill'], water: false,
    palette: P({ skyTop: 0x2f7fff, skyHorizon: 0xdcecff, fog: 0xd8e8f8, sun: 0xffffff, sunIntensity: 3.2, ground: 0x9fc85a, ground2: 0xb8c87a,
      shoulder: 0xb8a070, road: 0x8a7050, line: 0xffffff, curbA: 0x1f5fd9, curbB: 0xd21f2b, wall: 0x1f5fd9, water: 0x3f8fd0, ambient: 0xd0e0ff }),
  },
  {
    id: 'riyadh', name: 'Riyadh Future City', country: 'Saudi Arabia', flag: '🇸🇦', city: 'Riyadh',
    radius: 300, lobes: [[4, 0.12, 0.8], [2, 0.12, 0.2]], hills: { amp: 4, count: 1, phase: 0 }, jumps: [0.6], halfWidth: 10, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Skyline Boulevard' }, { at: 0.5, name: 'Dune Edge' }],
    scenery: 'city', landmarks: ['arch-tower', 'skyscrapers', 'dunes'], water: false,
    palette: P({ skyTop: 0x3a7fe8, skyHorizon: 0xffe8c8, fog: 0xf0dcc0, sun: 0xfff0d0, sunIntensity: 3.6, ground: 0xe0b878, ground2: 0xd0a060,
      shoulder: 0xe0c090, road: 0x3f4350, line: 0xffffff, curbA: 0x1f6b4a, curbB: 0xffffff, wall: 0x1f6b4a, water: 0x2fa3c8, ambient: 0xffe0c0 }),
  },
  {
    id: 'simien', name: 'Simien Mountain Heights', country: 'Ethiopia', flag: '🇪🇹', city: 'Simien',
    radius: 280, lobes: [[3, 0.22, 1.3], [5, 0.05, 2.0]], hills: { amp: 16, count: 2, phase: 0.3 }, jumps: [0.28, 0.62], halfWidth: 8.5, surface: 'dirt',
    sectors: [{ at: 0, name: 'Highland Plateau' }, { at: 0.45, name: 'Cliff Edge', halfWidth: 7.5 }],
    scenery: 'highland', landmarks: ['jagged-peaks', 'stone-church'], water: false,
    palette: P({ skyTop: 0x3a8fe8, skyHorizon: 0xe0f0ff, fog: 0xd8e8f5, sun: 0xfff6e0, sunIntensity: 3.2, ground: 0x7aa84a, ground2: 0x8a9a5a,
      shoulder: 0xa8905a, road: 0x7a6040, line: 0xffd23f, curbA: 0x2b8a3e, curbB: 0xffd23f, wall: 0xd21f2b, water: 0x3f8fd0, ambient: 0xd0e8ff }),
  },
  {
    id: 'fiesta', name: 'Dia de los Muertos Fiesta', country: 'Mexico', flag: '🇲🇽', city: 'Oaxaca',
    radius: 270, lobes: [[3, 0.15, 0.1], [4, 0.1, 1.2]], hills: { amp: 5, count: 2, phase: 0.6 }, jumps: [0.5], halfWidth: 9, surface: 'cobble',
    sectors: [{ at: 0, name: 'Zócalo' }, { at: 0.5, name: 'Marigold Lane' }],
    scenery: 'desert', landmarks: ['papel-picado', 'pyramid-step', 'marigolds'], water: false,
    palette: P({ skyTop: 0x2a1460, skyHorizon: 0xff8a4a, fog: 0xe07a5a, sun: 0xffb46b, sunIntensity: 2.4, ground: 0xc87a3a, ground2: 0xd99a4a,
      shoulder: 0xd99a5a, road: 0x5a4060, line: 0xffb01f, curbA: 0xff3fa4, curbB: 0xffb01f, wall: 0x9b2fff, water: 0x3f6fd0, ambient: 0xffb08a }),
  },
  {
    id: 'rio', name: 'Rio Favela & Carnival', country: 'Brazil', flag: '🇧🇷', city: 'Rio de Janeiro',
    radius: 285, lobes: [[2, 0.2, 2.0], [5, 0.07, 0.9]], hills: { amp: 13, count: 2, phase: 1.4 }, jumps: [0.33, 0.7], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Copacabana' }, { at: 0.4, name: 'Favela Climb', halfWidth: 7.5 }, { at: 0.75, name: 'Sambadrome' }],
    scenery: 'palms', landmarks: ['sugarloaf', 'favela-houses', 'carnival-floats'], water: true,
    palette: P({ skyTop: 0x1f8fe8, skyHorizon: 0xd0f0ff, fog: 0xc8e8ff, sun: 0xfff4d0, sunIntensity: 3.4, ground: 0x3fb84f, ground2: 0xf0d89a,
      shoulder: 0xf0d89a, road: 0x454a56, line: 0xffd23f, curbA: 0x1fbf6a, curbB: 0xffd23f, wall: 0x1f3fd9, water: 0x1fb8e0, ambient: 0xc8f0ff }),
  },
  {
    id: 'great-wall', name: 'Great Wall Ridge Run', country: 'China', flag: '🇨🇳', city: 'Badaling',
    radius: 300, lobes: [[3, 0.2, 0.6], [2, 0.08, 1.8]], hills: { amp: 15, count: 3, phase: 0.2 }, jumps: [0.42], halfWidth: 8.5, surface: 'cobble',
    sectors: [{ at: 0, name: 'Watchtower Gate' }, { at: 0.5, name: 'Ridge Run', halfWidth: 7.5 }],
    scenery: 'pines', landmarks: ['great-wall', 'pagoda'], water: false,
    palette: P({ skyTop: 0x4a8fe0, skyHorizon: 0xe8f0e8, fog: 0xdfe8dc, sun: 0xfff0d8, sunIntensity: 3, ground: 0x6aa84a, ground2: 0x5a8a3f,
      shoulder: 0xa89a7a, road: 0x7a7468, line: 0xffd23f, curbA: 0xd21f2b, curbB: 0xffd23f, wall: 0xd21f2b, water: 0x3f8fc8, ambient: 0xd0e0d0 }),
  },
  {
    id: 'riviera', name: 'Riviera Sunset & Paris', country: 'France', flag: '🇫🇷', city: 'Nice / Paris',
    radius: 290, lobes: [[2, 0.18, 0.9], [4, 0.08, 2.3]], hills: { amp: 8, count: 2, phase: 0.5 }, jumps: [], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Promenade' }, { at: 0.5, name: 'Champs Sprint' }],
    scenery: 'mediterranean', landmarks: ['lattice-tower', 'arc', 'yachts'], water: true,
    palette: P({ skyTop: 0x4a3a9f, skyHorizon: 0xffa07a, fog: 0xf0a088, sun: 0xffb08a, sunIntensity: 2.6, ground: 0x7ab85a, ground2: 0xd8c8a0,
      shoulder: 0xe0d0a8, road: 0x4a4658, line: 0xffffff, curbA: 0x2f4bff, curbB: 0xffffff, wall: 0xd21f2b, water: 0x3f6fc8, ambient: 0xffc0a8 }),
  },
  {
    id: 'dubai', name: 'Dubai Supercar Strip', country: 'UAE', flag: '🇦🇪', city: 'Dubai',
    radius: 320, lobes: [[2, 0.22, 0.3], [4, 0.06, 1.1]], hills: { amp: 3, count: 1, phase: 0 }, jumps: [0.66], halfWidth: 11, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Marina Mile' }, { at: 0.5, name: 'Desert Highway' }],
    scenery: 'city', landmarks: ['needle-tower', 'sail-hotel', 'skyscrapers'], water: true,
    palette: P({ skyTop: 0x1f5fd9, skyHorizon: 0xffe0b0, fog: 0xf0d8b8, sun: 0xfff0d0, sunIntensity: 3.6, ground: 0xe8c890, ground2: 0xd8b070,
      shoulder: 0xe8d0a0, road: 0x3a3e4a, line: 0xd4a017, curbA: 0xd4a017, curbB: 0xffffff, wall: 0x1a1a1a, water: 0x1fb0d0, ambient: 0xffe8c8 }),
  },
  {
    id: 'grand-canyon', name: 'Grand Canyon & Neon', country: 'USA', flag: '🇺🇸', city: 'Arizona / Las Vegas',
    radius: 320, lobes: [[3, 0.18, 1.6], [2, 0.1, 0.4]], hills: { amp: 13, count: 2, phase: 0.7 }, jumps: [0.3, 0.68], halfWidth: 10, surface: 'dirt',
    sectors: [{ at: 0, name: 'Canyon Rim' }, { at: 0.55, name: 'Neon Strip', surface: 'asphalt' }],
    scenery: 'canyon', landmarks: ['mesas', 'neon-signs'], water: false,
    palette: P({ skyTop: 0x1f3f9f, skyHorizon: 0xff9a5a, fog: 0xe8906a, sun: 0xffb070, sunIntensity: 2.8, ground: 0xc8603a, ground2: 0xb84a2a,
      shoulder: 0xd9804a, road: 0x6a4a3a, line: 0x00ffd0, curbA: 0x00ffd0, curbB: 0x1a1426, wall: 0xd21f2b, water: 0x3f6fd0, ambient: 0xffa080 }),
  },
  {
    id: 'colosseum', name: 'Colosseum & Amalfi Drop', country: 'Italy', flag: '🇮🇹', city: 'Rome / Amalfi',
    radius: 295, lobes: [[3, 0.14, 2.8], [2, 0.12, 0.6]], hills: { amp: 14, count: 1, phase: 0.8 }, jumps: [0.58], halfWidth: 9, surface: 'cobble',
    sectors: [{ at: 0, name: 'Colosseum Ring' }, { at: 0.45, name: 'Amalfi Drop' }],
    scenery: 'mediterranean', landmarks: ['colosseum', 'cypress', 'cliff-village'], water: true,
    palette: P({ skyTop: 0x3a8fe8, skyHorizon: 0xffecd0, fog: 0xf5e4cc, sun: 0xfff0d0, sunIntensity: 3.3, ground: 0x8ab85a, ground2: 0xd8b888,
      shoulder: 0xe0c8a0, road: 0x5a5450, line: 0xffffff, curbA: 0x1f9e4a, curbB: 0xd21f2b, wall: 0x1f9e4a, water: 0x1f9fd9, ambient: 0xffe4c8 }),
  },
  {
    id: 'santorini', name: 'Santorini Cliffside Slide', country: 'Greece', flag: '🇬🇷', city: 'Oia',
    radius: 270, lobes: [[3, 0.2, 0.5], [5, 0.06, 1.5]], hills: { amp: 14, count: 2, phase: 0.2 }, jumps: [0.38, 0.8], halfWidth: 8.5, surface: 'cobble',
    sectors: [{ at: 0, name: 'Caldera Edge' }, { at: 0.5, name: 'Blue Dome Alley', halfWidth: 7.5 }],
    scenery: 'mediterranean', landmarks: ['blue-domes', 'white-houses', 'windmills'], water: true,
    palette: P({ skyTop: 0x1f6fe8, skyHorizon: 0xd8f0ff, fog: 0xd0e8ff, sun: 0xffffff, sunIntensity: 3.4, ground: 0xe8e0d0, ground2: 0xb8a890,
      shoulder: 0xf0e8d8, road: 0x8a8478, line: 0x1f5fd9, curbA: 0x1f5fd9, curbB: 0xffffff, wall: 0x1f5fd9, water: 0x0f7fd9, ambient: 0xd8ecff }),
  },
  {
    id: 'costa-brava', name: 'Costa Brava Canyon', country: 'Spain', flag: '🇪🇸', city: 'Girona coast',
    radius: 300, lobes: [[2, 0.16, 1.1], [3, 0.14, 2.9]], hills: { amp: 12, count: 2, phase: 1.1 }, jumps: [0.47, 0.9], halfWidth: 9, surface: 'asphalt',
    sectors: [{ at: 0, name: 'Cala Bay' }, { at: 0.5, name: 'Red Canyon' }],
    scenery: 'canyon', landmarks: ['sea-cliffs', 'bull-ring', 'windmills'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xffe8c8, fog: 0xf5dcc0, sun: 0xfff0d0, sunIntensity: 3.4, ground: 0xb8703a, ground2: 0x9a8a5a,
      shoulder: 0xd8a070, road: 0x4a4650, line: 0xffd23f, curbA: 0xd21f2b, curbB: 0xffd23f, wall: 0xd21f2b, water: 0x1f9fd0, ambient: 0xffe0c8 }),
  },
  {
    id: 'pharaohs', name: 'Valley of the Pharaohs', country: 'Egypt', flag: '🇪🇬', city: 'Giza / Luxor',
    radius: 320, lobes: [[2, 0.2, 2.5], [3, 0.1, 0.9]], hills: { amp: 9, count: 2, phase: 0.4 }, jumps: [0.25, 0.6], halfWidth: 10, surface: 'sand',
    sectors: [{ at: 0, name: 'Giza Plateau' }, { at: 0.5, name: 'Valley of Kings' }],
    scenery: 'desert', landmarks: ['pyramids', 'obelisks', 'nile'], water: true,
    palette: P({ skyTop: 0x2f7fe8, skyHorizon: 0xfff0d0, fog: 0xf8e8c8, sun: 0xfff0c8, sunIntensity: 3.8, ground: 0xe8c078, ground2: 0xd8a85a,
      shoulder: 0xf0d090, road: 0x8a7458, line: 0x1f3a8a, curbA: 0x1f3a8a, curbB: 0xffd23f, wall: 0xffb01f, water: 0x1fa3c8, ambient: 0xffeccc }),
  },
];

export const trackById = (id: string): TrackDef => TRACKS.find((t) => t.id === id)!;

export type SkyKey = 'clear' | 'cloudy' | 'sunset' | 'overcast' | 'night';
const SKY: Record<string, SkyKey> = {
  algiers: 'clear', tokyo: 'night', rocky: 'cloudy', london: 'overcast', marrakech: 'clear', autobahn: 'cloudy', jungle: 'cloudy',
  outback: 'clear', cape: 'cloudy', steppe: 'clear', riyadh: 'clear', simien: 'cloudy', fiesta: 'sunset', rio: 'clear',
  'great-wall': 'cloudy', riviera: 'sunset', dubai: 'clear', 'grand-canyon': 'sunset', colosseum: 'clear', santorini: 'clear',
  'costa-brava': 'clear', pharaohs: 'clear',
};
export const skyFor = (id: string): SkyKey => SKY[id] ?? 'clear';
