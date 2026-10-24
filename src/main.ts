import './style.css';
import * as THREE from 'three';
import { DRIVERS, POWERS } from './content';
import { TRACKS } from './tracks';
import { Stage } from './scene';
import { Track } from './track';
import { Kart, emptyControls } from './kart';
import { Race } from './race';
import { Hud, formatTime } from './hud';
import { Input, type NavAction } from './input';
import { Menu, type ScreenName } from './menu';
import { Audio } from './audio';

type Mode = 'menu' | 'race' | 'paused' | 'results';
const DIFFICULTY = ['EASY', 'NORMAL', 'HARD'];
const STEP = 1 / 120;

const store = {
  get(key: string): string | null {
    try { return localStorage.getItem('raserz.' + key); } catch { return null; }
  },
  set(key: string, v: string): void {
    try { localStorage.setItem('raserz.' + key, v); } catch { /* storage unavailable */ }
  },
};

class Game {
  private readonly stage = new Stage(document.getElementById('game') as HTMLCanvasElement);
  private readonly input = new Input(document.getElementById('touch')!);
  private readonly menu = new Menu();
  private readonly hud = new Hud();
  private readonly audio = new Audio();
  private mode: Mode = 'menu';
  private race: Race | null = null;
  private showroom: { track: Track; kart: Kart; group: THREE.Group; trackId: string; driverId: string } | null = null;
  private driverIndex = Math.max(0, DRIVERS.findIndex((d) => d.id === store.get('driver')));
  private trackIndex = Math.max(0, TRACKS.findIndex((t) => t.id === store.get('track')));
  private difficulty = Number(store.get('difficulty') ?? 1) || 1;
  private time = 0;
  private last = performance.now();
  private installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;

  constructor() {
    this.audio.setMuted(store.get('muted') === '1');
    this.buildDriverCards();
    this.buildTrackCards();
    this.updateLabels();
    this.setupInstall();

    this.input.onNav((a) => this.onNav(a));
    this.menu.onAction = (action, el) => this.onAction(action, el);
    this.menu.onBack = (screen) => this.onBack(screen);
    this.menu.onMove = () => this.audio.blip(520, 0.04, 'triangle', 0.12);

    const unlock = () => this.audio.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'race') this.pause();
    });

    this.refreshShowroom();
    this.menu.show('title', false);
    document.getElementById('loading')!.remove();
    requestAnimationFrame(() => this.frame());
  }

  // ---------- menus ----------

  private buildDriverCards(): void {
    const grid = this.menu.screen('driver').querySelector('.driver-grid')!;
    grid.innerHTML = '';
    DRIVERS.forEach((d, i) => {
      const b = document.createElement('button');
      b.className = 'card';
      b.dataset.nav = '';
      b.dataset.action = 'driver';
      b.dataset.index = String(i);
      const color = '#' + d.colors.body.toString(16).padStart(6, '0');
      b.innerHTML = `<div class="swatch" style="background:${color}"></div><div class="name">${d.name}</div><div class="sub">${POWERS[d.power].icon} ${POWERS[d.power].name}</div>`;
      grid.appendChild(b);
    });
  }

  private buildTrackCards(): void {
    const grid = this.menu.screen('track').querySelector('.track-grid')!;
    grid.innerHTML = '';
    TRACKS.forEach((t, i) => {
      const b = document.createElement('button');
      b.className = 'card';
      b.dataset.nav = '';
      b.dataset.action = 'track';
      b.dataset.index = String(i);
      const p = t.palette;
      const c = (n: number) => '#' + n.toString(16).padStart(6, '0');
      b.innerHTML = `<div class="swatch" style="height:44px;background:linear-gradient(${c(p.skyTop)},${c(p.skyHorizon)} 55%,${c(p.ground)} 56%,${c(p.road)})"></div><div class="name">${t.name}</div><div class="sub">${t.subtitle}</div>`;
      grid.appendChild(b);
    });
  }

  private updateLabels(): void {
    const d = DRIVERS[this.driverIndex];
    this.menu.screen('driver').querySelectorAll<HTMLElement>('.card').forEach((el, i) => el.classList.toggle('selected', i === this.driverIndex));
    this.menu.screen('track').querySelectorAll<HTMLElement>('.card').forEach((el, i) => el.classList.toggle('selected', i === this.trackIndex));
    const bar = (v: number) => `<div class="bar"><i style="width:${Math.round(THREE.MathUtils.clamp((v - 0.85) / 0.3, 0.08, 1) * 100)}%"></i></div>`;
    const pw = POWERS[d.power];
    this.menu.screen('driver').querySelector('.driver-detail')!.innerHTML =
      `<div><span class="power-name">${pw.icon} ${pw.name}</span> — ${pw.description}</div>` +
      `<div style="opacity:.8;margin-top:2px">${d.name}: ${d.tagline}</div>` +
      `<div class="stat">Speed ${bar(d.stats.speed)}</div><div class="stat">Accel ${bar(d.stats.accel)}</div><div class="stat">Handling ${bar(d.stats.handling)}</div>`;
    document.querySelectorAll<HTMLElement>('[data-action="difficulty"]').forEach((el) => (el.textContent = 'DIFFICULTY: ' + DIFFICULTY[this.difficulty]));
    document.querySelectorAll<HTMLElement>('[data-action="sound"]').forEach((el) => (el.textContent = 'SOUND: ' + (this.audio.muted ? 'OFF' : 'ON')));
  }

  private setupInstall(): void {
    const btn = this.menu.screen('title').querySelector<HTMLElement>('[data-action="install"]')!;
    const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone) return;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) btn.hidden = false;
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.installPrompt = e as Event & { prompt: () => Promise<void> };
      btn.hidden = false;
    });
    window.addEventListener('appinstalled', () => { btn.hidden = true; });
  }

  private onNav(a: NavAction): void {
    if (this.mode === 'race') {
      if (a === 'pause') this.pause();
      return;
    }
    if (this.mode === 'paused' && (a === 'pause' || a === 'back')) { this.resume(); return; }
    this.menu.nav(a);
  }

  private onAction(action: string, el: HTMLElement): void {
    this.audio.unlock();
    this.audio.blip(700, 0.07, 'triangle', 0.18);
    switch (action) {
      case 'play':
        this.requestFullscreen();
        this.menu.show('driver', false, this.driverIndex);
        break;
      case 'howto': this.menu.show('howto', true); break;
      case 'install':
        if (this.installPrompt) { void this.installPrompt.prompt(); this.installPrompt = null; }
        else this.menu.show('install', true);
        break;
      case 'sound':
        this.audio.setMuted(!this.audio.muted);
        store.set('muted', this.audio.muted ? '1' : '0');
        this.updateLabels();
        break;
      case 'driver':
        this.driverIndex = Number(el.dataset.index);
        store.set('driver', DRIVERS[this.driverIndex].id);
        this.updateLabels();
        this.refreshShowroom();
        break;
      case 'to-track': this.menu.show('track', false, this.trackIndex); break;
      case 'track':
        this.trackIndex = Number(el.dataset.index);
        store.set('track', TRACKS[this.trackIndex].id);
        this.updateLabels();
        this.refreshShowroom();
        break;
      case 'difficulty':
        this.difficulty = (this.difficulty + 1) % DIFFICULTY.length;
        store.set('difficulty', String(this.difficulty));
        this.updateLabels();
        break;
      case 'start': this.startRace(); break;
      case 'resume': this.resume(); break;
      case 'restart': this.startRace(); break;
      case 'next-track':
        this.trackIndex = (this.trackIndex + 1) % TRACKS.length;
        store.set('track', TRACKS[this.trackIndex].id);
        this.updateLabels();
        this.startRace();
        break;
      case 'quit': this.toMenu(); break;
    }
  }

  private onBack(screen: ScreenName): void {
    const to: Partial<Record<ScreenName, ScreenName>> = { driver: 'title', track: 'driver', howto: 'title', install: 'title' };
    const next = to[screen];
    if (screen === 'pause') this.resume();
    else if (next) this.menu.show(next, false, next === 'driver' ? this.driverIndex : 0);
  }

  private requestFullscreen(): void {
    if (!matchMedia('(pointer: coarse)').matches) return;
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      const p = el.requestFullscreen?.() ?? el.webkitRequestFullscreen?.();
      void Promise.resolve(p).then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
    } catch { /* not supported */ }
  }

  // ---------- showroom (menu backdrop) ----------

  private refreshShowroom(): void {
    const t = TRACKS[this.trackIndex];
    const d = DRIVERS[this.driverIndex];
    if (this.showroom && this.showroom.trackId === t.id && this.showroom.driverId === d.id) return;
    const group = new THREE.Group();
    const track = this.showroom?.trackId === t.id ? this.showroom.track : new Track(t);
    const kart = new Kart(d, true);
    kart.placeAt(track, track.length * 0.03, 0);
    group.add(track.group, kart.root);
    this.showroom = { track, kart, group, trackId: t.id, driverId: d.id };
    if (this.mode === 'menu') {
      this.stage.setPalette(t.palette);
      this.stage.setContent(group);
    }
  }

  // ---------- race flow ----------

  private startRace(): void {
    this.race?.dispose();
    const race = new Race(TRACKS[this.trackIndex], DRIVERS[this.driverIndex], this.audio, this.difficulty);
    race.onMessage = (text, color) => this.hud.message(text, color);
    race.onCountdown = (n) => {
      this.hud.countdown(n);
      this.audio.blip(n > 0 ? 440 : 880, n > 0 ? 0.18 : 0.45, 'square', 0.25);
    };
    this.race = race;
    document.body.classList.remove('results');
    this.stage.setPalette(race.track.def.palette);
    this.stage.setContent(race.scene);
    this.hud.bind(race);
    this.hud.show(true);
    this.menu.show(null);
    this.mode = 'race';
    this.input.setTouchDriving(true);
    document.getElementById('touch')!.classList.toggle('hidden', this.input.mode !== 'touch');
    this.audio.music(true);
    const p = race.player;
    this.stage.follow(0, p.pos, p.heading, 0, false, 1, true);
  }

  private pause(): void {
    if (this.mode !== 'race') return;
    this.mode = 'paused';
    this.menu.show('pause', true);
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
  }

  private resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'race';
    this.menu.show(null);
    this.audio.music(true);
    this.last = performance.now();
  }

  private toMenu(): void {
    this.mode = 'menu';
    document.body.classList.remove('results');
    this.race?.dispose();
    this.race = null;
    this.hud.show(false);
    document.getElementById('touch')!.classList.add('hidden');
    this.input.setTouchDriving(false);
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    this.showroom = null;
    this.refreshShowroom();
    this.menu.show('title');
  }

  private showResults(): void {
    const race = this.race!;
    this.mode = 'results';
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    const place = race.player.place;
    const title = this.menu.screen('results').querySelector('.results-title')!;
    title.textContent = place === 1 ? 'YOU WIN!' : `${place}${['th', 'st', 'nd', 'rd'][place] ?? 'th'} PLACE`;
    const list = this.menu.screen('results').querySelector('.results-list')!;
    list.innerHTML = race.results().map((r) =>
      `<li class="${r.isPlayer ? 'me' : ''}"><span class="dot" style="background:#${r.color.toString(16).padStart(6, '0')}"></span><span>${r.name}</span><span class="t">${r.estimated ? '~' : ''}${formatTime(r.time)}</span></li>`,
    ).join('');
    document.getElementById('touch')!.classList.add('hidden');
    document.body.classList.add('results');
    this.menu.show('results', true);
    if (place === 1) for (let i = 0; i < 4; i++) setTimeout(() => this.audio.blip(523 * 2 ** (i / 4), 0.2, 'triangle', 0.25), i * 120);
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

    if ((this.mode === 'race' || this.mode === 'results') && this.race) {
      const race = this.race;
      const touchHidden = document.getElementById('touch')!.classList.contains('hidden');
      if (this.mode === 'race' && touchHidden === (this.input.mode === 'touch')) {
        document.getElementById('touch')!.classList.toggle('hidden', this.input.mode !== 'touch');
        this.input.setTouchDriving(true);
      }
      // Fixed-step physics; one-shot buttons only fire on the first sub-step.
      const steps = Math.max(1, Math.round(dt / STEP));
      const sub = dt / steps;
      const c = this.mode === 'race' ? controls : emptyControls();
      for (let i = 0; i < steps; i++) {
        race.update(sub, i === 0 ? c : { ...c, item: false, power: false });
      }
      const p = race.player;
      if (p.spinTime > 1.1 || p.wallHitTime > 0.24) this.stage.addShake(0.35);
      const intro = race.phase === 'countdown' ? THREE.MathUtils.smoothstep(race.countdown - 0.6, 0, 3) : 0;
      this.stage.follow(dt, p.pos, p.heading, p.speed, p.boostTime > 0, intro);
      this.hud.update(dt, race, this.input.mode);
      this.audio.engine(THREE.MathUtils.clamp(p.speed / 40, 0, 1), p.boostTime > 0, p.drifting, this.mode === 'race');
      if (this.mode === 'race' && race.phase === 'finished') this.showResults();
    } else if (this.mode === 'menu' && this.showroom) {
      this.showroom.track.update(dt, this.time);
      this.stage.orbit(this.time, this.showroom.kart.pos);
    }
    this.stage.render();
  }
}

// Exposed for automated play-testing.
(window as unknown as { __raserz: Game }).__raserz = new Game();

// Offline support + installability (only in the real PWA build, served over HTTPS).
if ('serviceWorker' in navigator && import.meta.env.PROD && location.protocol === 'https:') {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}
