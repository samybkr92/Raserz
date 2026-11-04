// Per-track atmosphere (Master Spec §4): time of day, sky, fog, light colour, wet roads, weather
// and night lighting. Look: "High-Gloss Premium Toon" — dramatic, glossy, cinematic lighting on
// bright cartoon worlds.
import type { Palette } from './tracks';
import { REAL_TRACKS } from './realTracks';

export type TimeOfDay = 'night' | 'sunset' | 'golden' | 'sunrise' | 'midday' | 'afternoon' | 'dusk' | 'morning' | 'snowday';
export type SkyKey = 'clear' | 'cloudy' | 'sunset' | 'overcast' | 'night' | 'fire' | 'golden' | 'sunrise' | 'dusk' | 'citynight' | 'streetnight';
export type Weather = 'rain' | 'snow' | 'sand' | 'dust' | 'confetti' | 'petals' | 'marigold' | 'mist' | 'spray';
/** Light sources dressed along the circuit (night/dusk/sunset tracks). */
export type LightStyle = 'lamps' | 'lanterns' | 'neon' | 'tunnel' | 'torches' | 'garlands' | 'diner' | 'searchlight';

export interface Grade { sat: number; contrast: number; warmth: number; vignette: number; bloom: number }

export interface Atmosphere {
  time: TimeOfDay;
  /** Spec text, shown in menus. */
  vibe: string;
  road: string;
  /** HDRI for reflections — and the visible sky, except at night (procedural starry sky). */
  sky: SkyKey;
  /** 0 dry … 1 soaked: road gloss/clearcoat and light-streak reflections. */
  wet: number;
  weather: Weather[];
  lights: LightStyle[];
  /** Accent colours for lamps, lanterns and neon. */
  neon: number[];
  /** Fog end distance (m) — lower is moodier. */
  fogFar: number;
  heatHaze?: boolean;
  flare?: boolean;
  godRays?: boolean;
  grade: Grade;
  /** Keep the painted gradient sky as the backdrop (night/dusk drama); the HDRI only lights and reflects. */
  procSky?: boolean;
  /** Sun azimuth (radians) for painted skies. */
  sunAz?: number;
  /** Thunderstorm: lightning lights the clouds and the scene, thunder follows; low cloud keeps the fog close and
   *  the ambient light dim. */
  storm?: boolean;
  /** Fog colour override (else the time of day's). */
  fog?: number;
  /** Optional sky tint overrides for the procedural sky (night horizon glow etc.). */
  skyTop?: number;
  skyHorizon?: number;
  /** Painted sky (real-city vistas): the band between horizon and zenith; also lights and reflects the scene. */
  skyMid?: number;
}

interface TimeLight {
  label: string;
  skyTop: number; skyHorizon: number; fog: number; sun: number; sunIntensity: number; ambient: number;
  hemi: number; exposure: number; night?: boolean;
  /** Sun (or moon) elevation in degrees, for painted skies. */
  sunElev: number;
}

export const TIME: Record<TimeOfDay, TimeLight> = {
  night: { label: 'Night', skyTop: 0x070b26, skyHorizon: 0x2a1f5e, fog: 0x1c1744, sun: 0x9fb4ff, sunIntensity: 1.6, ambient: 0x7a74e0, hemi: 2.3, exposure: 1.4, night: true, sunElev: 38 },
  sunset: { label: 'Sunset', skyTop: 0x22305e, skyHorizon: 0xffa652, fog: 0xf0a868, sun: 0xffa458, sunIntensity: 2.8, ambient: 0xffcc9c, hemi: 0.9, exposure: 0.92, sunElev: 6 },
  golden: { label: 'Golden Hour', skyTop: 0x4a7ad0, skyHorizon: 0xffd29a, fog: 0xf6d6aa, sun: 0xffc274, sunIntensity: 3.1, ambient: 0xffe2c4, hemi: 1.0, exposure: 1.0, sunElev: 14 },
  sunrise: { label: 'Sunrise', skyTop: 0x6688d6, skyHorizon: 0xffcab2, fog: 0xe9ded8, sun: 0xffd2a4, sunIntensity: 2.5, ambient: 0xdce2ff, hemi: 1.15, exposure: 1.05, sunElev: 9 },
  midday: { label: 'Midday', skyTop: 0x2878f2, skyHorizon: 0xc8e8ff, fog: 0xdaedff, sun: 0xfff4e2, sunIntensity: 3.8, ambient: 0xe2f0ff, hemi: 1.1, exposure: 1.0, sunElev: 70 },
  afternoon: { label: 'Afternoon', skyTop: 0x2a6ae0, skyHorizon: 0xd2e6ff, fog: 0xdde9f5, sun: 0xfff0d2, sunIntensity: 3.4, ambient: 0xe8f0ff, hemi: 1.1, exposure: 1.0, sunElev: 40 },
  dusk: { label: 'Dusk', skyTop: 0x161c4c, skyHorizon: 0x8a6aa2, fog: 0x3e4262, sun: 0xffb284, sunIntensity: 1.2, ambient: 0x9ca2d4, hemi: 1.5, exposure: 1.1, sunElev: 2 },
  morning: { label: 'Morning', skyTop: 0x4a90e0, skyHorizon: 0xe2f2ea, fog: 0xd6e8de, sun: 0xfff0c8, sunIntensity: 2.7, ambient: 0xe0f2e2, hemi: 1.2, exposure: 1.05, sunElev: 25 },
  snowday: { label: 'Day (Snow)', skyTop: 0x3a80ea, skyHorizon: 0xe2f0ff, fog: 0xeaf3ff, sun: 0xfff8f0, sunIntensity: 3.3, ambient: 0xe8f0ff, hemi: 1.2, exposure: 0.95, sunElev: 30 },
};

const G = (sat: number, contrast: number, warmth: number, vignette: number, bloom: number): Grade => ({ sat, contrast, warmth, vignette, bloom });

export const ATMOS: Record<string, Atmosphere> = {
  algiers: {
    time: 'sunset', sky: 'sunset', wet: 0.8, weather: ['spray'], lights: ['lamps'], neon: [0xffc27a, 0xffe2b0], fogFar: 2400, flare: true, sunAz: 2.2,
    procSky: true, skyTop: 0x1e2c5c, skyMid: 0xf0905a, skyHorizon: 0xffb25a,
    vibe: "Algiers at sunset, across the whole bay: Notre-Dame d'Afrique on its cliff, the Bab El Oued seafront under the Casbah, the white arcades of the Front de Mer, Maqam Echahid lit on the hill and the great minaret of Djamaa El Djazair across the water.",
    road: 'Freshly rained-on asphalt mirroring the sunset and the street lamps.', grade: G(1.15, 1.15, 0.15, 0.25, 0.5),
  },
  marrakech: {
    time: 'sunset', sky: 'fire', wet: 0, weather: ['dust'], lights: ['lanterns'], neon: [0xffa040, 0xff6a3a], fogFar: 1300, flare: true,
    vibe: 'Deep amber & pink sky, warm desert lanterns, shadows across clay ramparts.', procSky: true, skyTop: 0x4a3486, skyHorizon: 0xff8a72,
    road: 'Dust-dusted asphalt with warm golden sun glares.', grade: G(1.3, 1.12, 0.06, 0.34, 0.45),
  },
  riyadh: {
    time: 'night', sky: 'citynight', wet: 0.6, weather: [], lights: ['neon', 'lamps'], neon: [0x3ff2ff, 0x9b5cff, 0x4f8bff], fogFar: 1300,
    vibe: 'High-tech cyan & purple skyscraper LEDs, highway overhead lighting, holographic ads.',
    road: 'High-gloss polished tarmac reflecting neon architecture.', grade: G(1.3, 1.12, -0.06, 0.34, 0.55), skyHorizon: 0x3a1f6e,
  },
  dubai: {
    time: 'midday', sky: 'clear', wet: 0.25, weather: [], lights: [], neon: [0xffffff], fogFar: 1700, heatHaze: true, flare: true,
    vibe: 'Blinding bright sun, crystal clear blue sky, glints off glass skyscrapers and marina waters.',
    road: 'Heat-haze tarmac with mirror-like glass building reflections.', grade: G(1.2, 1.08, 0.03, 0.22, 0.5),
  },
  pharaohs: {
    time: 'sunset', sky: 'fire', wet: 0, weather: ['sand'], lights: ['torches'], neon: [0xff8a2a], fogFar: 1200, flare: true,
    vibe: 'Fiery orange sun setting behind Pyramids, long sand dune shadows, torchlit temple paths.', procSky: true, skyTop: 0x3a2a6a, skyHorizon: 0xff7a2a,
    road: 'Fine sand drifts over worn stone roads with warm specular highlights.', grade: G(1.3, 1.12, 0.08, 0.34, 0.5),
  },
  cape: {
    time: 'golden', sky: 'golden', wet: 0.4, weather: ['mist', 'spray'], lights: [], neon: [0xffd090], fogFar: 900, flare: true,
    vibe: 'Crisp ocean air, golden sunlight hitting cliffside waves, sea mist fog.',
    road: 'Coastal highway asphalt with salt spray wetness.', grade: G(1.2, 1.06, 0.1, 0.28, 0.45),
  },
  simien: {
    time: 'sunrise', sky: 'sunrise', wet: 0.5, weather: ['mist'], lights: [], neon: [0xffd2a4], fogFar: 800, flare: true, godRays: true,
    vibe: 'Soft morning mist over mountain peaks, sun breaking through clouds, lush green hues.',
    road: 'Damp mountain pass asphalt with puddle reflections.', grade: G(1.22, 1.04, 0.06, 0.26, 0.45),
  },
  tokyo: {
    time: 'night', sky: 'citynight', wet: 1, weather: ['rain', 'petals'], lights: ['neon', 'lamps'], neon: [0xff4fd8, 0x3ff2ff, 0xff8ac8], fogFar: 850,
    vibe: 'Heavy pink and cyan neon billboards, rainy atmosphere, lit cherry blossom trees.',
    road: 'Soak-wet asphalt with full neon reflections.', grade: G(1.3, 1.14, -0.04, 0.38, 0.6), skyHorizon: 0x4a1f5e,
  },
  shanghai: {
    time: 'night', sky: 'citynight', wet: 0.85, weather: ['rain', 'mist'], lights: ['neon', 'lamps'], neon: [0xff2a5a, 0x3ad8ff, 0xffd0a0, 0x9b5cff], fogFar: 1700,
    vibe: 'Lujiazui at night: the Oriental Pearl, Jin Mao, the World Financial Center and the Shanghai Tower lit above rain-glazed streets.',
    road: 'Rain-glazed asphalt mirroring the skyline.', grade: G(1.18, 1.12, -0.04, 0.32, 0.6), skyHorizon: 0x2a2450,
  },
  steppe: {
    time: 'afternoon', sky: 'clear', wet: 0, weather: ['dust'], lights: [], neon: [0xffffff], fogFar: 1800, flare: true,
    vibe: 'Vistas under a deep blue sky, dramatic cloud formations, wind-blown grass.',
    road: 'Dry dirt & gravel roads with rolling dust particle FX.', grade: G(1.22, 1.08, 0.02, 0.24, 0.4),
  },
  outback: {
    time: 'midday', sky: 'clear', wet: 0, weather: ['dust'], lights: [], neon: [0xffffff], fogFar: 1600, heatHaze: true, flare: true,
    vibe: 'Intense desert sun, vibrant red soil, ocean turquoise contrast along coastline.',
    road: 'Dusty asphalt with heat ripple camera post-processing.', grade: G(1.28, 1.1, 0.08, 0.24, 0.45),
  },
  autobahn: {
    time: 'dusk', sky: 'dusk', wet: 0.8, weather: ['spray'], lights: ['lamps'], neon: [0xdde8ff, 0xffc070], fogFar: 2200, procSky: true,
    vibe: 'Munich at dusk after the rain: the cushion arena glowing at Fröttmaning, Leopoldstraße under the Siegestor, the palaces of Ludwigstraße, the Isar bridges and the Olympic tower.',
    road: 'Wet city asphalt and granite setts mirroring the street lamps.', grade: G(1.15, 1.18, -0.06, 0.4, 0.5), skyTop: 0x0e1430, skyHorizon: 0x5a4a78,
  },
  london: {
    time: 'night', sky: 'streetnight', wet: 1, weather: ['rain', 'mist'], lights: ['lamps'], neon: [0xffc070, 0xfff0c0], fogFar: 620,
    vibe: 'Foggy streetlights, glowing Big Ben clockface, rainy castle cobblestones.',
    road: 'Fully saturated wet pavement with lamp reflections.', grade: G(1.12, 1.1, 0.02, 0.4, 0.45), skyHorizon: 0x2c2a48,
  },
  riviera: {
    time: 'sunset', sky: 'sunset', wet: 0.25, weather: [], lights: ['lamps', 'searchlight'], neon: [0xffd0a0, 0xfff2c0], fogFar: 1300, flare: true,
    vibe: 'Purple & peach horizon, Eiffel Tower spotlight beam, warm coastal promenade.',
    road: 'Smooth coastal asphalt with warm horizon reflections.', grade: G(1.22, 1.08, 0.06, 0.3, 0.55), procSky: true, skyTop: 0x4a3a8e, skyHorizon: 0xffb48a,
  },
  colosseum: {
    time: 'midday', sky: 'clear', wet: 0, weather: [], lights: [], neon: [0xffffff], fogFar: 1700, flare: true,
    vibe: 'Vibrant Mediterranean sun, deep blue ocean, bright terracotta rooftops.',
    road: 'Cliffside coastal road with bright sunlight glares.', grade: G(1.25, 1.08, 0.05, 0.22, 0.45),
  },
  santorini: {
    time: 'golden', sky: 'golden', wet: 0.1, weather: [], lights: [], neon: [0xffd090], fogFar: 1500, flare: true,
    vibe: 'Warm sun wash over white-and-blue dome architecture, ocean vistas.',
    road: 'Smooth white stone & asphalt paths with high-contrast shadows.', grade: G(1.2, 1.12, 0.08, 0.26, 0.45),
  },
  'costa-brava': {
    time: 'sunset', sky: 'fire', wet: 0, weather: [], lights: ['lamps'], neon: [0xffb060], fogFar: 1200, flare: true,
    vibe: 'Deep orange dusk sky, rustic canyon warmth, warm village streetlights.',
    road: 'Winding mountain asphalt with deep orange horizon bloom.', grade: G(1.28, 1.12, 0.08, 0.34, 0.6), procSky: true, skyTop: 0x2e2458, skyHorizon: 0xff6a1f,
  },
  rocky: {
    time: 'snowday', sky: 'clear', wet: 0.3, weather: ['snow'], lights: [], neon: [0xffffff], fogFar: 1100, flare: true,
    vibe: 'Bright winter sun reflecting off snow peaks, pine forest backdrop, icy fog.',
    road: 'Glacial blue ice patches & snow-covered asphalt with lens flares.', grade: G(1.15, 1.08, -0.06, 0.24, 0.55),
  },
  // Story finale at sunset: the sun going down behind the Gouraya ridge, the Gulf of Bejaia gold, the port and the
  // French town warm in the last light.
  bejaia: {
    time: 'sunset', sky: 'sunset', wet: 0.25, weather: ['spray'], lights: ['lamps'], neon: [0xffb070, 0xffe2b0], fogFar: 2800, flare: true, sunAz: 2.0,
    procSky: true, skyTop: 0x22305e, skyMid: 0xf29a5c, skyHorizon: 0xffb860,
    vibe: 'Bejaia at sunset, the final test: Yemma Gouraya above the gulf, the Route de Boulimat over the sea, the hill villages, the bay and the port in the last light, the French town and the Place du 1er Novembre balcony, Brise de Mer.',
    road: 'Warm dry asphalt catching the low sun, sea spray on the coast road.', grade: G(1.18, 1.12, 0.16, 0.26, 0.5),
  },
  'new-york': {
    time: 'night', sky: 'citynight', wet: 1, weather: ['rain'], lights: ['neon', 'lamps'], neon: [0xff2a8a, 0x2ab4ff, 0xffd84a, 0xff4a3a], fogFar: 900,
    vibe: 'New York Grand Prix: Times Square at night in the rain, every billboard burning.', road: 'Soaked asphalt doubling the neon.',
    grade: G(1.2, 1.15, -0.05, 0.3, 0.75),
  },
  monaco: {
    time: 'golden', sky: 'golden', wet: 0.2, weather: [], lights: ['lamps'], neon: [0xffd8a0], fogFar: 1300, flare: true,
    vibe: 'Monte Carlo at golden hour: casino square and the yachts of Port Hercule.', road: 'Smooth harbour asphalt.', grade: G(1.1, 1.1, 0.12, 0.2, 0.45),
  },
  bergen: {
    time: 'morning', sky: 'overcast', wet: 0.7, weather: ['mist'], lights: ['lamps'], neon: [0xffe0b0], fogFar: 1100,
    vibe: 'Bergen in a morning drizzle: Bryggen wharf, mountains in the cloud.', road: 'Wet harbour asphalt.', grade: G(0.95, 1.1, -0.08, 0.25, 0.35),
  },
  istanbul: {
    time: 'sunset', sky: 'sunset', wet: 0.3, weather: ['mist'], lights: ['lanterns', 'lamps'], neon: [0xffb060, 0xff8040], fogFar: 1200, flare: true,
    vibe: 'Istanbul at sunset: domes and minarets over the Golden Horn.', road: 'Old cobbles shining after rain.', grade: G(1.12, 1.12, 0.15, 0.25, 0.5),
  },
  mumbai: {
    time: 'golden', sky: 'golden', wet: 0.2, weather: ['spray'], lights: ['lamps'], neon: [0xffe0a0], fogFar: 1300, heatHaze: true, flare: true,
    vibe: "Mumbai's Queen's Necklace at golden hour along the sea wall.", road: 'Sea-sprayed promenade asphalt.', grade: G(1.15, 1.08, 0.18, 0.22, 0.45),
  },
  seoul: {
    time: 'dusk', sky: 'dusk', wet: 0.6, weather: [], lights: ['neon', 'lamps'], neon: [0x2ab4ff, 0xff4a8a, 0xffffff], fogFar: 1000,
    vibe: 'Seoul at dusk: palace gates and neon streets.', road: 'Damp asphalt catching the neon.', grade: G(1.12, 1.12, -0.05, 0.25, 0.6),
  },
  singapore: {
    time: 'night', sky: 'citynight', wet: 0.6, weather: [], lights: ['lamps', 'neon'], neon: [0xffffff, 0x9ad0ff, 0xff4a8a], fogFar: 1000,
    vibe: 'Singapore night race round Marina Bay under floodlights.', road: 'Floodlit asphalt.', grade: G(1.15, 1.12, -0.03, 0.25, 0.65),
  },
  'buenos-aires': {
    time: 'afternoon', sky: 'clear', wet: 0, weather: [], lights: [], neon: [0xfff0d0], fogFar: 1400,
    vibe: 'Buenos Aires afternoon down the widest avenue in the world to the Obelisco.', road: 'Wide sunlit asphalt.', grade: G(1.1, 1.08, 0.08, 0.2, 0.35),
  },
  queenstown: {
    time: 'morning', sky: 'clear', wet: 0.1, weather: [], lights: [], neon: [0xffffff], fogFar: 1600,
    vibe: 'Queenstown morning: Lake Wakatipu under the Remarkables.', road: 'Crisp mountain asphalt.', grade: G(1.08, 1.1, 0.0, 0.18, 0.3),
  },
  fiesta: {
    time: 'night', sky: 'streetnight', wet: 0.3, weather: ['marigold'], lights: ['garlands', 'lanterns'], neon: [0xff8a1f, 0xff3ad8, 0xffd23f, 0x3ff2ff], fogFar: 1000,
    vibe: 'Glowing marigold garlands, colorful Papel Picado, candlelit street altars.',
    road: 'Cobblestone plaza with bright magenta and orange light bounces.', grade: G(1.35, 1.1, 0.08, 0.34, 0.55), skyHorizon: 0x3e1e5a,
  },
  rio: {
    time: 'midday', sky: 'clear', wet: 0, weather: ['confetti'], lights: [], neon: [0xffffff], fogFar: 2600, flare: true,
    vibe: 'Rio in carnival sunshine: the Niemeyer cliff road over the surf, Leblon and Ipanema under the Two Brothers, the Lagoa below Corcovado, the long curve of Copacabana and the Sugarloaf over Botafogo bay.',
    road: 'Warm sunlit asphalt beside the black-and-white wave pavement.', grade: G(1.35, 1.08, 0.05, 0.2, 0.45),
  },
  jungle: {
    time: 'morning', sky: 'sunrise', wet: 0.6, weather: ['mist'], lights: [], neon: [0xfff0c8], fogFar: 700, godRays: true,
    vibe: 'Sunbeams filtering through dense jungle canopy, misty waterfalls, tropical flora.',
    road: 'Muddy jungle tracks with wet foliage and water puddle reflections.', grade: G(1.28, 1.06, 0.04, 0.32, 0.5),
  },
};

/** Painted skies for real-city vistas: zenith, mid band, horizon, and cloud lit/shade colours per time of day. */
export const PAINT: Record<TimeOfDay, { top: number; mid: number; horizon: number; lit: number; shade: number }> = {
  sunset: { top: 0x1e2c5c, mid: 0xf0905a, horizon: 0xffb25a, lit: 0xffb878, shade: 0x5a4a62 },
  golden: { top: 0x3f6fc8, mid: 0x9fb0e0, horizon: 0xffd29a, lit: 0xffe2b8, shade: 0x8a8aa8 },
  sunrise: { top: 0x5a7ad0, mid: 0xc4a8d8, horizon: 0xffcfae, lit: 0xffdcc8, shade: 0x8a88b0 },
  midday: { top: 0x1f6ef0, mid: 0x6aa8f2, horizon: 0xd2eaff, lit: 0xffffff, shade: 0xb4c4dc },
  afternoon: { top: 0x2466e0, mid: 0x74aaf0, horizon: 0xd8eaff, lit: 0xfff8ee, shade: 0xb0bed8 },
  morning: { top: 0x3f86e0, mid: 0x8cc0ec, horizon: 0xe0f2ea, lit: 0xfffaf0, shade: 0xb8c8d8 },
  snowday: { top: 0x3a80ea, mid: 0x9ac0f0, horizon: 0xe6f2ff, lit: 0xffffff, shade: 0xc0cce0 },
  dusk: { top: 0x161c4c, mid: 0x5a4a8a, horizon: 0xd08a8a, lit: 0xd89a9a, shade: 0x3a3a6a },
  night: { top: 0x060a24, mid: 0x161a4a, horizon: 0x3a2a6a, lit: 0x4a4a7a, shade: 0x14142e },
};

/** Real-map cities open up the view (hills, skyline, landmarks kilometres away) under a painted sky. */
const VISTA = new Map<string, Atmosphere>();
export const atmosphereFor = (id: string): Atmosphere => {
  const a = ATMOS[id] ?? ATMOS.dubai;
  if (!REAL_TRACKS[id]) return a;
  let v = VISTA.get(id);
  if (!v) {
    const pt = PAINT[a.time];
    v = { ...a, fogFar: a.storm ? a.fogFar : Math.max(a.fogFar * 3.6, 4200), procSky: true, skyTop: a.skyTop ?? pt.top, skyMid: a.skyMid ?? pt.mid, skyHorizon: a.skyHorizon ?? pt.horizon };
    VISTA.set(id, v);
  }
  return v;
};
export const skyFor = (id: string): SkyKey => atmosphereFor(id).sky;
export const timeLabel = (id: string): string => TIME[atmosphereFor(id).time].label;

/** Fold the time-of-day lighting into a track palette (sky, fog, sun, ambient, flags). */
export function applyAtmosphere(id: string, p: Palette): void {
  const a = atmosphereFor(id);
  const t = TIME[a.time];
  p.skyTop = a.skyTop ?? t.skyTop;
  p.skyHorizon = a.skyHorizon ?? t.skyHorizon;
  p.fog = a.fog ?? t.fog;
  p.sun = t.sun;
  p.sunIntensity = t.sunIntensity * (a.storm ? 0.22 : 1);
  p.ambient = a.storm ? 0x1c2232 : t.ambient;
  p.hemi = t.hemi * (a.storm ? 0.45 : 1);
  p.exposure = t.exposure;
  p.night = !!t.night;
  p.rain = a.weather.includes('rain');
  p.snow = a.weather.includes('snow');
}
