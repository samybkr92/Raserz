// Power classes, upgrades, prices, rewards, cosmetics (GDD 5.1, 7).

export type PowerClass = 250 | 500 | 750 | 1000;
export const CLASSES: PowerClass[] = [250, 500, 750, 1000];
export type StatKey = 'speed' | 'accel' | 'handling' | 'armor';
export const STATS: { key: StatKey; name: string }[] = [
  { key: 'speed', name: 'Top Speed' },
  { key: 'accel', name: 'Acceleration' },
  { key: 'handling', name: 'Handling' },
  { key: 'armor', name: 'Shield / Armor' },
];

/** Each class gains +200 HP from upgrades: 4 stats × 5 levels × 10 HP. */
export const UPGRADE_LEVELS = 5;
export const HP_PER_LEVEL = 10;

const COST_RANGE: Record<PowerClass, [number, number]> = {
  250: [500, 1500],
  500: [2000, 4500],
  750: [6000, 12000],
  1000: [15000, 35000],
};

/** Price to buy upgrade level `next` (1..5) in a class: linear across the GDD range. */
export function upgradeCost(cls: PowerClass, next: number): number {
  const [lo, hi] = COST_RANGE[cls];
  return Math.round((lo + ((hi - lo) * (next - 1)) / (UPGRADE_LEVELS - 1)) / 50) * 50;
}

/** Moving a car up a class (engine swap) — required to enter that campaign group. */
export const CLASS_SWAP_COST: Record<PowerClass, number> = { 250: 0, 500: 8000, 750: 30000, 1000: 90000 };

export function horsepower(cls: PowerClass, levels: Record<StatKey, number>): number {
  return cls + (levels.speed + levels.accel + levels.handling + levels.armor) * HP_PER_LEVEL;
}

/** Coin reward per finishing place, scaled by class. Tuned to GDD 7.1 grind targets. */
const BASE_REWARD: Record<PowerClass, number> = { 250: 1100, 500: 1450, 750: 2000, 1000: 2600 };
const PLACE_FACTOR = [1, 0.75, 0.6, 0.45, 0.35, 0.3, 0.25, 0.2];
export function raceCoins(cls: PowerClass, place: number, fieldSize: number): number {
  const f = fieldSize <= 2 ? (place === 1 ? 1.3 : 0.4) : PLACE_FACTOR[Math.min(place - 1, PLACE_FACTOR.length - 1)];
  return Math.round(BASE_REWARD[cls] * f / 10) * 10;
}
export const raceGold = (place: number, boss: boolean): number => (boss ? (place === 1 ? 25 : 0) : place === 1 ? 2 : 0);

/** HP league points (GDD 3.5). */
export const LEAGUE_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];

// ---------- Cosmetics (GDD 7.2) ----------

export type CosmeticSlot = 'finish' | 'livery' | 'rims' | 'underglow' | 'exhaust';
export interface Cosmetic {
  id: string;
  slot: CosmeticSlot;
  name: string;
  coins?: number;
  gold?: number;
  /** Visual parameters consumed by the kart renderer. */
  look: Record<string, number | string>;
  exclusive?: boolean;
}

export const COSMETICS: Cosmetic[] = [
  { id: 'finish-gloss', slot: 'finish', name: 'Gloss', coins: 0, look: { roughness: 0.35, metalness: 0.1 } },
  { id: 'finish-matte', slot: 'finish', name: 'Matte', coins: 1000, look: { roughness: 0.9, metalness: 0 } },
  { id: 'finish-metallic', slot: 'finish', name: 'Metallic', coins: 3000, look: { roughness: 0.3, metalness: 0.7 } },
  { id: 'finish-pearl', slot: 'finish', name: 'Pearl', coins: 6000, look: { roughness: 0.2, metalness: 0.4, sheen: 1 } },
  { id: 'finish-neon', slot: 'finish', name: 'Neon', coins: 10000, look: { roughness: 0.4, metalness: 0, emissive: 0.6 } },
  { id: 'finish-chrome', slot: 'finish', name: 'Chrome', coins: 15000, look: { roughness: 0.05, metalness: 1 } },
  { id: 'livery-none', slot: 'livery', name: 'Clean', coins: 0, look: { pattern: 'none' } },
  { id: 'livery-stripes', slot: 'livery', name: 'Racing Stripes', coins: 2000, look: { pattern: 'stripes' } },
  { id: 'livery-tribal', slot: 'livery', name: 'Tribal', gold: 20, look: { pattern: 'tribal' } },
  { id: 'livery-cyber', slot: 'livery', name: 'Cyber Lines', gold: 50, look: { pattern: 'cyber' } },
  { id: 'livery-checker', slot: 'livery', name: 'Checkered', gold: 100, look: { pattern: 'checker' } },
  { id: 'rims-stock', slot: 'rims', name: 'Stock', coins: 0, look: { style: 'stock' } },
  { id: 'rims-alloy', slot: 'rims', name: 'Alloy', coins: 3000, look: { style: 'alloy', color: 0xd0d6e0 } },
  { id: 'rims-deepdish', slot: 'rims', name: 'Deep Dish', coins: 8000, look: { style: 'deepdish', color: 0x2b2b3a } },
  { id: 'rims-neon', slot: 'rims', name: 'Neon Spoke', coins: 15000, look: { style: 'neon', color: 0x3ff2ff } },
  { id: 'rims-spikes', slot: 'rims', name: 'Off-Road Spikes', coins: 25000, look: { style: 'spikes', color: 0x9aa3b5 } },
  { id: 'glow-none', slot: 'underglow', name: 'None', coins: 0, look: { mode: 'none' } },
  { id: 'glow-solid', slot: 'underglow', name: 'Solid Glow', gold: 50, look: { mode: 'solid' } },
  { id: 'glow-pulse', slot: 'underglow', name: 'Pulsing Neon', gold: 100, look: { mode: 'pulse' } },
  { id: 'glow-rgb', slot: 'underglow', name: 'Rainbow RGB', gold: 150, look: { mode: 'rgb' } },
  { id: 'exhaust-stock', slot: 'exhaust', name: 'Stock', coins: 0, look: { fx: 'stock', color: 0xffa630 } },
  { id: 'exhaust-blue', slot: 'exhaust', name: 'Blue Nitro Flame', gold: 75, look: { fx: 'flame', color: 0x3fb6ff } },
  { id: 'exhaust-toxic', slot: 'exhaust', name: 'Green Toxic Smoke', gold: 120, look: { fx: 'smoke', color: 0x7dff3a } },
  { id: 'exhaust-spark', slot: 'exhaust', name: 'Spark Trail', gold: 200, look: { fx: 'spark', color: 0xffe14d } },
  // Samy's "Chrono Glow" bundle (exclusive reward for beating Samy in Bejaia).
  { id: 'finish-chrono', slot: 'finish', name: 'Chrono Midnight Matte', exclusive: true, look: { roughness: 0.85, metalness: 0.1, paint: 0x101a4a } },
  { id: 'glow-chrono', slot: 'underglow', name: 'Chrono Purple Pulse', exclusive: true, look: { mode: 'pulse', color: 0x9b5cff } },
  { id: 'rims-clockwork', slot: 'rims', name: 'Clockwork Rims', exclusive: true, look: { style: 'clockwork', color: 0xd4a017 } },
];
export const CHRONO_GLOW = ['finish-chrono', 'glow-chrono', 'rims-clockwork'];
/** Driver outfits: four per character — the first free, two for coins, the last for diamonds. */
export const SKIN_PRICES: { coins?: number; gold?: number }[] = [{ coins: 0 }, { coins: 6000 }, { coins: 15000 }, { gold: 150 }];
export const SKIN_NAMES = ['Paddock', 'Street', 'Midnight', 'Signature'];
export const cosmeticById = (id: string): Cosmetic => COSMETICS.find((c) => c.id === id)!;
