// Player profile: ownership, currencies, upgrades, cosmetics, campaign progress, trophies, stats.
// Persisted per device in localStorage.
import { DRIVERS, driverById, carById, type DriverDef } from '../data/roster';
import { SECTIONS, SAMY_EARLY_SECTION } from '../data/campaign';
import {
  CLASSES, CLASS_SWAP_COST, UPGRADE_LEVELS, upgradeCost, horsepower, cosmeticById, CHRONO_GLOW,
  type PowerClass, type StatKey, type CosmeticSlot,
} from '../data/economy';

export type Levels = Record<StatKey, number>;
const zeroLevels = (): Levels => ({ speed: 0, accel: 0, handling: 0, armor: 0 });

export interface CarState {
  cls: PowerClass;
  /** Upgrade levels per class (engine swaps keep each class's own tuning). */
  levels: Record<number, Levels>;
  cosmetics: Record<CosmeticSlot, string>;
}

export interface Trophies {
  badges: number[]; // section indices whose boss was beaten
  cups: string[]; // continent ids
  intercontinental: boolean;
  worldCup: boolean;
  leagues: number[]; // power classes won
  chronoRelic: boolean;
}

export interface Stats {
  races: number;
  wins: number;
  podiums: number;
  coinsEarned: number;
  hits: number;
  ultimates: number;
  busts: number;
  bestLaps: Record<string, number>;
}

export interface Profile {
  version: 2;
  coins: number;
  gold: number;
  drivers: string[];
  cars: Record<string, CarState>;
  cosmetics: string[];
  selected: { driver: string; car: string };
  campaign: { cleared: Record<number, number>; bosses: number[]; samyBeaten: boolean };
  trophies: Trophies;
  stats: Stats;
  settings: { quality: 'auto' | 'low' | 'medium' | 'high'; muted: boolean; name?: string; steer?: 'drag' | 'tilt' };
  /** Active tournament snapshot (resumable). */
  tournament: unknown | null;
}

const STARTERS = DRIVERS.filter((d) => d.acquire.kind === 'starter');
const DEFAULT_COSMETICS: Record<CosmeticSlot, string> = {
  finish: 'finish-gloss', livery: 'livery-none', rims: 'rims-stock', underglow: 'glow-none', exhaust: 'exhaust-stock',
};

export function newCarState(): CarState {
  return { cls: 250, levels: { 250: zeroLevels() }, cosmetics: { ...DEFAULT_COSMETICS } };
}

export function newProfile(): Profile {
  const cars: Record<string, CarState> = {};
  for (const d of STARTERS) cars[d.carId] = newCarState();
  return {
    version: 2,
    coins: 2000,
    gold: 20,
    drivers: STARTERS.map((d) => d.id),
    cars,
    cosmetics: Object.values(DEFAULT_COSMETICS),
    selected: { driver: STARTERS[0].id, car: STARTERS[0].carId },
    campaign: { cleared: {}, bosses: [], samyBeaten: false },
    trophies: { badges: [], cups: [], intercontinental: false, worldCup: false, leagues: [], chronoRelic: false },
    stats: { races: 0, wins: 0, podiums: 0, coinsEarned: 0, hits: 0, ultimates: 0, busts: 0, bestLaps: {} },
    settings: { quality: 'auto', muted: false },
    tournament: null,
  };
}

const KEY = 'wbr.profile';

export function loadProfile(storage: Storage | null = safeStorage()): Profile {
  try {
    const raw = storage?.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Profile;
      if (p.version === 2) return { ...newProfile(), ...p };
    }
  } catch { /* corrupted or unavailable */ }
  return newProfile();
}

export function saveProfile(p: Profile, storage: Storage | null = safeStorage()): void {
  try { storage?.setItem(KEY, JSON.stringify(p)); } catch { /* storage full/unavailable */ }
}

function safeStorage(): Storage | null {
  try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; }
}

// ---------- campaign ----------

/** Highest section the player may enter (1-based). */
export function unlockedSection(p: Profile): number {
  let s = 1;
  while (s < SECTIONS.length && p.campaign.bosses.includes(s)) s++;
  return s;
}

export function sectionCleared(p: Profile, section: number): number {
  return p.campaign.cleared[section] ?? 0;
}

/** Can the player take on Samy early (from Section 16 onward)? */
export const samyEarlyAvailable = (p: Profile): boolean => unlockedSection(p) >= SAMY_EARLY_SECTION && !p.campaign.samyBeaten;

/** Record a cleared campaign race; returns unlock messages. */
export function clearCampaignRace(p: Profile, section: number, raceIndex: number, bossWon: boolean): string[] {
  const msgs: string[] = [];
  const s = SECTIONS[section - 1];
  p.campaign.cleared[section] = Math.max(sectionCleared(p, section), raceIndex);
  if (bossWon && !p.campaign.bosses.includes(section)) {
    p.campaign.bosses.push(section);
    p.trophies.badges.push(section);
    msgs.push(`Boss Badge: ${s.name}`);
    const boss = driverById(s.boss);
    if (boss.acquire.kind === 'starter' && !p.drivers.includes(boss.id)) grantDriver(p, boss.id);
    if (boss.acquire.kind === 'boss') msgs.push(...beatSamy(p));
    else if (boss.acquire.kind === 'shop') msgs.push(`${boss.name} is now in the Shop`);
    else msgs.push(`${boss.name} + ${carById(boss.carId).name} unlocked`);
  }
  return msgs;
}

export function beatSamy(p: Profile): string[] {
  if (p.campaign.samyBeaten) return [];
  p.campaign.samyBeaten = true;
  p.trophies.chronoRelic = true;
  grantDriver(p, 'samy');
  for (const id of CHRONO_GLOW) if (!p.cosmetics.includes(id)) p.cosmetics.push(id);
  return ['SAMY + Chrono Phantom unlocked', 'Samy’s Chrono Relic', 'Chrono Glow cosmetic bundle'];
}

// ---------- shop ----------

export function driverPurchasable(p: Profile, d: DriverDef): boolean {
  if (p.drivers.includes(d.id) || d.acquire.kind !== 'shop') return false;
  const need = d.acquire.unlockSection;
  return p.campaign.bosses.includes(need) || (SECTIONS[need - 1]?.boss !== d.id && unlockedSection(p) > need);
}

export function grantDriver(p: Profile, id: string): void {
  const d = driverById(id);
  if (!p.drivers.includes(id)) p.drivers.push(id);
  if (!p.cars[d.carId]) p.cars[d.carId] = newCarState();
}

export function buyDriver(p: Profile, id: string, currency: 'coins' | 'gold'): boolean {
  const d = driverById(id);
  if (!driverPurchasable(p, d) || d.acquire.kind !== 'shop') return false;
  const price = currency === 'coins' ? d.acquire.coins : d.acquire.gold;
  if (p[currency] < price) return false;
  p[currency] -= price;
  grantDriver(p, id);
  return true;
}

export function buyCosmetic(p: Profile, id: string): boolean {
  const c = cosmeticById(id);
  if (c.exclusive || p.cosmetics.includes(id)) return false;
  if (c.gold) { if (p.gold < c.gold) return false; p.gold -= c.gold; }
  else if (c.coins) { if (p.coins < c.coins) return false; p.coins -= c.coins; }
  p.cosmetics.push(id);
  return true;
}

export function equipCosmetic(p: Profile, carId: string, id: string): boolean {
  const car = p.cars[carId];
  if (!car || !p.cosmetics.includes(id)) return false;
  car.cosmetics[cosmeticById(id).slot] = id;
  return true;
}

// ---------- garage ----------

export function carLevels(car: CarState): Levels {
  return car.levels[car.cls] ?? (car.levels[car.cls] = zeroLevels());
}

export function carHP(car: CarState): number {
  return horsepower(car.cls, carLevels(car));
}

export function buyUpgrade(p: Profile, carId: string, stat: StatKey): boolean {
  const car = p.cars[carId];
  if (!car) return false;
  const lv = carLevels(car);
  if (lv[stat] >= UPGRADE_LEVELS) return false;
  const cost = upgradeCost(car.cls, lv[stat] + 1);
  if (p.coins < cost) return false;
  p.coins -= cost;
  lv[stat]++;
  return true;
}

/** Highest class the campaign allows: reaching a class group unlocks its engine. */
export function maxClassUnlocked(p: Profile): PowerClass {
  const s = SECTIONS[unlockedSection(p) - 1];
  return s.cls;
}

export function swapClass(p: Profile, carId: string, cls: PowerClass): boolean {
  const car = p.cars[carId];
  if (!car || cls > maxClassUnlocked(p)) return false;
  if (!car.levels[cls]) {
    const cost = CLASS_SWAP_COST[cls];
    if (p.coins < cost) return false;
    p.coins -= cost;
    car.levels[cls] = zeroLevels();
  }
  car.cls = cls;
  return true;
}

export const ownedClasses = (car: CarState): PowerClass[] => CLASSES.filter((c) => car.levels[c]);

// ---------- harmony (GDD 1.3) ----------

export interface Harmony { level: 0 | 1 | 2; recovery: number; nitroGain: number }

export function harmony(driverId: string, carId: string, trackId: string): Harmony {
  const d = driverById(driverId);
  const car = d.carId === carId;
  const home = d.homeTrack === trackId;
  if (car && home) return { level: 2, recovery: 0.35, nitroGain: 0.1 };
  if (car || home) return { level: 1, recovery: 0.15, nitroGain: 0.05 };
  return { level: 0, recovery: 0, nitroGain: 0 };
}

// ---------- rewards ----------

export function award(p: Profile, coins: number, gold: number): void {
  p.coins += coins;
  p.gold += gold;
  p.stats.coinsEarned += coins;
}
