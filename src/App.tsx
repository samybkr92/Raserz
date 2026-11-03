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

      {/* Loading, and the rival duel card before story races */}
      {(!engine || engine.mode === 'loading') && (
        <div className="rz-screen rz-scrim-full" style={{ zIndex: 50, background: 'var(--rz-bg)', placeItems: 'center', gridTemplateRows: '1fr auto' }}>
          {engine?.duelInfo ? (
            <div className="rz-col" style={{ alignItems: 'center', textAlign: 'center', gap: 18, maxWidth: 860 }}>
              <span className="rz-eyebrow">Chapter {engine.duelInfo.chapterIndex} · {engine.duelInfo.chapterTitle}</span>
              <div className="rz-row" style={{ gap: 28, flexWrap: 'wrap', justifyContent: 'center' }}>
                <span className="rz-h0" style={{ fontSize: 'clamp(48px, 7vw, 96px)', paddingBottom: 8, borderBottom: `4px solid ${engine.duelInfo.heroColor}` }}>{engine.duelInfo.heroName}</span>
                <span className="rz-h2 rz-red" style={{ fontStyle: 'italic' }}>vs</span>
                <span className="rz-h0" style={{ fontSize: 'clamp(48px, 7vw, 96px)', paddingBottom: 8, borderBottom: `4px solid ${engine.duelInfo.rivalColor}` }}>{engine.duelInfo.rivalName}</span>
              </div>
              {engine.duelInfo.quote && <p className="rz-quote" style={{ fontSize: 18, textAlign: 'left' }}>“{engine.duelInfo.quote}”</p>}
            </div>
          ) : (
            <h1 className="rz-h0">RASER<b>Z</b></h1>
          )}
          <div className="rz-col" style={{ alignItems: 'center', gap: 10, width: 'min(320px, 80vw)' }}>
            <div className="rz-bar red" style={{ width: '100%', height: 3 }}><i style={{ width: `${engine?.loadingProgress ?? 30}%` }} /></div>
            <span className="rz-eyebrow">{engine?.loadingLabel ?? 'Loading'}</span>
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
      {engine && !engine.photo.active && (engine.mode === 'race' || engine.mode === 'paused' || engine.mode === 'results') && (
        <RaceHud engine={engine} />
      )}

      {/* Pause & Post-Race Classification Modals */}
      {engine && !engine.photo.active && (engine.mode === 'paused' || engine.mode === 'results') && (
        <RaceModalOverlay engine={engine} />
      )}

      {/* Photo mode: only the controls strip, hidden from the saved picture (it is not part of the canvas). */}
      {engine && engine.photo.active && (
        <div className="rz-photo-bar">
          <span className="rz-eyebrow">Photo mode</span>
          <span>Drag or arrows to orbit</span>
          <span>Wheel or Q / E to zoom</span>
          <button type="button" className="rz-btn light sm" onClick={() => { engine.photo.shot = true; }}>Save picture</button>
          <button type="button" className="rz-btn sm" onClick={() => engine.exitPhoto()}>Back</button>
        </div>
      )}
    </div>
  );
}

export default App;
