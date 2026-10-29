import './style.css';
import * as THREE from 'three';
import { Stage, autoQuality, isTouchDevice, type Quality } from './gfx/stage';
import { preloadCore } from './gfx/assets';
import { Showroom } from './gfx/showroom';
import { RaceView } from './gfx/raceView';
import { Race, type Format, type RaceConfig, type RaceResult } from './game/race';
import { noControls } from './game/kart';
import { AIDriver } from './game/ai';
import { playerSetup, aiSetup, rivals, storyField } from './game/setup';
import { Input, type NavAction } from './input';
import { Audio } from './audio';
import { Hud, fmtTime } from './ui/hud';
import { Menus, type GameApi } from './ui/menus';
import { icon, flag } from './ui/icons';
import { driverById, carById } from './data/roster';
import { OnlineSession, type Hello, type RoomSettings, type LobbyPlayer } from './net/online';
import {
  setupToWire, wireToConfig, encodeEvents, encodeSnapshot, applySnapshot, extrapolate, encodeResult, decodeResult, mergeRemote, ControlBuffer,
  type WireConfig, type WireEvent, type WireSetup, type Snapshot,
} from './net/sync';
import { trackById, TRACKS, skyFor } from './data/tracks';
import { atmosphereFor } from './data/atmosphere';
import { CHAPTERS, chapterRaces, bossRamp, raceDifficulty, SAMY_FINALE_HP, ALGIERS_CHAPTER, STORY_ONLY_TRACKS, RIVAL_LINES, SAMY_LINES } from './data/campaign';
import { raceCoins, raceGold, type PowerClass } from './data/economy';
import {
  loadProfile, saveProfile, newProfile, clearCampaignRace, award, unlockedSection, sectionCleared, carHP, type Profile,
} from './core/profile';
import {
  continentalCup, intercontinentalCup, simulatedChampions, worldCup, hpLeague, playerRace, submitResult, isFinished, type Tournament,
} from './core/tournament';

type Ctx =
  | { kind: 'quick' }
  | { kind: 'campaign'; section: number; index: number }
  | { kind: 'tournament'; raceId: string }
  | { kind: 'online' };

const STEP = 1 / 120;
const SNAP_EVERY = 1 / 20;
const CTL_EVERY = 1 / 30;
/** Host waits this long for slow devices to load before starting the countdown anyway. */
const READY_TIMEOUT = 20;

class Game implements GameApi {
  profile: Profile = loadProfile();
  private stage: Stage;
  private input = new Input(document.getElementById('touch')!);
  private audio = new Audio();
  private hud = new Hud();
  private menus: Menus;
  private showroomView = new Showroom();
  private mode: 'menu' | 'loading' | 'race' | 'paused' | 'results' = 'loading';
  private race: Race | null = null;
  private view: RaceView | null = null;
  private ctx: Ctx = { kind: 'quick' };
  private lastCfg: RaceConfig | null = null;
  private lastCtx: Ctx = { kind: 'quick' };
  private time = 0;
  private last = performance.now();
  private installEvt: (Event & { prompt: () => Promise<void> }) | null = null;
  // Online state.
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

  constructor() {
    const q = this.profile.settings.quality;
    this.stage = new Stage(document.getElementById('game') as HTMLCanvasElement, q === 'auto' ? autoQuality() : q);
    this.audio.setMuted(this.profile.settings.muted);
    if (this.profile.settings.steer === 'tilt') {
      // iOS grants motion access only from a tap, so retry on the first touch.
      const go = () => void this.input.setSteerMode('tilt');
      window.addEventListener('pointerdown', go, { once: true });
      go();
    }
    this.menus = new Menus(this);
    this.input.onNav((a) => this.onNav(a));
    window.addEventListener('pointerdown', () => {
      this.audio.unlock();
      if (this.drone && this.mode === 'race' && this.raceShownAt && performance.now() - this.raceShownAt > 400) this.endDrone();
    });
    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      if (!e.repeat && this.drone && this.mode === 'race' && performance.now() - this.raceShownAt > 400) this.endDrone();
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'race') this.pause(); });
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.installEvt = e as Event & { prompt: () => Promise<void> }; });
    document.body.dataset.input = isTouchDevice() ? 'touch' : 'keyboard';
    this.boot();
    requestAnimationFrame(() => this.frame());
  }

  private async boot(): Promise<void> {
    const bar = document.querySelector<HTMLElement>('#loading i');
    try {
      await preloadCore([carById(this.profile.selected.car).body], (f) => { if (bar) bar.style.width = `${Math.round(f * 100)}%`; });
    } catch {
      // Models load lazily per race too; don't block the menu on a failed preload.
    }
    document.getElementById('loading')!.classList.add('hidden');
    this.mode = 'menu';
    this.menus.open('title', false);
  }

  // ---------- GameApi ----------

  save(): void { saveProfile(this.profile); }
  sfx(name: string): void { this.audio.unlock(); this.audio.sfx(name); }
  canInstall(): boolean { return !!this.installEvt || /iphone|ipad/i.test(navigator.userAgent); }
  install(): void { if (this.installEvt) void this.installEvt.prompt(); else alert('Safari: tap Share, then Add to Home Screen'); }

  setQuality(q: Profile['settings']['quality']): void {
    this.profile.settings.quality = q;
    this.stage.setQuality(q === 'auto' ? autoQuality() : (q as Quality));
    this.save();
  }

  async setSteer(mode: 'drag' | 'tilt'): Promise<boolean> {
    const done = await this.input.setSteerMode(mode);
    if (done) { this.profile.settings.steer = mode; this.save(); }
    return done;
  }

  setMuted(m: boolean): void {
    this.profile.settings.muted = m;
    this.audio.setMuted(m);
    this.save();
  }

  resetProgress(): void {
    this.profile = newProfile();
    this.save();
  }

  showroom(mode: 'title' | 'garage' | 'archive' | 'track', arg?: string): void {
    if (this.mode !== 'menu') return;
    const p = this.profile;
    const done = () => {
      const sm = this.showroomView;
      if (sm.mode === 'paddock') {
        // Golden hour over the paddock: painted sunset sky, no HDRI.
        this.stage.setEnvironment(sm.palette, atmosphereFor('algiers'));
        this.stage.setContent(sm.group);
        return;
      }
      const trackId = sm.mode === 'track' ? sm.trackId : undefined;
      this.stage.setEnvironment(sm.palette, trackId ? atmosphereFor(trackId) : undefined);
      // Studio scenes keep their backdrop but use a real sky for reflections.
      const night = !!trackId && !!sm.palette.night;
      const atmo = trackId ? atmosphereFor(trackId) : undefined;
      void this.stage.setSky(trackId ? skyFor(trackId) : 'cloudy', !!trackId && !night && !atmo?.procSky, night, !!atmo && ['sunset', 'golden', 'sunrise'].includes(atmo.time));
      this.stage.setContent(sm.group);
    };
    if (mode === 'archive') void this.showroomView.archive(p).then(done);
    else if (mode === 'track' && arg && this.stage.quality !== 'low') void this.showroomView.track(arg).then(done);
    else {
      const others = (id: string) => ({ ...aiSetup(id, 250, 0), skin: p.skin[id] ?? 0 });
      void this.showroomView.garage(playerSetup(p), this.stage.quality !== 'low', others, arg ?? p.selected.driver).then(done);
    }
  }

  /** Garage browsing: glide the paddock camera to a driver's plot. */
  focusDriver(id: string): void {
    if (this.showroomView.mode === 'paddock') this.showroomView.focusDriver(id);
  }

  quickRace(o: { track: string; format: Format; reverse: boolean; cls: PowerClass }): void {
    const p = this.profile;
    const field = o.format === 'chrono' ? [] : rivals(p.selected.driver, 11);
    this.start({
      track: trackById(o.track), reverse: o.reverse, laps: 2, format: o.format, pods: true,
      entrants: [playerSetup(p, o.cls), ...field.map((id, i) => aiSetup(id, o.cls, 0.35 + i * 0.05))],
    }, { kind: 'quick' });
  }

  campaignRace(section: number, index: number): void {
    const p = this.profile;
    const s = CHAPTERS[section - 1];
    const r = chapterRaces(s)[index - 1];
    if (section >= ALGIERS_CHAPTER && carHP(p.cars[p.selected.car]) < SAMY_FINALE_HP) return;
    const track = trackById(r.track);
    const me = playerSetup(p, s.cls);
    let entrants = [me];
    if (r.format === 'boss') entrants.push(aiSetup(s.rival!, s.cls, bossRamp(s), true));
    else if (r.format !== 'chrono') {
      // The chapter's rival and the last ones beaten fill the grid first (12 cars), then anyone else.
      const pool = [s.rival, ...CHAPTERS.slice(0, section).map((x) => x.rival).reverse()]
        .filter((id, i, a): id is string => !!id && id !== p.selected.driver && id !== 'samy' && a.indexOf(id) === i);
      const extra = rivals(p.selected.driver, 20).filter((id) => !pool.includes(id));
      entrants = [me, ...storyField([...pool, ...extra].slice(0, 11), s.cls, r.ramp)];
    }
    const difficulty = raceDifficulty(s, r);
    this.start({ track, reverse: r.reverse, laps: 2, format: r.format, pods: true, entrants, difficulty }, { kind: 'campaign', section, index });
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
      const pool = TRACKS.map((x) => x.id).filter((id) => !STORY_ONLY_TRACKS.includes(id)).sort(() => rng() - 0.5);
      t = hpLeague(me, Number(args.cls) as PowerClass, Number(args.len) as 4 | 6 | 8 | 10, pool, rng);
    }
    p.tournament = t;
    this.save();
    this.menus.open('tournament');
  }

  tournamentRace(): void {
    const p = this.profile;
    const t = p.tournament as Tournament;
    const spec = playerRace(t);
    if (!spec) return;
    const car = p.cars[p.selected.car];
    const cls = (t.league?.cls ?? car.cls) as PowerClass;
    const others = spec.entrants.filter((id) => id !== t.player);
    this.start({
      track: trackById(spec.track), reverse: false, laps: 2, format: spec.entrants.length === 2 ? 'boss' : 'heat', pods: true,
      entrants: [playerSetup(p, cls), ...others.map((id) => aiSetup(id, cls, 0.6, spec.entrants.length === 2))],
      difficulty: 0.6,
    }, { kind: 'tournament', raceId: spec.id });
  }

  dropTournament(): void {
    this.profile.tournament = null;
    this.save();
  }

  // ---------- online ----------

  get online(): { role: 'host' | 'guest'; code: string; me: string; players: LobbyPlayer[]; settings: RoomSettings; busy: boolean } | null {
    const n = this.net;
    return n ? { role: n.role, code: n.code, me: n.me, players: n.players, settings: n.settings, busy: this.netBusy } : null;
  }

  get onlineBusy(): boolean { return this.netBusy; }

  private hello(): Hello {
    const p = this.profile;
    const car = p.cars[p.selected.car];
    return { name: p.settings.name || driverById(p.selected.driver).name, driverId: p.selected.driver, carId: p.selected.car, levels: { ...car.levels }, cosmetics: { ...car.cosmetics }, skin: p.skin[p.selected.driver] ?? 0 };
  }

  setOnlineName(name: string): void {
    this.profile.settings.name = name.replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 14);
    this.save();
  }

  private netEvents() {
    return {
      lobby: () => this.refreshOnline(),
      start: (cfg: WireConfig) => this.netStart(cfg),
      snap: (snap: Snapshot) => { this.netSnaps.push(snap); if (this.netSnaps.length > 40) this.netSnaps.shift(); },
      end: (r: Parameters<typeof decodeResult>[1]) => {
        const race = this.race;
        if (!race || this.ctx.kind !== 'online') return;
        try { for (const snap of this.netSnaps.splice(0)) applySnapshot(race, snap); race.setOutcome(decodeResult(race, r)); } catch (err) { console.error('bad result', err); this.netDisconnected('Race data from the host was invalid'); return; }
        if (this.mode === 'paused') { hideOverlay(); this.mode = 'race'; }
      },
      control: (peer: string, c: Parameters<typeof mergeRemote>[2]) => {
        const id = this.netKart.get(peer);
        if (this.race && id !== undefined && this.ctx.kind === 'online') mergeRemote(this.race, id, c);
      },
      ready: (peer: string) => { this.netWaiting.delete(peer); },
      left: (peer: string) => {
        this.netWaiting.delete(peer);
        const id = this.netKart.get(peer);
        if (this.race && id !== undefined && this.ctx.kind === 'online') {
          const k = this.race.karts[id];
          this.race.dropRemote(id);
          this.race.emit({ type: 'msg', text: `${(k.setup.tag ?? k.driver.name).toUpperCase()} LEFT — AI TAKES OVER`, color: '#ffb01f' });
        }
      },
      closed: (reason: string) => this.netDisconnected(reason),
    };
  }

  private refreshOnline(): void {
    if (this.mode === 'menu' && this.menus.current === 'online') this.menus.render(true);
  }

  private netDisconnected(reason: string): void {
    this.net?.close();
    this.net = null;
    this.onlineStatus = reason;
    if (this.ctx.kind === 'online' && (this.mode === 'race' || this.mode === 'paused' || this.mode === 'loading')) {
      this.mode = 'results';
      showOverlay(`<h2 class="lose">DISCONNECTED</h2><p class="sub">${escapeHtml(reason)}</p>
        <div class="col"><button class="mbtn primary" data-nav data-ov="menu">CONTINUE</button></div>`, (a) => this.overlayAction(a));
    } else this.refreshOnline();
  }

  async hostOnline(): Promise<void> {
    if (this.net || this.netBusy) return;
    this.netBusy = true; this.onlineStatus = 'Opening room…'; this.refreshOnline();
    const p = this.profile;
    const cls = p.cars[p.selected.car].cls;
    try {
      this.net = await OnlineSession.host(this.hello(), { trackId: 'algiers', format: 'standard', reverse: false, cls }, this.netEvents());
      this.onlineStatus = '';
    } catch (err) {
      this.onlineStatus = `Could not open a room: ${(err as Error).message ?? err}`;
    }
    this.netBusy = false;
    this.refreshOnline();
  }

  async joinOnline(code: string): Promise<void> {
    if (this.net || this.netBusy) return;
    if (!/^\d{5}$/.test(code)) { this.onlineStatus = 'Room codes have 5 digits'; this.refreshOnline(); return; }
    this.netBusy = true; this.onlineStatus = `Joining room ${code}…`; this.refreshOnline();
    try {
      this.net = await OnlineSession.join(code, this.hello(), this.netEvents());
      this.onlineStatus = '';
    } catch (err) {
      this.onlineStatus = (err as Error).message ?? String(err);
    }
    this.netBusy = false;
    this.refreshOnline();
  }

  leaveOnline(): void {
    this.net?.close();
    this.net = null;
    this.onlineStatus = '';
  }

  onlineSettings(s: Partial<RoomSettings>): void {
    if (!this.net?.isHost) return;
    this.net.setSettings({ ...this.net.settings, ...s });
    this.refreshOnline();
  }

  /** Host: build the shared race (humans + AI fill) and send it to every guest. */
  startOnline(): void {
    const n = this.net;
    if (!n?.isHost || n.inRace) return;
    const { trackId, format, reverse, cls } = n.settings;
    const human = (pl: LobbyPlayer): WireSetup => ({
      driverId: pl.driverId, carId: pl.carId, cls, levels: pl.levels[cls] ?? { speed: 0, accel: 0, handling: 0, armor: 0 },
      cosmetics: pl.cosmetics, skin: pl.skin, skill: 1, tag: pl.name, peer: pl.id,
    });
    const me = { ...this.hello(), id: 'host' };
    const players = [me, ...n.players.filter((pl) => pl.id !== 'host')];
    const used = players.map((pl) => pl.driverId);
    const fill = rivals('', 21).filter((id) => !used.includes(id)).slice(0, Math.max(0, 12 - players.length));
    const cfg: WireConfig = {
      trackId, reverse, laps: 2, format,
      entrants: [...players.map(human), ...fill.map((id) => setupToWire(aiSetup(id, cls, 0.5), ''))],
    };
    this.netKart = new Map(cfg.entrants.map((e, i) => [e.peer, i] as [string, number]).filter(([peer]) => peer && peer !== 'host'));
    this.netWaiting = new Set(n.guests);
    n.inRace = true;
    n.broadcast({ t: 'start', cfg });
    this.netStart(cfg);
  }

  private netStart(cfg: WireConfig): void {
    const n = this.net;
    if (!n) return;
    this.netSnaps = []; this.netPending = []; this.netClock = 0; this.netEndSent = false;
    this.ctlBuf.take();
    let rc: RaceConfig;
    try { rc = wireToConfig(cfg, n.me); } catch (err) { console.error('bad race config', err); this.netDisconnected('Race setup from the host was invalid'); return; }
    if (!rc.entrants.some((e) => e.isPlayer)) { this.netDisconnected('You are not in this race'); return; }
    void this.start(rc, { kind: 'online' }).then(() => { if (this.net && !this.net.isHost && this.race) this.net.sendReady(); });
  }

  // ---------- race lifecycle ----------

  private async start(cfg: RaceConfig, ctx: Ctx, retry = false): Promise<void> {
    this.audio.unlock();
    this.mode = 'loading';
    this.ctx = ctx;
    this.lastCfg = cfg;
    this.lastCtx = ctx;
    this.menus.hide();
    hideOverlay();
    const loading = document.getElementById('loading')!;
    loading.classList.remove('hidden');
    loading.querySelector('p')!.innerHTML = `${flag(cfg.track.flag)} ${cfg.track.name}${cfg.reverse ? ' (Reverse)' : ''}`;
    // Rival duels open on a VS card: the hero against the rival, and the rival's line.
    loading.querySelector('.vs')?.remove();
    if (ctx.kind === 'campaign' && cfg.format === 'boss') {
      const me = cfg.entrants[0].driver, them = cfg.entrants[1].driver;
      const ch = CHAPTERS[ctx.section - 1];
      const line = them.id === 'samy' ? (ch.track === 'bejaia' ? SAMY_LINES.bejaia : SAMY_LINES.algiers) : RIVAL_LINES[them.id] ?? '';
      const hexc = (n: number) => '#' + n.toString(16).padStart(6, '0');
      const vs = document.createElement('div');
      vs.className = 'vs';
      vs.innerHTML = `<small>CHAPTER ${ch.index} · ${escapeHtml(ch.title.toUpperCase())}</small>
        <div class="vs-row"><b style="--c:${hexc(me.colors.paint)}">${escapeHtml(me.name.toUpperCase())}</b><i>VS</i><b style="--c:${hexc(them.colors.paint)}">${escapeHtml(them.name.toUpperCase())}</b></div>
        <q>${escapeHtml(line)}</q>`;
      loading.prepend(vs);
    }
    loading.classList.toggle('duel', !!loading.querySelector('.vs'));
    await new Promise((r) => setTimeout(r, 30));
    this.view?.dispose();
    this.stage.mirror = null;
    const race = new Race(cfg);
    const view = new RaceView(race);
    try {
      await view.build(this.stage.density, this.stage.quality);
    } catch (err) {
      console.error('race build failed', err);
      loading.classList.add('hidden');
      this.mode = 'menu';
      this.menus.open('main', false);
      return;
    }
    this.race = race;
    this.view = view;
    this.stage.mirror = view.mirror;
    this.stage.setEnvironment(cfg.track.palette, atmosphereFor(cfg.track.id));
    this.stage.setHaze(true);
    const atmo = atmosphereFor(cfg.track.id);
    const warm = ['sunset', 'golden', 'sunrise'].includes(atmo.time);
    if (!atmo.skyMid) await this.stage.setSky(skyFor(cfg.track.id), !cfg.track.palette.night && !atmo.procSky, !!cfg.track.palette.night, warm, atmo.procSky ? 0.55 : 1);
    this.stage.setContent(view.group);
    this.hud.bind(race);
    this.hud.show(true);
    loading.classList.add('hidden');
    const touch = document.getElementById('touch')!;
    touch.classList.toggle('hidden', this.input.mode !== 'touch');
    this.input.setTouchDriving(true);
    this.audio.music(true);
    const p = race.player;
    this.stage.follow(0, p.pos, p.heading, 0, 0, 1, true);
    this.mode = 'race';
    this.raceShownAt = performance.now();
    // Drone shot over the city before the countdown (skippable; not on retries or online races).
    this.flown = false;
    if (ctx.kind !== 'online' && !retry) {
      this.drone = { t: 0, dur: 8 };
      this.hud.show(false);
      touch.classList.add('hidden');
      const t = cfg.track;
      const card = document.getElementById('intro-card') ?? Object.assign(document.createElement('div'), { id: 'intro-card' });
      card.innerHTML = `<small>${flag(t.flag)} ${t.country.toUpperCase()} · ${t.city.toUpperCase()}</small><b>${t.name}</b><span>${cfg.laps} laps${cfg.reverse ? ' · reverse' : ''}</span>`;
      const skip = document.getElementById('intro-skip') ?? Object.assign(document.createElement('div'), { id: 'intro-skip' });
      skip.textContent = this.input.mode === 'touch' ? 'Tap to skip' : 'Press any key to skip';
      document.body.append(card, skip);
      card.classList.remove('hidden');
      skip.classList.remove('hidden');
      document.body.classList.add('drone');
    }
  }

  private drone: { t: number; dur: number } | null = null;
  /** The drone already framed the grid, so the countdown skips its orbit around the car. */
  private flown = false;

  private endDrone(): void {
    if (!this.drone || !this.race) return;
    this.drone = null;
    document.getElementById('intro-card')?.classList.add('hidden');
    document.getElementById('intro-skip')?.classList.add('hidden');
    document.body.classList.remove('drone');
    this.hud.show(true);
    document.getElementById('touch')!.classList.toggle('hidden', this.input.mode !== 'touch');
    this.flown = true;
    const p = this.race.player;
    this.stage.follow(0, p.pos, p.heading, 0, 0, 0, true);
  }

  private pause(): void {
    if (this.mode !== 'race') return;
    this.mode = 'paused';
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    if (this.ctx.kind === 'online') {
      // The race keeps running for everyone else; your kart coasts.
      showOverlay(`<h2>ONLINE RACE</h2><p class="sub">The race continues while this menu is open.</p><div class="col">
        <button class="mbtn primary" data-nav data-ov="resume">RESUME</button>
        <button class="mbtn" data-nav data-ov="leave">${this.net?.isHost ? 'CLOSE ROOM' : 'LEAVE RACE'}</button></div>`, (a) => this.overlayAction(a));
      return;
    }
    showOverlay(`<h2>PAUSED</h2><div class="col">
      <button class="mbtn primary" data-nav data-ov="resume">RESUME</button>
      <button class="mbtn" data-nav data-ov="restart">RESTART</button>
      <button class="mbtn" data-nav data-ov="quit">QUIT</button></div>`, (a) => this.overlayAction(a));
  }

  private overlayAction(a: string): void {
    this.audio.sfx('select');
    if (a === 'resume') { hideOverlay(); this.mode = 'race'; this.audio.music(true); this.last = performance.now(); }
    else if (a === 'restart' && this.lastCfg && this.lastCtx.kind !== 'online') { hideOverlay(); void this.start(this.lastCfg, this.lastCtx, true); }
    else if (a === 'leave') { hideOverlay(); this.leaveOnline(); this.toMenu('online'); }
    else if (a === 'next') { hideOverlay(); this.afterResults(true); }
    else if (a === 'quit' || a === 'menu') { hideOverlay(); this.afterResults(false); }
  }

  private toMenu(screen: Parameters<Menus['open']>[0]): void {
    this.mode = 'menu';
    this.hud.show(false);
    document.getElementById('touch')!.classList.add('hidden');
    this.input.setTouchDriving(false);
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    this.view?.dispose();
    this.view = null;
    this.stage.mirror = null;
    this.race = null;
    this.menus.open(screen, true);
  }

  private afterResults(next: boolean): void {
    const ctx = this.ctx;
    if (ctx.kind === 'tournament') { this.toMenu('tournament'); if (next && playerRace(this.profile.tournament as Tournament)) this.tournamentRace(); return; }
    if (ctx.kind === 'campaign') {
      const s = CHAPTERS[ctx.section - 1];
      const nextIndex = sectionCleared(this.profile, ctx.section) + 1;
      this.toMenu('section');
      if (next && nextIndex <= s.races) this.campaignRace(ctx.section, nextIndex);
      else if (next && this.profile.campaign.bosses.includes(ctx.section) && ctx.section < CHAPTERS.length) this.campaignRace(ctx.section + 1, 1);
      return;
    }
    if (ctx.kind === 'online') { this.toMenu('online'); return; }
    this.toMenu('quick');
  }

  /** Apply rewards/progress for the finished race and show the results card. */
  private finish(res: RaceResult): void {
    this.mode = 'results';
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    const p = this.profile;
    const race = this.race!;
    const ctx = this.ctx;
    const place = res.playerPlace;
    const cls = race.player.setup.cls;
    const field = race.karts.length;
    const msgs: string[] = [];
    let coins = 0, gold = 0, success = place <= 3, canNext = false;
    /** A new crew member (or the crown) after a chapter final. */
    let banner = '';
    const format = race.cfg.format;
    if (format === 'chrono') success = !!res.success;
    p.stats.races++;
    if (place === 1 && format !== 'chrono') p.stats.wins++;
    if (place <= 3 && format !== 'chrono') p.stats.podiums++;
    p.stats.hits += race.player.hitsLanded;
    if (res.bestLap) { const id = race.cfg.track.id; p.stats.bestLaps[id] = Math.min(p.stats.bestLaps[id] ?? Infinity, res.bestLap); }

    if (ctx.kind === 'campaign') {
      const s = CHAPTERS[ctx.section - 1];
      const r = chapterRaces(s)[ctx.index - 1];
      const final = ctx.index === s.races;
      success = format === 'chrono' ? !!res.success : place <= r.needPlace;
      const firstClear = success && ctx.index > sectionCleared(p, ctx.section);
      coins = success ? raceCoins(s.cls, format === 'chrono' ? 1 : place, field) * (firstClear ? 1.5 : 1) : raceCoins(s.cls, place, field) * 0.3;
      gold = success ? raceGold(place, final) : 0;
      if (final && success && ctx.section >= ALGIERS_CHAPTER) { coins *= 2; gold += 125; }
      const newCrew = final && success && s.rival && s.rival !== 'samy' && !p.drivers.includes(s.rival) ? driverById(s.rival) : null;
      const crowned = final && success && s.index === CHAPTERS.length && !p.campaign.samyBeaten;
      if (success) msgs.push(...clearCampaignRace(p, ctx.section, ctx.index, final));
      const hexc = (n: number) => '#' + n.toString(16).padStart(6, '0');
      if (newCrew) banner = `<div class="crewcard" style="--c:${hexc(newCrew.colors.paint)}"><small>NEW IN YOUR CREW</small><b>${escapeHtml(newCrew.name.toUpperCase())}</b>
        <span>${escapeHtml(newCrew.ultimateName)} · drive as ${escapeHtml(newCrew.name)} from the Garage</span></div>`;
      if (crowned) banner = `<div class="crewcard crown"><small>BEJAIA · THE FINAL TEST</small><b>THE GREATEST DRIVER</b><span>Samy joins your crew · his Phantom Stage 3 is yours</span></div>`;
      canNext = success && (sectionCleared(p, ctx.section) < s.races || (final && ctx.section < CHAPTERS.length && p.cars[p.selected.car].levels[CHAPTERS[ctx.section].cls] !== undefined));
      if (success && final && ctx.section < CHAPTERS.length) msgs.push(`Chapter ${unlockedSection(p)}: ${CHAPTERS[unlockedSection(p) - 1].title}`);
      // Steer stuck players to the garage: the rivals ramp up through each chapter.
      const lv = race.player.setup.levels;
      if (!success && lv.speed + lv.accel + lv.handling + lv.armor < 8 && format !== 'chrono') msgs.push(`${icon('tuning')} Tip: upgrade your car in the Garage — rivals get faster through each chapter`);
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
          msgs.push(`${icon('trophy')} ${t.title} CHAMPION`);
        } else msgs.push(`${t.title}: champion ${driverById(t.champion!).name}`);
      } else if (t.playerOutRound) msgs.push(`Knocked out in ${t.playerOutRound}`);
      else msgs.push('You advance!');
      success = !t.playerOutRound;
      canNext = !isFinished(t) && !!playerRace(t);
    } else {
      coins = raceCoins(cls, format === 'chrono' ? (res.success ? 1 : 6) : place, field);
      gold = raceGold(place, false);
    }
    coins = Math.round(coins);
    award(p, coins, gold);
    this.save();
    if (success) this.audio.sfx('win');

    const title = format === 'chrono' ? (res.success ? `BEAT THE CLOCK! +${res.chronoLeft!.toFixed(1)}s` : 'OUT OF TIME') :
      format === 'elimination' && race.player.eliminated ? `ELIMINATED — ${place}${['th', 'st', 'nd', 'rd'][place] ?? 'th'}` :
      place === 1 ? 'YOU WIN!' : `${place}${['th', 'st', 'nd', 'rd'][place] ?? 'th'} PLACE`;
    const rows = res.entries.map((e, i) => `<li class="${e.isPlayer ? 'me' : ''}"><span>${i + 1}</span><i style="background:#${e.kart.driver.colors.paint.toString(16).padStart(6, '0')}"></i><b>${escapeHtml(e.kart.setup.tag ?? e.name)}${e.kart.setup.tag ? ' ' + icon('online') : ''}</b><em>${e.eliminated ? 'OUT ' + fmtTime(e.time) : (e.estimated ? '~' : '') + fmtTime(e.time)}</em></li>`).join('');
    showOverlay(`<h2 class="${success ? 'win' : 'lose'}">${title}</h2>
      ${format === 'chrono' ? '' : `<ol class="results">${rows}</ol>`}
      <div class="rewards">${icon('coin')} +${coins.toLocaleString()} ${gold ? `${icon('gem')} +${gold}` : ''}${res.bestLap ? ` · Best lap ${fmtTime(res.bestLap)}` : ''}</div>
      ${banner}
      ${msgs.filter((m) => !banner || !/joins your crew|GREATEST DRIVER|is yours/.test(m)).map((m) => `<div class="unlock">${m}</div>`).join('')}
      <div class="col row">
        ${canNext ? '<button class="mbtn primary" data-nav data-ov="next">NEXT RACE</button>' : ''}
        ${ctx.kind === 'tournament' || ctx.kind === 'online' ? '' : `<button class="mbtn ${canNext ? '' : 'primary'}" data-nav data-ov="restart">RETRY</button>`}
        <button class="mbtn" data-nav data-ov="menu">CONTINUE</button></div>`, (a) => this.overlayAction(a));
  }

  // ---------- input ----------

  private onNav(a: NavAction): void {
    if (this.drone && this.mode === 'race') { this.endDrone(); return; }
    if (overlayOpen()) { overlayNav(a); return; }
    if (this.mode === 'race') { if (a === 'pause') this.pause(); return; }
    if (this.mode === 'menu') this.menus.nav(a);
  }

  // ---------- loop ----------

  private frame(): void {
    requestAnimationFrame(() => this.frame());
    const now = performance.now();
    const dt = Math.min((now - this.last) / 1000, 0.05);
    this.last = now;
    this.time += dt;
    const controls = this.input.poll(dt);
    this.audio.tick(dt);
    const race = this.race, view = this.view;
    const online = this.ctx.kind === 'online' && !!this.net;
    if (this.drone && this.mode === 'race' && race && view) {
      // Pre-race drone shot: the world animates, the race clock waits.
      this.drone.t += dt;
      view.camera.copy(this.stage.camera.position);
      view.update(dt);
      this.stage.droneCam(race.track, Math.min(1, this.drone.t / this.drone.dur), race.player.pos, race.player.heading);
      if (this.drone.t >= this.drone.dur) this.endDrone();
    } else if ((this.mode === 'race' || this.mode === 'results' || (online && this.mode === 'paused')) && race && view) {
      const c = this.mode === 'race' ? controls : noControls();
      if (online && !this.net!.isHost) this.guestStep(race, dt, c);
      else {
        // Online host holds the countdown until every guest has loaded the track.
        const hold = online && race.phase === 'countdown' && this.netWaiting.size > 0 && now - this.raceShownAt < READY_TIMEOUT * 1000;
        const steps = Math.max(1, Math.round(dt / STEP));
        const sub = dt / steps;
        if (!hold) for (let i = 0; i < steps; i++) race.update(sub, i === 0 ? c : { ...c, item: false, ult: false, nitro: false });
        if (online) this.hostStep(race, dt);
      }
      this.handleEvents(race);
      view.camera.copy(this.stage.camera.position);
      view.update(dt);
      const p = race.player;
      const intro = race.phase === 'countdown' && !this.flown ? THREE.MathUtils.smoothstep(race.countdown - 0.6, 0, 3) : 0;
      if (p.busted && p.bustTime > p.bustTotal - 0.05) this.stage.shake(0.5);
      if (p.wallHit > 0.24) this.stage.shake(0.3);
      this.stage.follow(dt, p.pos, p.heading, p.speed, p.boostTime > 0 ? (p.boostMul >= 1.1 ? 1 : 0.6) : 0, intro);
      this.hud.update(dt, race, this.input.mode);
      this.audio.engine(THREE.MathUtils.clamp(p.speed / 46, 0, 1), p.boostTime > 0, p.drifting, this.mode === 'race' && !race.timeStop);
      const frozen = !!race.timeStop && race.timeStop.by !== p;
      document.body.classList.toggle('timestop', frozen);
      // Clock ticks while the world is frozen.
      if (frozen && this.mode === 'race') { if ((this.clockT -= dt) <= 0) { this.audio.sfx('clock'); this.clockT = 0.5; } } else this.clockT = 0;
      if ((this.mode === 'race' || (online && this.mode === 'paused')) && race.done && race.outcome) { hideOverlay(); this.finish(race.outcome); }
    } else if (this.mode === 'menu' || this.mode === 'loading') {
      this.showroomView.update(dt);
      const f = this.showroomView.focus;
      if (this.showroomView.mode === 'track') this.stage.orbit(this.time * 0.4, f, 90, 45);
      else if (this.showroomView.mode === 'paddock') this.stage.paddockCam(this.time, f, this.menus.current === 'title' ? 0 : this.menus.current === 'main' ? 0.12 : 0.1);
      else this.stage.workshopCam(this.time, f, this.menus.current === 'title' ? 0 : this.menus.current === 'main' ? 0.22 : 0.3, this.showroomView.mode === 'archive');
    }
    this.stage.render();
  }

  /** Online guest: stream controls to the host and show its snapshots (extrapolated in between). */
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

  /** Online host: broadcast the race state and, once over, the result. */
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

  private handleEvents(race: Race): void {
    const p = race.player;
    for (const ev of race.events) {
      switch (ev.type) {
        case 'msg': if (!ev.kart || ev.kart === p) this.hud.message(ev.text, ev.color); break;
        case 'toast': if (ev.kart === p) this.hud.toast(ev.text); break;
        case 'sfx': if (!ev.kart || ev.kart === p || ev.name === 'tick' || ev.name === 'timestop') this.audio.sfx(ev.name); break;
        case 'countdown': this.hud.countdown(ev.n); this.audio.blip(ev.n > 0 ? 440 : 880, ev.n > 0 ? 0.18 : 0.45, 'square', 0.25); break;
        case 'bust': if (ev.kart === p) { this.audio.sfx('bust'); this.profile.stats.busts++; } break;
        case 'ult': if (ev.kart === p) { this.audio.sfx('ult'); this.profile.stats.ultimates++; } break;
        case 'eliminated': this.audio.sfx('bust'); break;
        default: break;
      }
    }
    this.view!.consume(race.events);
    race.events = [];
  }
}

function escapeHtml(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

// ---------- overlay (pause / results) ----------

let overlayHandler: ((a: string) => void) | null = null;
let overlayFocus = 0;
function showOverlay(html: string, onAct: (a: string) => void): void {
  const el = document.getElementById('overlay')!;
  el.innerHTML = `<div class="card">${html}</div>`;
  el.classList.remove('hidden');
  overlayHandler = onAct;
  overlayFocus = 0;
  focusOverlay();
  el.onclick = (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-ov]'); if (b) onAct(b.dataset.ov!); };
}
function hideOverlay(): void { document.getElementById('overlay')!.classList.add('hidden'); overlayHandler = null; }
function overlayOpen(): boolean { return !document.getElementById('overlay')!.classList.contains('hidden'); }
function focusOverlay(): void {
  const btns = Array.from(document.querySelectorAll<HTMLElement>('#overlay [data-ov]'));
  btns.forEach((b, i) => b.classList.toggle('focused', i === overlayFocus));
}
function overlayNav(a: NavAction): void {
  const btns = Array.from(document.querySelectorAll<HTMLElement>('#overlay [data-ov]'));
  if (a === 'confirm' && btns[overlayFocus]) overlayHandler?.(btns[overlayFocus].dataset.ov!);
  else if (a === 'pause' || a === 'back') { if (btns.some((b) => b.dataset.ov === 'resume')) overlayHandler?.('resume'); }
  else if (a === 'down' || a === 'right') { overlayFocus = (overlayFocus + 1) % btns.length; focusOverlay(); }
  else if (a === 'up' || a === 'left') { overlayFocus = (overlayFocus - 1 + btns.length) % btns.length; focusOverlay(); }
}

(window as unknown as { __wbr: Game }).__wbr = new Game();
// Test hook: autopilot for automated play-throughs.
(window as unknown as { __AI: typeof AIDriver }).__AI = AIDriver;

if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol === 'https:') {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
