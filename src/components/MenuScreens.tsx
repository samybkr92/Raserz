import React, { useRef, useState } from 'react';
import { GameEngine, type GaragePreset, type GarageTab, type ShopTab } from '../game/engine';
import {
  DRIVERS,
  CARS,
  HEROES,
  driverById,
  carById,
  type HeroId,
} from '../data/roster';
import { TRACKS, CONTINENTS, trackById, type Continent } from '../data/tracks';
import {
  CHAPTERS,
  STORY_ACTS,
  actForChapter,
  RIVAL_TITLES,
  RIVAL_LINES,
  SAMY_LINES,
  CHAPTER_LORE,
  chapterRaces,
  SAMY_FINALE_HP,
  ALGIERS_CHAPTER,
  FINAL_CHAPTER,
} from '../data/campaign';
import {
  CLASSES,
  CLASS_SWAP_COST,
  UPGRADE_LEVELS,
  SKIN_PRICES,
  SKIN_NAMES,
  STATS,
  COSMETICS,
  PAINT_COLORS,
  upgradeCost,
  type CosmeticSlot,
} from '../data/economy';
import {
  unlockedSection,
  sectionCleared,
  chooseHero,
  crew,
  carLevels,
  carHP,
  newCarState,
  buyUpgrade,
  swapClass,
  maxClassUnlocked,
  ownedClasses,
  carPurchasable,
  buyCar,
  ownsSkin,
  buySkin,
  wearSkin,
  buyCosmetic,
  equipCosmetic,
} from '../core/profile';
import { playerRace, standings, isFinished, type Tournament } from '../core/tournament';
import { fmtTime } from '../ui/hud';
import { CountryFlag, GameIcon } from './Icons';
import type { Format } from '../game/race';
import { DriverTelemetryChart } from './DriverTelemetryChart';

interface MenuProps {
  engine: GameEngine;
}

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
// Quick Race and the circuit browser offer every place, Bejaia included (cups and leagues leave it to the story).
const OPEN_TRACKS = TRACKS;
const CONTINENT_KEYS = Object.keys(CONTINENTS) as Continent[];

const CAM_PRESETS: { id: GaragePreset; label: string }[] = [
  { id: 'auto', label: 'ORBIT' },
  { id: 'front', label: 'FRONT' },
  { id: 'side', label: 'SIDE' },
  { id: 'rear', label: 'REAR' },
  { id: 'driver', label: 'PILOT' },
];

const QUALITY_ORDER = ['low', 'medium', 'high', 'ultra'] as const;

export const TopBar: React.FC<{
  engine: GameEngine;
  title?: string;
  subtitle?: string;
  showCameraControls?: boolean;
}> = ({ engine, title, subtitle, showCameraControls }) => {
  const p = engine.profile;
  const pad = engine.input.padConnected;
  const labels = engine.input.labels;
  const curQ = engine.stage.quality;

  const cycleQuality = () => {
    const idx = QUALITY_ORDER.indexOf(curQ);
    const next = QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length];
    engine.setQuality(next);
  };

  return (
    <header className="w-full flex flex-wrap items-center justify-between gap-3 z-20 pointer-events-auto">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          data-testid="btn-back"
          onClick={() => engine.back()}
          className="carbon-card hover:border-white px-4 py-2 flex items-center gap-2 font-head font-extrabold text-sm uppercase tracking-wider text-white cursor-pointer transition active:scale-95"
        >
          <GameIcon name="back" className="w-4 h-4 text-[#00e5ff]" />
          <span>BACK</span>
          <span className="font-mono-tech text-[10px] px-1.5 py-0.5 bg-black border border-white/20 text-neutral-300">
            {pad ? labels.back : 'ESC'}
          </span>
        </button>

        {title && (
          <div className="carbon-panel px-4 py-2 flex items-center gap-3 border-l-2 border-l-[#ff1e38]">
            <div className="flex flex-col">
              {subtitle && (
                <span className="font-mono-tech text-[9px] font-bold tracking-[0.28em] text-[#00e5ff] uppercase leading-none mb-0.5">
                  {subtitle}
                </span>
              )}
              <h1 className="font-head font-black text-xl sm:text-2xl uppercase tracking-[0.14em] text-white leading-none">
                {title}
              </h1>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {showCameraControls && (
          <div className="carbon-card p-1 flex items-center gap-1">
            <GameIcon name="camera" className="w-4 h-4 text-[#00e5ff] mx-1.5 hidden sm:inline-block" />
            {CAM_PRESETS.map((c) => {
              const active = engine.garagePreset === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => engine.setGaragePreset(c.id)}
                  className={`px-2.5 py-1 font-mono-tech text-[11px] font-bold tracking-wider uppercase transition cursor-pointer ${
                    active
                      ? 'bg-white text-black'
                      : 'text-neutral-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Quick 1-Click Quality Tier Pill */}
        <button
          type="button"
          onClick={cycleQuality}
          title="Click to cycle 3D Graphics Quality"
          className="carbon-card hover:border-[#00e5ff] px-3 py-1.5 flex items-center gap-1.5 cursor-pointer transition"
        >
          <span className="w-1.5 h-1.5 bg-[#00e5ff]" />
          <span className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-300 uppercase">
            GFX:
          </span>
          <span className="font-mono-tech text-[11px] font-extrabold tracking-wider text-[#00e5ff] uppercase">
            {curQ.toUpperCase()}
          </span>
        </button>

        {pad && (
          <div className="carbon-card px-2.5 py-1.5 hidden md:flex items-center gap-1.5 text-[#00e5ff]">
            <GameIcon name="gamepad" className="w-4 h-4 text-[#00e5ff]" />
            <span className="font-mono-tech text-[10px] font-bold tracking-wider uppercase">
              {engine.input.padBrand.toUpperCase()}
            </span>
          </div>
        )}

        <div className="carbon-card px-3.5 py-1.5 flex items-center gap-3.5">
          <div className="flex items-center gap-1.5 font-mono-tech font-bold text-sm text-white tabular-nums">
            <GameIcon name="coin" className="w-4 h-4 text-[#00e5ff]" />
            <span>{p.coins.toLocaleString()}</span>
          </div>
          <div className="w-px h-4 bg-white/15" />
          <div className="flex items-center gap-1.5 font-mono-tech font-bold text-sm text-white tabular-nums">
            <GameIcon name="gem" className="w-4 h-4 text-[#ff1e38]" />
            <span>{p.gold.toLocaleString()}</span>
          </div>
        </div>
      </div>
    </header>
  );
};

export function useShowroomDrag(engine: GameEngine) {
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({
    active: false,
    x: 0,
    y: 0,
  });

  return {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, input, select, a')) return;
      dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      dragRef.current.x = e.clientX;
      dragRef.current.y = e.clientY;
      engine.stage.dragOrbit(dx, dy);
    },
    onPointerUp: () => {
      dragRef.current.active = false;
    },
  };
}

function carPriceLabel(c: { price: { coins: number; gold?: number } }): string {
  if (c.price.gold && c.price.gold > 0) return `${c.price.gold.toLocaleString()} GEMS`;
  return `${c.price.coins.toLocaleString()} COINS`;
}

// ============================================================================
// 1. TITLE SCREEN (FORZA MOTORSPORT / ASPHALT PURE-BLACK LAUNCHER)
// ============================================================================
export const TitleScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const track = trackById(engine.quickOpts.track);
  const car = carById(engine.profile.selected.car);
  const driver = driverById(engine.profile.selected.driver);
  const hp = carHP(engine.profile.cars[car.id] ?? newCarState(car.cls));
  const curSection = unlockedSection(engine.profile);
  const curAct = actForChapter(curSection);
  const pad = engine.input.padConnected;
  const labels = engine.input.labels;
  const curQ = engine.stage.quality;

  const cycleCity = (dir: number) => {
    const idx = OPEN_TRACKS.findIndex((t) => t.id === engine.quickOpts.track);
    const next = OPEN_TRACKS[(idx + dir + OPEN_TRACKS.length) % OPEN_TRACKS.length];
    if (next) {
      engine.quickOpts.track = next.id;
      engine.emitChange();
    }
  };

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 pointer-events-auto"
      {...drag}
    >
      {/* Top Row: Pure-Black Brand Header + Active Loadout & Ultra Quality Pill */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-3.5 bg-[#ff1e38] skew-x-[-18deg]" />
            <span className="font-mono-tech text-[11px] font-bold tracking-[0.36em] text-neutral-200 uppercase">
              RASERZ STREET SERIES
            </span>
          </div>
          <h1 className="font-head font-black italic text-6xl sm:text-8xl tracking-tight text-white leading-none drop-shadow-[0_12px_36px_rgba(0,0,0,0.98)]">
            RASER<span className="text-[#ff1e38]">Z</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="carbon-panel px-4 py-2 hidden sm:flex items-center gap-3">
            <span
              className="w-3 h-3 border border-white/40"
              style={{ background: hex(driver.colors.paint) }}
            />
            <span className="font-head font-extrabold text-sm uppercase tracking-wider text-white">
              {driver.name}
            </span>
            <span className="text-neutral-600">/</span>
            <span className="font-head font-extrabold text-sm uppercase tracking-wider text-[#00e5ff]">
              {car.name}
            </span>
            <span className="font-mono-tech text-xs font-bold px-2 py-0.5 bg-white text-black">
              {hp} HP
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              const idx = QUALITY_ORDER.indexOf(curQ);
              engine.setQuality(QUALITY_ORDER[(idx + 1) % QUALITY_ORDER.length]);
            }}
            className="carbon-panel hover:border-[#00e5ff] px-3.5 py-2 flex items-center gap-2 cursor-pointer transition"
          >
            <span className="w-2 h-2 bg-[#00e5ff]" />
            <span className="font-mono-tech text-xs font-bold tracking-wider text-white uppercase">
              {curQ.toUpperCase()} GFX
            </span>
          </button>

          <button
            type="button"
            onClick={() => engine.openScreen('settings')}
            className="carbon-panel hover:border-white p-2.5 text-neutral-200 hover:text-white cursor-pointer transition"
            aria-label="Settings"
          >
            <GameIcon name="gear" className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Center 80% of Viewport stays 100% open so the 3D Showroom Car & Pilot shine */}

      {/* Bottom Forza / Asphalt Pure-Black Horizontal Command Dock */}
      <div className="flex flex-col gap-3">
        {/* Active Circuit + Input Telemetry Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="carbon-panel px-4 py-2 flex items-center gap-3 border-l-2 border-l-[#00e5ff]">
            <button
              type="button"
              onClick={() => cycleCity(-1)}
              className="p-1 text-neutral-300 hover:text-white cursor-pointer"
              aria-label="Previous Circuit"
            >
              <GameIcon name="left" className="w-4 h-4" />
            </button>
            <CountryFlag emoji={track.flag} className="w-6 h-4" />
            <div className="flex flex-col min-w-[160px]">
              <span className="font-head font-black text-base uppercase tracking-wider text-white leading-none">
                {track.city} · {track.name}
              </span>
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase mt-0.5">
                4 LAPS · GP CIRCUIT · EST. 3:00
              </span>
            </div>
            <button
              type="button"
              onClick={() => cycleCity(1)}
              className="p-1 text-neutral-300 hover:text-white cursor-pointer"
              aria-label="Next Circuit"
            >
              <GameIcon name="right" className="w-4 h-4" />
            </button>
          </div>

          <div className="carbon-card px-4 py-2 hidden md:flex items-center gap-4 font-mono-tech text-[11px] font-bold tracking-wider text-neutral-300 uppercase">
            {pad ? (
              <>
                <span className="text-white">[{labels.confirm}] SELECT</span>
                <span>[D-PAD / LS] NAVIGATE</span>
                <span>[{labels.cam}] ORBIT 3D</span>
              </>
            ) : (
              <>
                <span className="text-white">[DRAG] ORBIT 3D SHOWROOM</span>
                <span>[ENTER] PADDOCK</span>
                <span>[GAMEPAD] READY</span>
              </>
            )}
          </div>
        </div>

        {/* 5 Pure-Black Forza Command Dock Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <button
            type="button"
            data-testid="btn-race-now"
            onClick={() => engine.startImmediateRace()}
            className="bg-[#ff1e38] hover:bg-[#ff334b] text-white p-4 flex flex-col justify-between text-left cursor-pointer transition shadow-[0_0_32px_rgba(255,30,56,0.45)] group"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-white/90 uppercase">
                INSTANT GRID · {track.city}
              </span>
              <GameIcon name="flag" className="w-5 h-5 text-white group-hover:translate-x-0.5 transition" />
            </div>
            <div className="font-head font-black text-2xl sm:text-3xl uppercase tracking-wider text-white mt-2 leading-none">
              RACE NOW
            </div>
          </button>

          <button
            type="button"
            data-testid="btn-story-mode"
            onClick={() => {
              if (!engine.profile.heroChosen) {
                engine.profile.heroChosen = true;
                engine.save();
              }
              engine.openScreen('campaign');
            }}
            className="carbon-panel hover:border-[#00e5ff] p-4 flex flex-col justify-between text-left cursor-pointer transition group"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase">
                {curAct.code} · CH.{curSection}/31
              </span>
              <GameIcon name="campaign" className="w-5 h-5 text-[#00e5ff] group-hover:translate-x-0.5 transition" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2 leading-none">
              STORY CAREER
            </div>
          </button>

          <button
            type="button"
            data-testid="btn-paddock"
            onClick={() => engine.enterFromTitle()}
            className="carbon-panel hover:border-white p-4 flex flex-col justify-between text-left cursor-pointer transition group"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-300 uppercase">
                WORLD HUB · CUPS
              </span>
              <GameIcon name="trophy" className="w-5 h-5 text-white group-hover:translate-x-0.5 transition" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2 leading-none">
              MAIN PADDOCK
            </div>
          </button>

          <button
            type="button"
            data-testid="btn-garage"
            onClick={() => {
              engine.garageTab = 'cars';
              engine.openScreen('garage');
            }}
            className="carbon-panel hover:border-[#00e5ff] p-4 flex flex-col justify-between text-left cursor-pointer transition group"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase">
                {CARS.length} CHASSIS · {DRIVERS.length} PILOTS
              </span>
              <GameIcon name="car" className="w-5 h-5 text-[#00e5ff]" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2 leading-none">
              GARAGE STUDIO
            </div>
          </button>

          <button
            type="button"
            data-testid="btn-quick-race"
            onClick={() => engine.openScreen('quick')}
            className="carbon-panel hover:border-white p-4 flex flex-col justify-between text-left cursor-pointer transition group col-span-2 sm:col-span-1"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-300 uppercase">
                {OPEN_TRACKS.length} CITIES · 6 REGIONS
              </span>
              <GameIcon name="globe" className="w-5 h-5 text-white" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2 leading-none">
              WORLD CIRCUITS
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2. HERO SELECTION SCREEN
// ============================================================================
export const HeroScreen: React.FC<MenuProps> = ({ engine }) => {
  const heroes = HEROES.map((id) => driverById(id));
  const selectedId = engine.browsedDriverId || engine.profile.selected.driver;

  const pick = (id: HeroId) => {
    chooseHero(engine.profile, id);
    engine.save();
    engine.openScreen('main');
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-5 sm:p-8 pointer-events-auto">
      <TopBar engine={engine} title="SELECT FACTORY PILOT" subtitle="WORLD SERIES ENTRY" showCameraControls />

      <div className="my-auto grid grid-cols-1 md:grid-cols-2 gap-5 max-w-2xl w-full mx-auto">
        {heroes.map((h) => {
          const active = selectedId === h.id;
          return (
            <div
              key={h.id}
              onClick={() => engine.focusDriver(h.id)}
              className={`carbon-panel p-6 flex flex-col justify-between gap-4 cursor-pointer transition ${
                active ? 'border-[#00e5ff] shadow-[0_0_32px_rgba(0,229,255,0.28)]' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span
                    className="font-mono-tech text-[10px] font-bold px-2 py-0.5 uppercase text-white"
                    style={{ background: hex(h.colors.paint) }}
                  >
                    FACTORY HERO
                  </span>
                  <span className="font-mono-tech text-xs font-bold text-[#00e5ff]">
                    RATING {h.stat}
                  </span>
                </div>
                <h2 className="font-head font-black text-3xl uppercase tracking-wider text-white">
                  {h.name}
                </h2>
                <div className="font-mono-tech text-xs font-bold text-neutral-300 uppercase mt-1">
                  ULTIMATE · <span className="text-[#00e5ff]">{h.ultimateName}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  pick(h.id as HeroId);
                }}
                className="w-full py-3 bg-white hover:bg-[#00e5ff] text-black font-head font-black text-base uppercase tracking-wider cursor-pointer transition"
              >
                CONFIRM {h.name}
              </button>
            </div>
          );
        })}
      </div>

      <div className="text-center font-mono-tech text-xs font-bold tracking-widest text-neutral-400 uppercase">
        SELECT A PILOT TO INSPECT ON THE 3D STAGE
      </div>
    </div>
  );
};

// ============================================================================
// 3. MAIN HUB PADDOCK (PURE-BLACK FORZA COMMAND DOCK + OPEN 3D SHOWROOM)
// ============================================================================
export const MainHubScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const p = engine.profile;
  const driver = driverById(p.selected.driver);
  const car = carById(p.selected.car);
  const carState = p.cars[car.id] ?? newCarState(car.cls);
  const hp = carHP(carState);
  const curSection = unlockedSection(p);
  const chapter = CHAPTERS[Math.min(CHAPTERS.length - 1, curSection - 1)];
  const curAct = actForChapter(curSection);

  const cycleCar = (dir: number) => {
    const owned = CARS.filter((c) => Boolean(p.cars[c.id]));
    if (owned.length <= 1) {
      engine.garageTab = 'cars';
      engine.openScreen('garage');
      return;
    }
    const idx = owned.findIndex((c) => c.id === car.id);
    const next = owned[(idx + dir + owned.length) % owned.length];
    if (next) {
      p.selected.car = next.id;
      engine.browsedCarId = next.id;
      engine.save();
      void engine.updateShowroom('garage', p.selected.driver);
    }
  };

  const cycleDriver = (dir: number) => {
    const roster = crew(p).map((id) => driverById(id));
    if (roster.length <= 1) {
      engine.garageTab = 'drivers';
      engine.openScreen('garage');
      return;
    }
    const idx = roster.findIndex((d) => d.id === driver.id);
    const next = roster[(idx + dir + roster.length) % roster.length];
    if (next) {
      p.selected.driver = next.id;
      engine.browsedDriverId = next.id;
      engine.save();
      void engine.updateShowroom('garage', next.id);
    }
  };

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 pointer-events-auto"
      {...drag}
    >
      {/* Top Pure-Black Console Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => engine.openScreen('title')}
            className="carbon-panel px-4 py-2 flex items-center gap-2.5 cursor-pointer hover:border-white transition border-l-2 border-l-[#ff1e38]"
          >
            <span className="font-head font-black italic text-2xl tracking-wider text-white">
              RASER<span className="text-[#ff1e38]">Z</span>
            </span>
          </button>

          <div className="carbon-card p-1 hidden lg:flex items-center gap-1">
            {CAM_PRESETS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => engine.setGaragePreset(c.id)}
                className={`px-2.5 py-1 font-mono-tech text-[10px] font-bold uppercase cursor-pointer transition ${
                  engine.garagePreset === c.id
                    ? 'bg-white text-black'
                    : 'text-neutral-300 hover:text-white'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Quick Utility Blades + Currency */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => engine.openScreen('leagues')}
            className="carbon-card hover:border-white px-3 py-1.5 flex items-center gap-1.5 font-head font-bold text-xs uppercase tracking-wider text-neutral-200 cursor-pointer"
          >
            <GameIcon name="league" className="w-4 h-4 text-[#00e5ff]" />
            <span>LEAGUES</span>
          </button>
          <button
            type="button"
            onClick={() => engine.openScreen('online')}
            className="carbon-card hover:border-white px-3 py-1.5 flex items-center gap-1.5 font-head font-bold text-xs uppercase tracking-wider text-neutral-200 cursor-pointer"
          >
            <GameIcon name="online" className="w-4 h-4 text-[#00e5ff]" />
            <span>ONLINE</span>
          </button>
          <button
            type="button"
            onClick={() => engine.openScreen('archive')}
            className="carbon-card hover:border-white px-3 py-1.5 flex items-center gap-1.5 font-head font-bold text-xs uppercase tracking-wider text-neutral-200 cursor-pointer"
          >
            <GameIcon name="medal" className="w-4 h-4 text-[#00e5ff]" />
            <span>RECORDS</span>
          </button>
          <button
            type="button"
            onClick={() => engine.openScreen('howto')}
            className="carbon-card hover:border-white p-2 text-neutral-200 cursor-pointer"
            aria-label="Controls"
          >
            <GameIcon name="gamepad" className="w-4 h-4 text-[#00e5ff]" />
          </button>
          <button
            type="button"
            onClick={() => engine.openScreen('settings')}
            className="carbon-card hover:border-white p-2 text-neutral-200 cursor-pointer"
            aria-label="Settings"
          >
            <GameIcon name="gear" className="w-4 h-4 text-white" />
          </button>

          <div className="carbon-card px-3.5 py-1.5 flex items-center gap-3">
            <div className="flex items-center gap-1.5 font-mono-tech font-bold text-sm text-white tabular-nums">
              <GameIcon name="coin" className="w-4 h-4 text-[#00e5ff]" />
              <span>{p.coins.toLocaleString()}</span>
            </div>
            <div className="w-px h-4 bg-white/15" />
            <div className="flex items-center gap-1.5 font-mono-tech font-bold text-sm text-white tabular-nums">
              <GameIcon name="gem" className="w-4 h-4 text-[#ff1e38]" />
              <span>{p.gold.toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Console Area: Active Loadout Bar + 5 Primary Mode Blades */}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {/* Active Chassis Switcher */}
            <div className="carbon-panel px-3 py-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => cycleCar(-1)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <GameIcon name="left" className="w-4 h-4" />
              </button>
              <div
                onClick={() => {
                  engine.garageTab = 'cars';
                  engine.openScreen('garage');
                }}
                className="cursor-pointer px-1"
              >
                <div className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase">
                  CHASSIS · {hp} HP
                </div>
                <div className="font-head font-extrabold text-lg uppercase tracking-wider text-white leading-none">
                  {car.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => cycleCar(1)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <GameIcon name="right" className="w-4 h-4" />
              </button>
            </div>

            {/* Active Pilot Switcher */}
            <div className="carbon-panel px-3 py-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => cycleDriver(-1)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <GameIcon name="left" className="w-4 h-4" />
              </button>
              <span
                className="w-3.5 h-3.5 border border-white/30"
                style={{ background: hex(driver.colors.paint) }}
              />
              <div
                onClick={() => {
                  engine.garageTab = 'drivers';
                  engine.openScreen('garage');
                }}
                className="cursor-pointer px-1"
              >
                <div className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-300 uppercase">
                  PILOT · TIER {driver.tier}
                </div>
                <div className="font-head font-extrabold text-lg uppercase tracking-wider text-white leading-none">
                  {driver.name}
                </div>
              </div>
              <button
                type="button"
                onClick={() => cycleDriver(1)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <GameIcon name="right" className="w-4 h-4" />
              </button>
            </div>

            {/* Direct Paint/Matière Button */}
            <button
              type="button"
              onClick={() => {
                engine.garageTab = 'cosmetics';
                engine.openScreen('garage');
              }}
              className="carbon-card hover:border-[#00e5ff] px-3.5 py-2.5 flex items-center gap-2 font-head font-bold text-sm uppercase tracking-wider text-[#00e5ff] cursor-pointer transition"
            >
              <GameIcon name="paint" className="w-4 h-4" />
              <span>PAINT & MATIÈRE</span>
            </button>
          </div>
        </div>

        {/* 5 Primary Pure-Black Console Navigation Blades */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => engine.openScreen('campaign')}
            className="carbon-panel hover:border-[#ff1e38] p-4 flex flex-col justify-between text-left cursor-pointer transition group border-t-2 border-t-[#ff1e38]"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase">
                {curAct.code} · CH.{curSection} ({chapter.cls} HP)
              </span>
              <GameIcon name="campaign" className="w-5 h-5 text-[#ff1e38] group-hover:translate-x-0.5 transition" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2">
              STORY CAREER
            </div>
          </button>

          <button
            type="button"
            onClick={() => engine.openScreen('quick')}
            className="bg-white hover:bg-[#00e5ff] text-black p-4 flex flex-col justify-between text-left cursor-pointer transition shadow-[0_0_28px_rgba(255,255,255,0.2)]"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-800 uppercase">
                30 CIRCUITS · 3 MIN
              </span>
              <GameIcon name="flag" className="w-5 h-5 text-black" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-black mt-2">
              QUICK RACE
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              engine.garageTab = 'cars';
              engine.openScreen('garage');
            }}
            className="carbon-panel hover:border-[#00e5ff] p-4 flex flex-col justify-between text-left cursor-pointer transition group"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase">
                {CARS.length} CHASSIS · DYNO
              </span>
              <GameIcon name="car" className="w-5 h-5 text-[#00e5ff]" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2">
              GARAGE
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              engine.garageTab = 'drivers';
              engine.openScreen('garage');
            }}
            className="carbon-panel hover:border-white p-4 flex flex-col justify-between text-left cursor-pointer transition group"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-300 uppercase">
                {DRIVERS.length} PILOTS · SUITS
              </span>
              <GameIcon name="helmet" className="w-5 h-5 text-white" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2">
              PILOTS
            </div>
          </button>

          <button
            type="button"
            onClick={() => engine.openScreen('cups')}
            className="carbon-panel hover:border-[#00e5ff] p-4 flex flex-col justify-between text-left cursor-pointer transition group col-span-2 sm:col-span-1"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase">
                GRAND PRIX
              </span>
              <GameIcon name="trophy" className="w-5 h-5 text-[#00e5ff]" />
            </div>
            <div className="font-head font-black text-2xl uppercase tracking-wider text-white mt-2">
              CUPS & SHOP
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 4. GARAGE & PILOTS SHOWROOM (PURE-BLACK STUDIO + BOTTOM CAROUSEL)
// ============================================================================
export const GarageScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const p = engine.profile;
  const tab = engine.garageTab;
  const [slot, setSlot] = useState<CosmeticSlot>('finish');
  const carouselRef = useRef<HTMLDivElement>(null);

  const previewCarId = engine.browsedCarId || p.selected.car;
  const car = carById(previewCarId);
  const ownsSelectedCar = Boolean(p.cars[car.id]);
  const carState = p.cars[car.id] ?? newCarState(car.cls);
  const lv = carLevels(carState);
  const hp = carHP(carState);

  const previewDriverId = engine.browsedDriverId || p.selected.driver;
  const driver = driverById(previewDriverId);
  const unlockedDrivers = new Set<string>(crew(p));
  const isDriverUnlocked = unlockedDrivers.has(driver.id);
  const activeSkin = engine.previewSkin ?? (p.skin[driver.id] ?? 0);
  const rivalMeta = RIVAL_TITLES[driver.id];

  const setTab = (t: GarageTab) => {
    engine.garageTab = t;
    if (t === 'drivers') {
      engine.setGaragePreset('driver');
      void engine.updateShowroom('garage', engine.browsedDriverId);
    } else if (engine.garagePreset === 'driver') {
      engine.setGaragePreset('auto');
      void engine.updateShowroom('garage', engine.browsedDriverId);
    } else {
      void engine.updateShowroom('garage', engine.browsedDriverId);
      engine.emitChange();
    }
  };

  const scrollCarousel = (dir: number) => {
    if (!carouselRef.current) return;
    carouselRef.current.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const TABS: { id: GarageTab; label: string; icon: string }[] = [
    { id: 'cars', label: `CHASSIS (${CARS.length})`, icon: 'car' },
    { id: 'drivers', label: `PILOTS (${DRIVERS.length})`, icon: 'helmet' },
    { id: 'cosmetics', label: 'PAINT & MATIÈRE', icon: 'paint' },
    { id: 'tuning', label: 'DYNO & CLASS', icon: 'wrench' },
  ];

  const savedPaintNum = carState.cosmetics.paintColor
    ? Number(carState.cosmetics.paintColor)
    : car.paint ?? 0x38bdf8;
  const activePaintHex =
    engine.previewPaintColor !== null && engine.previewPaintColor >= 0
      ? engine.previewPaintColor
      : savedPaintNum;
  const activeFinishId = engine.previewCosmetics.finish ?? carState.cosmetics.finish;

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 pointer-events-auto"
      {...drag}
    >
      {/* Top Header + Pure-Black Tab Bar */}
      <div className="flex flex-col gap-2.5">
        <TopBar engine={engine} title="GARAGE & PILOTS" subtitle="OBSIDIAN TELEMETRY BAY" showCameraControls />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {TABS.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`px-4 py-2 flex items-center gap-2 font-head font-extrabold text-sm uppercase tracking-wider cursor-pointer transition border ${
                    active
                      ? 'bg-white text-black border-white shadow-[0_0_20px_rgba(255,255,255,0.25)]'
                      : 'carbon-card text-neutral-200 hover:text-white'
                  }`}
                >
                  <GameIcon name={t.icon} className="w-4 h-4" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => engine.openScreen('shop')}
            className="carbon-card hover:border-[#00e5ff] px-3.5 py-2 flex items-center gap-2 font-head font-bold text-xs uppercase tracking-wider text-[#00e5ff] cursor-pointer"
          >
            <GameIcon name="cart" className="w-4 h-4" />
            <span>DEALERSHIP</span>
          </button>
        </div>
      </div>

      {/* Middle Area: Left Pure-Black Telemetry Drawer ONLY (Right 68% is completely open for 3D Showroom!) */}
      <div className="my-auto flex items-center justify-between pointer-events-none">
        <div className="w-full max-w-sm carbon-panel p-4 flex flex-col gap-2.5 pointer-events-auto max-h-[65vh] overflow-y-auto border-t-2 border-t-[#00e5ff]">
          {/* TAB 1: CHASSIS INSPECTOR */}
          {tab === 'cars' && (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-white/12 pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tech text-[10px] font-bold px-2 py-0.5 bg-white text-black uppercase">
                      {car.cls} HP BASE
                    </span>
                    <span className="font-mono-tech text-xs font-bold text-[#00e5ff]">
                      {hp} HP DYNO
                    </span>
                  </div>
                  <h2 className="font-head font-black text-2xl uppercase tracking-wider text-white leading-tight mt-1">
                    {car.name}
                  </h2>
                </div>
                {p.selected.car === car.id && (
                  <span className="font-mono-tech text-[10px] font-bold px-2 py-1 bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 uppercase">
                    EQUIPPED
                  </span>
                )}
              </div>

              {/* 4 Clean Telemetry Bars */}
              <div className="flex flex-col gap-1.5">
                {(
                  [
                    { label: 'TOP SPEED', val: (car.feel.speed ?? 1) * 7.2 + lv.speed * 0.45 },
                    { label: 'ACCELERATION', val: car.feel.accel * 7.2 + lv.accel * 0.45 },
                    { label: 'LATERAL GRIP', val: car.feel.handling * 7.2 + lv.handling * 0.45 },
                    { label: 'CHASSIS ARMOR', val: car.feel.weight * 7.0 + lv.armor * 0.45 },
                  ] as const
                ).map((st) => {
                  const pct = Math.min(100, Math.round((st.val / 10) * 100));
                  return (
                    <div key={st.label} className="flex flex-col gap-0.5">
                      <div className="flex justify-between font-mono-tech text-[10px] font-bold uppercase">
                        <span className="text-neutral-400">{st.label}</span>
                        <span className="text-white">{st.val.toFixed(1)} / 10</span>
                      </div>
                      <div className="w-full h-1.5 bg-neutral-900 overflow-hidden">
                        <div className="h-full bg-[#00e5ff]" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Live 3D Paint & Matière Preview Swatches right inside Car Inspector */}
              <div className="border-t border-white/12 pt-2 flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] font-bold tracking-wider text-neutral-400 uppercase">
                    3D PAINT & MATIÈRE PREVIEW
                  </span>
                  <button
                    type="button"
                    onClick={() => setTab('cosmetics')}
                    className="font-mono-tech text-[10px] font-bold text-[#00e5ff] hover:underline uppercase cursor-pointer"
                  >
                    STUDIO →
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {PAINT_COLORS.map((sw) => {
                    const swHex = sw.hex < 0 ? (car.paint ?? 0x38bdf8) : sw.hex;
                    const active = activePaintHex === swHex;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.name}
                        onClick={() => engine.previewPaint(sw.hex)}
                        className={`h-5 border transition cursor-pointer ${
                          active ? 'border-white scale-105' : 'border-white/20 opacity-80 hover:opacity-100'
                        }`}
                        style={{ background: hex(swHex) }}
                      />
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-1 mt-0.5">
                  {COSMETICS.filter((c) => c.slot === 'finish').slice(0, 4).map((fin) => {
                    const active = activeFinishId === fin.id;
                    return (
                      <button
                        key={fin.id}
                        type="button"
                        onClick={() => {
                          engine.previewCosmetic('finish', fin.id);
                          if (ownsSelectedCar && p.cosmetics.includes(fin.id)) {
                            equipCosmetic(p, car.id, fin.id);
                            engine.save();
                          }
                        }}
                        className={`px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase cursor-pointer border ${
                          active
                            ? 'bg-white text-black border-white'
                            : 'bg-black text-neutral-300 border-white/15 hover:border-white/50'
                        }`}
                      >
                        {fin.name.replace(' Finish', '').replace(' Coat', '')}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Single Bold Action Blade */}
              <div className="pt-0.5">
                {ownsSelectedCar ? (
                  <button
                    type="button"
                    onClick={() => {
                      p.selected.car = car.id;
                      engine.save();
                      void engine.updateShowroom('garage', p.selected.driver);
                    }}
                    className={`w-full py-2.5 font-head font-black text-base uppercase tracking-wider cursor-pointer transition ${
                      p.selected.car === car.id
                        ? 'bg-emerald-400 text-black'
                        : 'bg-white hover:bg-[#00e5ff] text-black'
                    }`}
                  >
                    {p.selected.car === car.id ? 'ACTIVE CHASSIS' : 'EQUIP CHASSIS'}
                  </button>
                ) : (
                  (() => {
                    const canBuy = carPurchasable(p, car);
                    return (
                      <button
                        type="button"
                        disabled={!canBuy}
                        onClick={() => {
                          if (buyCar(p, car.id)) {
                            p.selected.car = car.id;
                            engine.save();
                            void engine.updateShowroom('garage', p.selected.driver);
                          }
                        }}
                        className={`w-full py-2.5 font-head font-black text-sm uppercase tracking-wider transition ${
                          canBuy
                            ? 'bg-[#00e5ff] hover:bg-white text-black cursor-pointer'
                            : 'bg-neutral-900 text-neutral-500 border border-white/10 cursor-not-allowed'
                        }`}
                      >
                        {canBuy ? `BUY CHASSIS · ${carPriceLabel(car)}` : `${car.cls} HP CLASS LOCKED`}
                      </button>
                    );
                  })()
                )}
              </div>
            </>
          )}

          {/* TAB 2: PILOTS (PERSONAGES) INSPECTOR */}
          {tab === 'drivers' && (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-white/12 pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3.5 h-3.5 border border-white/30"
                      style={{ background: hex(driver.colors.paint) }}
                    />
                    <span className="font-mono-tech text-[10px] font-bold px-2 py-0.5 bg-white text-black uppercase">
                      TIER {driver.tier}
                    </span>
                    {rivalMeta && (
                      <span className="font-mono-tech text-[10px] font-bold text-[#ff1e38] uppercase">
                        {rivalMeta.role}
                      </span>
                    )}
                  </div>
                  <h2 className="font-head font-black text-3xl uppercase tracking-wider text-white leading-tight mt-1">
                    {driver.name}
                  </h2>
                </div>
                {p.selected.driver === driver.id && (
                  <span className="font-mono-tech text-[10px] font-bold px-2 py-1 bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 uppercase">
                    ACTIVE PILOT
                  </span>
                )}
              </div>

              <div className="carbon-card p-3 flex items-center justify-between">
                <div>
                  <div className="font-mono-tech text-[10px] font-bold text-[#00e5ff] uppercase">
                    ULTIMATE ABILITY
                  </div>
                  <div className="font-head font-extrabold text-lg uppercase text-white">
                    {driver.ultimateName}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono-tech text-[10px] font-bold text-neutral-400 uppercase">
                    RATING
                  </div>
                  <div className="font-mono-tech font-bold text-lg text-white">
                    {driver.stat}
                  </div>
                </div>
              </div>

              {/* Recharts Performance Radar & Benchmark Telemetry */}
              <DriverTelemetryChart driverId={driver.id} />

              {/* 4 Racing Suits / Outfits Selector */}
              <div className="flex flex-col gap-1.5">
                <span className="font-mono-tech text-[10px] font-bold tracking-wider text-neutral-400 uppercase">
                  RACING SUIT / OUTFIT (3D PREVIEW)
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {SKIN_NAMES.map((sName, idx) => {
                    const owned = ownsSkin(p, driver.id, idx);
                    const selected = activeSkin === idx;
                    const priceObj = SKIN_PRICES[idx];
                    const priceStr = priceObj?.gold ? `${priceObj.gold} GEMS` : `${priceObj?.coins ?? 0} COINS`;
                    return (
                      <button
                        key={sName}
                        type="button"
                        onClick={() => {
                          if (isDriverUnlocked && owned) {
                            wearSkin(p, driver.id, idx);
                            engine.save();
                          }
                          engine.focusDriver(driver.id, idx);
                        }}
                        className={`p-2 text-left border transition cursor-pointer ${
                          selected
                            ? 'bg-white text-black border-white'
                            : 'bg-black border-white/12 text-neutral-300 hover:border-white/35'
                        }`}
                      >
                        <div className="font-head font-bold text-xs uppercase truncate">
                          {sName}
                        </div>
                        <div className={`font-mono-tech text-[10px] font-bold uppercase ${selected ? 'text-neutral-800' : 'text-[#00e5ff]'}`}>
                          {owned ? 'OWNED' : priceStr}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Action Blade for Pilot / Suit */}
              <div className="pt-1 flex flex-col gap-2">
                {!ownsSkin(p, driver.id, activeSkin) && isDriverUnlocked && (
                  <button
                    type="button"
                    onClick={() => {
                      if (buySkin(p, driver.id, activeSkin)) {
                        wearSkin(p, driver.id, activeSkin);
                        engine.save();
                        engine.focusDriver(driver.id, activeSkin);
                      }
                    }}
                    className="w-full py-2.5 bg-[#00e5ff] hover:bg-white text-black font-head font-black text-sm uppercase tracking-wider cursor-pointer"
                  >
                    UNLOCK {SKIN_NAMES[activeSkin]} ·{' '}
                    {SKIN_PRICES[activeSkin]?.gold
                      ? `${SKIN_PRICES[activeSkin]?.gold} GEMS`
                      : `${SKIN_PRICES[activeSkin]?.coins ?? 0} COINS`}
                  </button>
                )}

                {isDriverUnlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      p.selected.driver = driver.id;
                      if (ownsSkin(p, driver.id, activeSkin)) {
                        wearSkin(p, driver.id, activeSkin);
                      }
                      engine.save();
                      engine.focusDriver(driver.id, null);
                    }}
                    className={`w-full py-2.5 font-head font-black text-base uppercase tracking-wider cursor-pointer transition ${
                      p.selected.driver === driver.id
                        ? 'bg-emerald-400 text-black'
                        : 'bg-white hover:bg-[#00e5ff] text-black'
                    }`}
                  >
                    {p.selected.driver === driver.id ? 'ACTIVE PILOT' : `SELECT ${driver.name}`}
                  </button>
                ) : (
                  <div className="carbon-card p-3 text-center font-mono-tech text-xs font-bold text-[#ff1e38] uppercase border border-[#ff1e38]/40">
                    DEFEAT {driver.name} IN STORY CAREER TO RECRUIT
                  </div>
                )}
              </div>
            </>
          )}

          {/* TAB 3: PAINT & MATIÈRE STUDIO */}
          {tab === 'cosmetics' && (
            <>
              <div className="flex items-center justify-between border-b border-white/12 pb-2">
                <h2 className="font-head font-black text-2xl uppercase tracking-wider text-white">
                  PAINT & MATIÈRE
                </h2>
                <span className="font-mono-tech text-xs font-bold text-[#00e5ff] uppercase">
                  {car.name}
                </span>
              </div>

              {/* 12 Factory Paint Swatches */}
              <div>
                <div className="font-mono-tech text-[10px] font-bold tracking-wider text-neutral-400 uppercase mb-1.5">
                  BODYWORK PAINT (FREE)
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {PAINT_COLORS.map((sw) => {
                    const swHex = sw.hex < 0 ? (car.paint ?? 0x38bdf8) : sw.hex;
                    const active = activePaintHex === swHex;
                    return (
                      <button
                        key={sw.id}
                        type="button"
                        title={sw.name}
                        onClick={() => engine.previewPaint(sw.hex)}
                        className={`h-7 border transition cursor-pointer ${
                          active ? 'border-white scale-105' : 'border-white/20 opacity-85 hover:opacity-100'
                        }`}
                        style={{ background: hex(swHex) }}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Slot Switcher: MATIÈRE / RIMS / LIVERY / UNDERGLOW */}
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'finish', label: 'MATIÈRE' },
                    { id: 'rims', label: 'RIMS' },
                    { id: 'livery', label: 'LIVERY' },
                    { id: 'underglow', label: 'NEON' },
                  ] as { id: CosmeticSlot; label: string }[]
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSlot(s.id)}
                    className={`py-1.5 font-mono-tech text-[10px] font-bold uppercase cursor-pointer border ${
                      slot === s.id
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-neutral-300 border-white/15'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Items for active slot */}
              <div className="flex flex-col gap-1.5 max-h-52 overflow-y-auto pr-1">
                {COSMETICS.filter((c) => c.slot === slot).map((item) => {
                  const owned = p.cosmetics.includes(item.id);
                  const equipped = carState.cosmetics[slot] === item.id;
                  const previewing = engine.previewCosmetics[slot] === item.id || equipped;
                  const swatchColor =
                    typeof item.look.color === 'number' ? item.look.color : 0x00e5ff;
                  const costLabel = item.gold
                    ? `${item.gold} GEMS`
                    : `${item.coins ?? 0} COINS`;

                  return (
                    <div
                      key={item.id}
                      onClick={() => engine.previewCosmetic(slot, item.id)}
                      className={`p-2.5 border flex items-center justify-between gap-2 cursor-pointer transition ${
                        previewing
                          ? 'bg-white/10 border-[#00e5ff]'
                          : 'bg-black border-white/10 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-5 h-5 shrink-0 border border-white/25"
                          style={{ background: hex(swatchColor) }}
                        />
                        <div className="truncate">
                          <div className="font-head font-bold text-sm uppercase text-white truncate">
                            {item.name}
                          </div>
                          <div className="font-mono-tech text-[10px] font-bold text-neutral-400 uppercase">
                            {owned ? (equipped ? 'EQUIPPED' : 'OWNED') : costLabel}
                          </div>
                        </div>
                      </div>

                      {owned ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (ownsSelectedCar) {
                              equipCosmetic(p, car.id, item.id);
                              delete engine.previewCosmetics[slot];
                              engine.save();
                              void engine.updateShowroom('garage', engine.browsedDriverId);
                            }
                          }}
                          className={`px-3 py-1 font-mono-tech text-[10px] font-bold uppercase cursor-pointer ${
                            equipped
                              ? 'bg-emerald-400 text-black'
                              : 'bg-white text-black'
                          }`}
                        >
                          {equipped ? 'ACTIVE' : 'EQUIP'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (buyCosmetic(p, item.id)) {
                              if (ownsSelectedCar) equipCosmetic(p, car.id, item.id);
                              delete engine.previewCosmetics[slot];
                              engine.save();
                              void engine.updateShowroom('garage', engine.browsedDriverId);
                            }
                          }}
                          className="px-3 py-1 bg-[#00e5ff] hover:bg-white text-black font-mono-tech text-[10px] font-bold uppercase cursor-pointer"
                        >
                          BUY
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {/* TAB 4: DYNO & ENGINE CLASS */}
          {tab === 'tuning' && (
            <>
              <div className="flex items-center justify-between border-b border-white/12 pb-2">
                <div>
                  <h2 className="font-head font-black text-2xl uppercase tracking-wider text-white">
                    DYNO TUNING
                  </h2>
                  <span className="font-mono-tech text-xs font-bold text-[#00e5ff] uppercase">
                    {car.name} · {hp} HP
                  </span>
                </div>
              </div>

              {/* Engine Class Selector */}
              <div>
                <div className="font-mono-tech text-[10px] font-bold tracking-wider text-neutral-400 uppercase mb-1.5">
                  ENGINE POWERTRAIN CLASS
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {CLASSES.map((cls) => {
                    const active = carState.cls === cls;
                    const maxUnl = maxClassUnlocked(p);
                    const ownedCls = ownedClasses(carState).includes(cls);
                    const locked = cls > maxUnl;
                    const cost = CLASS_SWAP_COST[cls] ?? 0;
                    return (
                      <button
                        key={cls}
                        type="button"
                        disabled={locked || !ownsSelectedCar}
                        onClick={() => {
                          if (swapClass(p, car.id, cls)) {
                            engine.save();
                            void engine.updateShowroom('garage', engine.browsedDriverId);
                          }
                        }}
                        className={`p-2 text-center border transition ${
                          active
                            ? 'bg-white text-black border-white font-bold'
                            : locked
                            ? 'bg-black/60 text-neutral-600 border-white/5 cursor-not-allowed'
                            : 'bg-black text-white border-white/15 hover:border-[#00e5ff] cursor-pointer'
                        }`}
                      >
                        <div className="font-head font-black text-base">{cls}</div>
                        <div className="font-mono-tech text-[9px] uppercase">
                          {active ? 'ACTIVE' : ownedCls ? 'OWNED' : locked ? 'LOCKED' : `${cost}`}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4 Subsystem Upgrade Bars */}
              <div className="flex flex-col gap-2">
                {STATS.map((st) => {
                  const curLv = lv[st.key];
                  const maxed = curLv >= UPGRADE_LEVELS;
                  const cost = maxed ? 0 : upgradeCost(carState.cls, curLv + 1);
                  return (
                    <div
                      key={st.key}
                      className="carbon-card p-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex-1">
                        <div className="flex items-center justify-between font-mono-tech text-xs font-bold uppercase mb-1">
                          <span className="text-white">{st.name}</span>
                          <span className="text-[#00e5ff]">
                            LVL {curLv}/{UPGRADE_LEVELS}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {Array.from({ length: UPGRADE_LEVELS }, (_, i) => (
                            <div
                              key={i}
                              className={`h-1.5 ${
                                i < curLv ? 'bg-[#00e5ff]' : 'bg-neutral-800'
                              }`}
                            />
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={maxed || !ownsSelectedCar || p.coins < cost}
                        onClick={() => {
                          if (buyUpgrade(p, car.id, st.key)) {
                            engine.save();
                          }
                        }}
                        className={`px-3 py-2 font-mono-tech text-[10px] font-bold uppercase min-w-[78px] text-center ${
                          maxed
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                            : ownsSelectedCar && p.coins >= cost
                            ? 'bg-white hover:bg-[#00e5ff] text-black cursor-pointer'
                            : 'bg-neutral-900 text-neutral-600 border border-white/10 cursor-not-allowed'
                        }`}
                      >
                        {maxed ? 'MAX' : `${cost}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Horizontal Pure-Black Carousel Strip for Cars (19) or Pilots (23) */}
      {(tab === 'cars' || tab === 'drivers') && (
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => scrollCarousel(-1)}
            className="carbon-panel hover:border-white h-20 px-2.5 flex items-center justify-center text-white cursor-pointer shrink-0"
            aria-label="Scroll Left"
          >
            <GameIcon name="left" className="w-5 h-5" />
          </button>

          <div
            ref={carouselRef}
            className="flex-1 flex items-center gap-2 overflow-x-auto py-1 px-1"
          >
            {tab === 'cars'
              ? CARS.map((c) => {
                  const owned = Boolean(p.cars[c.id]);
                  const equipped = p.selected.car === c.id;
                  const active = car.id === c.id;
                  const cHp = carHP(p.cars[c.id] ?? newCarState(c.cls));
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        if (owned) {
                          p.selected.car = c.id;
                          engine.save();
                        }
                        engine.focusCar(c.id);
                      }}
                      className={`shrink-0 w-40 h-20 p-2.5 flex flex-col justify-between text-left border transition cursor-pointer ${
                        active
                          ? 'bg-white text-black border-white shadow-[0_0_20px_rgba(255,255,255,0.3)]'
                          : 'carbon-card hover:border-white/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="w-3 h-3 border border-white/30"
                          style={{ background: hex(c.paint ?? 0x38bdf8) }}
                        />
                        <span className={`font-mono-tech text-[10px] font-bold ${active ? 'text-neutral-800' : 'text-neutral-300'}`}>
                          {cHp} HP
                        </span>
                      </div>
                      <div className={`font-head font-black text-sm uppercase tracking-wider truncate ${active ? 'text-black' : 'text-white'}`}>
                        {c.name}
                      </div>
                      <div className="font-mono-tech text-[10px] font-bold uppercase">
                        {equipped ? (
                          <span className={active ? 'text-black font-extrabold' : 'text-emerald-400'}>EQUIPPED</span>
                        ) : owned ? (
                          <span className={active ? 'text-neutral-800' : 'text-[#00e5ff]'}>OWNED</span>
                        ) : (
                          <span className={active ? 'text-neutral-700' : 'text-neutral-400'}>{carPriceLabel(c)}</span>
                        )}
                      </div>
                    </button>
                  );
                })
              : DRIVERS.map((d) => {
                  const unlocked = unlockedDrivers.has(d.id);
                  const equipped = p.selected.driver === d.id;
                  const active = driver.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        if (unlocked) {
                          p.selected.driver = d.id;
                          engine.save();
                        }
                        engine.focusDriver(d.id, null);
                      }}
                      className={`shrink-0 w-40 h-20 p-2.5 flex flex-col justify-between text-left border transition cursor-pointer ${
                        active
                          ? 'bg-white text-black border-white shadow-[0_0_20px_rgba(255,255,255,0.3)]'
                          : 'carbon-card hover:border-white/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className="w-3 h-3 border border-white/30"
                          style={{ background: hex(d.colors.paint) }}
                        />
                        <span className={`font-mono-tech text-[9px] font-bold px-1.5 py-0.2 border uppercase ${active ? 'bg-black text-white border-black' : 'bg-black border-white/15 text-[#00e5ff]'}`}>
                          {d.tier}
                        </span>
                      </div>
                      <div className={`font-head font-black text-sm uppercase tracking-wider truncate ${active ? 'text-black' : 'text-white'}`}>
                        {d.name}
                      </div>
                      <div className="font-mono-tech text-[10px] font-bold uppercase">
                        {equipped ? (
                          <span className={active ? 'text-black font-extrabold' : 'text-emerald-400'}>ACTIVE PILOT</span>
                        ) : unlocked ? (
                          <span className={active ? 'text-neutral-800' : 'text-[#00e5ff]'}>READY</span>
                        ) : (
                          <span className="text-[#ff1e38]">RIVAL BOSS</span>
                        )}
                      </div>
                    </button>
                  );
                })}
          </div>

          <button
            type="button"
            onClick={() => scrollCarousel(1)}
            className="carbon-panel hover:border-white h-20 px-2.5 flex items-center justify-center text-white cursor-pointer shrink-0"
            aria-label="Scroll Right"
          >
            <GameIcon name="right" className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 5. DEALERSHIP / SHOP SCREEN (PURE-BLACK 3D SHOWROOM VIEW)
// ============================================================================
export const ShopScreen: React.FC<MenuProps> = ({ engine }) => {
  const drag = useShowroomDrag(engine);
  const p = engine.profile;
  const tab = engine.shopTab;

  const TABS: { id: ShopTab; label: string; icon: string }[] = [
    { id: 'cars', label: 'CHASSIS SHOWROOM', icon: 'car' },
    { id: 'cosmetics', label: 'MATIÈRE & AERO', icon: 'paint' },
    { id: 'outfits', label: 'PILOT SUITS', icon: 'helmet' },
  ];

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 pointer-events-auto"
      {...drag}
    >
      <div className="flex flex-col gap-2.5">
        <TopBar engine={engine} title="MOTORSPORT DEALERSHIP" subtitle="FACTORY WORKS CATALOG" showCameraControls />
        <div className="flex flex-wrap items-center gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                engine.shopTab = t.id;
                const mapGarage: Record<ShopTab, GarageTab> = {
                  cars: 'cars',
                  cosmetics: 'cosmetics',
                  outfits: 'drivers',
                };
                engine.garageTab = mapGarage[t.id];
                engine.openScreen('garage');
              }}
              className={`px-4 py-2 flex items-center gap-2 font-head font-extrabold text-sm uppercase tracking-wider cursor-pointer transition border ${
                tab === t.id
                  ? 'bg-white text-black border-white'
                  : 'carbon-card text-neutral-200 hover:text-white'
              }`}
            >
              <GameIcon name={t.icon} className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Left Dealership Catalog Card while keeping 3D Car open on Right */}
      <div className="my-auto w-full max-w-md carbon-panel p-4 flex flex-col gap-3 max-h-[70vh] overflow-y-auto border-t-2 border-t-[#00e5ff]">
        <div className="font-head font-black text-xl uppercase tracking-wider text-white border-b border-white/12 pb-2">
          FACTORY CHASSIS LINEUP ({CARS.length})
        </div>
        <div className="flex flex-col gap-2">
          {CARS.map((c) => {
            const owned = Boolean(p.cars[c.id]);
            const canBuy = carPurchasable(p, c);
            const active = (engine.browsedCarId || p.selected.car) === c.id;
            return (
              <div
                key={c.id}
                onClick={() => engine.focusCar(c.id)}
                className={`p-3 border flex items-center justify-between gap-3 cursor-pointer transition ${
                  active ? 'bg-white/10 border-[#00e5ff]' : 'carbon-card'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-4 h-8 shrink-0 border border-white/25"
                    style={{ background: hex(c.paint ?? 0x38bdf8) }}
                  />
                  <div className="truncate">
                    <div className="font-head font-extrabold text-base uppercase text-white truncate">
                      {c.name}
                    </div>
                    <div className="font-mono-tech text-[10px] font-bold text-[#00e5ff] uppercase">
                      {c.cls} HP · ACC {(c.feel.accel * 10).toFixed(0)} · HND {(c.feel.handling * 10).toFixed(0)}
                    </div>
                  </div>
                </div>

                {owned ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      p.selected.car = c.id;
                      engine.save();
                      engine.focusCar(c.id);
                    }}
                    className="px-3 py-1.5 bg-emerald-400 text-black font-mono-tech text-[10px] font-bold uppercase cursor-pointer"
                  >
                    {p.selected.car === c.id ? 'ACTIVE' : 'EQUIP'}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={!canBuy}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (buyCar(p, c.id)) {
                        p.selected.car = c.id;
                        engine.save();
                        engine.focusCar(c.id);
                      }
                    }}
                    className={`px-3 py-1.5 font-mono-tech text-[10px] font-bold uppercase ${
                      canBuy
                        ? 'bg-white text-black cursor-pointer'
                        : 'bg-neutral-900 text-neutral-500 cursor-not-allowed'
                    }`}
                  >
                    {carPriceLabel(c)}
                  </button>
                )}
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
// 6. QUICK RACE SCREEN (PURE-BLACK CIRCUIT SELECTOR)
// ============================================================================
export const QuickRaceScreen: React.FC<MenuProps> = ({ engine }) => {
  const [continent, setContinent] = useState<'all' | Continent>('all');
  const tracks = OPEN_TRACKS.filter((t) => continent === 'all' || t.continent === continent);
  const selectedTrack = trackById(engine.quickOpts.track);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/75 pointer-events-auto">
      <TopBar engine={engine} title="QUICK RACE · STREET CIRCUITS" subtitle="30 GLOBAL GRAND PRIX VENUES" />

      <div className="my-auto grid grid-cols-1 lg:grid-cols-12 gap-4 max-h-[82vh] overflow-hidden">
        {/* Left Race Configuration Dock (4 cols) */}
        <div className="lg:col-span-4 carbon-panel p-5 flex flex-col justify-between gap-4 border-t-2 border-t-[#ff1e38]">
          <div className="flex flex-col gap-4">
            {/* Active Selected Track Banner */}
            <div className="carbon-card p-4 flex items-center justify-between gap-3 border-l-2 border-l-[#00e5ff]">
              <div>
                <div className="flex items-center gap-2">
                  <CountryFlag emoji={selectedTrack.flag} className="w-5 h-3.5" />
                  <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase">
                    {selectedTrack.country}
                  </span>
                </div>
                <h2 className="font-head font-black text-3xl uppercase tracking-wider text-white mt-0.5">
                  {selectedTrack.city}
                </h2>
                <div className="font-mono-tech text-[11px] font-bold text-neutral-300 uppercase mt-0.5">
                  2.12 KM · {engine.quickOpts.laps} LAPS · EST. {engine.quickOpts.laps}:00 MIN
                </div>
              </div>
            </div>

            {/* Race Format */}
            <div>
              <div className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                RACE MODE
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['standard', 'elimination', 'chrono'] as Format[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => {
                      engine.quickOpts.format = fmt;
                      engine.emitChange();
                    }}
                    className={`py-2 font-head font-extrabold text-xs uppercase tracking-wider cursor-pointer border ${
                      engine.quickOpts.format === fmt
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-neutral-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>

            {/* Engine Class */}
            <div>
              <div className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                POWERTRAIN CLASS
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {CLASSES.map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => {
                      engine.quickOpts.cls = cls;
                      engine.emitChange();
                    }}
                    className={`py-2 font-head font-extrabold text-sm uppercase cursor-pointer border ${
                      engine.quickOpts.cls === cls
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-neutral-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {cls} HP
                  </button>
                ))}
              </div>
            </div>

            {/* Lap Count (Default 3 Laps = ~3 Minutes) */}
            <div>
              <div className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-400 uppercase mb-1.5">
                RACE DISTANCE
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { laps: 3, label: '3 LAPS (~3M)' },
                  { laps: 5, label: '5 LAPS (~5M)' },
                  { laps: 7, label: '7 LAPS (~7M)' },
                ].map((opt) => (
                  <button
                    key={opt.laps}
                    type="button"
                    onClick={() => {
                      engine.quickOpts.laps = opt.laps;
                      engine.emitChange();
                    }}
                    className={`py-2 font-mono-tech text-[11px] font-bold uppercase cursor-pointer border ${
                      engine.quickOpts.laps === opt.laps
                        ? 'bg-white text-black border-white'
                        : 'bg-black text-neutral-300 border-white/15 hover:border-white/40'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            data-testid="btn-launch-race"
            onClick={() => engine.quickRace()}
            className="w-full py-4 bg-[#ff1e38] hover:bg-[#ff334b] text-white font-head font-black text-2xl uppercase tracking-wider flex items-center justify-center gap-3 cursor-pointer shadow-[0_0_28px_rgba(255,30,56,0.45)]"
          >
            <GameIcon name="flag" className="w-6 h-6" />
            <span>LAUNCH RACE</span>
          </button>
        </div>

        {/* Right Circuit Selector Grid (8 cols) */}
        <div className="lg:col-span-8 carbon-panel p-4 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', ...CONTINENT_KEYS] as ('all' | Continent)[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setContinent(c)}
                className={`px-3 py-1.5 font-mono-tech text-[11px] font-bold uppercase cursor-pointer border ${
                  continent === c
                    ? 'bg-white text-black border-white'
                    : 'bg-black text-neutral-300 border-white/15 hover:border-white/40'
                }`}
              >
                {c === 'all' ? 'ALL CIRCUITS' : CONTINENTS[c].name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 overflow-y-auto pr-1">
            {tracks.map((tr) => {
              const active = tr.id === engine.quickOpts.track;
              const best = engine.profile.stats.bestLaps[tr.id];
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => {
                    engine.quickOpts.track = tr.id;
                    void engine.updateShowroom('track', tr.id);
                    engine.emitChange();
                  }}
                  onDoubleClick={() => {
                    engine.quickOpts.track = tr.id;
                    engine.quickRace();
                  }}
                  className={`p-3 text-left border transition cursor-pointer flex flex-col justify-between gap-2 ${
                    active
                      ? 'bg-white text-black border-white shadow-[0_0_20px_rgba(255,255,255,0.28)]'
                      : 'carbon-card hover:border-white/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <CountryFlag emoji={tr.flag} className="w-5 h-3.5" />
                    <span className={`font-mono-tech text-[10px] font-bold uppercase ${active ? 'text-neutral-800' : 'text-[#00e5ff]'}`}>
                      2.12 KM
                    </span>
                  </div>
                  <div className={`font-head font-black text-lg uppercase tracking-wider truncate ${active ? 'text-black' : 'text-white'}`}>
                    {tr.city}
                  </div>
                  <div className={`flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase ${active ? 'text-neutral-700' : 'text-neutral-400'}`}>
                    <span className="truncate">{tr.name}</span>
                    <span>{best ? fmtTime(best) : '~3:00'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div />
    </div>
  );
};

// ============================================================================
// 7. UPGRADED 5-ACT STORY CAREER & RIVAL BOSS DOSSIER SCREENS
// ============================================================================
export const CampaignScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  const maxSec = unlockedSection(p);
  const defaultAct = actForChapter(maxSec);
  const [selectedActId, setSelectedActId] = useState<number>(defaultAct.id);
  const [focusedChIdx, setFocusedChIdx] = useState<number>(maxSec);

  const activeAct = STORY_ACTS.find((a) => a.id === selectedActId) ?? defaultAct;
  const actChapters = CHAPTERS.filter(
    (ch) => ch.index >= activeAct.chapters[0] && ch.index <= activeAct.chapters[1],
  );
  const focusedCh = CHAPTERS[focusedChIdx - 1] ?? CHAPTERS[maxSec - 1] ?? CHAPTERS[0];
  const focusedRival = focusedCh.rival ? driverById(focusedCh.rival) : null;
  const focusedRivalMeta = focusedCh.rival ? RIVAL_TITLES[focusedCh.rival] : null;
  const focusedQuote = focusedCh.rival
    ? focusedCh.rival === 'samy'
      ? focusedCh.track === 'bejaia'
        ? SAMY_LINES.bejaia
        : SAMY_LINES.algiers
      : RIVAL_LINES[focusedCh.rival] ?? ''
    : '';
  const focusedLore = CHAPTER_LORE[focusedCh.index] ?? activeAct.synopsis;
  const focusedUnlocked = focusedCh.index <= maxSec;
  const focusedCleared = sectionCleared(p, focusedCh.index);

  const launchContinueStory = () => {
    const ch = CHAPTERS[maxSec - 1] ?? CHAPTERS[0];
    const cleared = sectionCleared(p, ch.index);
    const nextRaceIdx = Math.min(ch.races, cleared + 1);
    engine.section = ch.index;
    engine.campaignRace(ch.index, nextRaceIdx);
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/82 pointer-events-auto">
      <TopBar engine={engine} title="WORLD SERIES STORY MODE" subtitle="5-ACT MOTORSPORT ODYSSEY · 31 CHAPTERS" />

      {/* 5 Story Acts Selector Ribbon */}
      <div className="my-auto flex flex-col gap-3 max-h-[82vh] overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {STORY_ACTS.map((act) => {
            const active = act.id === activeAct.id;
            const actUnlocked = maxSec >= act.chapters[0];
            const completedChapters = CHAPTERS.filter(
              (c) =>
                c.index >= act.chapters[0] &&
                c.index <= act.chapters[1] &&
                sectionCleared(p, c.index) >= c.races,
            ).length;
            const totalActChapters = act.chapters[1] - act.chapters[0] + 1;

            return (
              <button
                key={act.id}
                type="button"
                onClick={() => {
                  setSelectedActId(act.id);
                  const firstTarget = Math.min(Math.max(maxSec, act.chapters[0]), act.chapters[1]);
                  setFocusedChIdx(firstTarget);
                }}
                className={`p-3 text-left border transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                  active
                    ? 'bg-white text-black border-white shadow-[0_0_24px_rgba(255,255,255,0.28)]'
                    : actUnlocked
                    ? 'carbon-panel hover:border-[#00e5ff]'
                    : 'carbon-card opacity-55 hover:opacity-80'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-mono-tech text-[10px] font-extrabold uppercase px-1.5 py-0.5 ${
                      active ? 'bg-black text-white' : 'bg-white/10 text-[#00e5ff]'
                    }`}
                  >
                    {act.code} · {act.cls} HP
                  </span>
                  <span className={`font-mono-tech text-[10px] font-bold ${active ? 'text-neutral-800' : 'text-neutral-400'}`}>
                    {completedChapters}/{totalActChapters}
                  </span>
                </div>
                <div className={`font-head font-black text-base sm:text-lg uppercase tracking-wider truncate leading-tight ${active ? 'text-black' : 'text-white'}`}>
                  {act.title}
                </div>
                <div className={`font-mono-tech text-[9px] font-bold uppercase truncate ${active ? 'text-neutral-700' : 'text-neutral-400'}`}>
                  {act.subtitle}
                </div>
              </button>
            );
          })}
        </div>

        {/* Main Split Layout: Left Chapter Grid (7 cols) + Right Rival Boss & Narrative Dossier (5 cols) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1 overflow-hidden">
          {/* Left: Act Header + Chapters Grid */}
          <div className="lg:col-span-7 carbon-panel p-4 flex flex-col gap-3 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-2.5">
              <div>
                <div className="font-mono-tech text-[10px] font-bold tracking-[0.22em] text-[#00e5ff] uppercase">
                  {activeAct.code} · {activeAct.subtitle} · {activeAct.cls} HP
                </div>
                <h2 className="font-head font-black text-2xl uppercase tracking-wider text-white">
                  {activeAct.title}
                </h2>
              </div>
              <span className="font-mono-tech text-[10px] font-bold px-2.5 py-1 bg-white/10 border border-white/20 text-white uppercase">
                REWARD: {activeAct.rewardLabel}
              </span>
            </div>

            <p className="text-xs text-neutral-300 leading-relaxed">
              {activeAct.synopsis}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto pr-1 flex-1">
              {actChapters.map((ch) => {
                const unlocked = ch.index <= maxSec;
                const clearedCount = sectionCleared(p, ch.index);
                const bossCleared = p.campaign.bosses.includes(ch.index);
                const rival = ch.rival ? driverById(ch.rival) : null;
                const isSelected = focusedCh.index === ch.index;
                const tr = trackById(ch.track);

                return (
                  <div
                    key={ch.index}
                    onClick={() => setFocusedChIdx(ch.index)}
                    onDoubleClick={() => {
                      if (unlocked) {
                        engine.section = ch.index;
                        engine.openScreen('section');
                      }
                    }}
                    className={`p-3.5 border flex flex-col justify-between gap-2.5 transition cursor-pointer ${
                      isSelected
                        ? 'bg-white text-black border-white shadow-[0_0_20px_rgba(255,255,255,0.22)]'
                        : !unlocked
                        ? 'carbon-card opacity-45'
                        : bossCleared
                        ? 'carbon-card border-emerald-400/50 hover:border-emerald-300'
                        : 'carbon-card hover:border-white/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-mono-tech text-[10px] font-bold px-2 py-0.5 uppercase ${
                            isSelected ? 'bg-black text-white' : 'bg-white/10 text-[#00e5ff]'
                          }`}
                        >
                          CH.{ch.index} · {ch.index === FINAL_CHAPTER ? `${SAMY_FINALE_HP} HP` : `${ch.cls} HP`}
                        </span>
                        <span className={`font-mono-tech text-xs font-bold ${isSelected ? 'text-black' : 'text-neutral-300'}`}>
                          {clearedCount}/{ch.races} RACES
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-2">
                        <CountryFlag emoji={tr.flag} className="w-5 h-3.5" />
                        <h3 className={`font-head font-black text-xl uppercase tracking-wider truncate ${isSelected ? 'text-black' : 'text-white'}`}>
                          {ch.title}
                        </h3>
                      </div>

                      {rival ? (
                        <div className="flex items-center gap-2 mt-1">
                          <span
                            className="w-3 h-3 border border-white/30"
                            style={{ background: hex(rival.colors.paint) }}
                          />
                          <span className={`font-mono-tech text-[10px] font-bold uppercase ${isSelected ? 'text-[#c8102e]' : 'text-[#ff1e38]'}`}>
                            BOSS · {rival.name}
                          </span>
                        </div>
                      ) : (
                        <div className={`font-mono-tech text-[10px] font-bold uppercase mt-1 ${isSelected ? 'text-neutral-700' : 'text-neutral-400'}`}>
                          QUALIFYING GRAND PRIX
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className={`flex-1 h-1.5 overflow-hidden ${isSelected ? 'bg-black/20' : 'bg-neutral-900'}`}>
                        <div
                          className={`h-full ${bossCleared ? 'bg-emerald-400' : isSelected ? 'bg-black' : 'bg-[#00e5ff]'}`}
                          style={{ width: `${(clearedCount / ch.races) * 100}%` }}
                        />
                      </div>
                      {unlocked && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            engine.section = ch.index;
                            engine.openScreen('section');
                          }}
                          className={`px-2.5 py-1 font-mono-tech text-[10px] font-extrabold uppercase cursor-pointer ${
                            isSelected ? 'bg-black text-white' : 'bg-white text-black hover:bg-[#00e5ff]'
                          }`}
                        >
                          OPEN →
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right: Active Chapter Briefing & Rival Boss Dossier */}
          <div className="lg:col-span-5 carbon-panel p-5 flex flex-col justify-between gap-4 border-t-2 border-t-[#ff1e38] overflow-y-auto">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 border-b border-white/12 pb-2.5">
                <div>
                  <span className="font-mono-tech text-[10px] font-bold tracking-[0.24em] text-[#00e5ff] uppercase">
                    CHAPTER {focusedCh.index} DOSSIER · {trackById(focusedCh.track).country}
                  </span>
                  <h3 className="font-head font-black text-3xl uppercase tracking-wider text-white leading-none mt-1">
                    {focusedCh.title}
                  </h3>
                </div>
                <CountryFlag emoji={trackById(focusedCh.track).flag} className="w-8 h-5" />
              </div>

              {/* Chapter Story Narrative Briefing */}
              <div className="carbon-card p-3.5 border-l-2 border-l-[#00e5ff]">
                <div className="font-mono-tech text-[10px] font-bold tracking-widest text-[#00e5ff] uppercase mb-1">
                  RACE CONTROL BRIEFING
                </div>
                <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
                  {focusedLore}
                </p>
              </div>

              {/* Rival Boss Dossier Card */}
              {focusedRival ? (
                <div className="carbon-card p-4 flex flex-col gap-2.5 border-l-2 border-l-[#ff1e38]">
                  <div className="flex items-center justify-between">
                    <span className="font-mono-tech text-[10px] font-bold tracking-widest text-[#ff1e38] uppercase">
                      CHAPTER RIVAL BOSS
                    </span>
                    <span className="font-mono-tech text-[10px] font-bold px-2 py-0.5 bg-white text-black uppercase">
                      TIER {focusedRival.tier} · RATING {focusedRival.stat}
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className="w-4 h-10 shrink-0 border border-white/30"
                      style={{ background: hex(focusedRival.colors.paint) }}
                    />
                    <div>
                      <div className="font-head font-black text-2xl uppercase tracking-wider text-white leading-none">
                        {focusedRival.name}
                      </div>
                      {focusedRivalMeta && (
                        <div className="font-mono-tech text-[10px] font-bold text-[#00e5ff] uppercase mt-1">
                          {focusedRivalMeta.role} · {focusedRivalMeta.style}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between font-mono-tech text-[11px] font-bold text-neutral-300 border-t border-white/10 pt-2">
                    <span>SIGNATURE ULTIMATE:</span>
                    <span className="text-white uppercase">{focusedRival.ultimateName}</span>
                  </div>

                  {focusedQuote && (
                    <blockquote className="text-xs italic text-neutral-300 bg-black/70 p-2.5 border border-white/10">
                      “{focusedQuote}”
                    </blockquote>
                  )}
                </div>
              ) : (
                <div className="carbon-card p-4 flex flex-col gap-1 border-l-2 border-l-white">
                  <div className="font-mono-tech text-[10px] font-bold tracking-widest text-neutral-400 uppercase">
                    CHAMPIONSHIP QUALIFIER
                  </div>
                  <div className="font-head font-extrabold text-xl uppercase text-white">
                    FULL 12-CAR GRID SHOWDOWN
                  </div>
                  <div className="font-mono-tech text-xs text-neutral-300">
                    Clear all {focusedCh.races} events in {trackById(focusedCh.track).city} to advance to the next Rival Boss chapter.
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Actions: Open Selected Chapter OR 1-Click Continue Active Story */}
            <div className="flex flex-col gap-2 pt-2">
              {focusedUnlocked ? (
                <button
                  type="button"
                  onClick={() => {
                    engine.section = focusedCh.index;
                    engine.openScreen('section');
                  }}
                  className="w-full py-3 bg-white hover:bg-[#00e5ff] text-black font-head font-black text-lg uppercase tracking-wider cursor-pointer transition"
                >
                  ENTER CHAPTER {focusedCh.index} ({focusedCleared}/{focusedCh.races} CLEARED)
                </button>
              ) : (
                <div className="carbon-card py-3 text-center font-mono-tech text-xs font-bold text-neutral-500 uppercase">
                  CLEAR CHAPTER {focusedCh.index - 1} TO UNLOCK
                </div>
              )}

              <button
                type="button"
                onClick={launchContinueStory}
                className="w-full py-3.5 bg-[#ff1e38] hover:bg-[#ff334b] text-white font-head font-black text-xl uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer transition shadow-[0_0_25px_rgba(255,30,56,0.4)]"
              >
                <GameIcon name="flag" className="w-5 h-5" />
                <span>CONTINUE STORY · CH.{maxSec}</span>
              </button>
            </div>
          </div>
        </div>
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
  const clearedIdx = sectionCleared(p, sec);
  const lore = CHAPTER_LORE[ch.index] ?? act.synopsis;
  const quote = ch.rival
    ? ch.rival === 'samy'
      ? ch.track === 'bejaia'
        ? SAMY_LINES.bejaia
        : SAMY_LINES.algiers
      : RIVAL_LINES[ch.rival] ?? ''
    : '';

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/82 pointer-events-auto">
      <TopBar
        engine={engine}
        title={`CH.${ch.index} · ${ch.title}`}
        subtitle={`${act.code}: ${act.title}`}
      />

      <div className="my-auto max-w-6xl w-full mx-auto flex flex-col gap-4">
        {/* Chapter Narrative & Rival Boss Header Card */}
        <div className="carbon-panel p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-t-2 border-t-[#ff1e38]">
          <div className="flex flex-col gap-1.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-tech text-xs font-extrabold px-2.5 py-0.5 bg-white text-black uppercase">
                {sec === FINAL_CHAPTER ? `${SAMY_FINALE_HP} HP FINALE` : `${ch.cls} HP CLASS`}
              </span>
              {sec === ALGIERS_CHAPTER && (
                <span className="font-mono-tech text-xs font-bold px-2.5 py-0.5 bg-[#ff1e38] text-white uppercase">
                  ALGIERS HOME SHOWDOWN
                </span>
              )}
              <span className="font-mono-tech text-xs font-bold text-[#00e5ff] uppercase">
                {clearedIdx}/{ch.races} EVENTS COMPLETED
              </span>
            </div>
            <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed mt-1">
              {lore}
            </p>
          </div>

          {rival && (
            <div className="carbon-card p-3.5 flex flex-col gap-1 min-w-[260px] border-l-2 border-l-[#ff1e38]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] font-bold text-[#ff1e38] uppercase">
                  FINAL EVENT RIVAL BOSS
                </span>
                <span className="font-mono-tech text-[10px] font-bold text-neutral-300 uppercase">
                  ULT: {rival.ultimateName}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3.5 h-3.5 border border-white/30"
                  style={{ background: hex(rival.colors.paint) }}
                />
                <span className="font-head font-black text-xl uppercase text-white">
                  {rival.name}
                </span>
                {rivalMeta && (
                  <span className="font-mono-tech text-[10px] font-bold text-[#00e5ff] uppercase">
                    · {rivalMeta.role}
                  </span>
                )}
              </div>
              {quote && (
                <div className="text-[11px] italic text-neutral-300 mt-0.5">
                  “{quote}”
                </div>
              )}
            </div>
          )}
        </div>

        {/* 5 Chapter Events Grid */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {races.map((r) => {
            const tr = trackById(r.track);
            const cleared = r.index <= clearedIdx;
            const prevCleared = r.index === 1 || r.index - 1 <= clearedIdx;
            const isBoss = r.format === 'boss';

            return (
              <div
                key={r.index}
                className={`carbon-panel p-4 flex flex-col justify-between gap-4 ${
                  !prevCleared ? 'opacity-45' : isBoss ? 'border-t-2 border-t-[#ff1e38]' : 'border-t-2 border-t-[#00e5ff]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className={`font-mono-tech text-[10px] font-extrabold px-2 py-0.5 uppercase ${
                        isBoss ? 'bg-[#ff1e38] text-white' : 'bg-white/10 text-[#00e5ff]'
                      }`}
                    >
                      {isBoss ? 'BOSS DUEL' : `EVENT 0${r.index}`}
                    </span>
                    {cleared && (
                      <GameIcon name="check" className="w-4 h-4 text-emerald-400" />
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <CountryFlag emoji={tr.flag} className="w-5 h-3.5" />
                    <h3 className="font-head font-black text-xl uppercase text-white truncate">
                      {tr.city}
                    </h3>
                  </div>
                  <div className="font-mono-tech text-[11px] font-bold text-neutral-400 uppercase mt-1">
                    {r.format} · 3 LAPS{r.reverse ? ' · REV' : ''}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!prevCleared}
                  onClick={() => engine.campaignRace(sec, r.index)}
                  className={`w-full py-2.5 font-head font-black text-sm uppercase tracking-wider transition ${
                    prevCleared
                      ? isBoss
                        ? 'bg-[#ff1e38] hover:bg-[#ff334b] text-white cursor-pointer'
                        : 'bg-white hover:bg-[#00e5ff] text-black cursor-pointer'
                      : 'bg-neutral-900 text-neutral-600 cursor-not-allowed'
                  }`}
                >
                  {cleared ? 'REPLAY EVENT' : isBoss ? 'CHALLENGE BOSS' : 'START EVENT'}
                </button>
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
// 8. CUPS & TOURNAMENT SCREENS
// ============================================================================
export const CupsScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/80 pointer-events-auto">
      <TopBar engine={engine} title="CONTINENTAL CUPS & WORLD SERIES" subtitle="KNOCKOUT CHAMPIONSHIPS" />

      <div className="my-auto max-w-5xl w-full mx-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {CONTINENT_KEYS.map((cont) => {
          const won = p.trophies.cups.includes(cont);
          return (
            <div key={cont} className="carbon-panel p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] font-bold text-[#00e5ff] uppercase">
                    KNOCKOUT CUP
                  </span>
                  {won && (
                    <span className="font-mono-tech text-[10px] font-bold text-emerald-400 uppercase">
                      CHAMPION
                    </span>
                  )}
                </div>
                <h3 className="font-head font-black text-3xl uppercase tracking-wider text-white mt-1">
                  {CONTINENTS[cont].name}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => engine.newTournament('continental', { continent: cont })}
                className="w-full py-3 bg-white hover:bg-[#00e5ff] text-black font-head font-black text-base uppercase tracking-wider cursor-pointer transition"
              >
                ENTER CUP
              </button>
            </div>
          );
        })}

        <div className="carbon-panel p-5 flex flex-col justify-between gap-4 border-t-2 border-t-[#ff1e38]">
          <div>
            <span className="font-mono-tech text-[10px] font-bold text-[#ff1e38] uppercase">
              GLOBAL CHAMPIONSHIP
            </span>
            <h3 className="font-head font-black text-3xl uppercase tracking-wider text-white mt-1">
              WORLD CUP
            </h3>
          </div>
          <button
            type="button"
            onClick={() => engine.newTournament('worldcup', {})}
            className="w-full py-3 bg-[#ff1e38] hover:bg-[#ff334b] text-white font-head font-black text-base uppercase tracking-wider cursor-pointer transition"
          >
            ENTER WORLD CUP
          </button>
        </div>
      </div>

      <div />
    </div>
  );
};

export const TournamentScreen: React.FC<MenuProps> = ({ engine }) => {
  const t = engine.profile.tournament as Tournament | null;
  if (!t) {
    return (
      <div className="fixed inset-0 z-20 flex flex-col justify-between p-6 bg-black/80 pointer-events-auto">
        <TopBar engine={engine} title="TOURNAMENT" />
        <div className="m-auto carbon-panel p-6 text-center">
          <button
            type="button"
            onClick={() => engine.openScreen('cups')}
            className="px-6 py-3 bg-white text-black font-head font-black uppercase cursor-pointer"
          >
            SELECT CUP
          </button>
        </div>
      </div>
    );
  }

  const next = playerRace(t);
  const done = isFinished(t);
  const table = standings(t);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/80 pointer-events-auto">
      <TopBar engine={engine} title={t.title} />

      <div className="my-auto max-w-4xl w-full mx-auto carbon-panel p-5 flex flex-col gap-4 max-h-[78vh] overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/12 pb-3">
          <div className="font-head font-black text-2xl uppercase text-white">
            {done
              ? `CHAMPION: ${driverById(t.champion || t.player).name}`
              : next
              ? `NEXT ROUND · ${trackById(next.track).city}`
              : 'BRACKET'}
          </div>
          <div className="flex items-center gap-2">
            {!done && next && (
              <button
                type="button"
                onClick={() => engine.tournamentRace()}
                className="px-6 py-2.5 bg-[#ff1e38] hover:bg-[#ff334b] text-white font-head font-black text-base uppercase cursor-pointer"
              >
                START ROUND
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                engine.dropTournament();
                engine.openScreen('cups');
              }}
              className="carbon-card px-4 py-2 font-mono-tech text-xs font-bold uppercase text-[#ff1e38] cursor-pointer"
            >
              RESET CUP
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {table.slice(0, 12).map(([driverId, pts], idx) => {
            const d = driverById(driverId);
            return (
              <div
                key={driverId}
                className={`carbon-card p-2.5 flex items-center justify-between ${
                  driverId === t.player ? 'border-[#00e5ff]' : ''
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-tech text-xs font-bold text-neutral-400 w-6">
                    P{idx + 1}
                  </span>
                  <span
                    className="w-3 h-3 border border-white/30"
                    style={{ background: hex(d.colors.paint) }}
                  />
                  <span className="font-head font-bold text-base uppercase text-white">
                    {d.name}
                  </span>
                </div>
                <span className="font-mono-tech text-xs font-bold text-[#00e5ff]">
                  {pts} PTS
                </span>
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
// 9. LEAGUES, ARCHIVE, ONLINE, SETTINGS (WITH ULTRA QUALITY) & HOW-TO SCREENS
// ============================================================================
export const LeaguesScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/80 pointer-events-auto">
      <TopBar engine={engine} title="HP SERIES LEAGUES" subtitle="POWERTRAIN DIVISION SERIES" />
      <div className="my-auto max-w-3xl w-full mx-auto carbon-panel p-6 flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/12 pb-3">
          <div>
            <div className="font-mono-tech text-xs font-bold text-[#00e5ff] uppercase">
              CHAMPIONSHIP SERIES
            </div>
            <div className="font-head font-black text-3xl uppercase text-white">
              {engine.leagueOpts.cls} HP · {engine.leagueOpts.len} RACES
            </div>
          </div>
          <button
            type="button"
            onClick={() =>
              engine.newTournament('league', {
                cls: engine.leagueOpts.cls,
                len: engine.leagueOpts.len,
              })
            }
            className="px-6 py-3 bg-[#ff1e38] text-white font-head font-black text-base uppercase cursor-pointer"
          >
            START LEAGUE
          </button>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {CLASSES.map((cls) => {
            const won = p.trophies.leagues.includes(cls);
            return (
              <button
                key={cls}
                type="button"
                onClick={() => {
                  engine.leagueOpts.cls = cls;
                  engine.emitChange();
                }}
                className={`p-3 text-center border cursor-pointer ${
                  engine.leagueOpts.cls === cls
                    ? 'bg-white text-black border-white font-bold'
                    : 'carbon-card text-white'
                }`}
              >
                <div className="font-head font-extrabold text-xl uppercase">{cls} HP</div>
                <div className="font-mono-tech text-[10px] uppercase">
                  {won ? 'CHAMPION' : 'OPEN'}
                </div>
              </button>
            );
          })}
        </div>
      </div>
      <div />
    </div>
  );
};

export const ArchiveScreen: React.FC<MenuProps> = ({ engine }) => {
  const p = engine.profile;
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/80 pointer-events-auto">
      <TopBar engine={engine} title="TELEMETRY RECORDS" subtitle="HALL OF FAME & LAP CHRONO" />
      <div className="my-auto max-w-4xl w-full mx-auto carbon-panel p-5 flex flex-col gap-4 max-h-[78vh] overflow-y-auto">
        <div className="grid grid-cols-3 gap-3">
          <div className="carbon-card p-3">
            <div className="font-mono-tech text-[10px] font-bold text-neutral-400 uppercase">
              WINS / RACES
            </div>
            <div className="font-mono-tech font-bold text-2xl text-[#00e5ff]">
              {p.stats.wins} / {p.stats.races}
            </div>
          </div>
          <div className="carbon-card p-3">
            <div className="font-mono-tech text-[10px] font-bold text-neutral-400 uppercase">
              CREW PILOTS
            </div>
            <div className="font-mono-tech font-bold text-2xl text-white">
              {crew(p).length} / {DRIVERS.length}
            </div>
          </div>
          <div className="carbon-card p-3">
            <div className="font-mono-tech text-[10px] font-bold text-neutral-400 uppercase">
              OWNED CHASSIS
            </div>
            <div className="font-mono-tech font-bold text-2xl text-white">
              {Object.keys(p.cars).length} / {CARS.length}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {OPEN_TRACKS.map((tr) => (
            <div key={tr.id} className="carbon-card p-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2 truncate">
                <CountryFlag emoji={tr.flag} className="w-4 h-3" />
                <span className="font-head font-bold text-sm uppercase text-white truncate">
                  {tr.city}
                </span>
              </div>
              <span className="font-mono-tech text-xs font-bold text-[#00e5ff]">
                {p.stats.bestLaps[tr.id] ? fmtTime(p.stats.bestLaps[tr.id]) : '--:--.--'}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div />
    </div>
  );
};

export const OnlineScreen: React.FC<MenuProps> = ({ engine }) => {
  const [joinCode, setJoinCode] = useState('');
  const room = engine.online;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/80 pointer-events-auto">
      <TopBar engine={engine} title="ONLINE P2P LOBBY" subtitle="WEBRTC DIRECT TELEMETRY" />
      <div className="my-auto max-w-xl w-full mx-auto carbon-panel p-5 flex flex-col gap-4">
        <div className="font-mono-tech text-xs font-bold text-[#00e5ff] uppercase">
          {engine.onlineStatus || (room ? `ROOM ${room.code} · ${room.players.length} PLAYERS` : 'READY')}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void engine.hostOnline()}
            className="flex-1 py-3 bg-white text-black font-head font-black text-base uppercase cursor-pointer"
          >
            HOST ROOM
          </button>
          {room && room.role === 'host' && (
            <button
              type="button"
              onClick={() => engine.startOnline()}
              className="flex-1 py-3 bg-emerald-400 text-black font-head font-black text-base uppercase cursor-pointer"
            >
              LAUNCH ONLINE
            </button>
          )}
        </div>
        {room && (
          <div className="carbon-card p-3 font-mono-tech text-sm font-bold text-[#00e5ff]">
            ROOM CODE: {room.code}
          </div>
        )}
        <div className="flex gap-2">
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="5-DIGIT ROOM CODE"
            className="flex-1 bg-black border border-white/25 px-3 py-2 font-mono-tech text-xs text-white"
          />
          <button
            type="button"
            onClick={() => void engine.joinOnline(joinCode)}
            className="px-4 py-2 bg-[#00e5ff] text-black font-head font-black text-sm uppercase cursor-pointer"
          >
            JOIN
          </button>
        </div>
      </div>
      <div />
    </div>
  );
};

export const SettingsScreen: React.FC<MenuProps> = ({ engine }) => {
  const s = engine.profile.settings;
  const activeQ = engine.stage.quality;

  const QUALITY_SPECS: Record<'low' | 'medium' | 'high' | 'ultra', { label: string; sub: string }> = {
    low: { label: 'LOW', sub: '1.0X · FASTEST' },
    medium: { label: 'MEDIUM', sub: '1.25X · 1024 SHADOWS' },
    high: { label: 'HIGH', sub: '1.5X · 2048 SHADOWS' },
    ultra: { label: 'ULTRA', sub: '2.0X SUPERSAMPLED · MAX PBR' },
  };

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/82 pointer-events-auto">
      <TopBar engine={engine} title="SYSTEM & GRAPHICS SETTINGS" subtitle="RENDER PIPELINE CONFIGURATION" />

      <div className="my-auto max-w-2xl w-full mx-auto carbon-panel p-6 flex flex-col gap-5 border-t-2 border-t-[#00e5ff]">
        {/* 4-Tier Graphics Quality (Native MSAA + 2.0x Ultra Supersampling) */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <span className="font-mono-tech text-xs font-bold tracking-wider text-[#00e5ff] uppercase">
              3D RENDER QUALITY (NATIVE MSAA & PBR REFLECTIONS)
            </span>
            <span className="font-mono-tech text-xs font-bold text-white uppercase">
              ACTIVE: {activeQ.toUpperCase()}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(['low', 'medium', 'high', 'ultra'] as const).map((q) => {
              const isSelected = activeQ === q;
              const spec = QUALITY_SPECS[q];
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => engine.setQuality(q)}
                  className={`p-3 text-left cursor-pointer border transition flex flex-col justify-between gap-1 ${
                    isSelected
                      ? 'bg-white text-black border-white shadow-[0_0_24px_rgba(255,255,255,0.3)]'
                      : 'bg-black text-neutral-300 border-white/15 hover:border-[#00e5ff]'
                  }`}
                >
                  <div className="font-head font-black text-lg uppercase tracking-wider">
                    {spec.label}
                  </div>
                  <div className={`font-mono-tech text-[9px] font-bold uppercase ${isSelected ? 'text-neutral-800' : 'text-[#00e5ff]'}`}>
                    {spec.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Audio Toggle */}
        <button
          type="button"
          onClick={() => engine.setMuted(!s.muted)}
          className="carbon-card p-3.5 flex items-center justify-between cursor-pointer"
        >
          <span className="font-head font-bold text-base uppercase text-white">
            MASTER AUDIO & ENGINE SFX
          </span>
          <span className="font-mono-tech text-xs font-bold text-[#00e5ff]">
            {s.muted ? 'MUTED' : 'ACTIVE'}
          </span>
        </button>

        {/* Controller Status */}
        <div className="carbon-card p-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <GameIcon name="gamepad" className="w-5 h-5 text-[#00e5ff]" />
            <span className="font-head font-bold text-base uppercase text-white">
              CONSOLE CONTROLLER
            </span>
          </div>
          <span className="font-mono-tech text-xs font-bold text-white uppercase">
            {engine.input.padConnected ? engine.input.padName.slice(0, 28) : 'AUTO-DETECT READY'}
          </span>
        </div>
      </div>

      <div />
    </div>
  );
};

export const HowToScreen: React.FC<MenuProps> = ({ engine }) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 bg-black/82 pointer-events-auto">
      <TopBar engine={engine} title="CONTROLS & TELEMETRY" subtitle="DRIVER INPUT REFERENCE" />
      <div className="my-auto max-w-3xl w-full mx-auto grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="carbon-panel p-5 flex flex-col gap-2.5 border-t-2 border-t-[#00e5ff]">
          <div className="font-head font-black text-xl uppercase text-[#00e5ff]">
            CONSOLE CONTROLLER (PS / XBOX)
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>THROTTLE / BRAKE</span>
            <span className="text-white">R2 / L2 (RT / LT)</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>STEER / DRIFT</span>
            <span className="text-white">LEFT STICK + R1 / RB</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>NITRO BOOST</span>
            <span className="text-white">CROSS / A or L1 / LB</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>FIRE POD / ULTIMATE</span>
            <span className="text-white">SQUARE (X) / TRIANGLE (Y)</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>3D SHOWROOM CAMERA</span>
            <span className="text-white">RIGHT STICK</span>
          </div>
        </div>

        <div className="carbon-panel p-5 flex flex-col gap-2.5 border-t-2 border-t-[#ff1e38]">
          <div className="font-head font-black text-xl uppercase text-[#ff1e38]">
            KEYBOARD CONTROLS
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>STEER & THROTTLE</span>
            <span className="text-white">WASD / ARROW KEYS</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>APEX DRIFT</span>
            <span className="text-white">SPACEBAR</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>FIRE POD / ULTIMATE</span>
            <span className="text-white">E / Q</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>NITRO BOOST</span>
            <span className="text-white">SHIFT / F</span>
          </div>
          <div className="font-mono-tech text-xs text-neutral-200 flex justify-between">
            <span>PAUSE</span>
            <span className="text-white">ESC / P</span>
          </div>
        </div>
      </div>
      <div />
    </div>
  );
};

// ============================================================================
// 10. PAUSE & POST-RACE CLASSIFICATION OVERLAY
// ============================================================================
export const RaceModalOverlay: React.FC<MenuProps> = ({ engine }) => {
  if (engine.mode === 'paused') {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/85 p-4 pointer-events-auto">
        <div className="carbon-panel p-6 w-full max-w-xs flex flex-col gap-3 border-t-2 border-t-[#ff1e38]">
          <h2 className="font-head font-black text-3xl uppercase tracking-wider text-white text-center">
            RACE PAUSED
          </h2>
          <button
            type="button"
            onClick={() => engine.resume()}
            className="py-3 bg-white hover:bg-[#00e5ff] text-black font-head font-black text-lg uppercase cursor-pointer transition"
          >
            RESUME
          </button>
          <button
            type="button"
            onClick={() => engine.restartRace()}
            className="py-3 carbon-card text-white font-head font-bold text-base uppercase cursor-pointer"
          >
            RESTART
          </button>
          <button
            type="button"
            onClick={() => engine.quitRace(false)}
            className="py-3 carbon-card text-[#ff1e38] font-head font-bold text-base uppercase cursor-pointer"
          >
            QUIT TO PADDOCK
          </button>
        </div>
      </div>
    );
  }

  if (engine.mode === 'results' && engine.postRace) {
    const res = engine.postRace;
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/88 p-4 pointer-events-auto">
        <div className="carbon-panel p-6 w-full max-w-2xl flex flex-col gap-4 border-t-2 border-t-[#00e5ff]">
          <div className="flex items-center justify-between border-b border-white/15 pb-3">
            <div>
              <h2 className="font-head font-black text-4xl uppercase text-white">{res.title}</h2>
            </div>
            <div className="text-right font-mono-tech text-sm font-bold text-[#00e5ff]">
              +{res.coins} COINS {res.gold > 0 ? `· +${res.gold} GEMS` : ''}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto">
            {res.entries.map((row) => (
              <div
                key={`${row.rank}-${row.name}`}
                className={`carbon-card px-3 py-2 flex items-center justify-between ${
                  row.isPlayer ? 'border-[#00e5ff] bg-white/10' : ''
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono-tech font-bold text-sm text-[#00e5ff] w-7">
                    P{row.rank}
                  </span>
                  <span
                    className="w-3 h-3 border border-white/30"
                    style={{ background: row.colorHex }}
                  />
                  <span className="font-head font-bold text-base uppercase text-white">
                    {row.name}
                  </span>
                </div>
                <span className="font-mono-tech text-xs font-bold text-neutral-300">
                  {row.eliminated ? 'OUT' : fmtTime(row.time)}
                </span>
              </div>
            ))}
          </div>

          <div className="flex gap-3 pt-2">
            {res.canRetry && (
              <button
                type="button"
                onClick={() => engine.restartRace()}
                className="flex-1 py-3 carbon-card text-white font-head font-bold text-base uppercase cursor-pointer"
              >
                REMATCH
              </button>
            )}
            <button
              type="button"
              onClick={() => engine.quitRace(res.canNext)}
              className="flex-1 py-3 bg-white hover:bg-[#00e5ff] text-black font-head font-black text-lg uppercase cursor-pointer transition"
            >
              CONTINUE
            </button>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
