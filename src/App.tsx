import { useEffect, useRef, useState } from 'react';
import { GameEngine } from './game/engine';
import { RaceHud } from './components/RaceHud';
import {
  TitleScreen,
  HeroScreen,
  MainHubScreen,
  CampaignScreen,
  SectionScreen,
  QuickRaceScreen,
  GarageScreen,
  CupsScreen,
  TournamentScreen,
  LeaguesScreen,
  ShopScreen,
  ArchiveScreen,
  OnlineScreen,
  SettingsScreen,
  HowToScreen,
  RaceModalOverlay,
} from './components/MenuScreens';
import { GameIcon } from './components/Icons';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const touchRef = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (!canvasRef.current || !touchRef.current) return;
    const eng = new GameEngine(canvasRef.current, touchRef.current);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (window as any).__RASERZ_ENGINE__ = eng;
    setEngine(eng);
    const unsub = eng.subscribe(() => setTick((n) => n + 1));
    return () => {
      unsub();
      eng.destroy();
    };
  }, []);

  const isTouchRacing =
    engine && engine.mode === 'race' && !engine.droneIntro && engine.input.mode === 'touch';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-black select-none">
      {/* Persistent Three.js WebGL Viewport */}
      <canvas id="game" ref={canvasRef} />

      {/* Screen-space Lens Flare & Post-FX Overlays */}
      <div id="lensflare" />
      <div id="fx-overlay" />

      {/* Touch Controls Overlay (Bound once by Input on mount) */}
      <div id="touch" ref={touchRef} className={isTouchRacing ? '' : 'hidden'}>
        <div className="steer-zone">
          <div className="steer-base">
            <div className="steer-knob" />
          </div>
          <div className="steer-hint">DRAG TO STEER</div>
        </div>
        <button type="button" className="btn-pause" aria-label="Pause">
          <GameIcon name="pause" className="w-5 h-5" />
        </button>
        <div className="touch-buttons">
          <button type="button" className="tbtn btn-nitro" aria-label="Nitro">
            <GameIcon name="flame" className="w-7 h-7" />
          </button>
          <button type="button" className="tbtn btn-item" aria-label="Pod">
            <GameIcon name="bolt" className="w-7 h-7" />
          </button>
          <button type="button" className="tbtn btn-ult" aria-label="Ultimate">
            <GameIcon name="star" className="w-7 h-7" />
          </button>
          <button type="button" className="tbtn btn-brake">
            BRAKE
          </button>
          <button type="button" className="tbtn btn-drift">
            DRIFT
          </button>
        </div>
      </div>

      {/* Loading & Rival Duel Overlay */}
      {(!engine || engine.mode === 'loading') && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-black p-6">
          {engine?.duelInfo ? (
            <div className="carbon-panel p-8 max-w-2xl w-full flex flex-col items-center text-center gap-4 border-t-2 border-t-[#ff1e38]">
              <div className="font-mono-tech text-xs font-bold tracking-[0.28em] text-[#00e5ff] uppercase">
                CHAPTER {engine.duelInfo.chapterIndex} · {engine.duelInfo.chapterTitle}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-6 my-2">
                <span
                  className="font-head font-extrabold text-5xl sm:text-6xl uppercase text-white pb-1.5 border-b-4"
                  style={{ borderBottomColor: engine.duelInfo.heroColor }}
                >
                  {engine.duelInfo.heroName}
                </span>
                <span className="font-head font-extrabold text-2xl text-[#ff1e38] italic">VS</span>
                <span
                  className="font-head font-extrabold text-5xl sm:text-6xl uppercase text-white pb-1.5 border-b-4"
                  style={{ borderBottomColor: engine.duelInfo.rivalColor }}
                >
                  {engine.duelInfo.rivalName}
                </span>
              </div>
              {engine.duelInfo.quote && (
                <blockquote className="text-base italic text-neutral-300 max-w-lg">
                  “{engine.duelInfo.quote}”
                </blockquote>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center text-center gap-2">
              <div className="font-mono-tech text-xs font-bold tracking-[0.45em] text-[#00e5ff] uppercase">
                WORLD SERIES HYPERWORKS
              </div>
              <div className="font-head font-black italic text-6xl sm:text-8xl tracking-wider text-white">
                RASER<span className="text-[#ff1e38]">Z</span>
              </div>
            </div>
          )}

          <div className="flex flex-col items-center gap-2.5 w-full max-w-xs">
            <div className="w-full h-1.5 bg-neutral-900 overflow-hidden border border-white/15">
              <div
                className="h-full bg-[#00e5ff] transition-all duration-200"
                style={{ width: `${engine?.loadingProgress ?? 30}%` }}
              />
            </div>
            <div className="font-mono-tech text-xs font-bold tracking-[0.22em] text-neutral-400 uppercase">
              {engine?.loadingLabel ?? 'LOADING TELEMETRY…'}
            </div>
          </div>
        </div>
      )}

      {/* Active Menu Screens */}
      {engine && engine.mode === 'menu' && (
        <>
          {engine.screen === 'title' && <TitleScreen engine={engine} />}
          {engine.screen === 'hero' && <HeroScreen engine={engine} />}
          {engine.screen === 'main' && <MainHubScreen engine={engine} />}
          {engine.screen === 'campaign' && <CampaignScreen engine={engine} />}
          {engine.screen === 'section' && <SectionScreen engine={engine} />}
          {engine.screen === 'quick' && <QuickRaceScreen engine={engine} />}
          {engine.screen === 'garage' && <GarageScreen engine={engine} />}
          {engine.screen === 'cups' && <CupsScreen engine={engine} />}
          {engine.screen === 'tournament' && <TournamentScreen engine={engine} />}
          {engine.screen === 'leagues' && <LeaguesScreen engine={engine} />}
          {engine.screen === 'shop' && <ShopScreen engine={engine} />}
          {engine.screen === 'archive' && <ArchiveScreen engine={engine} />}
          {engine.screen === 'online' && <OnlineScreen engine={engine} />}
          {engine.screen === 'settings' && <SettingsScreen engine={engine} />}
          {engine.screen === 'howto' && <HowToScreen engine={engine} />}
        </>
      )}

      {/* Active Race Telemetry HUD */}
      {engine && (engine.mode === 'race' || engine.mode === 'paused' || engine.mode === 'results') && (
        <RaceHud engine={engine} />
      )}

      {/* Pause & Post-Race Classification Modals */}
      {engine && (engine.mode === 'paused' || engine.mode === 'results') && (
        <RaceModalOverlay engine={engine} />
      )}
    </div>
  );
}

export default App;
