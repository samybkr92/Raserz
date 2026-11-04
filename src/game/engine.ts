import * as THREE from 'three';
import { Stage, autoQuality, isTouchDevice, type Quality } from '../gfx/stage';
import { preloadCore } from '../gfx/assets';
import { Showroom } from '../gfx/showroom';
import { RaceView } from '../gfx/raceView';
import { Race, type Format, type RaceConfig, type RaceResult } from './race';
import { DEFAULT_RACE_LAPS } from './track';
import { noControls } from './kart';
import { AIDriver } from './ai';
import { playerSetup, aiSetup, rivals, storyField } from './setup';
import { Input, type NavAction, type InputMode } from '../input';
import { Audio } from '../audio';
import { driverById, carById } from '../data/roster';
import { OnlineSession, type Hello, type RoomSettings, type LobbyPlayer } from '../net/online';
import {
  setupToWire, wireToConfig, encodeEvents, encodeSnapshot, applySnapshot, extrapolate, encodeResult, decodeResult, mergeRemote, ControlBuffer,
  type WireConfig, type WireEvent, type WireSetup, type Snapshot,
} from '../net/sync';
import { trackById, TRACKS, skyFor } from '../data/tracks';
import { atmosphereFor } from '../data/atmosphere';
import { CHAPTERS, chapterRaces, bossRamp, raceDifficulty, SAMY_FINALE_HP, ALGIERS_CHAPTER, STORY_ONLY_TRACKS, RIVAL_LINES, SAMY_LINES } from '../data/campaign';
import { raceCoins, raceGold, type PowerClass, type CosmeticSlot } from '../data/economy';
import { Rewind } from './rewind';
import { PhotoMode } from './photoMode';
import { ShadowRecorder, loadShadow } from './shadow';
import {
  loadProfile, saveProfile, newProfile, clearCampaignRace, award, unlockedSection, sectionCleared, carHP, newCarState, type Profile,
} from '../core/profile';
import {
  continentalCup, intercontinentalCup, simulatedChampions, worldCup, hpLeague, playerRace, submitResult, isFinished, type Tournament,
} from '../core/tournament';

export type ScreenId =
  | 'title'
  | 'hero'
  | 'main'
  | 'campaign'
  | 'section'
  | 'quick'
  | 'cups'
  | 'tournament'
  | 'leagues'
  | 'garage'
  | 'shop'
  | 'archive'
  | 'online'
  | 'settings'
  | 'howto';

export type GarageTab = 'tuning' | 'drivers' | 'cars' | 'cosmetics';
export type ShopTab = 'cars' | 'outfits' | 'cosmetics';
export type GarageBackdrop = 'paddock' | 'studio';
export type GaragePreset = 'auto' | 'front' | 'side' | 'rear' | 'driver';

export type Ctx =
  | { kind: 'quick' }
  | { kind: 'campaign'; section: number; index: number }
  | { kind: 'tournament'; raceId: string }
  | { kind: 'online' };

export interface DuelLoadingInfo {
  chapterIndex: number;
  chapterTitle: string;
  heroName: string;
  heroColor: string;
  rivalName: string;
  rivalColor: string;
  quote: string;
}

export interface PostRaceSummary {
  title: string;
  success: boolean;
  format: Format;
  place: number;
  coins: number;
  gold: number;
  bestLap?: number;
  entries: {
    rank: number;
    name: string;
    colorHex: string;
    isPlayer: boolean;
    isOnline: boolean;
    eliminated: boolean;
    estimated: boolean;
    time: number;
  }[];
  crewUnlock?: {
    kind: 'crew' | 'crown';
    kicker: string;
    title: string;
    subtitle: string;
    colorHex: string;
  };
  unlockMessages: string[];
  canNext: boolean;
  canRetry: boolean;
}

const STEP = 1 / 120;
const SNAP_EVERY = 1 / 20;
const CTL_EVERY = 1 / 30;
const READY_TIMEOUT = 20;

export class GameEngine {
  profile: Profile = loadProfile();
  stage: Stage;
  input: Input;
  audio = new Audio();
  showroomView = new Showroom();

  mode: 'menu' | 'loading' | 'race' | 'paused' | 'results' = 'loading';
  screen: ScreenId = 'title';
  history: ScreenId[] = [];

  // UI sub-states
  section = 1;
  garageTab: GarageTab = 'cars';
  garageBackdrop: GarageBackdrop = 'studio';
  garagePreset: GaragePreset = 'auto';
  shopTab: ShopTab = 'cars';
  quickOpts: { track: string; format: Format; reverse: boolean; cls: PowerClass; laps: number } = {
    track: 'algiers',
    format: 'standard',
    reverse: false,
    cls: 250,
    laps: DEFAULT_RACE_LAPS,
  };
  leagueOpts: { cls: PowerClass; len: 4 | 6 | 8 | 10 } = { cls: 250, len: 4 };
  browsedDriverId: string = this.profile.selected.driver;
  browsedCarId: string = this.profile.selected.car;
  previewPaintColor: number | null = null;
  previewSkin: number | null = null;
  previewCosmetics: Partial<Record<CosmeticSlot, string>> = {};
  onlineCode = '';
  confirmReset = false;

  // Loading & Overlay states
  loadingProgress = 0;
  loadingLabel = 'INITIALIZING ENGINE…';
  duelInfo: DuelLoadingInfo | null = null;
  droneIntro: { t: number; dur: number; country: string; city: string; flag: string; trackName: string; laps: number; reverse: boolean } | null = null;
  postRace: PostRaceSummary | null = null;
  disconnectMessage: string | null = null;

  // Race state
  race: Race | null = null;
  /** Rewind buffer for the current race (not online). */
  rewind: Rewind | null = null;
  /** The menu soundtrack is playing. */
  private menuMusic = false;
  private photoMode: PhotoMode | null = null;
  /** Learns the player's line on this track for the shadow rival. */
  private shadowRec: ShadowRecorder | null = null;
  /** Photo mode (free camera round the frozen race), made on first use. */
  get photo(): PhotoMode {
    return (this.photoMode ??= new PhotoMode(this.stage.renderer.domElement));
  }
  view: RaceView | null = null;
  ctx: Ctx = { kind: 'quick' };
  lastCfg: RaceConfig | null = null;
  lastCtx: Ctx = { kind: 'quick' };

  // HUD live notifications
  hudEvents: {
    countdown: number | null;
    countdownAt: number;
    message: { text: string; color?: string; at: number } | null;
    toasts: { id: number; text: string }[];
  } = {
    countdown: null,
    countdownAt: 0,
    message: null,
    toasts: [],
  };
  private toastSeq = 1;

  // Online state
  private net: OnlineSession | null = null;
  onlineStatus = '';
  private netBusy = false;
  private netPending: WireEvent[] = [];
  private netSnaps: Snapshot[] = [];
  private netClock = 0;
  private netEndSent = false;
  private netKart = new Map<string, number>();
  private netWaiting = new Set<string>();
  private raceShownAt = 0;
  private clockT = 0;
  private ctlBuf = new ControlBuffer();
  private flown = false;

  private time = 0;
  private last = performance.now();
  private rafId = 0;
  private destroyed = false;
  private installEvt: (Event & { prompt: () => Promise<void> }) | null = null;

  private listeners = new Set<() => void>();
  private hudFrameListeners = new Set<(dt: number, race: Race, inputMode: InputMode) => void>();

  constructor(canvas: HTMLCanvasElement, touchRoot: HTMLElement) {
    // Ultra used to be everyone's default: unless the player chose it, start from the graphics chip instead.
    if (!this.profile.settings.qualityChosen) this.profile.settings.quality = 'auto';
    const q = this.profile.settings.quality;
    this.stage = new Stage(canvas, q === 'auto' ? autoQuality() : q);
    // Storm tracks: thunder rolls in after each lightning strike (only while racing).
    this.stage.onThunder = (power, delay) => { if (this.mode === 'race') this.audio.thunder(power, delay); };
    this.input = new Input(touchRoot);
    this.audio.setMuted(this.profile.settings.muted);
    this.section = unlockedSection(this.profile);
    this.browsedDriverId = this.profile.selected.driver;
    this.browsedCarId = this.profile.selected.car;

    if (this.profile.settings.steer === 'tilt') {
      const go = () => void this.input.setSteerMode('tilt');
      window.addEventListener('pointerdown', go, { once: true });
      go();
    }

    this.input.onNav((a) => this.onNav(a));

    window.addEventListener('pointerdown', () => {
      this.audio.unlock();
      if (this.droneIntro && this.mode === 'race' && this.raceShownAt && performance.now() - this.raceShownAt > 350) {
        this.endDrone();
      }
    });

    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (!e.repeat && this.droneIntro && this.mode === 'race' && performance.now() - this.raceShownAt > 350) {
        this.endDrone();
        return;
      }

      if (!e.repeat) {
        const k = e.key.toLowerCase();
        if (k === 'c' && this.mode === 'race') {
          this.cycleCameraMode();
        } else if (k === 'm') {
          this.setMuted(!this.profile.settings.muted);
        } else if (e.key === 'F3') {
          e.preventDefault();
          this.stage.togglePerf();
        } else if ((e.key === 'Enter' || e.key === ' ') && this.mode === 'menu' && this.screen === 'title') {
          e.preventDefault();
          this.enterFromTitle();
        }
      }
    });

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installEvt = e as Event & { prompt: () => Promise<void> };
      this.emitChange();
    });

    document.body.dataset.input = isTouchDevice() ? 'touch' : 'keyboard';
    this.syncBodyDataset();

    (window as unknown as { __wbr: GameEngine }).__wbr = this;
    (window as unknown as { __AI: typeof AIDriver }).__AI = AIDriver;
    (window as unknown as { render_game_to_text: () => string }).render_game_to_text = () =>
      JSON.stringify({
        mode: this.mode,
        screen: this.screen,
        quality: this.stage.quality,
        browsedCar: this.browsedCarId,
        browsedDriver: this.browsedDriverId,
        selectedCar: this.profile.selected.car,
        selectedDriver: this.profile.selected.driver,
        playerSpeed: this.race ? Math.round(this.race.player.speed * 3.6) : 0,
        playerTopSpeed: this.race ? Math.round(this.race.player.topSpeed * 3.6) : 0,
        rank: this.race ? this.race.player.place : 0,
      });

    void this.boot();
    this.scheduleNextFrame();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  onHudFrame(fn: (dt: number, race: Race, inputMode: InputMode) => void): () => void {
    this.hudFrameListeners.add(fn);
    return () => this.hudFrameListeners.delete(fn);
  }

  emitChange(): void {
    this.syncBodyDataset();
    for (const fn of this.listeners) fn();
  }

  private syncBodyDataset(): void {
    if (this.mode === 'race') {
      document.body.dataset.state = 'playing';
    } else if (this.mode === 'paused') {
      document.body.dataset.state = 'paused';
    } else if (this.mode === 'results') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = this.screen === 'title' ? 'title' : 'menu';
    }
    document.body.dataset.screen = this.mode === 'menu' ? this.screen : this.mode;
  }

  private scheduleNextFrame(): void {
    if (this.destroyed) return;
    this.rafId = requestAnimationFrame(() => this.frame());
  }

  destroy(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
  }

  private async boot(): Promise<void> {
    try {
      await preloadCore([carById(this.profile.selected.car).body], (f) => {
        this.loadingProgress = Math.round(f * 85);
        this.emitChange();
      });
    } catch {
      // Models also load on demand per race
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      this.loadingProgress = 100;
      this.mode = 'menu';
      if (!this.profile.heroChosen) {
        this.profile.heroChosen = true;
        this.save();
      }
      this.quickRace(this.quickOpts, true);
      return;
    }

    if (this.mode === 'loading') {
      this.screen = 'title';
      try {
        await this.updateShowroom('garage');
      } catch {
        // Non-fatal fallback
      }
      this.mode = 'menu';
    }
    this.loadingProgress = 100;
    this.emitChange();
  }

  // ---------- Navigation & State ----------

  openScreen(id: ScreenId, push = true): void {
    if (push && this.screen !== id) this.history.push(this.screen);
    this.screen = id;
    this.confirmReset = false;
    const cls = this.profile.cars[this.profile.selected.car]?.cls ?? 250;
    if (id === 'quick') this.quickOpts.cls = cls;
    if (id === 'leagues') this.leagueOpts.cls = cls;
    if (id === 'garage' || id === 'shop') {
      this.browsedDriverId = this.profile.selected.driver;
      this.browsedCarId = this.profile.selected.car;
      this.previewPaintColor = null;
      this.previewSkin = null;
      this.previewCosmetics = {};
    } else if (id === 'main' || id === 'title' || id === 'hero') {
      this.browsedDriverId = this.profile.selected.driver;
      this.browsedCarId = this.profile.selected.car;
      this.previewPaintColor = null;
      this.previewSkin = null;
      this.previewCosmetics = {};
    }

    // Update 3D background stage
    if (id === 'title' || id === 'hero' || id === 'main') {
      void this.updateShowroom('garage');
    } else if (id === 'garage') {
      void this.updateShowroom('garage', this.browsedDriverId);
    } else if (id === 'shop') {
      void this.updateShowroom('garage', this.browsedDriverId);
    } else if (id === 'archive') {
      void this.updateShowroom('archive');
    } else if (id === 'quick') {
      void this.updateShowroom('track', this.quickOpts.track);
    }

    this.emitChange();
  }

  back(): void {
    this.sfx('back');
    const prev = this.history.pop() ?? 'main';
    this.openScreen(prev, false);
  }

  enterFromTitle(): void {
    this.sfx('select');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.openScreen(this.profile.heroChosen ? 'main' : 'hero');
  }

  startImmediateRace(): void {
    this.sfx('select');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    if (!this.profile.heroChosen) {
      this.profile.heroChosen = true;
      this.save();
    }
    const cls = this.profile.cars[this.profile.selected.car]?.cls ?? 250;
    this.quickOpts.cls = cls;
    this.quickRace(this.quickOpts, true);
  }

  setGarageBackdrop(backdrop: GarageBackdrop): void {
    if (this.garageBackdrop === backdrop) return;
    this.sfx('select');
    this.garageBackdrop = backdrop;
    this.updateShowroom('garage', this.garageTab === 'drivers' ? this.browsedDriverId : this.profile.selected.driver);
    this.emitChange();
  }

  setGaragePreset(preset: GaragePreset): void {
    this.sfx('select');
    this.garagePreset = preset;
    this.stage.setGaragePreset(preset);
    this.emitChange();
  }

  cycleCameraMode(): 'chase' | 'close' | 'hood' {
    const next = this.stage.cycleCamMode();
    this.sfx('select');
    this.pushToast(`CAMERA: ${next.toUpperCase()}`);
    this.emitChange();
    return next;
  }

  get camMode(): 'chase' | 'close' | 'hood' {
    return this.stage.camMode;
  }

  // ---------- GameApi Methods ----------

  save(): void {
    saveProfile(this.profile);
    this.emitChange();
  }

  sfx(name: string): void {
    this.audio.unlock();
    this.audio.sfx(name);
  }

  canInstall(): boolean {
    return !!this.installEvt || /iphone|ipad/i.test(navigator.userAgent);
  }

  install(): void {
    if (this.installEvt) void this.installEvt.prompt();
  }

  setQuality(q: Profile['settings']['quality']): void {
    this.profile.settings.quality = q;
    this.profile.settings.qualityChosen = q !== 'auto';
    this.stage.setQuality(q === 'auto' ? autoQuality() : (q as Quality));
    this.save();
    if (this.mode === 'menu') {
      if (this.screen === 'archive') void this.updateShowroom('archive');
      else if (this.screen === 'quick') void this.updateShowroom('track', this.quickOpts.track);
      else void this.updateShowroom('garage', this.browsedDriverId);
    }
  }

  async setSteer(mode: 'drag' | 'tilt'): Promise<boolean> {
    const done = await this.input.setSteerMode(mode);
    if (done) {
      this.profile.settings.steer = mode;
      this.save();
    }
    return done;
  }

  /** Braking-line assist: off, only where the car must slow, or the full racing line. */
  setAssist(a: 'off' | 'braking' | 'full'): void {
    this.profile.settings.assist = a;
    if (this.view?.brakingLine) this.view.brakingLine.mode = a;
    this.save();
    this.emitChange();
  }

  setMuted(m: boolean): void {
    this.profile.settings.muted = m;
    this.audio.setMuted(m);
    this.save();
  }

  resetProgress(): void {
    this.profile = newProfile();
    this.save();
    this.openScreen('hero', false);
  }

  async updateShowroom(mode: 'title' | 'garage' | 'archive' | 'track', arg?: string): Promise<void> {
    if (this.mode !== 'menu' && this.mode !== 'loading') return;
    const p = this.profile;
    const done = () => {
      if (this.mode !== 'menu' && this.mode !== 'loading') return;
      const sm = this.showroomView;
      if (sm.mode === 'paddock') {
        this.stage.setEnvironment(sm.palette, atmosphereFor('algiers'));
        this.stage.setContent(sm.group);
        return;
      }
      const trackId = sm.mode === 'track' ? sm.trackId : undefined;
      this.stage.setEnvironment(sm.palette, trackId ? atmosphereFor(trackId) : undefined);
      if (trackId) {
        const night = !!sm.palette.night;
        const atmo = atmosphereFor(trackId);
        void this.stage.setSky(
          skyFor(trackId),
          !night,
          night,
          ['sunset', 'golden', 'sunrise'].includes(atmo.time),
        );
      }
      this.stage.setContent(sm.group);
      const shift = this.screen === 'title' ? 0 : this.screen === 'main' ? 0.12 : 0.26;
      this.stage.workshopCam(this.time, sm.focus, shift, sm.mode === 'archive');
      this.stage.render();
    };

    if (mode === 'archive') {
      await this.showroomView.archive(p).then(done);
    } else if (mode === 'track' && arg && this.stage.quality !== 'low') {
      await this.showroomView.track(arg).then(done);
    } else {
      const hq = !this.stage.isSoftwareGl && this.stage.quality !== 'low';
      const others = (id: string) => ({ ...aiSetup(id, 250, 0), skin: p.skin[id] ?? 0 });
      const focusId = arg ?? this.browsedDriverId ?? p.selected.driver;
      const targetCarId = (this.screen === 'garage' || this.screen === 'shop') ? this.browsedCarId : p.selected.car;
      const carDef = carById(targetCarId);
      const savedCarState = p.cars[targetCarId] ?? newCarState(carDef.cls);
      const mergedCosmetics: Record<CosmeticSlot, string> & { paintColor?: string } = {
        ...savedCarState.cosmetics,
        ...this.previewCosmetics,
      };
      if (this.previewPaintColor !== null) {
        if (this.previewPaintColor < 0) {
          delete mergedCosmetics.paintColor;
        } else {
          mergedCosmetics.paintColor = String(this.previewPaintColor);
        }
      }
      const previewSetup = {
        ...playerSetup(p),
        car: carDef,
        cls: savedCarState.cls,
        cosmetics: mergedCosmetics,
        driver: driverById(focusId),
        skin: this.previewSkin ?? (p.skin[focusId] ?? 0),
      };
      const isPaddock = this.garageBackdrop === 'paddock' && this.screen !== 'shop';
      if (!isPaddock) {
        const withDriver = this.screen === 'hero' || (this.screen === 'garage' && this.garageTab === 'drivers');
        await this.showroomView.studioGarage(previewSetup, hq, withDriver).then(done);
      } else {
        await this.showroomView.garage(previewSetup, hq, others, focusId).then(done);
      }
    }
  }

  focusDriver(id: string, skinOverride: number | null = null): void {
    this.browsedDriverId = id;
    this.previewSkin = skinOverride;
    if (this.showroomView.mode === 'paddock' && skinOverride === null) {
      this.showroomView.focusDriver(id);
    } else {
      void this.updateShowroom('garage', id);
    }
    this.emitChange();
  }

  focusCar(carId: string): void {
    this.browsedCarId = carId;
    this.previewPaintColor = null;
    this.previewCosmetics = {};
    void this.updateShowroom('garage', this.browsedDriverId);
    this.emitChange();
  }

  previewPaint(hexColor: number | null): void {
    this.previewPaintColor = hexColor;
    const targetCarId = this.browsedCarId;
    if (this.profile.cars[targetCarId] && hexColor !== null) {
      if (hexColor < 0) {
        delete this.profile.cars[targetCarId].cosmetics.paintColor;
      } else {
        this.profile.cars[targetCarId].cosmetics.paintColor = String(hexColor);
      }
      this.save();
    }
    void this.updateShowroom('garage', this.browsedDriverId);
    this.emitChange();
  }

  previewCosmetic(slot: CosmeticSlot, cosmeticId: string): void {
    this.previewCosmetics = { ...this.previewCosmetics, [slot]: cosmeticId };
    void this.updateShowroom('garage', this.browsedDriverId);
    this.emitChange();
  }

  // ---------- Race Starters ----------

  quickRace(o = this.quickOpts, skipDrone = false): void {
    const p = this.profile;
    const field = o.format === 'chrono' ? [] : rivals(p.selected.driver, 11);
    void this.start(
      {
        track: trackById(o.track),
        reverse: o.reverse,
        laps: o.laps ?? DEFAULT_RACE_LAPS,
        format: o.format,
        pods: true,
        eliminationEvery: 25,
        entrants: [playerSetup(p, o.cls), ...field.map((id, i) => aiSetup(id, o.cls, 0.35 + i * 0.05))],
      },
      { kind: 'quick' },
      skipDrone,
    );
  }

  campaignRace(section: number, index: number): void {
    const p = this.profile;
    const s = CHAPTERS[section - 1];
    const r = chapterRaces(s)[index - 1];
    if (section >= ALGIERS_CHAPTER && carHP(p.cars[p.selected.car]) < SAMY_FINALE_HP) return;
    const track = trackById(r.track);
    const me = playerSetup(p, s.cls);
    let entrants = [me];
    if (r.format === 'boss') {
      entrants.push(aiSetup(s.rival!, s.cls, bossRamp(s), true));
    } else if (r.format !== 'chrono') {
      const pool = [s.rival, ...CHAPTERS.slice(0, section).map((x) => x.rival).reverse()].filter(
        (id, i, a): id is string => !!id && id !== p.selected.driver && id !== 'samy' && a.indexOf(id) === i,
      );
      const extra = rivals(p.selected.driver, 20).filter((id) => !pool.includes(id));
      entrants = [me, ...storyField([...pool, ...extra].slice(0, 11), s.cls, r.ramp)];
    }
    const difficulty = raceDifficulty(s, r);
    void this.start(
      { track, reverse: r.reverse, laps: DEFAULT_RACE_LAPS, format: r.format, pods: true, eliminationEvery: 25, entrants, difficulty },
      { kind: 'campaign', section, index },
    );
  }

  newTournament(kind: 'continental' | 'intercontinental' | 'worldcup' | 'league', args: Record<string, string | number>): void {
    const p = this.profile;
    const rng = Math.random;
    const me = p.selected.driver;
    let t: Tournament;
    if (kind === 'continental') t = continentalCup(args.continent as never, me, rng);
    else if (kind === 'intercontinental') t = intercontinentalCup(me, simulatedChampions(me, rng));
    else if (kind === 'worldcup') t = worldCup(me, rng);
    else {
      const pool = TRACKS.map((x) => x.id)
        .filter((id) => !STORY_ONLY_TRACKS.includes(id))
        .sort(() => rng() - 0.5);
      t = hpLeague(me, Number(args.cls) as PowerClass, Number(args.len) as 4 | 6 | 8 | 10, pool, rng);
    }
    p.tournament = t;
    this.save();
    this.openScreen('tournament');
  }

  tournamentRace(): void {
    const p = this.profile;
    const t = p.tournament as Tournament;
    const spec = playerRace(t);
    if (!spec) return;
    const car = p.cars[p.selected.car];
    const cls = (t.league?.cls ?? car.cls) as PowerClass;
    const others = spec.entrants.filter((id) => id !== t.player);
    void this.start(
      {
        track: trackById(spec.track),
        reverse: false,
        laps: DEFAULT_RACE_LAPS,
        format: spec.entrants.length === 2 ? 'boss' : 'heat',
        pods: true,
        eliminationEvery: 25,
        entrants: [playerSetup(p, cls), ...others.map((id) => aiSetup(id, cls, 0.6, spec.entrants.length === 2))],
        difficulty: 0.6,
      },
      { kind: 'tournament', raceId: spec.id },
    );
  }

  dropTournament(): void {
    this.profile.tournament = null;
    this.save();
  }

  // ---------- Online Multiplayer ----------

  get online(): { role: 'host' | 'guest'; code: string; me: string; players: LobbyPlayer[]; settings: RoomSettings; busy: boolean } | null {
    const n = this.net;
    return n ? { role: n.role, code: n.code, me: n.me, players: n.players, settings: n.settings, busy: this.netBusy } : null;
  }

  get onlineBusy(): boolean {
    return this.netBusy;
  }

  private hello(): Hello {
    const p = this.profile;
    const car = p.cars[p.selected.car];
    return {
      name: p.settings.name || driverById(p.selected.driver).name,
      driverId: p.selected.driver,
      carId: p.selected.car,
      levels: { ...car.levels },
      cosmetics: { ...car.cosmetics },
      skin: p.skin[p.selected.driver] ?? 0,
    };
  }

  setOnlineName(name: string): void {
    this.profile.settings.name = name.replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 14);
    this.save();
  }

  private netEvents() {
    return {
      lobby: () => this.emitChange(),
      start: (cfg: WireConfig) => this.netStart(cfg),
      snap: (snap: Snapshot) => {
        this.netSnaps.push(snap);
        if (this.netSnaps.length > 40) this.netSnaps.shift();
      },
      end: (r: Parameters<typeof decodeResult>[1]) => {
        const race = this.race;
        if (!race || this.ctx.kind !== 'online') return;
        try {
          for (const snap of this.netSnaps.splice(0)) applySnapshot(race, snap);
          race.setOutcome(decodeResult(race, r));
        } catch (err) {
          console.error('bad result', err);
          this.netDisconnected('Race data from the host was invalid');
          return;
        }
        if (this.mode === 'paused') {
          this.mode = 'race';
          this.emitChange();
        }
      },
      control: (peer: string, c: Parameters<typeof mergeRemote>[2]) => {
        const id = this.netKart.get(peer);
        if (this.race && id !== undefined && this.ctx.kind === 'online') mergeRemote(this.race, id, c);
      },
      ready: (peer: string) => {
        this.netWaiting.delete(peer);
      },
      left: (peer: string) => {
        this.netWaiting.delete(peer);
        const id = this.netKart.get(peer);
        if (this.race && id !== undefined && this.ctx.kind === 'online') {
          const k = this.race.karts[id];
          this.race.dropRemote(id);
          this.race.emit({
            type: 'msg',
            text: `${(k.setup.tag ?? k.driver.name).toUpperCase()} LEFT — AI TAKES OVER`,
            color: '#38bdf8',
          });
        }
      },
      closed: (reason: string) => this.netDisconnected(reason),
    };
  }

  private netDisconnected(reason: string): void {
    this.net?.close();
    this.net = null;
    this.onlineStatus = reason;
    if (this.ctx.kind === 'online' && (this.mode === 'race' || this.mode === 'paused' || this.mode === 'loading')) {
      this.mode = 'results';
      this.disconnectMessage = reason;
      this.emitChange();
    } else {
      this.emitChange();
    }
  }

  async hostOnline(): Promise<void> {
    if (this.net || this.netBusy) return;
    this.netBusy = true;
    this.onlineStatus = 'Opening room…';
    this.emitChange();
    const p = this.profile;
    const cls = p.cars[p.selected.car].cls;
    try {
      this.net = await OnlineSession.host(
        this.hello(),
        { trackId: 'algiers', format: 'standard', reverse: false, cls },
        this.netEvents(),
      );
      this.onlineStatus = '';
    } catch (err) {
      this.onlineStatus = `Could not open a room: ${(err as Error).message ?? err}`;
    }
    this.netBusy = false;
    this.emitChange();
  }

  async joinOnline(code: string): Promise<void> {
    if (this.net || this.netBusy) return;
    if (!/^\d{5}$/.test(code)) {
      this.onlineStatus = 'Room codes have 5 digits';
      this.emitChange();
      return;
    }
    this.netBusy = true;
    this.onlineStatus = `Joining room ${code}…`;
    this.emitChange();
    try {
      this.net = await OnlineSession.join(code, this.hello(), this.netEvents());
      this.onlineStatus = '';
    } catch (err) {
      this.onlineStatus = (err as Error).message ?? String(err);
    }
    this.netBusy = false;
    this.emitChange();
  }

  leaveOnline(): void {
    this.net?.close();
    this.net = null;
    this.onlineStatus = '';
    this.emitChange();
  }

  onlineSettings(s: Partial<RoomSettings>): void {
    if (!this.net?.isHost) return;
    this.net.setSettings({ ...this.net.settings, ...s });
    this.emitChange();
  }

  startOnline(): void {
    const n = this.net;
    if (!n?.isHost || n.inRace) return;
    const { trackId, format, reverse, cls } = n.settings;
    const human = (pl: LobbyPlayer): WireSetup => ({
      driverId: pl.driverId,
      carId: pl.carId,
      cls,
      levels: pl.levels[cls] ?? { speed: 0, accel: 0, handling: 0, armor: 0 },
      cosmetics: pl.cosmetics,
      skin: pl.skin,
      skill: 1,
      tag: pl.name,
      peer: pl.id,
    });
    const me = { ...this.hello(), id: 'host' };
    const players = [me, ...n.players.filter((pl) => pl.id !== 'host')];
    const used = players.map((pl) => pl.driverId);
    const fill = rivals('', 21)
      .filter((id) => !used.includes(id))
      .slice(0, Math.max(0, 12 - players.length));
    const cfg: WireConfig = {
      trackId,
      reverse,
      laps: DEFAULT_RACE_LAPS,
      format,
      entrants: [...players.map(human), ...fill.map((id) => setupToWire(aiSetup(id, cls, 0.5), ''))],
    };
    this.netKart = new Map(
      cfg.entrants.map((e, i) => [e.peer, i] as [string, number]).filter(([peer]) => peer && peer !== 'host'),
    );
    this.netWaiting = new Set(n.guests);
    n.inRace = true;
    n.broadcast({ t: 'start', cfg });
    this.netStart(cfg);
  }

  private netStart(cfg: WireConfig): void {
    const n = this.net;
    if (!n) return;
    this.netSnaps = [];
    this.netPending = [];
    this.netClock = 0;
    this.netEndSent = false;
    this.ctlBuf.take();
    let rc: RaceConfig;
    try {
      rc = wireToConfig(cfg, n.me);
    } catch (err) {
      console.error('bad race config', err);
      this.netDisconnected('Race setup from the host was invalid');
      return;
    }
    if (!rc.entrants.some((e) => e.isPlayer)) {
      this.netDisconnected('You are not in this race');
      return;
    }
    void this.start(rc, { kind: 'online' }).then(() => {
      if (this.net && !this.net.isHost && this.race) this.net.sendReady();
    });
  }

  // ---------- Race Lifecycle ----------

  async start(cfg: RaceConfig, ctx: Ctx, skipDrone = false): Promise<void> {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    this.audio.unlock();
    this.mode = 'loading';
    this.ctx = ctx;
    this.lastCfg = cfg;
    this.lastCtx = ctx;
    this.postRace = null;
    this.disconnectMessage = null;
    this.loadingLabel = `${cfg.track.name}${cfg.reverse ? ' (Reverse)' : ''}`;
    this.duelInfo = null;

    if (ctx.kind === 'campaign' && cfg.format === 'boss' && cfg.entrants[1]) {
      const me = cfg.entrants[0].driver;
      const them = cfg.entrants[1].driver;
      const ch = CHAPTERS[ctx.section - 1];
      const line =
        them.id === 'samy'
          ? ch.track === 'bejaia'
            ? SAMY_LINES.bejaia
            : SAMY_LINES.algiers
          : RIVAL_LINES[them.id] ?? '';
      const hexc = (n: number) => '#' + n.toString(16).padStart(6, '0');
      this.duelInfo = {
        chapterIndex: ch.index,
        chapterTitle: ch.title,
        heroName: me.name,
        heroColor: hexc(me.colors.paint),
        rivalName: them.name,
        rivalColor: hexc(them.colors.paint),
        quote: line,
      };
    }

    this.emitChange();
    await new Promise((r) => setTimeout(r, 30));

    this.view?.dispose();
    this.stage.mirror = null;
    this.stage.probe = null;
    this.stage.reflectionSkip = [];
    const race = new Race(cfg);
    const view = new RaceView(race);
    try {
      await view.build(this.stage.density, this.stage.quality);
      if (view.brakingLine) view.brakingLine.mode = this.profile.settings.assist ?? 'braking';
      view.onSplash = (power) => { if (this.mode === 'race') this.audio.splash(power); };
    } catch (err) {
      console.error('race build failed', err);
      this.mode = 'menu';
      this.openScreen('main', false);
      return;
    }

    this.race = race;
    this.rewind = this.ctx.kind === 'online' ? null : new Rewind(race);
    this.shadowRec = this.ctx.kind === 'online' ? null : new ShadowRecorder(race);
    // Quick races: the last rival on the grid drives the line you drove here before.
    const learnt = this.ctx.kind === 'quick' ? loadShadow(race.track) : null;
    const shadowAi = race.ais[race.ais.length - 1];
    if (learnt && shadowAi) {
      shadowAi.shadow = learnt;
      shadowAi.kart.setup.shadow = true;
    }
    this.view = view;
    this.stage.mirror = view.mirror;
    this.stage.probe = view.probe;
    this.stage.reflectionSkip = view.farKarts;
    this.stage.setEnvironment(cfg.track.palette, atmosphereFor(cfg.track.id));
    this.stage.setHaze(true);
    const atmo = atmosphereFor(cfg.track.id);
    const warm = ['sunset', 'golden', 'sunrise'].includes(atmo.time);
    await this.stage.setSky(
      skyFor(cfg.track.id),
      !cfg.track.palette.night,
      !!cfg.track.palette.night,
      warm,
      atmo.procSky ? 0.85 : 1.0,
    );
    this.stage.setContent(view.group);

    this.hudEvents = { countdown: null, countdownAt: 0, message: null, toasts: [] };
    this.input.setTouchDriving(true);
    // The player's own engine, and a darker mix of the soundtrack for night and storm stages.
    this.audio.setCar(race.player.setup.car.body);
    const atm = atmosphereFor(race.track.def.id);
    this.audio.music(true, atm.time === 'night' || atm.storm ? 'night' : 'race');
    this.menuMusic = false;

    const p = race.player;
    this.stage.follow(0, p.pos, p.heading, 0, 0, skipDrone ? 0 : 1, true);
    this.mode = 'race';
    this.raceShownAt = performance.now();
    this.flown = skipDrone;

    if (ctx.kind !== 'online' && !skipDrone) {
      const t = cfg.track;
      this.droneIntro = {
        t: 0,
        dur: 1.8,
        country: t.country,
        city: t.city,
        flag: t.flag,
        trackName: t.name,
        laps: cfg.laps,
        reverse: cfg.reverse,
      };
      document.body.classList.add('drone');
    } else {
      this.droneIntro = null;
      document.body.classList.remove('drone');
    }

    this.emitChange();
  }

  endDrone(): void {
    if (!this.droneIntro || !this.race) return;
    this.droneIntro = null;
    document.body.classList.remove('drone');
    this.flown = true;
    const p = this.race.player;
    this.stage.follow(0, p.pos, p.heading, 0, 0, 0, true);
    this.emitChange();
  }

  pause(): void {
    if (this.mode !== 'race') return;
    this.mode = 'paused';
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    this.emitChange();
  }

  resume(): void {
    if (this.mode !== 'paused') return;
    this.sfx('select');
    this.mode = 'race';
    this.audio.music(true);
    this.last = performance.now();
    this.emitChange();
  }

  enterPhoto(): void {
    if (this.mode !== 'paused' || !this.race) return;
    this.sfx('select');
    this.photo.enter(this.race.player.heading);
    this.emitChange();
  }

  exitPhoto(): void {
    if (!this.photoMode?.active) return;
    this.photo.exit();
    this.emitChange();
  }

  restartRace(): void {
    this.exitPhoto();
    this.sfx('select');
    if (this.lastCfg && this.lastCtx.kind !== 'online') {
      void this.start(this.lastCfg, this.lastCtx, true);
    }
  }

  quitRace(advanceNext = false): void {
    this.exitPhoto();
    this.sfx('select');
    const ctx = this.ctx;
    if (ctx.kind === 'online' && this.mode === 'paused') {
      this.leaveOnline();
    }
    this.mode = 'menu';
    this.droneIntro = null;
    this.postRace = null;
    this.disconnectMessage = null;
    document.body.classList.remove('drone', 'timestop');
    this.input.setTouchDriving(false);
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    this.view?.dispose();
    this.view = null;
    this.stage.mirror = null;
    this.stage.probe = null;
    this.race = null;

    if (ctx.kind === 'tournament') {
      this.openScreen('tournament', false);
      if (advanceNext && playerRace(this.profile.tournament as Tournament)) {
        this.tournamentRace();
      }
      return;
    }
    if (ctx.kind === 'campaign') {
      const s = CHAPTERS[ctx.section - 1];
      const nextIndex = sectionCleared(this.profile, ctx.section) + 1;
      this.openScreen('section', false);
      if (advanceNext && nextIndex <= s.races) {
        this.campaignRace(ctx.section, nextIndex);
      } else if (advanceNext && this.profile.campaign.bosses.includes(ctx.section) && ctx.section < CHAPTERS.length) {
        this.section = ctx.section + 1;
        this.campaignRace(ctx.section + 1, 1);
      }
      return;
    }
    if (ctx.kind === 'online') {
      this.openScreen('online', false);
      return;
    }
    this.openScreen('quick', false);
  }

  private finish(res: RaceResult): void {
    this.mode = 'results';
    document.body.classList.remove('timestop', 'drone');
    this.audio.engine(0, false, false, false);
    this.audio.music(false);

    const p = this.profile;
    const race = this.race!;
    const ctx = this.ctx;
    const place = res.playerPlace;
    const cls = race.player.setup.cls;
    const field = race.karts.length;
    const msgs: string[] = [];
    let coins = 0;
    let gold = 0;
    let success = place <= 3;
    let canNext = false;
    let crewUnlock: PostRaceSummary['crewUnlock'];

    const format = race.cfg.format;
    if (format === 'chrono') success = !!res.success;

    p.stats.races++;
    if (place === 1 && format !== 'chrono') p.stats.wins++;
    if (place <= 3 && format !== 'chrono') p.stats.podiums++;
    p.stats.hits += race.player.hitsLanded;
    if (res.bestLap) {
      const id = race.cfg.track.id;
      p.stats.bestLaps[id] = Math.min(p.stats.bestLaps[id] ?? Infinity, res.bestLap);
    }

    const hexc = (n: number) => '#' + n.toString(16).padStart(6, '0');

    if (ctx.kind === 'campaign') {
      const s = CHAPTERS[ctx.section - 1];
      const r = chapterRaces(s)[ctx.index - 1];
      const final = ctx.index === s.races;
      success = format === 'chrono' ? !!res.success : place <= r.needPlace;
      const firstClear = success && ctx.index > sectionCleared(p, ctx.section);
      coins = success
        ? raceCoins(s.cls, format === 'chrono' ? 1 : place, field) * (firstClear ? 1.5 : 1)
        : raceCoins(s.cls, place, field) * 0.3;
      gold = success ? raceGold(place, final) : 0;
      if (final && success && ctx.section >= ALGIERS_CHAPTER) {
        coins *= 2;
        gold += 125;
      }
      const newCrew = final && success && s.rival && s.rival !== 'samy' && !p.drivers.includes(s.rival) ? driverById(s.rival) : null;
      const crowned = final && success && s.index === CHAPTERS.length && !p.campaign.samyBeaten;
      if (success) msgs.push(...clearCampaignRace(p, ctx.section, ctx.index, final));
      if (newCrew) {
        crewUnlock = {
          kind: 'crew',
          kicker: 'NEW IN YOUR CREW',
          title: newCrew.name.toUpperCase(),
          subtitle: `${newCrew.ultimateName} · Drive as ${newCrew.name} from the Garage`,
          colorHex: hexc(newCrew.colors.paint),
        };
      }
      if (crowned) {
        crewUnlock = {
          kind: 'crown',
          kicker: 'BEJAIA · THE FINAL TEST',
          title: 'THE GREATEST DRIVER',
          subtitle: 'Samy joins your crew · His Phantom Stage 3 is yours',
          colorHex: '#38bdf8',
        };
      }
      canNext =
        success &&
        (sectionCleared(p, ctx.section) < s.races ||
          (final && ctx.section < CHAPTERS.length && p.cars[p.selected.car].levels[CHAPTERS[ctx.section].cls] !== undefined));
      if (success && final && ctx.section < CHAPTERS.length) {
        msgs.push(`Chapter ${unlockedSection(p)}: ${CHAPTERS[unlockedSection(p) - 1].title}`);
      }
      const lv = race.player.setup.levels;
      if (!success && lv.speed + lv.accel + lv.handling + lv.armor < 8 && format !== 'chrono') {
        msgs.push('Tip: Upgrade your car in the Garage — rivals get faster through each chapter');
      }
    } else if (ctx.kind === 'tournament') {
      const t = p.tournament as Tournament;
      const order = res.entries.map((e) => e.driverId);
      submitResult(t, ctx.raceId, order, Math.random);
      coins = raceCoins(cls, place, field);
      gold = raceGold(place, false);
      if (isFinished(t)) {
        const champ = t.champion === t.player;
        if (champ) {
          if (t.kind === 'continental' && !p.trophies.cups.includes(t.continent!)) p.trophies.cups.push(t.continent!);
          if (t.kind === 'intercontinental') p.trophies.intercontinental = true;
          if (t.kind === 'worldcup') p.trophies.worldCup = true;
          if (t.kind === 'league' && !p.trophies.leagues.includes(t.league!.cls)) p.trophies.leagues.push(t.league!.cls);
          coins += 5000 + cls * 10;
          gold += 100;
          msgs.push(`${t.title} CHAMPION!`);
        } else {
          msgs.push(`${t.title}: Champion ${driverById(t.champion!).name}`);
        }
      } else if (t.playerOutRound) {
        msgs.push(`Knocked out in ${t.playerOutRound}`);
      } else {
        msgs.push('You advance to the next heat!');
      }
      success = !t.playerOutRound;
      canNext = !isFinished(t) && !!playerRace(t);
    } else {
      coins = raceCoins(cls, format === 'chrono' ? (res.success ? 1 : 6) : place, field);
      gold = raceGold(place, false);
    }

    coins = Math.round(coins);
    award(p, coins, gold);
    saveProfile(p);
    if (success) this.audio.sfx('win');

    const title =
      format === 'chrono'
        ? res.success
          ? `BEAT THE CLOCK! +${res.chronoLeft!.toFixed(1)}s`
          : 'OUT OF TIME'
        : format === 'elimination' && race.player.eliminated
          ? `ELIMINATED — ${place}${['th', 'st', 'nd', 'rd'][place] ?? 'th'}`
          : place === 1
            ? 'VICTORY — 1ST PLACE!'
            : `${place}${['th', 'st', 'nd', 'rd'][place] ?? 'th'} PLACE`;

    this.postRace = {
      title,
      success,
      format,
      place,
      coins,
      gold,
      bestLap: res.bestLap,
      entries: res.entries.map((e, i) => ({
        rank: i + 1,
        name: e.kart.setup.tag ?? (e.kart.setup.shadow ? 'Shadow' : e.name),
        colorHex: hexc(e.kart.driver.colors.paint),
        isPlayer: e.isPlayer,
        isOnline: !!e.kart.setup.tag,
        eliminated: e.eliminated,
        estimated: e.estimated,
        time: e.time,
      })),
      crewUnlock,
      unlockMessages: msgs.filter((m) => !crewUnlock || !/joins your crew|GREATEST DRIVER|is yours/.test(m)),
      canNext,
      canRetry: ctx.kind !== 'tournament' && ctx.kind !== 'online',
    };

    this.emitChange();
  }

  // ---------- Input & Loop ----------

  private onNav(a: NavAction): void {
    if (this.droneIntro && this.mode === 'race') {
      if (a === 'confirm' || a === 'back' || a === 'pause') this.endDrone();
      return;
    }
    if (this.mode === 'race') {
      if (a === 'pause') this.pause();
      else if (a === 'camera') this.cycleCameraMode();
      return;
    }
    if (this.mode === 'paused' && this.photoMode?.active) {
      if (a === 'pause' || a === 'back') this.exitPhoto();
      else if (a === 'confirm') this.photo.shot = true;
      return;
    }
    if (this.mode === 'paused') {
      if (a === 'pause' || a === 'back') {
        this.resume();
        return;
      }
      if (a === 'up' || a === 'down' || a === 'left' || a === 'right') {
        this.moveMenuFocus(a);
        return;
      }
      if (a === 'confirm') {
        if (!this.activateFocusedControl()) this.resume();
        return;
      }
      return;
    }
    if (this.mode === 'results') {
      if (a === 'up' || a === 'down' || a === 'left' || a === 'right') {
        this.moveMenuFocus(a);
        return;
      }
      if (a === 'confirm') {
        if (!this.activateFocusedControl()) {
          if (this.postRace?.canNext) this.quitRace(true);
          else this.quitRace(false);
        }
      } else if (a === 'back') {
        this.quitRace(false);
      }
      return;
    }
    if (this.mode === 'menu') {
      if (a === 'back') {
        if (this.screen !== 'title' && this.screen !== 'main' && this.screen !== 'hero') {
          this.back();
        }
        return;
      }
      if (a === 'tabL' || a === 'tabR') {
        this.cycleScreenTab(a === 'tabR' ? 1 : -1);
        return;
      }
      if (a === 'camera') {
        const order: GaragePreset[] = ['auto', 'front', 'side', 'rear', 'driver'];
        const next = order[(order.indexOf(this.garagePreset) + 1) % order.length];
        this.setGaragePreset(next);
        return;
      }
      if (a === 'up' || a === 'down' || a === 'left' || a === 'right') {
        this.moveMenuFocus(a);
        return;
      }
      if (a === 'confirm') {
        if (!this.activateFocusedControl()) {
          if (this.screen === 'title') this.enterFromTitle();
        }
      }
    }
  }

  private cycleScreenTab(dir: -1 | 1): void {
    this.sfx('select');
    if (this.screen === 'garage') {
      const tabs: GarageTab[] = ['cars', 'cosmetics', 'drivers', 'tuning'];
      const idx = (tabs.indexOf(this.garageTab) + dir + tabs.length) % tabs.length;
      this.garageTab = tabs[idx];
      void this.updateShowroom('garage', this.browsedDriverId);
      this.emitChange();
    } else if (this.screen === 'shop') {
      const tabs: ShopTab[] = ['cars', 'outfits', 'cosmetics'];
      const idx = (tabs.indexOf(this.shopTab) + dir + tabs.length) % tabs.length;
      this.shopTab = tabs[idx];
      void this.updateShowroom('garage', this.browsedDriverId);
      this.emitChange();
    } else if (this.screen === 'quick') {
      const list = TRACKS;
      const cur = list.findIndex((t) => t.id === this.quickOpts.track);
      const next = list[(cur + dir + list.length) % list.length];
      if (next) {
        this.quickOpts.track = next.id;
        void this.updateShowroom('track', next.id);
        this.emitChange();
      }
    }
  }

  private getFocusableControls(): HTMLElement[] {
    const all = Array.from(document.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])'));
    return all.filter((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 12 || rect.height < 12) return false;
      const style = window.getComputedStyle(el);
      return style.visibility !== 'hidden' && style.display !== 'none' && style.opacity !== '0';
    });
  }

  private moveMenuFocus(dir: 'up' | 'down' | 'left' | 'right'): void {
    const items = this.getFocusableControls();
    if (!items.length) return;
    const cur = document.querySelector<HTMLElement>('[data-pad-focus="true"]') ?? (document.activeElement as HTMLElement | null);
    if (!cur || !items.includes(cur)) {
      const startBtn = items.find((el) => el.dataset.start === 'true') ?? items[0];
      this.setPadFocus(startBtn);
      return;
    }
    const r0 = cur.getBoundingClientRect();
    const cx0 = r0.left + r0.width * 0.5;
    const cy0 = r0.top + r0.height * 0.5;
    const vx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
    const vy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;

    let best: HTMLElement | null = null;
    let bestScore = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width * 0.5;
      const cy = r.top + r.height * 0.5;
      const dx = cx - cx0;
      const dy = cy - cy0;
      const along = dx * vx + dy * vy;
      if (along <= 4) continue;
      const perp = Math.abs(dx * vy - dy * vx);
      const score = along + perp * 2.35;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) {
      this.sfx('select');
      this.setPadFocus(best);
    }
  }

  private setPadFocus(el: HTMLElement): void {
    document.querySelectorAll<HTMLElement>('[data-pad-focus="true"]').forEach((prev) => {
      delete prev.dataset.padFocus;
      prev.style.outline = '';
      prev.style.outlineOffset = '';
    });
    el.dataset.padFocus = 'true';
    el.style.outline = '2px solid #22d3ee';
    el.style.outlineOffset = '2px';
    el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    el.focus({ preventScroll: true });
  }

  private activateFocusedControl(): boolean {
    const focused =
      document.querySelector<HTMLElement>('[data-pad-focus="true"]') ??
      (document.activeElement instanceof HTMLElement && document.activeElement.tagName === 'BUTTON'
        ? document.activeElement
        : null) ??
      document.querySelector<HTMLElement>('button[data-start="true"]');
    if (focused) {
      focused.click();
      return true;
    }
    return false;
  }

  private pushToast(text: string): void {
    const id = this.toastSeq++;
    this.hudEvents.toasts.push({ id, text });
    if (this.hudEvents.toasts.length > 4) this.hudEvents.toasts.shift();
    setTimeout(() => {
      this.hudEvents.toasts = this.hudEvents.toasts.filter((t) => t.id !== id);
    }, 1600);
  }

  private handleEvents(race: Race): void {
    const p = race.player;
    for (const ev of race.events) {
      switch (ev.type) {
        case 'msg':
          if (!ev.kart || ev.kart === p) {
            this.hudEvents.message = { text: ev.text, color: ev.color, at: performance.now() };
          }
          break;
        case 'toast':
          if (ev.kart === p) {
            this.pushToast(ev.text);
          }
          break;
        case 'sfx':
          if (!ev.kart || ev.kart === p || ev.name === 'tick' || ev.name === 'timestop') {
            this.audio.sfx(ev.name);
            if (ev.name === 'boost') this.input.rumble(0.45, 0.7, 140);
            else if (ev.name === 'bump') this.input.rumble(0.65, 0.4, 110);
          }
          break;
        case 'countdown':
          this.hudEvents.countdown = ev.n;
          this.hudEvents.countdownAt = performance.now();
          this.audio.sfx(ev.n > 0 ? 'count' : 'go');
          if (ev.n === 0) this.input.rumble(0.55, 0.8, 180);
          break;
        case 'bust':
          if (ev.kart === p) {
            this.audio.sfx('bust');
            this.input.rumble(0.95, 0.95, 280);
            this.profile.stats.busts++;
          }
          break;
        case 'ult':
          if (ev.kart === p) {
            this.audio.sfx('ult');
            this.input.rumble(0.75, 0.9, 220);
            this.profile.stats.ultimates++;
          }
          break;
        case 'eliminated':
          this.audio.sfx('bust');
          break;
        default:
          break;
      }
    }
    this.view!.consume(race.events);
    race.events = [];
  }

  private frame(): void {
    if (this.destroyed) return;
    // Menus get their own, calmer soundtrack (it starts once audio is unlocked by the first tap or key).
    if (this.mode === 'menu' && !this.menuMusic) { this.menuMusic = true; this.audio.music(true, 'menu'); }

    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.12);
    this.last = now;
    this.time += dt;

    const controls = this.input.poll(dt);
    this.audio.tick(dt);
    const race = this.race;
    const view = this.view;
    const online = this.ctx.kind === 'online' && !!this.net;

    if (this.droneIntro && this.mode === 'race' && race && view) {
      this.droneIntro.t += dt;
      view.camera.copy(this.stage.camera.position);
      view.update(dt);
      this.stage.droneCam(
        race.track,
        Math.min(1, this.droneIntro.t / this.droneIntro.dur),
        race.player.pos,
        race.player.heading,
      );
      if (this.droneIntro.t >= this.droneIntro.dur) this.endDrone();
    } else if ((this.mode === 'race' || this.mode === 'results' || (online && this.mode === 'paused')) && race && view) {
      const c = this.mode === 'race' ? controls : noControls();
      if (online && !this.net!.isHost) {
        this.guestStep(race, dt, c);
      } else {
        const hold =
          online &&
          race.phase === 'countdown' &&
          this.netWaiting.size > 0 &&
          now - this.raceShownAt < READY_TIMEOUT * 1000;
        const steps = Math.max(1, Math.round(dt / STEP));
        const sub = dt / steps;
        const rw = this.rewind;
        const wantRewind = !!rw && this.mode === 'race' && this.input.rewindHeld;
        if (rw && wantRewind && !rw.active && rw.start()) this.audio.sfx('warp');
        if (rw && !wantRewind && rw.active) rw.release();
        if (rw?.active) {
          rw.step(dt, race.events);
        } else if (!hold) {
          for (let i = 0; i < steps; i++) {
            race.update(sub, i === 0 ? c : { ...c, item: false, ult: false, nitro: false });
          }
          rw?.record(dt);
          this.shadowRec?.record();
          if (race.player.finished) this.shadowRec?.save();
        }
        document.body.classList.toggle('rewinding', !!rw?.active);
        if (rw) document.body.dataset.rewinds = String(rw.left);
        if (online) this.hostStep(race, dt);
      }

      this.handleEvents(race);
      view.camera.copy(this.stage.camera.position);
      view.update(dt);

      const p = race.player;
      const intro = race.phase === 'countdown' && !this.flown ? THREE.MathUtils.smoothstep(race.countdown - 0.6, 0, 3) : 0;
      if (p.busted && p.bustTime > p.bustTotal - 0.05) this.stage.shake(0.5);
      if (p.wallHit > 0.24) {
        this.stage.shake(0.3);
        this.input.rumble(0.7, 0.5, 95);
      }
      if (p.drifting && p.driftLevel >= 1) {
        this.input.rumble(0.12 * p.driftLevel, 0.25 * p.driftLevel, 60);
      }

      this.stage.follow(
        dt,
        p.pos,
        p.heading,
        p.speed,
        p.boostTime > 0 ? (p.boostMul >= 1.1 ? 1 : 0.6) : 0,
        intro,
      );

      for (const fn of this.hudFrameListeners) {
        try {
          fn(dt, race, this.input.mode);
        } catch (err) {
          console.error('HUD frame error', err);
        }
      }

      const engineOn = this.mode === 'race' && !race.timeStop;
      this.audio.engine(
        THREE.MathUtils.clamp(p.speed / 46, 0, 1),
        p.boostTime > 0,
        p.drifting,
        engineOn,
        race.phase === 'countdown' ? Math.max(0, c.throttle) : Math.max(0, p.throttleIn),
      );
      // The nearest rival's engine, swelling as it closes in and passes.
      let near: typeof p | null = null, nd = Infinity;
      for (const k of race.karts) {
        if (k === p || k.eliminated) continue;
        const d = k.pos.distanceTo(p.pos);
        if (d < nd) { nd = d; near = k; }
      }
      if (engineOn && near && nd < 60) {
        const to = near.pos.clone().sub(p.pos).normalize();
        const closing = -(near.vel.clone().sub(p.vel).dot(to));
        this.audio.rival(near.setup.car.body, THREE.MathUtils.clamp(near.speed / 46, 0, 1), nd, closing);
      } else this.audio.rival(null, 0, 99, 0);

      const frozen = !!race.timeStop && race.timeStop.by !== p;
      document.body.classList.toggle('timestop', frozen);
      if (frozen && this.mode === 'race') {
        if ((this.clockT -= dt) <= 0) {
          this.audio.sfx('clock');
          this.clockT = 0.5;
        }
      } else {
        this.clockT = 0;
      }

      if ((this.mode === 'race' || (online && this.mode === 'paused')) && race.done && race.outcome) {
        this.finish(race.outcome);
      }
    } else if (this.mode === 'menu' || this.mode === 'loading') {
      // Allow Console Right Stick to orbit and zoom the 3D Showroom car in real time
      if (Math.abs(this.input.rightStick.x) > 0.01 || Math.abs(this.input.rightStick.y) > 0.01) {
        this.stage.dragOrbit(this.input.rightStick.x * dt * 260, 0);
        this.stage.zoomOrbit(this.input.rightStick.y * dt * 1.4);
      }
      this.showroomView.update(dt);
      const f = this.showroomView.focus;
      if (this.showroomView.mode === 'track') {
        this.stage.orbit(this.time * 0.4, f, 90, 45);
      } else if (this.showroomView.mode === 'paddock') {
        const shift = this.screen === 'title' ? 0 : this.screen === 'main' ? 0.08 : 0.14;
        this.stage.paddockCam(this.time, f, shift);
      } else {
        const shift = this.screen === 'title' ? 0 : this.screen === 'main' ? 0.12 : 0.26;
        this.stage.workshopCam(this.time, f, shift, this.showroomView.mode === 'archive');
      }
    }

    if (this.photoMode?.active && this.race) this.photo.apply(this.stage.camera, this.race.player.pos, dt, this.input.rightStick);
    this.stage.render();
    if (this.photoMode?.shot) {
      this.photo.save(this.stage.renderer.domElement);
      this.sfx('select');
    }

    if (this.stage.isSoftwareGl) {
      this.stage.afterDraw(() => this.scheduleNextFrame());
    } else {
      this.scheduleNextFrame();
    }
  }

  private guestStep(race: Race, dt: number, c: ReturnType<typeof noControls>): void {
    const n = this.net!;
    if (!race.done) this.ctlBuf.push(c);
    if ((this.netClock += dt) >= CTL_EVERY) {
      this.netClock = 0;
      const out = this.ctlBuf.take();
      if (out) n.sendControls(out);
    }
    const snaps = this.netSnaps.splice(0);
    if (race.done) return;
    try {
      if (snaps.length) for (const snap of snaps) applySnapshot(race, snap);
      else extrapolate(race, dt);
    } catch (err) {
      console.error('bad snapshot', err);
      this.netDisconnected('Race data from the host was invalid');
    }
  }

  private hostStep(race: Race, dt: number): void {
    const n = this.net!;
    if (this.netEndSent) return;
    this.netPending.push(...encodeEvents(race.events));
    if ((this.netClock += dt) >= SNAP_EVERY || race.done) {
      this.netClock = 0;
      n.broadcast({ t: 'snap', s: encodeSnapshot(race, this.netPending) });
      this.netPending = [];
    }
    if (race.done && race.outcome && !this.netEndSent) {
      this.netEndSent = true;
      n.broadcast({ t: 'end', r: encodeResult(race, race.outcome) });
      n.inRace = false;
    }
  }
}
