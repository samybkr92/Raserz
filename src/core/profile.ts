// Player profile: the hero's career (Leo and Eva share it), crew, garage, currencies, cosmetics, trophies, stats.
// Persisted per device in localStorage.
import { driverById, carById, isHero, HEROES, STARTER_CAR, BOSS_CAR, type CarDef, type HeroId } from '../data/roster';
import { CHAPTERS, FINAL_CHAPTER, ALGIERS_CHAPTER } from '../data/campaign';
import {
  CLASSES, CLASS_SWAP_COST, UPGRADE_LEVELS, SKIN_PRICES, upgradeCost, horsepower, cosmeticById, CHRONO_GLOW,
  type PowerClass, type StatKey, type CosmeticSlot,
} from '../data/economy';

export type Levels = Record<StatKey, number>;
const zeroLevels = (): Levels => ({ speed: 0, accel: 0, handling: 0, armor: 0 });

export interface CarState {
  cls: PowerClass;
  /** Upgrade levels per class (engine swaps keep each class's own tuning). */
  levels: Record<number, Levels>;
  cosmetics: Record<CosmeticSlot, string> & { paintColor?: string };
}

export interface Trophies {
  badges: number[]; // chapters whose final was won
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
  version: 3;
  coins: number;
  /** Diamonds. */
  gold: number;
  /** Has the player picked Leo or Eva yet? */
  heroChosen: boolean;
  /** Drivers the player can race as: Leo, Eva and the crew (every rival beaten, and Samy at the very end). */
  drivers: string[];
  cars: Record<string, CarState>;
  cosmetics: string[];
  /** Outfits owned per driver (indices into SKIN_PRICES; 0 is always owned) and the one worn. */
  skins: Record<string, number[]>;
  skin: Record<string, number>;
  selected: { driver: string; car: string };
  campaign: { cleared: Record<number, number>; bosses: number[]; samyBeaten: boolean };
  trophies: Trophies;
  stats: Stats;
  settings: { quality: 'auto' | 'low' | 'medium' | 'high' | 'ultra'; muted: boolean; /** The player picked a quality themselves (otherwise it follows the graphics chip). */ qualityChosen?: boolean; name?: string; steer?: 'drag' | 'tilt'; assist?: 'off' | 'braking' | 'full' };
  /** Active tournament snapshot (resumable). */
  tournament: unknown | null;
}

const DEFAULT_COSMETICS: Record<CosmeticSlot, string> = {
  finish: 'finish-gloss', livery: 'livery-none', rims: 'rims-stock', underglow: 'glow-none', exhaust: 'exhaust-stock',
};

export function newCarState(cls: PowerClass = 250): CarState {
  return { cls, levels: { [cls]: zeroLevels() }, cosmetics: { ...DEFAULT_COSMETICS } };
}

export function newProfile(): Profile {
  return {
    version: 3,
    coins: 2000,
    gold: 20,
    heroChosen: false,
    drivers: [...HEROES],
    cars: { [STARTER_CAR]: newCarState(carById(STARTER_CAR).cls) },
    cosmetics: Object.values(DEFAULT_COSMETICS),
    skins: {},
    skin: {},
    selected: { driver: HEROES[0], car: STARTER_CAR },
    campaign: { cleared: {}, bosses: [], samyBeaten: false },
    trophies: { badges: [], cups: [], intercontinental: false, worldCup: false, leagues: [], chronoRelic: false },
    stats: { races: 0, wins: 0, podiums: 0, coinsEarned: 0, hits: 0, ultimates: 0, busts: 0, bestLaps: {} },
    settings: { quality: 'auto', muted: false },
    tournament: null,
  };
}

const KEY = 'raserz.profile';

export function loadProfile(storage: Storage | null = safeStorage()): Profile {
  try {
    const raw = storage?.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Profile;
      if (p.version === 3) {
        const merged = { ...newProfile(), ...p };
        if (!merged.settings.quality || merged.settings.quality === 'auto') {
          merged.settings.quality = 'ultra';
        }
        return merged;
      }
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

// ---------- story ----------

/** Highest chapter the player may enter (1-based). */
export function unlockedSection(p: Profile): number {
  let s = 1;
  while (s < CHAPTERS.length && p.campaign.bosses.includes(s)) s++;
  return s;
}

export function sectionCleared(p: Profile, chapter: number): number {
  return p.campaign.cleared[chapter] ?? 0;
}

/** Leo or Eva: one career, either can drive. */
export function chooseHero(p: Profile, hero: HeroId): void {
  p.heroChosen = true;
  if (isHero(p.selected.driver) || !p.drivers.includes(p.selected.driver)) p.selected.driver = hero;
}

/** Beaten rivals who joined the crew, in the order they were beaten. */
export const crew = (p: Profile): string[] => p.drivers.filter((id) => !isHero(id));

/** Record a cleared story race; returns unlock messages. */
export function clearCampaignRace(p: Profile, chapter: number, raceIndex: number, finalWon: boolean): string[] {
  const msgs: string[] = [];
  const ch = CHAPTERS[chapter - 1];
  p.campaign.cleared[chapter] = Math.max(sectionCleared(p, chapter), raceIndex);
  if (finalWon && !p.campaign.bosses.includes(chapter)) {
    p.campaign.bosses.push(chapter);
    p.trophies.badges.push(chapter);
    if (chapter === FINAL_CHAPTER) msgs.push(...beatSamy(p));
    else if (chapter === ALGIERS_CHAPTER) msgs.push('Samy: “Not bad. Bejaia. One race. That’s the real test.”');
    else {
      msgs.push(`Chapter ${chapter} complete: ${ch.title}`);
      if (ch.rival && !p.drivers.includes(ch.rival)) {
        p.drivers.push(ch.rival);
        msgs.push(`${driverById(ch.rival).name} joins your crew`);
      }
    }
    const next = CHAPTERS[chapter];
    if (next && next.cls > ch.cls) msgs.push(`${next.cls} HP engines unlocked`);
  }
  return msgs;
}

/** Bejaia won: Samy joins the crew and hands over his Phantom Stage 3. */
export function beatSamy(p: Profile): string[] {
  if (p.campaign.samyBeaten) return [];
  p.campaign.samyBeaten = true;
  p.trophies.chronoRelic = true;
  if (!p.drivers.includes('samy')) p.drivers.push('samy');
  if (!p.cars[BOSS_CAR]) p.cars[BOSS_CAR] = newCarState(carById(BOSS_CAR).cls);
  for (const id of CHRONO_GLOW) if (!p.cosmetics.includes(id)) p.cosmetics.push(id);
  return ['YOU ARE THE GREATEST DRIVER', 'Samy joins your crew', `${carById(BOSS_CAR).name} is yours`, 'Chrono Glow cosmetic bundle'];
}

// ---------- shop ----------

/** Cars of a class open up as the story reaches that class; the boss's car is never for sale. */
export const carPurchasable = (p: Profile, c: CarDef): boolean => !c.boss && !p.cars[c.id] && c.cls <= maxClassUnlocked(p);

export function buyCar(p: Profile, id: string): boolean {
  const c = carById(id);
  if (!carPurchasable(p, c) || p.coins < c.price.coins || p.gold < (c.price.gold ?? 0)) return false;
  p.coins -= c.price.coins;
  p.gold -= c.price.gold ?? 0;
  p.cars[id] = newCarState(c.cls);
  return true;
}

export const ownsSkin = (p: Profile, driverId: string, skin: number): boolean => skin === 0 || !!p.skins[driverId]?.includes(skin);

export function buySkin(p: Profile, driverId: string, skin: number): boolean {
  const price = SKIN_PRICES[skin];
  if (!price || ownsSkin(p, driverId, skin) || !p.drivers.includes(driverId)) return false;
  if (p.coins < (price.coins ?? 0) || p.gold < (price.gold ?? 0)) return false;
  p.coins -= price.coins ?? 0;
  p.gold -= price.gold ?? 0;
  (p.skins[driverId] ??= []).push(skin);
  p.skin[driverId] = skin;
  return true;
}

export function wearSkin(p: Profile, driverId: string, skin: number): boolean {
  if (!ownsSkin(p, driverId, skin)) return false;
  p.skin[driverId] = skin;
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

/** Highest class the story allows: reaching a class group unlocks its engines and cars. */
export function maxClassUnlocked(p: Profile): PowerClass {
  return CHAPTERS[unlockedSection(p) - 1].cls;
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

// ---------- rewards ----------

export function award(p: Profile, coins: number, gold: number): void {
  p.coins += coins;
  p.gold += gold;
  p.stats.coinsEarned += coins;
}
