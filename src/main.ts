import './style.css';
import * as THREE from 'three';
import { Stage, autoQuality, isTouchDevice, type Quality } from './gfx/stage';
import { preloadCore } from './gfx/assets';
import { Showroom } from './gfx/showroom';
import { RaceView } from './gfx/raceView';
import { Race, type Format, type RaceConfig, type RaceResult } from './game/race';
import { noControls } from './game/kart';
import { AIDriver } from './game/ai';
import { playerSetup, aiSetup, rivals } from './game/setup';
import { Input, type NavAction } from './input';
import { Audio } from './audio';
import { Hud, fmtTime } from './ui/hud';
import { Menus, type GameApi } from './ui/menus';
import { driverById } from './data/roster';
import { trackById, TRACKS, skyFor } from './data/tracks';
import { SECTIONS, sectionRaces, SAMY_FINALE_HP } from './data/campaign';
import { raceCoins, raceGold, type PowerClass } from './data/economy';
import {
  loadProfile, saveProfile, newProfile, clearCampaignRace, beatSamy, award, unlockedSection, sectionCleared, ownedClasses, carHP, type Profile,
} from './core/profile';
import {
  continentalCup, intercontinentalCup, simulatedChampions, worldCup, hpLeague, playerRace, submitResult, isFinished, type Tournament,
} from './core/tournament';

type Ctx =
  | { kind: 'quick' }
  | { kind: 'campaign'; section: number; index: number }
  | { kind: 'samy' }
  | { kind: 'tournament'; raceId: string };

const STEP = 1 / 120;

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

  constructor() {
    const q = this.profile.settings.quality;
    this.stage = new Stage(document.getElementById('game') as HTMLCanvasElement, q === 'auto' ? autoQuality() : q);
    this.audio.setMuted(this.profile.settings.muted);
    this.menus = new Menus(this);
    this.input.onNav((a) => this.onNav(a));
    window.addEventListener('pointerdown', () => this.audio.unlock());
    window.addEventListener('keydown', () => this.audio.unlock());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'race') this.pause(); });
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); this.installEvt = e as Event & { prompt: () => Promise<void> }; });
    document.body.dataset.input = isTouchDevice() ? 'touch' : 'keyboard';
    this.boot();
    requestAnimationFrame(() => this.frame());
  }

  private async boot(): Promise<void> {
    const bar = document.querySelector<HTMLElement>('#loading i');
    try {
      await preloadCore((f) => { if (bar) bar.style.width = `${Math.round(f * 100)}%`; });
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
  install(): void { if (this.installEvt) void this.installEvt.prompt(); else alert('Safari: tap Share → Add to Home Screen'); }

  setQuality(q: Profile['settings']['quality']): void {
    this.profile.settings.quality = q;
    this.stage.setQuality(q === 'auto' ? autoQuality() : (q as Quality));
    this.save();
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
      this.stage.setEnvironment(this.showroomView.palette);
      const sm = this.showroomView;
      // Studio scenes keep their backdrop but use a real sky for reflections.
      void this.stage.setSky(sm.mode === 'track' && sm.trackId ? skyFor(sm.trackId) : 'cloudy', sm.mode === 'track');
      this.stage.setContent(sm.group);
    };
    if (mode === 'archive') void this.showroomView.archive(p).then(done);
    else if (mode === 'track' && arg && this.stage.quality !== 'low') void this.showroomView.track(arg).then(done);
    else void this.showroomView.garage(playerSetup(p, driverById(p.selected.driver).homeTrack)).then(done);
  }

  quickRace(o: { track: string; format: Format; reverse: boolean; cls: PowerClass }): void {
    const p = this.profile;
    const field = o.format === 'chrono' ? [] : rivals(p.selected.driver, 7);
    this.start({
      track: trackById(o.track), reverse: o.reverse, laps: 2, format: o.format, pods: true,
      entrants: [playerSetup(p, o.track, o.cls), ...field.map((id, i) => aiSetup(id, o.cls, o.track, 0.35 + i * 0.05))],
    }, { kind: 'quick' });
  }

  campaignRace(section: number, index: number): void {
    const p = this.profile;
    const s = SECTIONS[section - 1];
    const r = sectionRaces(s)[index - 1];
    if (section === 20 && r.format === 'boss' && carHP(p.cars[p.selected.car]) < SAMY_FINALE_HP) return;
    const track = trackById(r.track);
    const me = playerSetup(p, r.track, s.cls);
    let entrants = [me];
    if (r.format === 'boss') entrants.push(aiSetup(s.boss, s.cls, r.track, 1, true));
    else if (r.format !== 'chrono') {
      const pool = [s.boss, ...SECTIONS.slice(0, section).map((x) => x.boss)].filter((id, i, a) => id !== p.selected.driver && id !== 'samy' && a.indexOf(id) === i);
      const extra = rivals(p.selected.driver, 10).filter((id) => !pool.includes(id));
      entrants = [me, ...[...pool.reverse(), ...extra].slice(0, 7).map((id) => aiSetup(id, s.cls, r.track, r.ramp))];
    }
    this.start({ track, reverse: r.reverse, laps: 2, format: r.format, pods: true, entrants, difficulty: r.ramp }, { kind: 'campaign', section, index });
  }

  samyEarly(): void {
    const p = this.profile;
    const cls = Math.max(...ownedClasses(p.cars[p.selected.car])) as PowerClass;
    this.start({
      track: trackById('algiers'), reverse: false, laps: 2, format: 'boss', pods: true,
      entrants: [playerSetup(p, 'algiers', cls), aiSetup('samy', 1000, 'algiers', 1, true)], difficulty: 1,
    }, { kind: 'samy' });
  }

  newTournament(kind: 'continental' | 'intercontinental' | 'worldcup' | 'league', args: Record<string, string | number>): void {
    const p = this.profile;
    const rng = Math.random;
    const me = p.selected.driver;
    let t: Tournament;
    if (kind === 'continental') t = continentalCup(args.continent as never, me);
    else if (kind === 'intercontinental') t = intercontinentalCup(me, simulatedChampions(driverById(me).continent, me, rng));
    else if (kind === 'worldcup') t = worldCup(me, rng);
    else {
      const pool = TRACKS.map((x) => x.id).sort(() => rng() - 0.5);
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
      entrants: [playerSetup(p, spec.track, cls), ...others.map((id) => aiSetup(id, cls, spec.track, 0.6, spec.entrants.length === 2))],
      difficulty: 0.6,
    }, { kind: 'tournament', raceId: spec.id });
  }

  dropTournament(): void {
    this.profile.tournament = null;
    this.save();
  }

  // ---------- race lifecycle ----------

  private async start(cfg: RaceConfig, ctx: Ctx): Promise<void> {
    this.audio.unlock();
    this.mode = 'loading';
    this.ctx = ctx;
    this.lastCfg = cfg;
    this.lastCtx = ctx;
    this.menus.hide();
    hideOverlay();
    const loading = document.getElementById('loading')!;
    loading.classList.remove('hidden');
    loading.querySelector('p')!.textContent = `${cfg.track.flag} ${cfg.track.name}${cfg.reverse ? ' (Reverse)' : ''}`;
    await new Promise((r) => setTimeout(r, 30));
    this.view?.dispose();
    const race = new Race(cfg);
    const view = new RaceView(race);
    try {
      await view.build(this.stage.density);
    } catch (err) {
      console.error('race build failed', err);
      loading.classList.add('hidden');
      this.mode = 'menu';
      this.menus.open('main', false);
      return;
    }
    this.race = race;
    this.view = view;
    this.stage.setEnvironment(cfg.track.palette);
    await this.stage.setSky(skyFor(cfg.track.id), !cfg.track.palette.night, !!cfg.track.palette.night);
    this.stage.setContent(view.group);
    this.hud.bind(race);
    this.hud.show(true);
    loading.classList.add('hidden');
    const touch = document.getElementById('touch')!;
    touch.classList.toggle('hidden', this.input.mode !== 'touch');
    this.input.setTouchDriving(true);
    this.audio.music(true);
    const p = race.player;
    this.stage.follow(0, p.pos, p.heading, 0, false, 1, true);
    this.mode = 'race';
  }

  private pause(): void {
    if (this.mode !== 'race') return;
    this.mode = 'paused';
    this.audio.engine(0, false, false, false);
    this.audio.music(false);
    showOverlay(`<h2>PAUSED</h2><div class="col">
      <button class="mbtn primary" data-nav data-ov="resume">RESUME</button>
      <button class="mbtn" data-nav data-ov="restart">RESTART</button>
      <button class="mbtn" data-nav data-ov="quit">QUIT</button></div>`, (a) => this.overlayAction(a));
  }

  private overlayAction(a: string): void {
    this.audio.sfx('select');
    if (a === 'resume') { hideOverlay(); this.mode = 'race'; this.audio.music(true); this.last = performance.now(); }
    else if (a === 'restart' && this.lastCfg) { hideOverlay(); void this.start(this.lastCfg, this.lastCtx); }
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
    this.race = null;
    this.menus.open(screen, true);
  }

  private afterResults(next: boolean): void {
    const ctx = this.ctx;
    if (ctx.kind === 'tournament') { this.toMenu('tournament'); if (next && playerRace(this.profile.tournament as Tournament)) this.tournamentRace(); return; }
    if (ctx.kind === 'campaign') {
      const s = SECTIONS[ctx.section - 1];
      const nextIndex = sectionCleared(this.profile, ctx.section) + 1;
      this.toMenu('section');
      if (next && nextIndex <= s.races) this.campaignRace(ctx.section, nextIndex);
      return;
    }
    this.toMenu(ctx.kind === 'samy' ? 'campaign' : 'quick');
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
    const format = race.cfg.format;
    if (format === 'chrono') success = !!res.success;
    p.stats.races++;
    if (place === 1 && format !== 'chrono') p.stats.wins++;
    if (place <= 3 && format !== 'chrono') p.stats.podiums++;
    p.stats.hits += race.player.hitsLanded;
    if (res.bestLap) { const id = race.cfg.track.id; p.stats.bestLaps[id] = Math.min(p.stats.bestLaps[id] ?? Infinity, res.bestLap); }

    if (ctx.kind === 'campaign') {
      const s = SECTIONS[ctx.section - 1];
      const boss = format === 'boss';
      success = boss ? place === 1 : format === 'chrono' ? !!res.success : place <= 3;
      const firstClear = success && ctx.index > sectionCleared(p, ctx.section);
      coins = success ? raceCoins(s.cls, format === 'chrono' ? 1 : place, field) * (firstClear ? 1.5 : 1) : raceCoins(s.cls, place, field) * 0.3;
      gold = success ? raceGold(place, boss) : 0;
      if (success) msgs.push(...clearCampaignRace(p, ctx.section, ctx.index, boss));
      if (boss && success && ctx.section === 20) msgs.push('🏆 CAMPAIGN COMPLETE!');
      canNext = success && sectionCleared(p, ctx.section) < s.races;
      if (success && boss && ctx.section < 20) msgs.push(`Section ${unlockedSection(p)} unlocked`);
    } else if (ctx.kind === 'samy') {
      success = place === 1;
      coins = raceCoins(1000, place, 2) * (success ? 2 : 0.3);
      gold = success ? 150 : 0;
      if (success) msgs.push(...beatSamy(p));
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
          msgs.push(`🏆 ${t.title} CHAMPION!`);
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
    const rows = res.entries.map((e, i) => `<li class="${e.isPlayer ? 'me' : ''}"><span>${i + 1}</span><i style="background:#${e.kart.driver.colors.paint.toString(16).padStart(6, '0')}"></i><b>${e.kart.driver.flag} ${e.name}</b><em>${e.eliminated ? 'OUT ' + fmtTime(e.time) : (e.estimated ? '~' : '') + fmtTime(e.time)}</em></li>`).join('');
    showOverlay(`<h2 class="${success ? 'win' : 'lose'}">${title}</h2>
      ${format === 'chrono' ? '' : `<ol class="results">${rows}</ol>`}
      <div class="rewards">🪙 +${coins.toLocaleString()} ${gold ? `· 💎 +${gold}` : ''}${res.bestLap ? ` · Best lap ${fmtTime(res.bestLap)}` : ''}</div>
      ${msgs.map((m) => `<div class="unlock">${m}</div>`).join('')}
      <div class="col row">
        ${canNext ? '<button class="mbtn primary" data-nav data-ov="next">NEXT RACE</button>' : ''}
        ${ctx.kind === 'tournament' ? '' : `<button class="mbtn ${canNext ? '' : 'primary'}" data-nav data-ov="restart">RETRY</button>`}
        <button class="mbtn" data-nav data-ov="menu">CONTINUE</button></div>`, (a) => this.overlayAction(a));
  }

  // ---------- input ----------

  private onNav(a: NavAction): void {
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
    if ((this.mode === 'race' || this.mode === 'results') && race && view) {
      const steps = Math.max(1, Math.round(dt / STEP));
      const sub = dt / steps;
      const c = this.mode === 'race' ? controls : noControls();
      for (let i = 0; i < steps; i++) race.update(sub, i === 0 ? c : { ...c, item: false, ult: false, nitro: false });
      this.handleEvents(race);
      view.camera.copy(this.stage.camera.position);
      view.update(dt);
      const p = race.player;
      const intro = race.phase === 'countdown' ? THREE.MathUtils.smoothstep(race.countdown - 0.6, 0, 3) : 0;
      if (p.busted && p.bustTime > p.bustTotal - 0.05) this.stage.shake(0.5);
      if (p.wallHit > 0.24) this.stage.shake(0.3);
      this.stage.follow(dt, p.pos, p.heading, p.speed, p.boostTime > 0, intro);
      this.hud.update(dt, race, this.input.mode);
      this.audio.engine(THREE.MathUtils.clamp(p.speed / 46, 0, 1), p.boostTime > 0, p.drifting, this.mode === 'race' && !race.timeStop);
      document.body.classList.toggle('timestop', !!race.timeStop && race.timeStop.by !== p);
      if (this.mode === 'race' && race.done && race.outcome) this.finish(race.outcome);
    } else if (this.mode === 'menu' || this.mode === 'loading') {
      this.showroomView.update(dt);
      const f = this.showroomView.focus;
      if (this.showroomView.mode === 'track') this.stage.orbit(this.time * 0.4, f, 90, 45);
      else if (this.showroomView.mode === 'archive') this.stage.orbit(this.time * 0.5, f, 13, 4);
      else this.stage.orbit(this.time * 0.25, f, 8.5, 2.2);
    }
    this.stage.render();
  }

  private handleEvents(race: Race): void {
    const p = race.player;
    for (const ev of race.events) {
      switch (ev.type) {
        case 'msg': if (!ev.kart || ev.kart === p) this.hud.message(ev.text, ev.color); break;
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
