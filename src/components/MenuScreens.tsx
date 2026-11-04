// Menu screens, built from the Raserz UI kit (./ui.tsx, styles in src/ui/rz.css). The 3D showroom or the circuit
// stays the backdrop; screens lay text over soft scrims and keep one red action per screen.
import React, { useRef, useState } from 'react';
import { GameEngine, type GaragePreset, type GarageTab, type ShopTab } from '../game/engine';
import { DRIVERS, CARS, HEROES, driverById, carById, type HeroId } from '../data/roster';
import { TRACKS, CONTINENTS, trackById, type Continent } from '../data/tracks';
import {
  CHAPTERS, STORY_ACTS, actForChapter, RIVAL_TITLES, RIVAL_LINES, SAMY_LINES, CHAPTER_LORE, chapterRaces,
  SAMY_FINALE_HP, ALGIERS_CHAPTER, FINAL_CHAPTER,
} from '../data/campaign';
import {
  CLASSES, CLASS_SWAP_COST, UPGRADE_LEVELS, SKIN_PRICES, SKIN_NAMES, STATS, COSMETICS, PAINT_COLORS, upgradeCost,
  type CosmeticSlot,
} from '../data/economy';
import {
  unlockedSection, sectionCleared, chooseHero, crew, carLevels, carHP, newCarState, buyUpgrade, swapClass,
  maxClassUnlocked, ownedClasses, carPurchasable, buyCar, ownsSkin, buySkin, wearSkin, buyCosmetic, equipCosmetic,
} from '../core/profile';
import { playerRace, standings, isFinished, type Tournament } from '../core/tournament';
import { fmtTime } from '../ui/hud';
import { CountryFlag, GameIcon } from './Icons';
import type { Format } from '../game/race';
import { DriverTelemetryChart } from './DriverTelemetryChart';
import {
  Brand, Button, Dot, Field, Header, IconButton, KeyHints, Pips, Segmented, Stat, Tabs, Tag, Tile, Wallet, bg,
  hexColor as hex, trackArt,
} from './ui';

interface MenuProps {
  engine: GameEngine;
}

// Quick Race and the circuit browser offer every place, Bejaia included (cups and leagues leave it to the story).
const OPEN_TRACKS = TRACKS;
const CONTINENT_KEYS = Object.keys(CONTINENTS) as Continent[];

const CAM_PRESETS: { id: GaragePreset; label: string }[] = [
  { id: 'auto', label: 'Orbit' }, { id: 'front', label: 'Front' }, { id: 'side', label: 'Side' }, { id: 'rear', label: 'Rear' }, { id: 'driver', label: 'Pilot' },
];
const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'] as const;

const priceLabel = (c: { coins?: number; gold?: number }): string => (c.gold ? `${c.gold.toLocaleString()} gems` : `${(c.coins ?? 0).toLocaleString()} coins`);
const carPrice = (c: { price: { coins: number; gold?: number } }) => priceLabel(c.price);

export function useShowroomDrag(engine: GameEngine) {
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, input, select, a')) return;
      dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.x, dy = e.clientY - dragRef.current.y;
      dragRef.current.x = e.clientX;
      dragRef.current.y = e.clientY;
      engine.stage.dragOrbit(dx, dy);
    },
    onPointerUp: () => { dragRef.current.active = false; },
  };
}

const CameraPresets: React.FC<{ engine: GameEngine }> = ({ engine }) => (
  <div className="rz-seg" style={{ width: 340 }}>
    {CAM_PRESETS.map((c) => (
      <button key={c.id} type="button" className={engine.garagePreset === c.id ? 'on' : ''} onClick={() => engine.setGaragePreset(c.id)}>{c.label}</button>
    ))}
  </div>
);

/** Kept for other screens that still import it: the standard header. */
export const TopBar: React.FC<{ engine: GameEngine; title?: string; subtitle?: string; showCameraControls?: boolean }> = ({ engine, title, subtitle, showCameraControls }) => (
  <Header engine={engine} eyebrow={subtitle} title={title} right={showCameraControls ? <CameraPresets engine={engine} /> : undefined} />
);

// ============================================================================
// Title: the logo, one menu, the car.
// ============================================================================
export const TitleScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const p = engine.profile;
  const track = trackById(engine.quickOpts.track);
  const car = carById(p.selected.car);
  const driver = driverById(p.selected.driver);
  const hp = carHP(p.cars[car.id] ?? newCarState(car.cls));
  const sec = unlockedSection(p);
  const act = actForChapter(sec);
  const curQ = engine.stage.quality;
  const cycleCity = (dir: number) => {
    const idx = OPEN_TRACKS.findIndex((t) => t.id === engine.quickOpts.track);
    const next = OPEN_TRACKS[(idx + dir + OPEN_TRACKS.length) % OPEN_TRACKS.length];
    if (next) { engine.quickOpts.track = next.id; engine.emitChange(); }
  };
  const items: { t: string; c: string; testId: string; go: () => void }[] = [
    { t: 'Race now', c: `${track.city}, instant grid`, testId: 'btn-race-now', go: () => engine.startImmediateRace() },
    { t: 'Story', c: `${act.code} · Chapter ${sec} of ${CHAPTERS.length}`, testId: 'btn-story-mode', go: () => { if (!p.heroChosen) { p.heroChosen = true; engine.save(); } engine.openScreen('campaign'); } },
    { t: 'Quick race', c: `${OPEN_TRACKS.length} cities`, testId: 'btn-quick-race', go: () => engine.openScreen('quick') },
    { t: 'Garage', c: `${CARS.length} cars · ${DRIVERS.length} pilots`, testId: 'btn-garage', go: () => { engine.garageTab = 'cars'; engine.openScreen('garage'); } },
    { t: 'Paddock', c: 'Cups, leagues, online, records', testId: 'btn-paddock', go: () => engine.enterFromTitle() },
  ];
  return (
    <div className="rz-screen rz-scrim-left" {...drag}>
      <header className="rz-header">
        <span className="rz-eyebrow">Raserz Street Series</span>
        <div className="rz-row">
          <button type="button" className="rz-btn sm" onClick={() => engine.setQuality(QUALITY_ORDER[(QUALITY_ORDER.indexOf(curQ) + 1) % QUALITY_ORDER.length])}>
            {curQ} graphics
          </button>
          <IconButton icon="settings" label="Settings" onClick={() => engine.openScreen('settings')} />
        </div>
      </header>
      <main className="rz-col" style={{ justifyContent: 'center', gap: 36, maxWidth: 560 }}>
        <h1 className="rz-h0">RASER<b>Z</b></h1>
        <nav className="rz-menu">
          {items.map((it, i) => (
            <button key={it.t} type="button" data-testid={it.testId} className={i === 0 ? 'on' : ''} onClick={it.go}>
              <span className="t">{it.t}</span><span className="c">{it.c}</span>
            </button>
          ))}
        </nav>
      </main>
      <footer className="rz-spread" style={{ alignItems: 'flex-end' }}>
        <div className="rz-row" style={{ gap: 16 }}>
          <IconButton icon="back" label="Previous city" onClick={() => cycleCity(-1)} />
          <div className="rz-col" style={{ gap: 4, minWidth: 200 }}>
            <span className="rz-eyebrow">Next race</span>
            <span className="rz-row" style={{ gap: 10 }}><CountryFlag emoji={track.flag} className="w-6 h-4" /><span className="rz-h3">{track.city}</span></span>
          </div>
          <IconButton icon="next" label="Next city" onClick={() => cycleCity(1)} />
        </div>
        <div className="rz-col" style={{ gap: 6, alignItems: 'flex-end' }}>
          <span className="rz-eyebrow">{driver.name} · {car.name}</span>
          <span className="rz-num" style={{ fontSize: 40, lineHeight: 1 }}>{hp}<span className="rz-small" style={{ marginLeft: 6 }}>HP</span></span>
          <KeyHints engine={engine} hints={[['ENTER', 'Select'], ['DRAG', 'Turn the car']]} />
        </div>
      </footer>
    </div>
  );
};

// ============================================================================
// Hero choice (first launch)
// ============================================================================
export const HeroScreen: React.FC<MenuProps> = ({ engine }) => {
  const heroes = HEROES.map((id) => driverById(id));
  const selectedId = engine.browsedDriverId || engine.profile.selected.driver;
  const pick = (id: HeroId) => { chooseHero(engine.profile, id); engine.save(); engine.openScreen('main'); };
  return (
    <div className="rz-screen rz-scrim-bottom">
      <Header engine={engine} eyebrow="Your story starts here" title="Choose your driver" right={<CameraPresets engine={engine} />} />
      <div />
      <div className="rz-tiles" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 360px))', justifyContent: 'center' }}>
        {heroes.map((h) => (
          <Tile key={h.id} title={h.name} caption={`Ultimate: ${h.ultimateName}`} eyebrow="Hero" image={`ui/heroes/${h.id}.webp`}
            on={selectedId === h.id} style={{ minHeight: 360 }} onClick={() => engine.focusDriver(h.id)} onDoubleClick={() => pick(h.id as HeroId)} />
        ))}
        <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'center' }}>
          <Button kind="primary" size="lg" onClick={() => pick(selectedId as HeroId)}>Drive as {driverById(selectedId).name}</Button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Paddock hub: the loadout and five big doors.
// ============================================================================
export const MainHubScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const p = engine.profile;
  const driver = driverById(p.selected.driver);
  const car = carById(p.selected.car);
  const hp = carHP(p.cars[car.id] ?? newCarState(car.cls));
  const sec = unlockedSection(p);
  const chapter = CHAPTERS[Math.min(CHAPTERS.length - 1, sec - 1)];
  const act = actForChapter(sec);
  const qt = trackById(engine.quickOpts.track);

  const cycleCar = (dir: number) => {
    const owned = CARS.filter((c) => Boolean(p.cars[c.id]));
    if (owned.length <= 1) { engine.garageTab = 'cars'; engine.openScreen('garage'); return; }
    const next = owned[(owned.findIndex((c) => c.id === car.id) + dir + owned.length) % owned.length];
    if (next) { p.selected.car = next.id; engine.browsedCarId = next.id; engine.save(); void engine.updateShowroom('garage', p.selected.driver); }
  };
  const cycleDriver = (dir: number) => {
    const roster = crew(p).map((id) => driverById(id));
    if (roster.length <= 1) { engine.garageTab = 'drivers'; engine.openScreen('garage'); return; }
    const next = roster[(roster.findIndex((d) => d.id === driver.id) + dir + roster.length) % roster.length];
    if (next) { p.selected.driver = next.id; engine.browsedDriverId = next.id; engine.save(); void engine.updateShowroom('garage', next.id); }
  };
  const garage = (tab: GarageTab) => { engine.garageTab = tab; engine.openScreen('garage'); };

  return (
    <div className="rz-screen rz-scrim-bottom" {...drag}>
      <header className="rz-header">
        <div className="rz-row" style={{ gap: 20 }}>
          <Brand onClick={() => engine.openScreen('title')} />
          <CameraPresets engine={engine} />
        </div>
        <div className="rz-row">
          <IconButton icon="league" label="Leagues" onClick={() => engine.openScreen('leagues')} />
          <IconButton icon="online" label="Online" onClick={() => engine.openScreen('online')} />
          <IconButton icon="trophy" label="Records" onClick={() => engine.openScreen('archive')} />
          <IconButton icon="help" label="Controls" onClick={() => engine.openScreen('howto')} />
          <IconButton icon="settings" label="Settings" onClick={() => engine.openScreen('settings')} />
          <Wallet engine={engine} />
        </div>
      </header>
      <div />
      <div className="rz-col" style={{ gap: 18 }}>
        <div className="rz-row" style={{ gap: 28, flexWrap: 'wrap' }}>
          <div className="rz-row">
            <IconButton icon="back" label="Previous car" onClick={() => cycleCar(-1)} />
            <button type="button" className="rz-link" style={{ textAlign: 'left' }} onClick={() => garage('cars')}>
              <span className="rz-eyebrow" style={{ display: 'block', marginBottom: 4 }}>Car · {hp} HP</span>
              <span className="rz-h2" style={{ letterSpacing: '0.01em' }}>{car.name}</span>
            </button>
            <IconButton icon="next" label="Next car" onClick={() => cycleCar(1)} />
          </div>
          <div className="rz-row">
            <IconButton icon="back" label="Previous driver" onClick={() => cycleDriver(-1)} />
            <button type="button" className="rz-link" style={{ textAlign: 'left' }} onClick={() => garage('drivers')}>
              <span className="rz-eyebrow" style={{ display: 'block', marginBottom: 4 }}><Dot color={driver.colors.paint} /> Driver · tier {driver.tier}</span>
              <span className="rz-h2">{driver.name}</span>
            </button>
            <IconButton icon="next" label="Next driver" onClick={() => cycleDriver(1)} />
          </div>
          <Button size="sm" icon="paint" onClick={() => garage('cosmetics')}>Paint and finish</Button>
        </div>
        <div className="rz-tiles" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          <Tile hero title="Story" eyebrow={`${act.code} · Ch. ${sec}`} caption={`${chapter.title} · ${chapter.cls} HP`} image={trackArt(chapter.track)} onClick={() => engine.openScreen('campaign')} />
          <Tile title="Quick race" eyebrow={`${OPEN_TRACKS.length} cities`} caption={qt.city} image={trackArt(qt.id) ?? 'ui/tiles/quick.webp'} onClick={() => engine.openScreen('quick')} />
          <Tile title="Garage" eyebrow={`${CARS.length} cars`} caption="Buy, tune, paint" image={`ui/cars/${car.id}.webp`} onClick={() => garage('cars')} />
          <Tile title="Drivers" eyebrow={`${crew(p).length} of ${DRIVERS.length} in your crew`} caption="Suits and ultimates" image={p.selected.driver === 'eva' || p.selected.driver === 'leo' ? `ui/heroes/${p.selected.driver}.webp` : 'ui/tiles/garage.webp'} onClick={() => garage('drivers')} />
          <Tile title="Cups" eyebrow="Grand Prix" caption="Continental cups and the World Cup" image="ui/tiles/worldcup.webp" onClick={() => engine.openScreen('cups')} />
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// Garage: cars, drivers, paint and finish, tuning.
// ============================================================================
export const GarageScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const p = engine.profile;
  const tab = engine.garageTab;
  const [slot, setSlot] = useState<CosmeticSlot>('finish');
  const car = carById(engine.browsedCarId || p.selected.car);
  const ownsCar = Boolean(p.cars[car.id]);
  const carState = p.cars[car.id] ?? newCarState(car.cls);
  const lv = carLevels(carState);
  const hp = carHP(carState);
  const driver = driverById(engine.browsedDriverId || p.selected.driver);
  const unlocked = new Set<string>(crew(p));
  const driverUnlocked = unlocked.has(driver.id);
  const activeSkin = engine.previewSkin ?? (p.skin[driver.id] ?? 0);
  const rivalMeta = RIVAL_TITLES[driver.id];
  const savedPaint = carState.cosmetics.paintColor ? Number(carState.cosmetics.paintColor) : car.paint ?? 0x38bdf8;
  const activePaint = engine.previewPaintColor !== null && engine.previewPaintColor >= 0 ? engine.previewPaintColor : savedPaint;
  const activeFinish = engine.previewCosmetics.finish ?? carState.cosmetics.finish;

  const setTab = (t: GarageTab) => {
    engine.garageTab = t;
    if (t === 'drivers') engine.setGaragePreset('driver');
    else if (engine.garagePreset === 'driver') engine.setGaragePreset('auto');
    void engine.updateShowroom('garage', engine.browsedDriverId);
    engine.emitChange();
  };
  const refresh = () => { engine.save(); void engine.updateShowroom('garage', engine.browsedDriverId); };

  const paint = (
    <div className="rz-swatches">
      {PAINT_COLORS.map((sw) => {
        const c = sw.hex < 0 ? (car.paint ?? 0x38bdf8) : sw.hex;
        return <button key={sw.id} type="button" title={sw.name} aria-label={sw.name} className={`rz-swatch ${activePaint === c ? 'on' : ''}`} style={{ background: hex(c) }} onClick={() => engine.previewPaint(sw.hex)} />;
      })}
    </div>
  );

  return (
    <div className="rz-screen rz-scrim-left" {...drag}>
      <Header engine={engine} eyebrow="Garage" title={tab === 'drivers' ? driver.name : car.name} right={<><CameraPresets engine={engine} /><Button size="sm" icon="shop" onClick={() => engine.openScreen('shop')}>Dealer</Button></>} />
      <div style={{ display: 'flex', minHeight: 0 }}>
        <section className="rz-col" style={{ width: 'min(420px, 100%)', gap: 18, minHeight: 0 }}>
          <Tabs<GarageTab> value={tab} onChange={setTab} options={[
            { id: 'cars', label: 'Cars' }, { id: 'drivers', label: 'Drivers' }, { id: 'cosmetics', label: 'Paint' }, { id: 'tuning', label: 'Tuning' },
          ]} />
          <div className="rz-col rz-scroll" style={{ gap: 18, minHeight: 0 }}>
            {tab === 'cars' && (
              <>
                <div className="rz-spread">
                  <div className="rz-row"><Tag kind="solid">{car.cls} HP class</Tag>{p.selected.car === car.id && <Tag>In use</Tag>}</div>
                  <span className="rz-num" style={{ fontSize: 30 }}>{hp} <span className="rz-small">HP</span></span>
                </div>
                <div className="rz-col" style={{ gap: 14 }}>
                  <Stat label="Top speed" value={((car.feel.speed ?? 1) * 7.2 + lv.speed * 0.45) / 10} text={(((car.feel.speed ?? 1) * 7.2 + lv.speed * 0.45)).toFixed(1)} />
                  <Stat label="Acceleration" value={(car.feel.accel * 7.2 + lv.accel * 0.45) / 10} text={(car.feel.accel * 7.2 + lv.accel * 0.45).toFixed(1)} />
                  <Stat label="Grip" value={(car.feel.handling * 7.2 + lv.handling * 0.45) / 10} text={(car.feel.handling * 7.2 + lv.handling * 0.45).toFixed(1)} />
                  <Stat label="Armour" value={(car.feel.weight * 7 + lv.armor * 0.45) / 10} text={(car.feel.weight * 7 + lv.armor * 0.45).toFixed(1)} />
                </div>
                <Field label="Paint" aside={<button type="button" className="rz-link" onClick={() => setTab('cosmetics')}>All finishes</button>}>{paint}</Field>
                {ownsCar ? (
                  <Button kind={p.selected.car === car.id ? 'ghost' : 'light'} block disabled={p.selected.car === car.id}
                    onClick={() => { p.selected.car = car.id; engine.save(); void engine.updateShowroom('garage', p.selected.driver); }}>
                    {p.selected.car === car.id ? 'In use' : 'Use this car'}
                  </Button>
                ) : (
                  <Button kind="primary" block disabled={!carPurchasable(p, car)}
                    onClick={() => { if (buyCar(p, car.id)) { p.selected.car = car.id; engine.save(); void engine.updateShowroom('garage', p.selected.driver); } }}>
                    {carPurchasable(p, car) ? `Buy · ${carPrice(car)}` : `Unlocks with the ${car.cls} HP class`}
                  </Button>
                )}
              </>
            )}

            {tab === 'drivers' && (
              <>
                <div className="rz-row" style={{ flexWrap: 'wrap' }}>
                  <Dot color={driver.colors.paint} /><Tag kind="solid">Tier {driver.tier}</Tag>
                  {rivalMeta && <Tag kind="red">{rivalMeta.role}</Tag>}
                  {p.selected.driver === driver.id && <Tag>Driving</Tag>}
                </div>
                <div className="rz-spread rz-panel tight">
                  <div className="rz-col" style={{ gap: 4 }}><span className="rz-eyebrow">Ultimate</span><span className="rz-h3">{driver.ultimateName}</span></div>
                  <div className="rz-col" style={{ gap: 4, alignItems: 'flex-end' }}><span className="rz-eyebrow">Rating</span><span className="rz-num" style={{ fontSize: 26 }}>{driver.stat}</span></div>
                </div>
                <DriverTelemetryChart driverId={driver.id} />
                <Field label="Outfit">
                  <div className="rz-col" style={{ gap: 8 }}>
                    {SKIN_NAMES.map((name, idx) => {
                      const owned = ownsSkin(p, driver.id, idx);
                      return (
                        <button key={name} type="button" className={`rz-item ${activeSkin === idx ? 'on' : ''}`}
                          onClick={() => { if (driverUnlocked && owned) { wearSkin(p, driver.id, idx); engine.save(); } engine.focusDriver(driver.id, idx); }}>
                          <span className="rz-grow rz-h3" style={{ fontSize: 16 }}>{name}</span>
                          <span className="rz-small">{owned ? 'Owned' : priceLabel(SKIN_PRICES[idx] ?? {})}</span>
                        </button>
                      );
                    })}
                  </div>
                </Field>
                {!ownsSkin(p, driver.id, activeSkin) && driverUnlocked && (
                  <Button kind="primary" block onClick={() => { if (buySkin(p, driver.id, activeSkin)) { wearSkin(p, driver.id, activeSkin); engine.save(); engine.focusDriver(driver.id, activeSkin); } }}>
                    Buy {SKIN_NAMES[activeSkin]} · {priceLabel(SKIN_PRICES[activeSkin] ?? {})}
                  </Button>
                )}
                {driverUnlocked ? (
                  <Button kind={p.selected.driver === driver.id ? 'ghost' : 'light'} block disabled={p.selected.driver === driver.id}
                    onClick={() => { p.selected.driver = driver.id; if (ownsSkin(p, driver.id, activeSkin)) wearSkin(p, driver.id, activeSkin); engine.save(); engine.focusDriver(driver.id, null); }}>
                    {p.selected.driver === driver.id ? 'Driving' : `Drive as ${driver.name}`}
                  </Button>
                ) : (
                  <p className="rz-body">Beat {driver.name} in the story and they join your crew.</p>
                )}
              </>
            )}

            {tab === 'cosmetics' && (
              <>
                <Field label="Paint · free">{paint}</Field>
                <Segmented<CosmeticSlot> value={slot} onChange={setSlot} options={[
                  { id: 'finish', label: 'Finish' }, { id: 'rims', label: 'Rims' }, { id: 'livery', label: 'Livery' }, { id: 'underglow', label: 'Neon' },
                ]} />
                <div className="rz-col" style={{ gap: 8 }}>
                  {COSMETICS.filter((c) => c.slot === slot).map((item) => {
                    const owned = p.cosmetics.includes(item.id);
                    const equipped = carState.cosmetics[slot] === item.id;
                    const previewing = engine.previewCosmetics[slot] === item.id || equipped;
                    return (
                      <div key={item.id} role="button" tabIndex={0} className={`rz-item ${previewing ? 'on' : ''}`} onClick={() => engine.previewCosmetic(slot, item.id)}>
                        <Dot color={typeof item.look.color === 'number' ? item.look.color : 0xffffff} />
                        <span className="rz-grow">
                          <span className="rz-h3" style={{ fontSize: 16, display: 'block' }}>{item.name}</span>
                          <span className="rz-small">{owned ? (equipped ? 'Fitted' : 'Owned') : priceLabel(item)}</span>
                        </span>
                        {owned ? (
                          <Button size="sm" kind={equipped ? 'ghost' : 'light'} disabled={equipped || !ownsCar}
                            onClick={() => { equipCosmetic(p, car.id, item.id); delete engine.previewCosmetics[slot]; refresh(); }}>{equipped ? 'Fitted' : 'Fit'}</Button>
                        ) : (
                          <Button size="sm" kind="primary" onClick={() => { if (buyCosmetic(p, item.id)) { if (ownsCar) equipCosmetic(p, car.id, item.id); delete engine.previewCosmetics[slot]; refresh(); } }}>Buy</Button>
                        )}
                      </div>
                    );
                  })}
                </div>
                {activeFinish && <span className="rz-small">Previewing: {COSMETICS.find((c) => c.id === activeFinish)?.name ?? 'factory finish'}</span>}
              </>
            )}

            {tab === 'tuning' && (
              <>
                <Field label="Power class">
                  <Segmented<number> tall value={carState.cls} onChange={(cls) => { if (swapClass(p, car.id, cls as never)) refresh(); }}
                    options={CLASSES.map((cls) => {
                      const owned = ownedClasses(carState).includes(cls);
                      const locked = cls > maxClassUnlocked(p) || !ownsCar;
                      return { id: cls, label: `${cls}`, sub: carState.cls === cls ? 'In use' : owned ? 'Owned' : locked ? 'Locked' : `${CLASS_SWAP_COST[cls] ?? 0}`, disabled: locked };
                    })} />
                </Field>
                <div className="rz-col" style={{ gap: 14 }}>
                  {STATS.map((st) => {
                    const cur = lv[st.key];
                    const maxed = cur >= UPGRADE_LEVELS;
                    const cost = maxed ? 0 : upgradeCost(carState.cls, cur + 1);
                    return (
                      <div key={st.key} className="rz-spread rz-panel tight">
                        <div className="rz-col rz-grow" style={{ gap: 10 }}>
                          <div className="rz-spread"><span className="rz-h3" style={{ fontSize: 16 }}>{st.name}</span><span className="rz-small">Level {cur} of {UPGRADE_LEVELS}</span></div>
                          <Pips n={cur} of={UPGRADE_LEVELS} />
                        </div>
                        <Button size="sm" kind={maxed ? 'ghost' : 'light'} disabled={maxed || !ownsCar || p.coins < cost} onClick={() => { if (buyUpgrade(p, car.id, st.key)) engine.save(); }}>
                          {maxed ? 'Max' : cost.toLocaleString()}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </section>
      </div>
      {(tab === 'cars' || tab === 'drivers') ? (
        <div className="rz-carousel">
          {tab === 'cars'
            ? CARS.map((c) => {
              const owned = Boolean(p.cars[c.id]);
              return (
                <button key={c.id} type="button" className={`rz-card ${car.id === c.id ? 'on' : ''}`} style={{ ...bg(`ui/cars/${c.id}.webp`, '#101114'), backgroundSize: 'cover', backgroundPosition: 'center', width: 200, minHeight: 112, justifyContent: 'flex-end', boxShadow: 'inset 0 -60px 50px -20px rgba(5,5,6,0.9)' }}
                  onClick={() => { if (owned) { p.selected.car = c.id; engine.save(); } engine.focusCar(c.id); }}>
                  <span className="rz-h3" style={{ fontSize: 16 }}>{c.name}</span>
                  <span className="rz-small">{p.selected.car === c.id ? 'In use' : owned ? 'Owned' : carPrice(c)} · {carHP(p.cars[c.id] ?? newCarState(c.cls))} HP</span>
                </button>
              );
            })
            : DRIVERS.map((d) => {
              const ok = unlocked.has(d.id);
              return (
                <button key={d.id} type="button" className={`rz-card ${driver.id === d.id ? 'on' : ''}`} onClick={() => { if (ok) { p.selected.driver = d.id; engine.save(); } engine.focusDriver(d.id, null); }}>
                  <span className="rz-spread"><Dot color={d.colors.paint} /><span className="rz-small">Tier {d.tier}</span></span>
                  <span className="rz-h3" style={{ fontSize: 16 }}>{d.name}</span>
                  <span className={`rz-small ${ok ? '' : 'rz-red'}`}>{p.selected.driver === d.id ? 'Driving' : ok ? 'In your crew' : 'Rival'}</span>
                </button>
              );
            })}
        </div>
      ) : <div />}
    </div>
  );
};

// ============================================================================
// Dealer
// ============================================================================
export const ShopScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const p = engine.profile;
  const goTab = (t: ShopTab) => {
    engine.shopTab = t;
    engine.garageTab = ({ cars: 'cars', cosmetics: 'cosmetics', outfits: 'drivers' } as Record<ShopTab, GarageTab>)[t];
    engine.openScreen('garage');
  };
  return (
    <div className="rz-screen rz-scrim-left" {...drag}>
      <Header engine={engine} eyebrow="Dealer" title="Every car" right={<CameraPresets engine={engine} />} />
      <section className="rz-col" style={{ width: 'min(460px, 100%)', minHeight: 0, gap: 16 }}>
        <Tabs<ShopTab> value={engine.shopTab} onChange={goTab} options={[{ id: 'cars', label: 'Cars' }, { id: 'cosmetics', label: 'Finishes' }, { id: 'outfits', label: 'Outfits' }]} />
        <div className="rz-col rz-scroll" style={{ gap: 8, minHeight: 0 }}>
          {CARS.map((c) => {
            const owned = Boolean(p.cars[c.id]);
            const can = carPurchasable(p, c);
            return (
              <div key={c.id} role="button" tabIndex={0} className={`rz-item ${(engine.browsedCarId || p.selected.car) === c.id ? 'on' : ''}`} onClick={() => engine.focusCar(c.id)}>
                <span style={{ ...bg(`ui/cars/${c.id}.webp`), width: 84, height: 50, borderRadius: 4, backgroundSize: 'cover', backgroundPosition: 'center', flex: 'none' }} />
                <span className="rz-grow">
                  <span className="rz-h3" style={{ fontSize: 17, display: 'block' }}>{c.name}</span>
                  <span className="rz-small">{c.cls} HP · acceleration {(c.feel.accel * 10).toFixed(0)} · grip {(c.feel.handling * 10).toFixed(0)}</span>
                </span>
                {owned ? (
                  <Button size="sm" kind={p.selected.car === c.id ? 'ghost' : 'light'} disabled={p.selected.car === c.id} onClick={() => { p.selected.car = c.id; engine.save(); engine.focusCar(c.id); }}>
                    {p.selected.car === c.id ? 'In use' : 'Use'}
                  </Button>
                ) : (
                  <Button size="sm" kind="primary" disabled={!can} onClick={() => { if (buyCar(p, c.id)) { p.selected.car = c.id; engine.save(); engine.focusCar(c.id); } }}>{carPrice(c)}</Button>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <div />
    </div>
  );
};

// ============================================================================
// Quick race: pick a city, set the race, go.
// ============================================================================
export const QuickRaceScreen: React.FC<MenuProps> = ({ engine }) => {
  const [continent, setContinent] = useState<'all' | Continent>('all');
  const tracks = OPEN_TRACKS.filter((t) => continent === 'all' || t.continent === continent);
  const sel = trackById(engine.quickOpts.track);
  const set = (f: () => void) => { f(); engine.emitChange(); };
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow="Quick race" title="Choose a city" />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 380px) minmax(0, 1fr)', gap: 28, minHeight: 0 }}>
        <section className="rz-col" style={{ gap: 20 }}>
          <div className="rz-tile on" style={{ ...bg(trackArt(sel.id), '#14161a'), minHeight: 190, cursor: 'default' }}>
            <span className="rz-tile-top"><span className="rz-eyebrow">{sel.country}</span><CountryFlag emoji={sel.flag} className="w-7 h-5" /></span>
            <span className="t" style={{ fontSize: 34 }}>{sel.city}</span>
            <span className="c">{sel.name}</span>
          </div>
          <Field label="Race"><Segmented<Format> value={engine.quickOpts.format} onChange={(f) => set(() => { engine.quickOpts.format = f; })} options={[{ id: 'standard', label: 'Race' }, { id: 'elimination', label: 'Elimination' }, { id: 'chrono', label: 'Time trial' }]} /></Field>
          <Field label="Power class"><Segmented<number> value={engine.quickOpts.cls} onChange={(c) => set(() => { engine.quickOpts.cls = c as never; })} options={CLASSES.map((c) => ({ id: c, label: `${c}` }))} /></Field>
          <Field label="Laps"><Segmented<number> value={engine.quickOpts.laps} onChange={(l) => set(() => { engine.quickOpts.laps = l; })} options={[3, 5, 7].map((l) => ({ id: l, label: `${l}`, sub: `about ${l} min` }))} tall /></Field>
          <Button kind="primary" size="lg" block icon="flag" testId="btn-launch-race" onClick={() => engine.quickRace()}>Race</Button>
        </section>
        <section className="rz-col" style={{ gap: 16, minHeight: 0 }}>
          <Tabs<'all' | Continent> value={continent} onChange={setContinent} options={[{ id: 'all', label: 'All' }, ...CONTINENT_KEYS.map((c) => ({ id: c, label: CONTINENTS[c].name }))]} />
          <div className="rz-tiles rz-scroll" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', alignContent: 'start', minHeight: 0 }}>
            {tracks.map((tr) => {
              const best = engine.profile.stats.bestLaps[tr.id];
              return (
                <Tile key={tr.id} title={tr.city} caption={best ? `Best lap ${fmtTime(best)}` : tr.country} image={trackArt(tr.id)} on={tr.id === sel.id}
                  corner={<CountryFlag emoji={tr.flag} className="w-6 h-4" />} style={{ minHeight: 124 }}
                  onClick={() => { engine.quickOpts.track = tr.id; void engine.updateShowroom('track', tr.id); engine.emitChange(); }}
                  onDoubleClick={() => { engine.quickOpts.track = tr.id; engine.quickRace(); }} />
              );
            })}
          </div>
        </section>
      </div>
      <KeyHints engine={engine} hints={[['ENTER', 'Race'], ['ESC', 'Back']]} />
    </div>
  );
};

// ============================================================================
// Story
// ============================================================================
const rivalQuote = (rival: string | undefined, track: string): string =>
  rival ? (rival === 'samy' ? (track === 'bejaia' ? SAMY_LINES.bejaia : SAMY_LINES.algiers) : RIVAL_LINES[rival] ?? '') : '';

export const CampaignScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  const maxSec = unlockedSection(p);
  const defaultAct = actForChapter(maxSec);
  const [actId, setActId] = useState<number>(defaultAct.id);
  const [focusIdx, setFocusIdx] = useState<number>(maxSec);
  const act = STORY_ACTS.find((a) => a.id === actId) ?? defaultAct;
  const chapters = CHAPTERS.filter((ch) => ch.index >= act.chapters[0] && ch.index <= act.chapters[1]);
  const focus = CHAPTERS[focusIdx - 1] ?? CHAPTERS[maxSec - 1] ?? CHAPTERS[0];
  const rival = focus.rival ? driverById(focus.rival) : null;
  const rivalMeta = focus.rival ? RIVAL_TITLES[focus.rival] : null;
  const quote = rivalQuote(focus.rival, focus.track);
  const unlockedFocus = focus.index <= maxSec;
  const cleared = sectionCleared(p, focus.index);
  const open = (i: number) => { engine.section = i; engine.openScreen('section'); };
  const continueStory = () => {
    const ch = CHAPTERS[maxSec - 1] ?? CHAPTERS[0];
    engine.section = ch.index;
    engine.campaignRace(ch.index, Math.min(ch.races, sectionCleared(p, ch.index) + 1));
  };
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow={`Story · ${act.code}`} title={act.title}
        right={<Button kind="primary" icon="flag" onClick={continueStory}>Continue · chapter {maxSec}</Button>} />
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.5fr) minmax(300px, 1fr)', gap: 28, minHeight: 0 }}>
        <section className="rz-col" style={{ gap: 16, minHeight: 0 }}>
          <Tabs<string> value={String(act.id)} onChange={(v) => { const a = STORY_ACTS.find((x) => String(x.id) === v)!; setActId(a.id); setFocusIdx(Math.min(Math.max(maxSec, a.chapters[0]), a.chapters[1])); }}
            options={STORY_ACTS.map((a) => ({ id: String(a.id), label: `${a.code} · ${a.cls} HP` }))} />
          <p className="rz-body" style={{ maxWidth: 720 }}>{act.synopsis} <span className="rz-dim">Reward: {act.rewardLabel}.</span></p>
          <div className="rz-tiles rz-scroll" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', alignContent: 'start', minHeight: 0 }}>
            {chapters.map((ch) => {
              const ok = ch.index <= maxSec;
              const done = sectionCleared(p, ch.index);
              const boss = p.campaign.bosses.includes(ch.index);
              const r = ch.rival ? driverById(ch.rival) : null;
              return (
                <Tile key={ch.index} title={ch.title} image={trackArt(ch.track)} on={focus.index === ch.index} locked={!ok} style={{ minHeight: 150 }}
                  eyebrow={`Ch. ${ch.index} · ${ch.index === FINAL_CHAPTER ? SAMY_FINALE_HP : ch.cls} HP`}
                  corner={boss ? <Tag kind="solid">Won</Tag> : <span className="rz-small">{done}/{ch.races}</span>}
                  caption={r ? `Rival: ${r.name}` : trackById(ch.track).city}
                  onClick={() => setFocusIdx(ch.index)} onDoubleClick={() => open(ch.index)} />
              );
            })}
          </div>
        </section>
        <aside className="rz-col rz-scroll" style={{ gap: 18, minHeight: 0 }}>
          <div className="rz-col" style={{ gap: 6 }}>
            <span className="rz-eyebrow">Chapter {focus.index} · {trackById(focus.track).city}, {trackById(focus.track).country}</span>
            <h2 className="rz-h1">{focus.title}</h2>
          </div>
          <p className="rz-body">{CHAPTER_LORE[focus.index] ?? act.synopsis}</p>
          {rival ? (
            <div className="rz-panel rz-col" style={{ gap: 12 }}>
              <div className="rz-spread"><span className="rz-eyebrow red">Rival</span><span className="rz-small">Tier {rival.tier} · rating {rival.stat}</span></div>
              <div className="rz-row"><Dot color={rival.colors.paint} /><span className="rz-h2">{rival.name}</span></div>
              {rivalMeta && <span className="rz-small">{rivalMeta.role} · {rivalMeta.style}</span>}
              <span className="rz-small">Ultimate: <b style={{ color: 'var(--rz-text)' }}>{rival.ultimateName}</b></span>
              {quote && <p className="rz-quote">“{quote}”</p>}
            </div>
          ) : (
            <div className="rz-panel"><span className="rz-eyebrow">Qualifier</span><p className="rz-body" style={{ marginTop: 8 }}>A full twelve-car grid. Clear all {focus.races} races in {trackById(focus.track).city} to meet the next rival.</p></div>
          )}
          {unlockedFocus
            ? <Button kind="light" block onClick={() => open(focus.index)}>Open chapter · {cleared}/{focus.races} done</Button>
            : <p className="rz-small">Finish chapter {focus.index - 1} to open this one.</p>}
        </aside>
      </div>
      <div />
    </div>
  );
};

export const SectionScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  const sec = engine.section;
  const ch = CHAPTERS[sec - 1] ?? CHAPTERS[0];
  const act = actForChapter(ch.index);
  const races = chapterRaces(ch);
  const rival = ch.rival ? driverById(ch.rival) : null;
  const rivalMeta = ch.rival ? RIVAL_TITLES[ch.rival] : null;
  const done = sectionCleared(p, sec);
  const quote = rivalQuote(ch.rival, ch.track);
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow={`${act.code} · chapter ${ch.index} · ${sec === FINAL_CHAPTER ? `${SAMY_FINALE_HP} HP finale` : `${ch.cls} HP`}`} title={ch.title} />
      <div className="rz-col" style={{ gap: 24, justifyContent: 'center', maxWidth: 1280, width: '100%', margin: '0 auto' }}>
        <div className="rz-spread" style={{ alignItems: 'flex-start', gap: 32, flexWrap: 'wrap' }}>
          <div className="rz-col" style={{ gap: 10, maxWidth: 640 }}>
            <div className="rz-row">{sec === ALGIERS_CHAPTER && <Tag kind="redsolid">Home showdown</Tag>}<Tag>{done} of {ch.races} done</Tag></div>
            <p className="rz-body">{CHAPTER_LORE[ch.index] ?? act.synopsis}</p>
          </div>
          {rival && (
            <div className="rz-panel rz-col" style={{ gap: 8, minWidth: 300 }}>
              <span className="rz-eyebrow red">Final race rival</span>
              <div className="rz-row"><Dot color={rival.colors.paint} /><span className="rz-h2">{rival.name}</span></div>
              <span className="rz-small">{rivalMeta ? `${rivalMeta.role} · ` : ''}ultimate {rival.ultimateName}</span>
              {quote && <p className="rz-quote">“{quote}”</p>}
            </div>
          )}
        </div>
        <div className="rz-tiles" style={{ gridTemplateColumns: `repeat(${Math.min(races.length, 5)}, minmax(0, 1fr))` }}>
          {races.map((r) => {
            const tr = trackById(r.track);
            const cleared = r.index <= done;
            const ready = r.index === 1 || r.index - 1 <= done;
            const boss = r.format === 'boss';
            return (
              <div key={r.index} className="rz-col" style={{ gap: 10 }}>
                <Tile title={tr.city} image={trackArt(r.track)} hero={boss && ready} locked={!ready} style={{ minHeight: 170 }}
                  eyebrow={boss ? 'Rival duel' : `Race ${r.index}`} corner={cleared ? <GameIcon name="check" className="w-4 h-4" /> : <CountryFlag emoji={tr.flag} className="w-6 h-4" />}
                  caption={`${r.format === 'boss' ? 'One on one' : r.format}${r.reverse ? ' · reversed' : ''}`} onClick={() => engine.campaignRace(sec, r.index)} />
                <Button kind={boss ? 'primary' : 'light'} block disabled={!ready} onClick={() => engine.campaignRace(sec, r.index)}>
                  {cleared ? 'Race again' : boss ? 'Challenge' : 'Start'}
                </Button>
              </div>
            );
          })}
        </div>
      </div>
      <div />
    </div>
  );
};

// ============================================================================
// Cups, tournaments, leagues
// ============================================================================
const CUP_ART: Record<string, string> = { africa: 'ui/tiles/continental.webp', europe: 'ui/tiles/continental.webp', asia: 'ui/tiles/intercontinental.webp', americas: 'ui/tiles/intercontinental.webp', oceania: 'ui/tiles/continental.webp' };

export const CupsScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow="Grand Prix" title="Cups" />
      <div className="rz-tiles rz-center" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', maxWidth: 1200, alignSelf: 'center' }}>
        {CONTINENT_KEYS.map((c) => (
          <Tile key={c} title={CONTINENTS[c].name} eyebrow="Knockout cup" caption="Win every round on the continent" image={CUP_ART[c] ?? 'ui/tiles/continental.webp'}
            corner={p.trophies.cups.includes(c) ? <Tag kind="solid">Champion</Tag> : undefined} style={{ minHeight: 200 }}
            onClick={() => engine.newTournament('continental', { continent: c })} />
        ))}
        <Tile hero title="World Cup" eyebrow="The big one" caption="Sixteen drivers, every continent" image="ui/tiles/worldcup.webp" style={{ minHeight: 200 }} onClick={() => engine.newTournament('worldcup', {})} />
      </div>
      <div />
    </div>
  );
};

export const TournamentScreen: React.FC<MenuProps> = ({ engine }) => {
  const t = engine.profile.tournament as Tournament | null;
  if (!t) {
    return (
      <div className="rz-screen rz-scrim-full">
        <Header engine={engine} eyebrow="Tournament" title="No cup running" />
        <div className="rz-center" style={{ display: 'grid', placeItems: 'center' }}><Button kind="light" onClick={() => engine.openScreen('cups')}>Choose a cup</Button></div>
        <div />
      </div>
    );
  }
  const next = playerRace(t);
  const done = isFinished(t);
  const table = standings(t);
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow="Tournament" title={t.title} right={<>
        {!done && next && <Button kind="primary" icon="flag" onClick={() => engine.tournamentRace()}>Start round</Button>}
        <Button size="sm" onClick={() => { engine.dropTournament(); engine.openScreen('cups'); }}>Abandon</Button>
      </>} />
      <section className="rz-col rz-center" style={{ maxWidth: 900, gap: 16, minHeight: 0 }}>
        <h2 className="rz-h2">{done ? `Champion: ${driverById(t.champion || t.player).name}` : next ? `Next round: ${trackById(next.track).city}` : 'Standings'}</h2>
        <div className="rz-col rz-scroll" style={{ gap: 6, minHeight: 0 }}>
          {table.slice(0, 16).map(([id, pts], i) => {
            const d = driverById(id);
            return (
              <div key={id} className={`rz-item ${id === t.player ? 'on' : ''}`} style={{ cursor: 'default' }}>
                <span className="rz-num" style={{ width: 34, fontSize: 18 }}>P{i + 1}</span><Dot color={d.colors.paint} />
                <span className="rz-grow rz-h3" style={{ fontSize: 17 }}>{d.name}</span>
                <span className="rz-num" style={{ fontSize: 18 }}>{pts}<span className="rz-small"> pts</span></span>
              </div>
            );
          })}
        </div>
      </section>
      <div />
    </div>
  );
};

export const LeaguesScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow="Leagues" title={`${engine.leagueOpts.cls} HP · ${engine.leagueOpts.len} races`}
        right={<Button kind="primary" icon="flag" onClick={() => engine.newTournament('league', { cls: engine.leagueOpts.cls, len: engine.leagueOpts.len })}>Start league</Button>} />
      <section className="rz-col rz-center" style={{ maxWidth: 760, gap: 24 }}>
        <Field label="Power class">
          <Segmented<number> tall value={engine.leagueOpts.cls} onChange={(c) => { engine.leagueOpts.cls = c as never; engine.emitChange(); }}
            options={CLASSES.map((c) => ({ id: c, label: `${c} HP`, sub: p.trophies.leagues.includes(c) ? 'Champion' : 'Open' }))} />
        </Field>
        <Field label="Season length">
          <Segmented<number> value={engine.leagueOpts.len} onChange={(l) => { engine.leagueOpts.len = l as never; engine.emitChange(); }} options={[4, 6, 8, 10].map((l) => ({ id: l, label: `${l} races` }))} />
        </Field>
      </section>
      <div />
    </div>
  );
};

// ============================================================================
// Records, online, settings, controls
// ============================================================================
export const ArchiveScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow="Records" title="Your career" />
      <section className="rz-col rz-center" style={{ maxWidth: 1100, gap: 20, minHeight: 0 }}>
        <div className="rz-tiles" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {([['Wins', `${p.stats.wins}`, `of ${p.stats.races} races`], ['Crew', `${crew(p).length}`, `of ${DRIVERS.length} drivers`], ['Garage', `${Object.keys(p.cars).length}`, `of ${CARS.length} cars`]] as const).map(([l, v, s]) => (
            <div key={l} className="rz-panel rz-col" style={{ gap: 6 }}><span className="rz-eyebrow">{l}</span><span className="rz-num" style={{ fontSize: 44, lineHeight: 1 }}>{v}</span><span className="rz-small">{s}</span></div>
          ))}
        </div>
        <span className="rz-eyebrow">Best laps</span>
        <div className="rz-tiles rz-scroll" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 6, minHeight: 0 }}>
          {OPEN_TRACKS.map((tr) => (
            <div key={tr.id} className="rz-item" style={{ cursor: 'default' }}>
              <CountryFlag emoji={tr.flag} className="w-5 h-4" /><span className="rz-grow rz-h3" style={{ fontSize: 16 }}>{tr.city}</span>
              <span className="rz-num" style={{ fontSize: 16 }}>{p.stats.bestLaps[tr.id] ? fmtTime(p.stats.bestLaps[tr.id]) : '—'}</span>
            </div>
          ))}
        </div>
      </section>
      <div />
    </div>
  );
};

export const OnlineScreen: React.FC<MenuProps> = ({ engine }) => {
  const [code, setCode] = useState('');
  const room = engine.online;
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow="Online" title="Race your friends" />
      <section className="rz-col rz-center" style={{ maxWidth: 520, gap: 18 }}>
        <span className="rz-small">{engine.onlineStatus || (room ? `Room ${room.code} · ${room.players.length} players` : 'Host a room and share its code, or join one.')}</span>
        {room && <div className="rz-panel rz-spread"><span className="rz-eyebrow">Room code</span><span className="rz-num" style={{ fontSize: 34, letterSpacing: '0.12em' }}>{room.code}</span></div>}
        <div className="rz-row">
          <Button kind="light" icon="host" block onClick={() => void engine.hostOnline()}>Host a room</Button>
          {room && room.role === 'host' && <Button kind="primary" icon="flag" block onClick={() => engine.startOnline()}>Start race</Button>}
        </div>
        <hr className="rz-divider" />
        <div className="rz-row">
          <input className="rz-input rz-grow" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Room code" aria-label="Room code" />
          <Button icon="join" onClick={() => void engine.joinOnline(code)}>Join</Button>
        </div>
      </section>
      <div />
    </div>
  );
};

export const SettingsScreen: React.FC<MenuProps> = ({ engine }) => {
  const s = engine.profile.settings;
  const q = engine.stage.quality;
  const SPECS: Record<(typeof QUALITY_ORDER)[number], string> = {
    low: 'Fastest, for older phones', medium: 'Bloom, crisp edges', high: 'Ambient occlusion, building shadows', ultra: 'Live reflections, wet-road mirror, 4K shadows',
  };
  return (
    <div className="rz-screen rz-scrim-full">
      <Header engine={engine} eyebrow="Settings" title="Graphics and sound" />
      <section className="rz-col rz-center" style={{ maxWidth: 820, gap: 26 }}>
        <Field label="Graphics quality" aside={<span className="rz-small">Resolution adapts to hold a steady frame rate</span>}>
          <button type="button" className={`rz-item ${s.quality === 'auto' ? 'on' : ''}`} style={{ marginBottom: 8 }} onClick={() => engine.setQuality('auto')}>
            <span className="rz-grow rz-h3" style={{ fontSize: 17 }}>Auto (recommended)</span>
            <span className="rz-small">{s.quality === 'auto' ? `Picked for your graphics chip: ${q}` : 'Match your graphics chip'}</span>
          </button>
          <div className="rz-tiles" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
            {QUALITY_ORDER.map((k) => (
              <button key={k} type="button" className={`rz-item ${s.quality !== 'auto' && q === k ? 'on' : ''}`} style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6, minHeight: 92 }} onClick={() => engine.setQuality(k)}>
                <span className="rz-h3">{k}</span><span className="rz-small">{SPECS[k]}</span>
              </button>
            ))}
          </div>
        </Field>
        <Field label="Driving line" aside={<span className="rz-small">Chevrons on the road turn red where you need to brake</span>}>
          <Segmented<'off' | 'braking' | 'full'> value={s.assist ?? 'braking'} onChange={(a) => engine.setAssist(a)} options={[
            { id: 'off', label: 'Off' }, { id: 'braking', label: 'Braking zones' }, { id: 'full', label: 'Full line' },
          ]} />
        </Field>
        <button type="button" className="rz-item" onClick={() => engine.setMuted(!s.muted)}>
          <GameIcon name={s.muted ? 'mute' : 'sound'} className="w-5 h-5" /><span className="rz-grow rz-h3" style={{ fontSize: 17 }}>Sound</span><span className="rz-small">{s.muted ? 'Off' : 'On'}</span>
        </button>
        <div className="rz-item" style={{ cursor: 'default' }}>
          <GameIcon name="gamepad" className="w-5 h-5" /><span className="rz-grow rz-h3" style={{ fontSize: 17 }}>Controller</span>
          <span className="rz-small">{engine.input.padConnected ? engine.input.padName.slice(0, 32) : 'Plug in or pair a controller'}</span>
        </div>
      </section>
      <div />
    </div>
  );
};

const CONTROLS: [string, string, string][] = [
  ['Throttle and brake', 'R2 / L2', 'W S or arrows'],
  ['Steer', 'Left stick', 'A D or arrows'],
  ['Drift', 'R1', 'Space'],
  ['Nitro', 'Cross / A', 'Shift or F'],
  ['Use pod / ultimate', 'Square / Triangle', 'E / Q'],
  ['Camera', 'Right stick press', 'C'],
  ['Rewind (hold, 3 per race)', 'View / Share', 'Backspace'],
  ['Pause', 'Options', 'Esc or P'],
];

export const HowToScreen: React.FC<MenuProps> = ({ engine }) => (
  <div className="rz-screen rz-scrim-full">
    <Header engine={engine} eyebrow="Controls" title="How to drive" />
    <section className="rz-col rz-center" style={{ maxWidth: 820, gap: 6 }}>
      <div className="rz-spread" style={{ padding: '0 14px 8px' }}><span className="rz-eyebrow rz-grow">Action</span><span className="rz-eyebrow" style={{ width: 200 }}>Controller</span><span className="rz-eyebrow" style={{ width: 180 }}>Keyboard</span></div>
      {CONTROLS.map(([a, pad, kb]) => (
        <div key={a} className="rz-item" style={{ cursor: 'default' }}>
          <span className="rz-grow rz-h3" style={{ fontSize: 16 }}>{a}</span><span className="rz-small" style={{ width: 200 }}>{pad}</span><span className="rz-small" style={{ width: 180 }}>{kb}</span>
        </div>
      ))}
      <p className="rz-small" style={{ marginTop: 14 }}>Slipstream behind a rival, thread past one, or overtake to top up your nitro. Drift through corners for a boost on the exit.</p>
    </section>
    <div />
  </div>
);

// ============================================================================
// Pause and results
// ============================================================================
export const RaceModalOverlay: React.FC<MenuProps> = ({ engine }) => {
  if (engine.mode === 'paused') {
    return (
      <div className="rz-screen rz-scrim-full" style={{ zIndex: 30, placeItems: 'center', gridTemplateRows: '1fr' }}>
        <div className="rz-col" style={{ gap: 10, width: 'min(340px, 100%)' }}>
          <span className="rz-eyebrow" style={{ textAlign: 'center' }}>Paused</span>
          <h2 className="rz-h1" style={{ textAlign: 'center', marginBottom: 14 }}>Race paused</h2>
          <Button kind="light" size="lg" block onClick={() => engine.resume()}>Resume</Button>
          <Button block onClick={() => engine.enterPhoto()}>Photo mode</Button>
          <Button block onClick={() => engine.restartRace()}>Restart</Button>
          <Button block onClick={() => engine.quitRace(false)}>Quit to the paddock</Button>
        </div>
      </div>
    );
  }
  if (engine.mode === 'results' && engine.postRace) {
    const res = engine.postRace;
    return (
      <div className="rz-screen rz-scrim-full" style={{ zIndex: 30 }}>
        <header className="rz-spread">
          <div className="rz-col" style={{ gap: 6 }}><span className="rz-eyebrow">Results</span><h2 className="rz-h1">{res.title}</h2></div>
          <div className="rz-col" style={{ gap: 4, alignItems: 'flex-end' }}>
            <span className="rz-num" style={{ fontSize: 30 }}>+{res.coins.toLocaleString()}<span className="rz-small"> coins</span></span>
            {res.gold > 0 && <span className="rz-num rz-red" style={{ fontSize: 20 }}>+{res.gold} gems</span>}
          </div>
        </header>
        <section className="rz-col rz-scroll rz-center" style={{ gap: 6, maxWidth: 760, minHeight: 0 }}>
          {res.entries.map((row) => (
            <div key={`${row.rank}-${row.name}`} className={`rz-item ${row.isPlayer ? 'on' : ''}`} style={{ cursor: 'default' }}>
              <span className="rz-num" style={{ width: 38, fontSize: 20 }}>P{row.rank}</span><Dot color={row.colorHex} />
              <span className="rz-grow rz-h3" style={{ fontSize: 17 }}>{row.name}</span>
              <span className="rz-num" style={{ fontSize: 17 }}>{row.eliminated ? 'Out' : fmtTime(row.time)}</span>
            </div>
          ))}
        </section>
        <footer className="rz-row" style={{ justifyContent: 'center' }}>
          {res.canRetry && <Button size="lg" onClick={() => engine.restartRace()}>Rematch</Button>}
          <Button kind="primary" size="lg" onClick={() => engine.quitRace(res.canNext)}>Continue</Button>
        </footer>
      </div>
    );
  }
  return null;
};
