import { describe, it, expect } from 'vitest';
import {
  newProfile, buyUpgrade, carHP, swapClass, unlockedSection, clearCampaignRace, buyDriver, driverPurchasable,
  harmony, samyEarlyAvailable, beatSamy, buyCosmetic,
} from '../src/core/profile';
import { driverById } from '../src/data/roster';
import { upgradeCost } from '../src/data/economy';
import { SECTIONS, TOTAL_CAMPAIGN_RACES, sectionRaces } from '../src/data/campaign';

describe('economy', () => {
  it('upgrade costs follow the GDD ranges per class', () => {
    expect(upgradeCost(250, 1)).toBe(500);
    expect(upgradeCost(250, 5)).toBe(1500);
    expect(upgradeCost(500, 1)).toBe(2000);
    expect(upgradeCost(1000, 5)).toBe(35000);
  });

  it('fully upgraded class reaches base + 200 HP', () => {
    const p = newProfile();
    p.coins = 1e7;
    const car = p.selected.car;
    for (const s of ['speed', 'accel', 'handling', 'armor'] as const) for (let i = 0; i < 6; i++) buyUpgrade(p, car, s);
    expect(carHP(p.cars[car])).toBe(450);
  });

  it('engine swap requires reaching that class group in the campaign', () => {
    const p = newProfile();
    p.coins = 1e6;
    expect(swapClass(p, p.selected.car, 500)).toBe(false);
    for (let s = 1; s <= 5; s++) clearCampaignRace(p, s, SECTIONS[s - 1].races, true);
    expect(unlockedSection(p)).toBe(6);
    expect(swapClass(p, p.selected.car, 500)).toBe(true);
    expect(carHP(p.cars[p.selected.car])).toBe(500);
  });
});

describe('campaign', () => {
  it('has 20 sections and 313 races', () => {
    expect(SECTIONS).toHaveLength(20);
    expect(TOTAL_CAMPAIGN_RACES).toBe(313);
    expect(sectionRaces(SECTIONS[0]).at(-1)!.format).toBe('boss');
  });

  it('beating a section boss unlocks that driver in the shop', () => {
    const p = newProfile();
    const puck = driverById('puck');
    expect(driverPurchasable(p, puck)).toBe(false);
    for (let s = 1; s <= 4; s++) clearCampaignRace(p, s, SECTIONS[s - 1].races, true);
    expect(driverPurchasable(p, puck)).toBe(true);
    p.coins = 25000;
    expect(buyDriver(p, 'puck', 'coins')).toBe(true);
    expect(p.coins).toBe(0);
    expect(p.cars['bounce-jumper']).toBeDefined();
  });

  it('Samy cannot be bought; early challenge opens at section 16; beating him grants the Chrono Glow bundle', () => {
    const p = newProfile();
    expect(buyDriver(p, 'samy', 'gold')).toBe(false);
    expect(samyEarlyAvailable(p)).toBe(false);
    for (let s = 1; s <= 15; s++) clearCampaignRace(p, s, SECTIONS[s - 1].races, true);
    expect(samyEarlyAvailable(p)).toBe(true);
    beatSamy(p);
    expect(p.drivers).toContain('samy');
    expect(p.trophies.chronoRelic).toBe(true);
    expect(p.cosmetics).toContain('glow-chrono');
    expect(buyCosmetic(p, 'glow-chrono')).toBe(false);
  });
});

describe('harmony', () => {
  it('level 2 needs driver + signature car + home track', () => {
    expect(harmony('samy', 'chrono-phantom', 'algiers')).toEqual({ level: 2, recovery: 0.35, nitroGain: 0.1 });
    expect(harmony('samy', 'chrono-phantom', 'tokyo').level).toBe(1);
    expect(harmony('samy', 'atom-runner', 'algiers').level).toBe(1);
    expect(harmony('samy', 'atom-runner', 'tokyo').level).toBe(0);
  });
});

describe('full campaign progression', () => {
  it('clearing all 313 races in order unlocks every section, class, shop driver and Samy', () => {
    const p = newProfile();
    p.coins = 1e9;
    for (const s of SECTIONS) {
      expect(unlockedSection(p)).toBe(s.index);
      const races = sectionRaces(s);
      for (const r of races) clearCampaignRace(p, s.index, r.index, r.format === 'boss');
      expect(p.campaign.bosses).toContain(s.index);
      expect(p.trophies.badges).toContain(s.index);
    }
    expect(p.campaign.samyBeaten).toBe(true);
    expect(p.drivers).toContain('samy');
    expect(p.trophies.chronoRelic).toBe(true);
    // Every shop driver is now purchasable and buyable.
    for (const d of ['puck', 'gena', 'ox', 'amine', 'dread', 'vera', 'ramzi', 'echo', 'kayo', 'cruz', 'taro', 'skye', 'vali', 'zane', 'blitz', 'luna', 'nyx', 'sol']) {
      expect(buyDriver(p, d, 'coins'), d).toBe(true);
    }
    expect(p.drivers).toHaveLength(22);
    // All engine classes can be fitted.
    for (const c of [500, 750, 1000] as const) expect(swapClass(p, p.selected.car, c)).toBe(true);
  });
});
