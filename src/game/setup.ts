// Builds kart setups for races from the profile (player) or from story difficulty (AI).
import { DRIVERS, CARS, driverById, carById, isHero, BOSS_CAR, type CarDef } from '../data/roster';
import type { PowerClass, StatKey } from '../data/economy';
import { carLevels, type Profile } from '../core/profile';
import type { KartSetup } from './kart';

export function playerSetup(p: Profile, clsOverride?: PowerClass): KartSetup {
  const driver = driverById(p.selected.driver);
  const car = carById(p.selected.car);
  const state = p.cars[car.id];
  const cls = clsOverride ?? state.cls;
  const levels = state.levels[cls] ?? carLevels(state);
  return { driver, car, cls, levels: { ...levels }, cosmetics: { ...state.cosmetics }, skin: p.skin[driver.id] ?? 0, isPlayer: true, skill: 1 };
}

/** The car a rival brings to a class: the same pick every time, spread over that class's line-up. */
export function aiCar(driverId: string, cls: PowerClass): CarDef {
  if (driverId === 'samy') return carById(BOSS_CAR);
  const pool = CARS.filter((c) => c.cls === cls && !c.boss);
  let h = 0;
  for (const ch of driverId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}

/** AI rival tuned by class and story ramp (0..1). */
export function aiSetup(driverId: string, cls: PowerClass, ramp = 0.5, boss = false): KartSetup {
  const driver = driverById(driverId);
  const car = aiCar(driverId, cls);
  // Chapter rivals run 1..4 upgrade levels across a class group (Samy is set below).
  const lvl = boss ? Math.round(1 + ramp * 3) : Math.round(ramp * 3);
  const levels: Record<StatKey, number> = { speed: lvl, accel: lvl, handling: lvl, armor: Math.max(0, lvl - 1) };
  // Samy runs upgraded but not maxed: his 5 s Time Stop is the threat, so a fully upgraded 1200 HP car needs
  // that raw-pace edge — or a shield raised on his warning — to beat him. Bejaia (ramp 1) is flat out.
  if (driverId === 'samy') { const l = ramp >= 1 ? 3 : 2; levels.speed = levels.accel = levels.handling = levels.armor = l; }
  // Rivals beat you on upgrades and racecraft, not a hidden speed bonus.
  const skill = boss ? 1.0 : 0.93 + ramp * 0.04;
  return { driver, car, cls, levels, cosmetics: {}, skin: 0, isPlayer: false, skill };
}

/** A story grid: the first seven rivals run the chapter ramp, the back of a 12-car grid runs softer. */
export const storyField = (ids: string[], cls: PowerClass, ramp: number): KartSetup[] =>
  ids.map((id, i) => aiSetup(id, cls, i < 7 ? ramp : ramp * 0.5));

/** Field of rivals for a free race: never the heroes (the player is one of them), Samy only on request. */
export function rivals(exclude: string, count: number, withSamy = false): string[] {
  return DRIVERS.map((d) => d.id).filter((id) => id !== exclude && !isHero(id) && (withSamy || id !== 'samy'))
    .map((id) => ({ id, k: Math.random() })).sort((a, b) => a.k - b.k).slice(0, count).map((x) => x.id);
}
