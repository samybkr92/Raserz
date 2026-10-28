import { describe, it, expect } from 'vitest';
import {
  newProfile, buyUpgrade, carHP, swapClass, unlockedSection, clearCampaignRace, beatSamy, buyCosmetic, chooseHero, crew,
  buyCar, carPurchasable, buySkin, wearSkin, ownsSkin, maxClassUnlocked,
} from '../src/core/profile';
import { CARS, RIVALS, BOSS_CAR, STARTER_CAR, carById } from '../src/data/roster';
import { upgradeCost } from '../src/data/economy';
import { CHAPTERS, TOTAL_STORY_RACES, chapterRaces, ALGIERS_CHAPTER, FINAL_CHAPTER, STORY_ONLY_TRACKS } from '../src/data/campaign';
import { TRACKS } from '../src/data/tracks';

const clearChapter = (p: ReturnType<typeof newProfile>, n: number) => {
  for (const r of chapterRaces(CHAPTERS[n - 1])) clearCampaignRace(p, n, r.index, r.index === CHAPTERS[n - 1].races);
};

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

  it('engine swaps and cars of a class open when the story reaches that class', () => {
    const p = newProfile();
    p.coins = 1e6;
    expect(swapClass(p, p.selected.car, 500)).toBe(false);
    expect(carPurchasable(p, carById('shinobi-gt'))).toBe(false);
    for (let n = 1; n <= 7; n++) clearChapter(p, n);
    expect(unlockedSection(p)).toBe(8);
    expect(maxClassUnlocked(p)).toBe(500);
    expect(swapClass(p, p.selected.car, 500)).toBe(true);
    expect(carHP(p.cars[p.selected.car])).toBe(500);
    expect(buyCar(p, 'shinobi-gt')).toBe(true);
    expect(p.cars['shinobi-gt'].cls).toBe(500);
  });
});

describe('story', () => {
  it('29 chapters on 29 places, then Samy in Algiers and Bejaia', () => {
    expect(CHAPTERS).toHaveLength(31);
    expect(new Set(CHAPTERS.slice(0, 29).map((c) => c.track)).size).toBe(29);
    expect(CHAPTERS[ALGIERS_CHAPTER - 1]).toMatchObject({ track: 'algiers', rival: 'samy', races: 1 });
    expect(CHAPTERS[FINAL_CHAPTER - 1]).toMatchObject({ track: 'bejaia', rival: 'samy', races: 1 });
    // Every rival is met exactly once.
    expect(CHAPTERS.map((c) => c.rival).filter((r) => r && r !== 'samy').sort()).toEqual([...RIVALS].sort());
    expect(TOTAL_STORY_RACES).toBe(29 * 5 + 2);
    expect(chapterRaces(CHAPTERS[0]).at(-1)!.format).toBe('boss');
    expect(chapterRaces(CHAPTERS[3]).at(-1)!.format).toBe('elimination');
  });

  it('Bejaia is raced exactly once in the whole game', () => {
    const story = CHAPTERS.flatMap(chapterRaces).filter((r) => r.track === 'bejaia');
    expect(story).toHaveLength(1);
    expect(STORY_ONLY_TRACKS).toContain('bejaia');
    expect(TRACKS.some((t) => t.id === 'bejaia')).toBe(true);
  });

  it('Leo and Eva share one career', () => {
    const p = newProfile();
    expect(p.drivers).toEqual(['leo', 'eva']);
    chooseHero(p, 'eva');
    expect(p.selected.driver).toBe('eva');
    clearChapter(p, 1);
    p.selected.driver = 'leo';
    expect(unlockedSection(p)).toBe(2);
    expect(p.cars[STARTER_CAR]).toBeDefined();
  });

  it('a beaten rival joins the crew; a showdown recruits no one', () => {
    const p = newProfile();
    clearChapter(p, 1);
    expect(crew(p)).toEqual(['teko']);
    for (let n = 2; n <= 4; n++) clearChapter(p, n);
    expect(crew(p)).toEqual(['teko', 'rook', 'mila']);
  });

  it('Samy: Algiers opens Bejaia; Bejaia gives his car and the Chrono Glow bundle', () => {
    const p = newProfile();
    for (let n = 1; n < ALGIERS_CHAPTER; n++) clearChapter(p, n);
    expect(crew(p)).toHaveLength(20);
    expect(unlockedSection(p)).toBe(ALGIERS_CHAPTER);
    clearChapter(p, ALGIERS_CHAPTER);
    expect(p.campaign.samyBeaten).toBe(false);
    expect(unlockedSection(p)).toBe(FINAL_CHAPTER);
    expect(buyCar(p, BOSS_CAR)).toBe(false);
    clearChapter(p, FINAL_CHAPTER);
    expect(p.campaign.samyBeaten).toBe(true);
    expect(p.drivers).toContain('samy');
    expect(p.cars[BOSS_CAR]).toBeDefined();
    expect(p.cars[BOSS_CAR].cls).toBe(1000);
    expect(p.trophies.chronoRelic).toBe(true);
    expect(p.cosmetics).toContain('glow-chrono');
    expect(buyCosmetic(p, 'glow-chrono')).toBe(false);
    expect(beatSamy(p)).toEqual([]);
  });
});

describe('outfits', () => {
  it('four per driver: one free, two for coins, one for diamonds', () => {
    const p = newProfile();
    expect(ownsSkin(p, 'leo', 0)).toBe(true);
    expect(buySkin(p, 'teko', 1)).toBe(false); // not in the crew yet
    p.coins = 6000;
    expect(buySkin(p, 'leo', 1)).toBe(true);
    expect(p.coins).toBe(0);
    expect(p.skin.leo).toBe(1);
    expect(buySkin(p, 'leo', 2)).toBe(false);
    p.gold = 150;
    expect(buySkin(p, 'leo', 3)).toBe(true);
    expect(p.gold).toBe(0);
    expect(wearSkin(p, 'leo', 0)).toBe(true);
    expect(wearSkin(p, 'leo', 2)).toBe(false);
  });
});

describe('full story progression', () => {
  it('clearing every race in order unlocks every chapter, class, rival and Samy', () => {
    const p = newProfile();
    p.coins = 1e9;
    p.gold = 1e6;
    for (const ch of CHAPTERS) {
      expect(unlockedSection(p)).toBe(ch.index);
      clearChapter(p, ch.index);
      expect(p.campaign.bosses).toContain(ch.index);
      expect(p.trophies.badges).toContain(ch.index);
    }
    expect(p.campaign.samyBeaten).toBe(true);
    expect(p.drivers).toHaveLength(23);
    // Every car but Samy's can be bought; all engine classes can be fitted.
    for (const c of CARS.filter((x) => !x.boss && !p.cars[x.id])) expect(buyCar(p, c.id), c.id).toBe(true);
    expect(Object.keys(p.cars)).toHaveLength(CARS.length);
    for (const c of [500, 750, 1000] as const) expect(swapClass(p, p.selected.car, c)).toBe(true);
  });
});
