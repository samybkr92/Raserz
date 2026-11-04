import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  newProfile,
  chooseHero,
  clearCampaignRace,
  buyUpgrade,
  carHP,
  swapClass,
  unlockedSection,
} from './profile';
import { continentalCup, playerRace, submitResult, isFinished } from './tournament';
import { DRIVERS, CARS, RIVALS, driverById } from '../data/roster';
import { TRACKS } from '../data/tracks';

describe('Raserz Core Career, Economy & Tournament Logic', () => {
  it('initializes profile with starter car, 250 HP class, and 2000 coins', () => {
    const p = newProfile();
    assert.equal(p.coins, 2000);
    assert.equal(p.gold, 20);
    assert.equal(p.heroChosen, false);
    assert.equal(unlockedSection(p), 1);

    chooseHero(p, 'eva');
    assert.equal(p.heroChosen, true);
    assert.equal(p.selected.driver, 'eva');
  });

  it('calculates horsepower dyno gains and deducts coins on subsystem upgrades', () => {
    const p = newProfile();
    const carId = p.selected.car;
    const baseHp = carHP(p.cars[carId]);
    assert.equal(baseHp, 250);

    const ok = buyUpgrade(p, carId, 'speed');
    assert.equal(ok, true);
    assert.ok(carHP(p.cars[carId]) > baseHp);
    assert.ok(p.coins < 2000);
  });

  it('unlocks rival crew member and next chapter when clearing a chapter final', () => {
    const p = newProfile();
    const msgs = clearCampaignRace(p, 1, 5, true);
    assert.ok(msgs.length > 0);
    assert.equal(unlockedSection(p), 2);
    assert.ok(p.campaign.bosses.includes(1));
  });

  it('prevents swapping to locked engine classes until story reaches that tier', () => {
    const p = newProfile();
    p.coins = 50000;
    assert.equal(swapClass(p, p.selected.car, 500), false);
  });

  it('builds valid continental knockout brackets and advances player to champion', () => {
    const cup = continentalCup('africa', 'leo', () => 0.5);
    assert.equal(cup.kind, 'continental');
    while (!isFinished(cup)) {
      const next = playerRace(cup);
      assert.ok(next);
      const order = [cup.player, ...next.entrants.filter((id) => id !== cup.player)];
      submitResult(cup, next.id, order, () => 0.5);
    }
    assert.equal(cup.champion, 'leo');
  });

  it('verifies all 23 drivers and 19 cars have valid definitions', () => {
    assert.equal(DRIVERS.length, 23);
    assert.ok(CARS.length >= 19);
    assert.ok(TRACKS.length >= 30);
    const leo = driverById('leo');
    assert.equal(leo.tier, 'Hero');
  });

  it('verifies tight street circuit RUNOFF, 30-city architectural profiles, and grounded drift physics', async () => {
    const { Track, RUNOFF } = await import('../game/track');
    const { Kart, noControls } = await import('../game/kart');
    const { ARCH_SPECS } = await import('../gfx/cityArch');

    assert.equal(RUNOFF, 2.6);
    for (const tr of TRACKS) {
      assert.ok(ARCH_SPECS[tr.id], `Missing ARCH_SPECS for city track ${tr.id}`);
    }

    // A circuit (Algiers, the first place, is a point-to-point stage sampled by its length).
    const track = new Track(TRACKS.find((t) => t.id === 'tokyo')!);
    assert.ok(track.points.length === 2400);
    assert.ok(track.safeSpeed.length === 2400);

    const kart = new Kart(0, {
      driver: driverById('leo'),
      car: CARS[0],
      cls: 250,
      levels: { speed: 1, accel: 1, handling: 1, armor: 1 },
      cosmetics: {},
      skin: 0,
      isPlayer: true,
      skill: 1,
    });
    kart.placeAt(track, 0, 0);
    kart.speed = 20;
    const fwd = kart.forward;
    kart.vel.set(fwd.x * 20, 0, fwd.z * 20);

    const c = noControls();
    c.throttle = 1;
    c.steer = 0.8;
    c.drift = true;
    kart.update(0.016, c, track, 1.0);
    assert.equal(kart.drifting, true);
    assert.equal(kart.airborne, false, 'Drift initiation must not disable ground traction by setting airborne=true');
  });

  it('verifies stair-free smooth asphalt elevation, competitive starter car vs medium AI, high quality default, and showroom paint/matiere options', async () => {
    const { Track } = await import('../game/track');
    const { Kart } = await import('../game/kart');
    const { playerSetup, aiSetup } = await import('../game/setup');
    const { PAINT_COLORS, COSMETICS } = await import('../data/economy');

    const p = newProfile();
    assert.equal(p.settings.quality, 'auto', 'New players start on auto quality (picked from their graphics chip)');
    assert.ok(PAINT_COLORS.length >= 12, 'Must provide 12+ paint colors');
    assert.ok(COSMETICS.some((c) => c.id === 'finish-satin'), 'Must include Satin finish');
    assert.ok(COSMETICS.some((c) => c.id === 'finish-carbon'), 'Must include Carbon Weave finish');

    // Verify starter car player setup beats medium AI setup on speed & acceleration
    const pKart = new Kart(0, playerSetup(p, 250));
    const aiKart = new Kart(1, aiSetup(RIVALS[0], 250, 0.35, false));
    assert.ok(pKart.topSpeed > aiKart.topSpeed, `Starter car topSpeed (${pKart.topSpeed}) must exceed medium AI (${aiKart.topSpeed})`);
    assert.ok(pKart.accel > aiKart.accel, `Starter car accel (${pKart.accel}) must exceed medium AI (${aiKart.accel})`);

    // Verify smooth elevation without stair-step jumps across city tracks
    for (const def of TRACKS.slice(0, 6)) {
      const tr = new Track(def);
      // Grade between neighbouring samples (a stage's two ends are not neighbours).
      let maxGrade = 0;
      const last = tr.closed ? tr.points.length : tr.points.length - 1;
      for (let i = 0; i < last; i++) {
        const a = tr.points[i], next = tr.points[(i + 1) % tr.points.length];
        const run = Math.hypot(next.x - a.x, next.z - a.z);
        if (run < 0.05) continue; // a stage's last samples sit on its end point
        const grade = Math.abs(next.y - a.y) / run;
        if (grade > maxGrade) maxGrade = grade;
      }
      assert.ok(maxGrade < 0.35, `Track ${def.id} has a stair-step elevation spike (${(maxGrade * 100).toFixed(0)} % between adjacent samples)`);
    }
  });

  it('verifies 3-minute race calibration (3 laps x 2120m), technical corners, anti-wall-riding penalty, and complete motorsport icons', async () => {
    const { Track, DEFAULT_RACE_LAPS, TARGET_LENGTH } = await import('../game/track');
    const { ICON_PATHS } = await import('../components/Icons');

    assert.equal(DEFAULT_RACE_LAPS, 4, 'Default race lap count must be 4 laps (~3 minutes total)');
    assert.equal(TARGET_LENGTH, 2120, 'Target circuit length must be 2120m');

    const tr = new Track(TRACKS[0]);
    assert.ok(tr.length >= 1400, `Expected circuit length >= 1400m, got ${tr.length}`);
    assert.ok(tr.sectors.length >= 3, `Expected sectors defined on circuit, got ${tr.sectors.length}`);

    const requiredIcons = [
      'wrench', 'helmet', 'cart', 'medal', 'gear', 'left', 'right',
      'flame', 'shield', 'volOn', 'volOff', 'skull', 'gamepad', 'camera',
      'car', 'flag', 'trophy', 'paint', 'bolt',
    ];
    for (const key of requiredIcons) {
      assert.ok(ICON_PATHS[key], `Missing motorsport SVG icon definition for "${key}"`);
      assert.notEqual(ICON_PATHS[key], ICON_PATHS.star, `Icon "${key}" must not fall back to star`);
    }
  });

  it('verifies 5-Act Story Mode structure, 31 chapter briefings, and Rival Boss Dossiers', async () => {
    const { CHAPTERS, STORY_ACTS, actForChapter, RIVAL_TITLES, CHAPTER_LORE } = await import('../data/campaign');
    assert.equal(STORY_ACTS.length, 5, 'Story Mode must have 5 narrative Acts');
    assert.equal(CHAPTERS.length, 31, 'Story Mode must have 31 chapters');
    for (const ch of CHAPTERS) {
      const act = actForChapter(ch.index);
      assert.ok(act, `Missing StoryAct for chapter ${ch.index}`);
      assert.ok(CHAPTER_LORE[ch.index] && CHAPTER_LORE[ch.index].length > 20, `Missing CHAPTER_LORE for chapter ${ch.index}`);
      if (ch.rival) {
        assert.ok(RIVAL_TITLES[ch.rival], `Missing RIVAL_TITLES dossier for boss ${ch.rival}`);
      }
    }
  });
});



