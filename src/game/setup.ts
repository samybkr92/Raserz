// Builds kart setups for races from the profile (player) or from campaign difficulty (AI).
import { DRIVERS, driverById, carById } from '../data/roster';
import type { PowerClass, StatKey } from '../data/economy';
import { harmony, carLevels, type Profile } from '../core/profile';
import type { KartSetup } from './kart';

export function playerSetup(p: Profile, trackId: string, clsOverride?: PowerClass): KartSetup {
  const driver = driverById(p.selected.driver);
  const car = carById(p.selected.car);
  const state = p.cars[car.id];
  const cls = clsOverride ?? state.cls;
  const levels = state.levels[cls] ?? carLevels(state);
  return { driver, car, cls, levels: { ...levels }, cosmetics: { ...state.cosmetics }, isPlayer: true, harmony: harmony(driver.id, car.id, trackId), skill: 1 };
}

/** AI rival in its signature car, tuned by class and campaign ramp (0..1). */
export function aiSetup(driverId: string, cls: PowerClass, trackId: string, ramp = 0.5, boss = false): KartSetup {
  const driver = driverById(driverId);
  const car = carById(driver.carId);
  // Bosses run 1..4 upgrade levels across a class group (Samy is maxed below).
  const lvl = boss ? Math.round(1 + ramp * 3) : Math.round(ramp * 3);
  const levels: Record<StatKey, number> = { speed: lvl, accel: lvl, handling: lvl, armor: Math.max(0, lvl - 1) };
  // Samy runs 1120 HP: his 5 s Time Stop is the threat, so a fully upgraded 1200 HP car (the finale's
  // entry requirement) needs that raw-pace edge — or a shield raised on his warning — to beat him.
  if (driverId === 'samy') { levels.speed = levels.accel = levels.handling = levels.armor = 3; }
  // Bosses beat you on upgrades and racecraft, not a hidden speed bonus (Samy gets a hair extra).
  const skill = boss ? (driverId === 'samy' ? 1.01 : 1.0) : 0.93 + ramp * 0.04;
  return {
    driver, car, cls, levels, cosmetics: {}, isPlayer: false, harmony: harmony(driver.id, car.id, trackId), skill,
  };
}

/** Field of rivals for a free race: skip the player's driver (and Samy unless requested). */
export function rivals(exclude: string, count: number, withSamy = false): string[] {
  return DRIVERS.map((d) => d.id).filter((id) => id !== exclude && (withSamy || id !== 'samy'))
    .map((id) => ({ id, k: Math.random() })).sort((a, b) => a.k - b.k).slice(0, count).map((x) => x.id);
}
