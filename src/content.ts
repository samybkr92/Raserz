// Game content is data-driven: add drivers, karts and items here without touching game logic.

export interface DriverDef {
  id: string;
  name: string;
  tagline: string;
  /** Kart body color, accent color, skin/helmet color. */
  colors: { body: number; accent: number; helmet: number };
  /** Multipliers around 1.0. */
  stats: { speed: number; accel: number; handling: number };
  /** Signature superpower (activated when the power meter is full). */
  power: PowerId;
}

export type PowerId = 'blaze' | 'frost' | 'magnet' | 'phase' | 'quake' | 'storm';
export type ItemId = 'nitro' | 'shock' | 'slick' | 'shield';

export interface PowerDef {
  id: PowerId;
  name: string;
  description: string;
  icon: string;
}

export interface ItemDef {
  id: ItemId;
  name: string;
  icon: string;
}

export const POWERS: Record<PowerId, PowerDef> = {
  blaze: { id: 'blaze', name: 'Blaze Rush', description: 'Huge flaming boost that spins out anyone you hit.', icon: '🔥' },
  frost: { id: 'frost', name: 'Frost Wave', description: 'Freezes every rival near you for a moment.', icon: '❄️' },
  magnet: { id: 'magnet', name: 'Mega Magnet', description: 'Pulls you toward the racer ahead at high speed.', icon: '🧲' },
  phase: { id: 'phase', name: 'Ghost Phase', description: 'Become untouchable and ignore off-road slowdown.', icon: '👻' },
  quake: { id: 'quake', name: 'Ground Quake', description: 'Slam the ground and spin out everyone close by.', icon: '💥' },
  storm: { id: 'storm', name: 'Thunder Call', description: 'Lightning zaps every racer ahead of you.', icon: '🌩️' },
};

export const ITEMS: Record<ItemId, ItemDef> = {
  nitro: { id: 'nitro', name: 'Nitro', icon: '⚡' },
  shock: { id: 'shock', name: 'Shock Orb', icon: '🔮' },
  slick: { id: 'slick', name: 'Goo Slick', icon: '🫧' },
  shield: { id: 'shield', name: 'Bubble Shield', icon: '🛡️' },
};

export const DRIVERS: DriverDef[] = [
  {
    id: 'nova', name: 'Nova', tagline: 'Speed demon with a short fuse',
    colors: { body: 0xff4f5e, accent: 0xffd23f, helmet: 0xffffff },
    stats: { speed: 1.06, accel: 0.96, handling: 0.96 }, power: 'blaze',
  },
  {
    id: 'kai', name: 'Kai', tagline: 'Cool head, colder tricks',
    colors: { body: 0x3fb6ff, accent: 0xe8f7ff, helmet: 0x1d3c78 },
    stats: { speed: 0.98, accel: 1.0, handling: 1.08 }, power: 'frost',
  },
  {
    id: 'bolt', name: 'Bolt', tagline: 'Never lets anyone get away',
    colors: { body: 0xffb01f, accent: 0x2b2b3a, helmet: 0xff5fa2 },
    stats: { speed: 1.0, accel: 1.08, handling: 0.98 }, power: 'magnet',
  },
  {
    id: 'mira', name: 'Mira', tagline: 'Now you see her…',
    colors: { body: 0x9b5cff, accent: 0x5ff2c9, helmet: 0x2a1446 },
    stats: { speed: 1.0, accel: 1.02, handling: 1.02 }, power: 'phase',
  },
  {
    id: 'rex', name: 'Rex', tagline: 'Heavy hitter, shaky ground',
    colors: { body: 0x45d16b, accent: 0x1a1426, helmet: 0xffd23f },
    stats: { speed: 1.04, accel: 0.94, handling: 1.0 }, power: 'quake',
  },
  {
    id: 'pip', name: 'Pip', tagline: 'Small kart, big storm',
    colors: { body: 0xff7ac8, accent: 0xffffff, helmet: 0x3fb6ff },
    stats: { speed: 0.97, accel: 1.1, handling: 1.04 }, power: 'storm',
  },
];

export const RACE = {
  laps: 3,
  /** Power meter fills from drifting, items and overtakes; 1.0 = ready. */
  powerFillPerDriftSecond: 0.09,
  powerFillPerItemHit: 0.25,
  powerFillPerSecond: 0.012,
};
