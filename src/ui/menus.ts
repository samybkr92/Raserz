// All menu screens: hub, story, quick race, cups, leagues, garage, shop, archive, settings.
import { DRIVERS, CARS, HEROES, driverById, carById, isHero, type CarDef } from '../data/roster';
import { TRACKS, CONTINENTS, trackById, type Continent } from '../data/tracks';
import { CHAPTERS, chapterRaces, ALGIERS_CHAPTER, FINAL_CHAPTER, SAMY_FINALE_HP, STORY_ONLY_TRACKS } from '../data/campaign';
import { PODS } from '../data/powerups';
import { CLASSES, STATS, UPGRADE_LEVELS, SKIN_PRICES, SKIN_NAMES, upgradeCost, CLASS_SWAP_COST, COSMETICS, type PowerClass, type CosmeticSlot } from '../data/economy';
import {
  type Profile, unlockedSection, sectionCleared, buyCosmetic, equipCosmetic, chooseHero, crew, carPurchasable, buyCar,
  ownsSkin, buySkin, wearSkin, carLevels, carHP, buyUpgrade, swapClass, maxClassUnlocked, ownedClasses,
} from '../core/profile';
import { type Tournament, playerRace, standings, isFinished } from '../core/tournament';
import type { Format } from '../game/race';
import { MAX_PLAYERS, type LobbyPlayer, type RoomSettings } from '../net/online';
import type { NavAction } from '../input';
import { Focus } from './focus';
import { fmtTime } from './hud';
import { icon, flag } from './icons';

export interface GameApi {
  profile: Profile;
  save(): void;
  sfx(name: string): void;
  quickRace(o: { track: string; format: Format; reverse: boolean; cls: PowerClass }): void;
  campaignRace(section: number, index: number): void;
  newTournament(kind: 'continental' | 'intercontinental' | 'worldcup' | 'league', args: Record<string, string | number>): void;
  tournamentRace(): void;
  dropTournament(): void;
  showroom(mode: 'title' | 'garage' | 'archive' | 'track', arg?: string): void;
  focusDriver(id: string): void;
  setQuality(q: Profile['settings']['quality']): void;
  setMuted(m: boolean): void;
  install(): void;
  canInstall(): boolean;
  resetProgress(): void;
  readonly online: { role: 'host' | 'guest'; code: string; me: string; players: LobbyPlayer[]; settings: RoomSettings; busy: boolean } | null;
  readonly onlineBusy: boolean;
  onlineStatus: string;
  hostOnline(): void;
  joinOnline(code: string): void;
  leaveOnline(): void;
  onlineSettings(s: Partial<RoomSettings>): void;
  startOnline(): void;
  setOnlineName(name: string): void;
  setSteer(mode: 'drag' | 'tilt'): Promise<boolean>;
}

type ScreenId = 'title' | 'hero' | 'main' | 'campaign' | 'section' | 'quick' | 'cups' | 'tournament' | 'leagues' | 'garage' | 'shop' | 'archive' | 'settings' | 'howto' | 'online';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const money = (n: number) => n.toLocaleString('en-US');
const BASE = import.meta.env.BASE_URL ?? './';
/** Absolute asset URL (custom-property url()s would otherwise resolve against the stylesheet). */
const art = (p: string) => new URL(BASE + p, document.baseURI).href;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const FORMAT_LABEL: Record<string, string> = { standard: `${icon('flag')} Standard`, elimination: `${icon('elimination')} Elimination`, chrono: `${icon('chrono')} Chronometer`, boss: `${icon('boss')} Rival 1v1` };
/** Places open outside the story (Bejaia is raced once, in the finale). */
const OPEN_TRACKS = TRACKS.filter((t) => !STORY_ONLY_TRACKS.includes(t.id));
/** The chapter whose rival a driver is (Samy: the finale). */
const chapterOf = (id: string) => CHAPTERS.find((c) => c.rival === id);
const price = (c: { coins?: number; gold?: number }) => [c.coins ? coins(c.coins) : '', c.gold ? gems(c.gold) : ''].filter(Boolean).join(' + ') || 'Free';
const coins = (n: number) => `${icon('coin')} ${money(n)}`;
const gems = (n: number) => `${icon('gem')} ${money(n)}`;

export class Menus {
  private root = document.getElementById('ui')!;
  readonly focus = new Focus(this.root);
  private screen: ScreenId = 'title';
  private stack: ScreenId[] = [];
  private state: Record<string, string | number> = { section: 1, garageTab: 'tune', shopTab: 'cars', quickTrack: 'algiers', quickFormat: 'standard', quickReverse: 0, quickClass: 250, leagueClass: 250, leagueLen: 4, cupContinent: 'africa', hubMode: 'campaign' };

  constructor(private api: GameApi) {
    this.root.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
      if (!el) return;
      this.focus.set(el);
      this.act(el);
    });
    this.root.addEventListener('change', (e) => {
      const el = e.target as HTMLInputElement;
      if (el.id === 'net-name') this.api.setOnlineName(el.value);
    });
    this.root.addEventListener('pointerover', (e) => {
      if ((e as PointerEvent).pointerType !== 'mouse') return;
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-nav]');
      if (el) this.focus.hover(el);
    });
  }

  get visible(): boolean { return !this.root.classList.contains('hidden'); }
  get current(): ScreenId { return this.screen; }

  hide(): void { this.root.classList.add('hidden'); }

  open(id: ScreenId, push = true): void {
    if (push && this.screen !== id && this.visible) this.stack.push(this.screen);
    this.screen = id;
    this.root.classList.remove('hidden');
    this.render();
  }

  back(): void {
    if (this.screen === 'online' && this.api.online) { this.api.leaveOnline(); this.state.joinCode = ''; }
    const prev = this.stack.pop();
    if (prev) { this.screen = prev; this.render(); this.api.sfx('nav'); }
  }

  nav(a: NavAction): void {
    if (!this.visible) return;
    if (a === 'confirm') { const el = this.focus.el; if (el) this.act(el); return; }
    if (a === 'back' || a === 'pause') { this.back(); return; }
    if (a === 'tabL' || a === 'tabR') { this.cycleTab(a === 'tabR' ? 1 : -1); return; }
    if (a === 'up' || a === 'down' || a === 'left' || a === 'right') { if (this.focus.move(a)) this.api.sfx('nav'); }
  }

  private cycleTab(d: number): void {
    const tabs = Array.from(this.root.querySelectorAll<HTMLElement>('.tabs [data-act]'));
    if (!tabs.length) return;
    const i = tabs.findIndex((t) => t.classList.contains('on'));
    this.act(tabs[(i + d + tabs.length) % tabs.length]);
  }

  private act(el: HTMLElement): void {
    const a = el.dataset.act!;
    const v = el.dataset.v ?? '';
    const p = this.api.profile;
    const ok = () => { this.api.sfx('select'); };
    const buy = (done: boolean) => { this.api.sfx(done ? 'buy' : 'deny'); if (done) this.api.save(); this.render(true); };
    switch (a) {
      case 'go': ok(); this.open(v as ScreenId); break;
      case 'hub-mode':
        if (this.state.hubMode === v) { this.play(); break; }
        this.state.hubMode = v; this.api.sfx('nav'); this.render(true); break;
      case 'play': ok(); this.play(); break;
      case 'hub-driver': {
        const own = DRIVERS.filter((x) => p.drivers.includes(x.id));
        const i = own.findIndex((x) => x.id === p.selected.driver);
        p.selected.driver = own[(i + Number(v) + own.length) % own.length].id;
        this.api.sfx('nav'); this.api.save(); this.render(true); this.api.showroom('garage');
        break;
      }
      case 'hero': chooseHero(p, v as typeof HEROES[number]); ok(); this.api.save(); this.stack = ['title']; this.open('main', false); break;
      case 'browse': {
        const i = (Number(this.state.browse) + Number(v) + DRIVERS.length) % DRIVERS.length;
        this.state.browse = i;
        this.api.sfx('nav'); this.render(true); this.api.focusDriver(DRIVERS[i].id);
        break;
      }
      case 'qg': ok(); this.state.garageTab = v === 'drivers' ? 'drivers' : 'style'; this.state.styleSlot = v === 'drivers' ? '' : v; this.state.browse = ''; this.open('garage'); break;
      case 'back': this.back(); break;
      case 'start': ok(); this.open(p.heroChosen ? 'main' : 'hero'); break;
      case 'section': ok(); this.state.section = Number(v); this.open('section'); break;
      case 'race': ok(); this.api.campaignRace(Number(this.state.section), Number(v)); break;
      case 'set': {
        const [k, val] = v.split('=');
        this.state[k] = isNaN(Number(val)) ? val : Number(val);
        if (k === 'garageTab') this.state.browse = '';
        ok(); this.render(true);
        if (k === 'quickTrack') this.api.showroom('track', val);
        if (k === 'garageTab') this.api.focusDriver(val === 'drivers' ? DRIVERS[this.browseIndex()].id : p.selected.driver);
        break;
      }
      case 'quick-go': ok(); this.api.quickRace({ track: String(this.state.quickTrack), format: this.state.quickFormat as Format, reverse: !!this.state.quickReverse, cls: Number(this.state.quickClass) as PowerClass }); break;
      case 'cup': ok(); this.api.newTournament('continental', { continent: v }); break;
      case 'inter': ok(); this.api.newTournament('intercontinental', {}); break;
      case 'worldcup': ok(); this.api.newTournament('worldcup', {}); break;
      case 'league': ok(); this.api.newTournament('league', { cls: Number(this.state.leagueClass), len: Number(this.state.leagueLen) }); break;
      case 't-race': ok(); this.api.tournamentRace(); break;
      case 't-drop': this.api.dropTournament(); this.api.sfx('select'); this.open('main', false); this.stack = ['title']; break;
      case 'pick-driver': p.selected.driver = v; ok(); this.api.save(); this.render(true); this.api.showroom('garage'); break;
      case 'pick-car': p.selected.car = v; ok(); this.api.save(); this.render(true); this.api.showroom('garage'); break;
      case 'upgrade': buy(buyUpgrade(p, p.selected.car, v as never)); break;
      case 'class': buy(swapClass(p, p.selected.car, Number(v) as PowerClass)); break;
      case 'equip': { const done = equipCosmetic(p, p.selected.car, v); this.api.sfx(done ? 'select' : 'deny'); this.api.save(); this.render(true); this.api.showroom('garage'); break; }
      case 'buy-cos': { const done = buyCosmetic(p, v); if (done) equipCosmetic(p, p.selected.car, v); buy(done); this.api.showroom('garage'); break; }
      case 'buy-car': { const done = buyCar(p, v); if (done) p.selected.car = v; buy(done); break; }
      case 'skin': {
        const [id, n] = v.split(':');
        const done = ownsSkin(p, id, Number(n)) ? wearSkin(p, id, Number(n)) : buySkin(p, id, Number(n));
        buy(done); if (done) this.api.showroom('garage', id);
        break;
      }
      case 'quality': this.api.setQuality(v as Profile['settings']['quality']); ok(); this.render(true); break;
      case 'mute': this.api.setMuted(!p.settings.muted); ok(); this.render(true); break;
      case 'steer': void this.api.setSteer(v as 'drag' | 'tilt').then((done) => { this.api.sfx(done ? 'select' : 'deny'); this.state.steerNote = done ? '' : 'Tilt steering needs motion sensors (allow motion access)'; this.render(true); }); break;
      case 'install': this.api.install(); break;
      case 'on-host': ok(); this.api.hostOnline(); break;
      case 'on-key': {
        const code = String(this.state.joinCode ?? '');
        this.state.joinCode = v === 'del' ? code.slice(0, -1) : (code + v).slice(0, 5);
        this.api.sfx('nav'); this.render(true);
        if (String(this.state.joinCode).length === 5 && v !== 'del') this.focus.set(this.root.querySelector<HTMLElement>('[data-key="on-join:"]'));
        break;
      }
      case 'on-join': ok(); this.api.joinOnline(String(this.state.joinCode ?? '')); break;
      case 'on-leave': ok(); this.api.leaveOnline(); this.state.joinCode = ''; this.render(); break;
      case 'on-start': ok(); this.api.startOnline(); break;
      case 'on-track': {
        const o = this.api.online;
        if (!o) break;
        const i = OPEN_TRACKS.findIndex((t) => t.id === o.settings.trackId);
        const next = OPEN_TRACKS[(i + (v === 'prev' ? -1 : 1) + OPEN_TRACKS.length) % OPEN_TRACKS.length];
        ok(); this.api.onlineSettings({ trackId: next.id }); break;
      }
      case 'on-set': {
        const [k, val] = v.split('=');
        ok(); this.api.onlineSettings(k === 'cls' ? { cls: Number(val) as PowerClass } : k === 'reverse' ? { reverse: val === '1' } : { format: val as RoomSettings['format'] }); break;
      }
      case 'reset': if (el.dataset.confirm) { this.api.resetProgress(); this.open('title', false); this.stack = []; } else { el.dataset.confirm = '1'; el.textContent = 'TAP AGAIN TO ERASE ALL PROGRESS'; this.api.sfx('deny'); } break;
    }
  }

  render(keepFocus = false): void {
    const focusKey = keepFocus ? this.focus.el?.dataset.key : undefined;
    const p = this.api.profile;
    const body = this.screenHtml();
    const bar = this.screen === 'title' || this.screen === 'main' ? '' : `<header class="topbar">
        ${this.stack.length ? `<button class="back" data-nav data-act="back">${icon('back')} BACK</button>` : '<span></span>'}
        <div class="wallet"><span class="chip coin">${coins(p.coins)}</span><span class="chip gold">${gems(p.gold)}</span></div></header>`;
    const browsing = this.screen === 'garage' && this.state.garageTab === 'drivers';
    this.root.innerHTML = `<section class="screen s-${this.screen}${browsing ? ' browsing' : ''}">${bar}${body}</section>`;
    const slot = this.screen === 'garage' && this.state.styleSlot ? this.root.querySelector<HTMLElement>(`.cos[data-slot="${this.state.styleSlot}"] [data-nav]`) : null;
    this.state.styleSlot = '';
    const want = slot ?? (focusKey ? this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`) : null);
    if (want) this.focus.set(want); else this.focus.reset();
    const mode = this.screen === 'garage' ? 'garage' : this.screen === 'archive' ? 'archive' : this.screen === 'quick' ? 'track' : 'title';
    if (!keepFocus) this.api.showroom(mode, mode === 'track' ? String(this.state.quickTrack) : browsing ? DRIVERS[this.browseIndex()].id : undefined);
  }

  private screenHtml(): string {
    switch (this.screen) {
      case 'title': return this.title();
      case 'hero': return this.hero();
      case 'main': return this.main();
      case 'campaign': return this.campaign();
      case 'section': return this.section();
      case 'quick': return this.quick();
      case 'cups': return this.cups();
      case 'tournament': return this.tournament();
      case 'leagues': return this.leagues();
      case 'garage': return this.garage();
      case 'shop': return this.shop();
      case 'archive': return this.archive();
      case 'settings': return this.settings();
      case 'howto': return this.howto();
      case 'online': return this.onlineScreen();
    }
  }

  private btn(label: string, act: string, v = '', cls = '', key = act + ':' + v, extra = ''): string {
    return `<button class="mbtn ${cls}" data-nav data-act="${act}" data-v="${v}" data-key="${key}" ${extra}>${label}</button>`;
  }

  // ---------- screens ----------

  private title(): string {
    return `<div class="logo"><div class="l2">RASERZ</div><div class="l3">20 rivals · 31 places · one crown</div></div>
      <div class="col">${this.btn('PRESS START', 'start', '', 'primary big')}</div>
      <p class="hint">Keyboard · Gamepad · Touch</p>`;
  }

  /** Leo or Eva: the same career either way, and the other one is always a tap away in the Garage. */
  private hero(): string {
    return `<h2>WHO WANTS THE CROWN?</h2>
      <p class="sub">Leo and Eva share one career — every win, car and crew member belongs to both. Switch between them any time.</p>
      <div class="heroes">${HEROES.map((id) => {
        const d = driverById(id);
        return `<button class="herocard" data-nav data-act="hero" data-v="${id}" data-key="hero:${id}" style="--c:${hex(d.colors.paint)};--img:url(${art(`ui/heroes/${id}.webp`)})">
          <b>${d.name.toUpperCase()}</b><small>${d.ultimateName}</small></button>`;
      }).join('')}</div>`;
  }

  /** Landing hub (Master Spec §1): top bar, mode carousel, quick garage bar, PLAY. */
  private main(): string {
    const p = this.api.profile;
    const d = driverById(p.selected.driver);
    const car = p.cars[p.selected.car];
    const t = p.tournament as Tournament | null;
    const live = t && !isFinished(t) ? t : null;
    const sec = unlockedSection(p);
    const s = CHAPTERS[sec - 1];
    const next = Math.min(sectionCleared(p, sec) + 1, s.races);
    const team = crew(p).filter((id) => id !== 'samy').length;
    const resume = `${icon('play')} Continue:`;
    const modes: [string, string, string, string][] = [
      ['campaign', 'campaign', 'STORY', p.campaign.samyBeaten ? `${icon('trophy')} The greatest driver · crew ${team}` : `Chapter ${sec}: ${s.title} · race ${next}/${s.races}`],
      ['continental', 'cup', 'CONTINENTAL', live?.kind === 'continental' ? `${resume} ${live.title}` : `${Object.keys(CONTINENTS).length} continental cups`],
      ['intercontinental', 'globe', 'CHAMPIONS', live?.kind === 'intercontinental' ? `${resume} ${live.title}` : p.trophies.cups.length ? 'Cup of Champions' : `${icon('lock')} Win a continental cup first`],
      ['worldcup', 'trophy', 'WORLD CUP', live?.kind === 'worldcup' ? `${resume} ${live.title}` : '16 drivers · knockout to the final'],
      ['leagues', 'league', 'LEAGUES', live?.kind === 'league' ? `${resume} ${live.title}` : '250 · 500 · 750 · 1000 HP'],
      ['quick', 'flag', 'QUICK RACE', 'Any track · any mode'],
      ['online', 'online', 'ONLINE', `Free rooms · up to ${MAX_PLAYERS} players`],
    ];
    const sel = String(this.state.hubMode);
    modes.push(['garage', 'tuning', 'GARAGE', 'Tune · paint · crew']);
    const owned = p.drivers.length;
    return `<header class="hub-top">
        <div class="brand">RASERZ</div>
        <div class="hub-right">
          <span class="chip coin">${coins(p.coins)}</span><span class="chip gold">${gems(p.gold)}</span>
          <button class="iconbtn" data-nav data-act="go" data-v="archive" data-key="hub:archive" title="Trophy Archive">${icon('trophy')}<i>${this.trophyCount()}</i></button>
          <button class="iconbtn" data-nav data-act="go" data-v="shop" data-key="hub:shop" title="Shop">${icon('shop')}</button>
          <button class="iconbtn" data-nav data-act="go" data-v="howto" data-key="hub:howto" title="How to play">${icon('help')}</button>
          <button class="iconbtn" data-nav data-act="go" data-v="settings" data-key="hub:settings" title="Settings">${icon('settings')}</button>
        </div>
      </header>
      <div class="hub-driver">
        <small>${isHero(d.id) ? 'THE HERO' : d.id === 'samy' ? 'THE BOSS · CREW' : 'CREW'} · ${team}/20 RECRUITED</small>
        <b>${esc(p.settings.name || d.name)}</b>
        <span>${carById(p.selected.car).name} · ${carHP(car)} HP · ${d.ultimateName}</span>
        ${owned > 1 ? `<div class="hub-swap">${this.btn(icon('back'), 'hub-driver', '-1', 'circle', 'hub:prev')}${this.btn(icon('next'), 'hub-driver', '1', 'circle', 'hub:next')}<em>${owned > 2 ? 'Change driver' : 'Leo / Eva'}</em></div>` : ''}
      </div>
      <nav class="tiles-row">${modes.map(([id, ic, name, sub]) => `<button class="mtile ${id === sel ? 'on' : ''}" data-nav data-act="hub-mode" data-v="${id}" data-key="mode:${id}" style="--img:url(${art(`ui/tiles/${id}.webp`)})">
        <span class="mt-ic">${icon(ic)}</span><b>${name}</b><small>${sub}</small></button>`).join('')}</nav>`;
  }

  /** PLAY: jump straight into the selected mode (or the screen that needs a choice first). */
  private play(): void {
    const p = this.api.profile;
    const t = p.tournament as Tournament | null;
    const live = t && !isFinished(t) ? t : null;
    const mode = String(this.state.hubMode);
    const kind: Record<string, Tournament['kind']> = { continental: 'continental', intercontinental: 'intercontinental', worldcup: 'worldcup', leagues: 'league' };
    // A tournament in progress is continued (or abandoned) from its own screen.
    if (kind[mode] && live) { this.open('tournament'); return; }
    switch (mode) {
      case 'campaign': {
        const sec = unlockedSection(p);
        const s = CHAPTERS[sec - 1];
        const next = Math.min(sectionCleared(p, sec) + 1, s.races);
        const car = p.cars[p.selected.car];
        this.state.section = sec;
        if (p.campaign.samyBeaten || !car.levels[s.cls] || this.finaleLock(s.index)) { this.open(p.campaign.samyBeaten ? 'campaign' : 'section'); return; }
        this.api.campaignRace(sec, next);
        return;
      }
      case 'continental': this.open('cups'); return;
      case 'intercontinental':
        if (p.trophies.cups.length) this.api.newTournament('intercontinental', {}); else this.open('cups');
        return;
      case 'worldcup': this.api.newTournament('worldcup', {}); return;
      case 'leagues': this.open('leagues'); return;
      case 'quick': this.open('quick'); return;
      case 'online': this.open('online'); return;
      case 'garage': this.state.garageTab = 'tune'; this.state.browse = ''; this.open('garage'); return;
    }
  }

  private trophyCount(): number {
    const t = this.api.profile.trophies;
    return t.badges.length + t.cups.length + Number(t.intercontinental) + Number(t.worldCup) + t.leagues.length + Number(t.chronoRelic);
  }

  /** Samy only races a fully upgraded 1000 HP car. */
  private finaleLock(chapter: number): boolean {
    const car = this.api.profile.cars[this.api.profile.selected.car];
    return chapter >= ALGIERS_CHAPTER && (car.cls !== 1000 || carHP(car) < SAMY_FINALE_HP);
  }

  private campaign(): string {
    const p = this.api.profile;
    const open = unlockedSection(p);
    const tile = (s: typeof CHAPTERS[number]) => {
      const locked = s.index > open;
      const done = p.campaign.bosses.includes(s.index);
      const prog = sectionCleared(p, s.index);
      const t = trackById(s.track);
      const who = s.rival === 'samy' ? 'Boss: Samy' : s.rival ? `Rival: ${driverById(s.rival).name}` : 'Elimination showdown';
      return `<button class="sec pic ${locked ? 'locked' : ''} ${done ? 'done' : ''}" data-nav data-act="${locked ? '' : 'section'}" data-v="${s.index}" data-key="sec:${s.index}" style="--img:url(${art(`ui/tracks/${s.track}.webp`)})">
        <span class="num">${s.index}</span><b>${s.title}</b><small>${flag(t.flag)} ${t.city} · ${who}</small>
        <div class="bar"><i style="width:${(prog / s.races) * 100}%"></i></div><small>${locked ? `${icon('lock')} Locked` : done ? `${icon('check')} ${s.rival && s.rival !== 'samy' ? 'Joined your crew' : 'Won'}` : `${prog}/${s.races} races`}</small></button>`;
    };
    const groups = CLASSES.map((cls) => `<div class="group g${cls}"><h3>${cls} HP</h3><div class="secs">${CHAPTERS.filter((s) => s.cls === cls && s.index < ALGIERS_CHAPTER).map(tile).join('')}</div></div>`).join('');
    const boss = `<div class="group gboss"><h3>SAMY</h3><div class="secs">${CHAPTERS.filter((s) => s.index >= ALGIERS_CHAPTER).map(tile).join('')}</div></div>`;
    const team = crew(p);
    return `<h2>STORY</h2>
      <p class="sub">${driverById(p.selected.driver).name} wants to be the greatest driver. Beat the 20 rivals one by one — every rival you beat joins your crew — then Samy waits in Algiers, and Bejaia decides it.</p>
      <div class="crewrow">${icon('drivers')} Crew ${team.filter((id) => id !== 'samy').length}/20 ${team.map((id) => `<i style="--c:${hex(driverById(id).colors.paint)}" title="${driverById(id).name}">${driverById(id).name}</i>`).join('')}</div>
      <div class="campaign">${groups}${boss}</div>`;
  }

  private section(): string {
    const p = this.api.profile;
    const s = CHAPTERS[Number(this.state.section) - 1];
    const races = chapterRaces(s);
    const cleared = sectionCleared(p, s.index);
    const car = p.cars[p.selected.car];
    const hasClass = !!car.levels[s.cls];
    const rival = s.rival ? driverById(s.rival) : null;
    const t = trackById(s.track);
    const story = s.index === FINAL_CHAPTER ? 'The final test. One race in Bejaia, never run before and never again. Samy at full strength.'
      : s.index === ALGIERS_CHAPTER ? 'Samy accepts a duel at home in Algiers. Beat him here and he names the place for the real test.'
      : rival ? `${rival.name} is waiting in ${t.city}. Win the chapter final 1v1 and ${rival.name} joins your crew.`
      : `No rival here — a ${t.city} elimination showdown. Only a win clears it.`;
    return `<h2>CHAPTER ${s.index}: ${s.title.toUpperCase()}</h2>
      <p class="sub">${s.cls} HP · ${flag(t.flag)} ${t.city} · ${story}</p>
      ${hasClass ? '' : `<div class="banner danger">Your ${carById(p.selected.car).name} needs the ${s.cls} HP engine — ${this.btn('OPEN GARAGE', 'go', 'garage', 'small')}</div>`}
      ${s.index >= ALGIERS_CHAPTER && this.finaleLock(s.index) ? `<div class="banner danger">Samy only races a fully upgraded 1000 HP car (${SAMY_FINALE_HP} HP). Yours: ${carHP(car)} HP — ${this.btn('UPGRADE', 'go', 'garage', 'small')}</div>` : ''}
      <div class="races">${races.map((r) => {
        const locked = r.index > cleared + 1 || !hasClass || (r.format === 'boss' && this.finaleLock(s.index));
        const done = r.index <= cleared;
        const tr = trackById(r.track);
        const final = r.index === s.races;
        const label = r.format === 'boss' && rival ? `${icon('boss')} 1v1 vs ${rival.name}` : final ? `${icon('elimination')} Showdown` : FORMAT_LABEL[r.format];
        return `<button class="race pic ${locked ? 'locked' : ''} ${done ? 'done' : ''} ${r.format}" data-nav data-act="${locked ? '' : 'race'}" data-v="${r.index}" data-key="race:${r.index}" style="--img:url(${art(`ui/tracks/${r.track}.webp`)})">
          <span class="num">${r.index}</span><b>${label}</b><small>${flag(tr.flag)} ${tr.name}${r.reverse ? ' (Reverse)' : ''}</small>
          <small>${done ? `${icon('check')} Cleared` : locked ? icon('lock') : r.needPlace === 1 ? 'Win to clear' : r.format === 'chrono' ? 'Beat the clock' : 'Top 3 to clear'}</small></button>`;
      }).join('')}</div>`;
  }

  private quick(): string {
    const p = this.api.profile;
    const car = p.cars[p.selected.car];
    const classes = ownedClasses(car);
    if (!classes.includes(Number(this.state.quickClass) as PowerClass)) this.state.quickClass = classes[classes.length - 1];
    const tr = trackById(String(this.state.quickTrack));
    // The selected circuit flies by behind; the filmstrip of real track shots runs along the bottom.
    return `<div class="qr-info">
        <small>${flag(tr.flag)} ${tr.country.toUpperCase()} · ${tr.city.toUpperCase()}</small>
        <b>${tr.name}</b>
        <p>${tr.sectors.map((x) => x.name).join(' · ')}</p>
        <div class="seg">${(['standard', 'elimination', 'chrono'] as const).map((f) => this.btn(FORMAT_LABEL[f], 'set', `quickFormat=${f}`, this.state.quickFormat === f ? 'on' : '')).join('')}</div>
        <div class="seg">${this.btn(`${icon('forward')} Forward`, 'set', 'quickReverse=0', !this.state.quickReverse ? 'on' : '')}${this.btn(`${icon('reverse')} Reverse`, 'set', 'quickReverse=1', this.state.quickReverse ? 'on' : '')}${classes.map((c) => this.btn(`${c} HP`, 'set', `quickClass=${c}`, Number(this.state.quickClass) === c ? 'on' : '')).join('')}</div>
        ${this.btn(`RACE ${icon('next')}`, 'quick-go', '', 'primary big')}
      </div>
      <div class="filmstrip">${OPEN_TRACKS.map((t) => `<button class="shot ${t.id === tr.id ? 'on' : ''}" data-nav data-act="set" data-v="quickTrack=${t.id}" data-key="trk:${t.id}" style="--img:url(${art(`ui/tracks/${t.id}.webp`)})">${flag(t.flag)}<b>${t.name}</b></button>`).join('')}</div>`;
  }

  private cups(): string {
    const p = this.api.profile;
    const d = driverById(p.selected.driver);
    const conts = (Object.keys(CONTINENTS) as Continent[]).map((c) => {
      const won = p.trophies.cups.includes(c);
      return `<div class="cup ${won ? 'won' : ''}"><h3>${icon(won ? 'trophy' : 'cup')} ${CONTINENTS[c].name} Cup</h3>
        <small>${OPEN_TRACKS.filter((t) => t.continent === c).map((t) => flag(t.flag) + ' ' + t.city).join(' · ')}</small>
        ${this.btn(`ENTER WITH ${d.name.toUpperCase()}`, 'cup', c, 'primary', `cup:${c}`)}</div>`;
    }).join('');
    const inter = p.trophies.cups.length > 0;
    return `<h2>CHAMPIONSHIP CUPS</h2>
      <div class="cups">${conts}</div>
      <div class="cups wide">
        <div class="cup ${p.trophies.intercontinental ? 'won' : ''}"><h3>${icon('globe')} Intercontinental Cup of Champions</h3><small>4 continental champions → semi (top 2) → 1v1 final for the Intercontinental Crown</small>
          ${inter ? this.btn('ENTER', 'inter', '', 'primary') : `<small>${icon('lock')} Win any Continental Cup first</small>`}</div>
        <div class="cup ${p.trophies.worldCup ? 'won' : ''}"><h3>${icon('trophy')} World Cup</h3><small>16 drivers · Round of 16 (4 heats) → Quarter-finals → Semi-final → 1v1 Grand Final</small>
          ${this.btn('ENTER', 'worldcup', '', 'primary')}</div>
      </div>`;
  }

  private tournament(): string {
    const t = this.api.profile.tournament as Tournament | null;
    if (!t) return '<h2>No tournament in progress</h2>';
    const next = playerRace(t);
    const rounds = t.kind === 'league' ? '' : t.rounds.map((r, i) => `<div class="round ${i === t.current ? 'now' : ''}"><h4>${r.name}</h4>${r.races.map((race) => `
        <div class="heat"><small>${race.label} · ${flag(trackById(race.track).flag)} ${trackById(race.track).name}</small>
        <ol>${(race.result ?? race.entrants).map((id, k) => `<li class="${id === t.player ? 'me' : ''} ${race.result && k < race.advance ? 'adv' : ''}">${driverById(id).name}</li>`).join('')}</ol></div>`).join('') || '<small>—</small>'}</div>`).join('');
    const table = t.kind === 'league' ? `<table class="standings"><tr><th>#</th><th>Driver</th><th>Pts</th></tr>${standings(t).map(([id, pts], i) => `<tr class="${id === t.player ? 'me' : ''}"><td>${i + 1}</td><td>${driverById(id).name}</td><td>${pts}</td></tr>`).join('')}</table>
        <p class="sub">Race ${Math.min(t.current + 1, t.rounds.length)} of ${t.rounds.length} · Points 10-8-6-5-4-3-2-1</p>` : '';
    const status = isFinished(t)
      ? `<div class="banner ${t.champion === t.player ? '' : 'danger'}">${t.champion === t.player ? `${icon('trophy')} CHAMPION` : `Champion: ${driverById(t.champion!).name}`}${t.playerOutRound ? ` — you went out in ${t.playerOutRound}` : ''}</div>${this.btn('FINISH', 't-drop', '', 'primary')}`
      : next ? `${this.btn(`RACE: ${next.label} · ${trackById(next.track).name}`, 't-race', '', 'primary big')}` : '';
    return `<h2>${t.title}</h2>${status}${table}<div class="bracket">${rounds}</div>${!isFinished(t) ? this.btn('ABANDON', 't-drop', '', 'small') : ''}`;
  }

  private leagues(): string {
    const p = this.api.profile;
    const car = p.cars[p.selected.car];
    return `<h2>APEX HORSEPOWER LEAGUES</h2><p class="sub">8 drivers · points per race 10-8-6-5-4-3-2-1 · highest total wins the HP League Cup</p>
      <div class="row">${CLASSES.map((c) => this.btn(`${c} HP ${p.trophies.leagues.includes(c) ? icon('trophy') : ''}`, 'set', `leagueClass=${c}`, Number(this.state.leagueClass) === c ? 'on' : '', `lc:${c}`, car.levels[c] ? '' : 'disabled')).join('')}</div>
      <div class="row">${[4, 6, 8, 10].map((n) => this.btn(`${n} tracks`, 'set', `leagueLen=${n}`, Number(this.state.leagueLen) === n ? 'on' : '', `ll:${n}`)).join('')}</div>
      ${car.levels[Number(this.state.leagueClass)] ? this.btn('START LEAGUE', 'league', '', 'primary big') : `<p class="sub">Your car needs the ${this.state.leagueClass} HP engine (Garage).</p>`}`;
  }

  private browseIndex(): number {
    if (this.state.browse === undefined || this.state.browse === '') this.state.browse = Math.max(0, DRIVERS.findIndex((x) => x.id === this.api.profile.selected.driver));
    return Number(this.state.browse);
  }

  private garage(): string {
    const p = this.api.profile;
    const tab = String(this.state.garageTab);
    const d = driverById(p.selected.driver);
    const car = carById(p.selected.car);
    const st = p.cars[car.id];
    const lv = carLevels(st);
    const maxCls = maxClassUnlocked(p);
    const tabs = `<div class="tabs">${[['tune', 'TUNING', 'tuning'], ['drivers', 'DRIVERS', 'drivers'], ['cars', 'CARS', 'car'], ['style', 'COSMETICS', 'paint']].map(([k, n, ic]) => this.btn(`${icon(ic)} ${n}`, 'set', `garageTab=${k}`, tab === k ? 'on' : '', `gt:${k}`)).join('')}<small>LB/RB or [ ] to switch</small></div>`;
    let content = '';
    if (tab === 'tune') {
      content = `<div class="tune"><h3>${car.name} — <b>${carHP(st)} HP</b></h3>
        <div class="row">${CLASSES.map((c) => {
          const owned = !!st.levels[c];
          const locked = c > maxCls;
          return this.btn(`${c} HP${owned ? '' : locked ? ` ${icon('lock')}` : ` · ${coins(CLASS_SWAP_COST[c])}`}`, 'class', String(c), st.cls === c ? 'on' : '', `cls:${c}`, locked ? 'disabled' : '');
        }).join('')}</div>
        ${STATS.map((s) => {
          const l = lv[s.key];
          const cost = l < UPGRADE_LEVELS ? upgradeCost(st.cls, l + 1) : 0;
          return `<div class="stat"><span>${s.name}</span><div class="pips">${Array.from({ length: UPGRADE_LEVELS }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div>
            ${l < UPGRADE_LEVELS ? this.btn(`+10 HP · ${coins(cost)}`, 'upgrade', s.key, p.coins >= cost ? '' : 'poor', `up:${s.key}`) : '<b class="max">MAX</b>'}</div>`;
        }).join('')}
        <p class="sub">Each class: base → +200 HP max (4 stats × 5 levels). Bigger engines unlock as the story reaches that class.</p></div>`;
    } else if (tab === 'drivers') {
      // Browse the paddock: the camera glides to each driver's plot.
      const i = this.browseIndex();
      const x = DRIVERS[i];
      const own = p.drivers.includes(x.id);
      const sel = x.id === d.id;
      const ch = chapterOf(x.id);
      const action = sel ? `<span class="tagline">${icon('check')} Driving</span>`
        : own ? this.btn(`DRIVE AS ${x.name.toUpperCase()}`, 'pick-driver', x.id, 'primary big', 'br:pick')
        : `<span class="tagline">${icon('lock')} ${x.id === 'samy' ? 'Beat him in Bejaia' : ch ? `Beat ${x.name} in Chapter ${ch.index} (${trackById(ch.track).city}) to recruit` : 'Locked'}</span>`;
      const worn = p.skin[x.id] ?? 0;
      const outfits = own ? `<div class="row skins">${SKIN_PRICES.map((pr, n) => {
        const has = ownsSkin(p, x.id, n);
        const poor = !has && (p.coins < (pr.coins ?? 0) || p.gold < (pr.gold ?? 0));
        return this.btn(`${SKIN_NAMES[n]}${worn === n ? ` ${icon('check')}` : has ? '' : ` · ${price(pr)}`}`, 'skin', `${x.id}:${n}`, worn === n ? 'on' : poor ? 'poor' : '', `skin:${n}`);
      }).join('')}</div>` : '';
      content = `<div class="browse">
        ${this.btn(icon('back'), 'browse', '-1', 'circle nav-l', 'br:prev')}${this.btn(icon('next'), 'browse', '1', 'circle nav-r', 'br:next')}
        <div class="dinfo">
          <small>${isHero(x.id) ? 'HERO' : x.id === 'samy' ? 'THE BOSS' : own ? 'CREW' : 'RIVAL'} · ${x.stat}</small>
          <b>${x.name}</b>
          <p class="muted">${x.activity}</p>
          <p>${icon('bolt')} <strong>${x.ultimateName}</strong> — ${x.ultimateDesc}</p>
          ${outfits}
          <div class="row">${action}</div>
        </div>
        <div class="dcount">${String(i + 1).padStart(2, '0')} / ${DRIVERS.length}</div>
      </div>`;
    } else if (tab === 'cars') {
      const owned = CARS.filter((c) => p.cars[c.id]);
      content = `<div class="cards">${owned.map((c) => `<button class="dcard carcard ${c.id === car.id ? 'on' : ''}" data-nav data-act="pick-car" data-v="${c.id}" data-key="car:${c.id}" style="--img:url(${art(`ui/cars/${c.id}.webp`)})">
          <b>${c.name}</b><small>${carHP(p.cars[c.id])} HP · ${p.cars[c.id].cls} class</small>${c.boss ? `<small>${icon('relic')} Samy's car</small>` : ''}</button>`).join('')}</div>
        <p class="sub">Any driver races any car. More cars in the ${this.btn(`${icon('shop')} SHOP`, 'go', 'shop', 'small')}</p>`;
    } else {
      const slots: CosmeticSlot[] = ['finish', 'livery', 'rims', 'underglow', 'exhaust'];
      content = slots.map((slot) => `<div class="cos" data-slot="${slot}"><h4>${slot.toUpperCase()}</h4><div class="row">${COSMETICS.filter((c) => c.slot === slot && (!c.exclusive || p.cosmetics.includes(c.id))).map((c) => {
        const own = p.cosmetics.includes(c.id);
        const eq = st.cosmetics[slot] === c.id;
        const price = c.gold ? gems(c.gold) : c.coins ? coins(c.coins) : 'Free';
        return this.btn(`${c.name}${eq ? ` ${icon('check')}` : own ? '' : ` · ${price}`}`, own ? 'equip' : 'buy-cos', c.id, eq ? 'on' : '', `cos:${c.id}`);
      }).join('')}</div></div>`).join('');
    }
    return `<h2>GARAGE</h2>${tabs}<div class="garage">${content}</div>`;
  }

  private shop(): string {
    const p = this.api.profile;
    const tab = String(this.state.shopTab);
    const tabs = `<div class="tabs">${this.btn(`${icon('car')} CARS`, 'set', 'shopTab=cars', tab === 'cars' ? 'on' : '', 'st:a')}${this.btn(`${icon('paint')} COSMETICS`, 'set', 'shopTab=cos', tab === 'cos' ? 'on' : '', 'st:c')}</div>`;
    if (tab === 'cos') {
      return `<h2>SHOP</h2>${tabs}<div class="cards">${COSMETICS.filter((c) => !c.exclusive).map((c) => {
        const own = p.cosmetics.includes(c.id);
        return `<button class="dcard ${own ? 'owned' : ''}" data-nav data-act="${own ? '' : 'buy-cos'}" data-v="${c.id}" data-key="sc:${c.id}"><b>${c.name}</b><small>${c.slot}</small><small>${own ? 'Owned' : price(c)}</small></button>`;
      }).join('')}</div>`;
    }
    const card = (c: CarDef) => {
      const own = !!p.cars[c.id];
      const can = carPurchasable(p, c);
      const afford = p.coins >= c.price.coins && p.gold >= (c.price.gold ?? 0);
      const status = own ? '<small>Owned</small>'
        : c.boss ? `<small>${icon('lock')} Samy's car — win it in Bejaia</small>`
        : can ? this.btn(price(c.price), 'buy-car', c.id, afford ? 'primary' : 'poor', `bc:${c.id}`)
        : `<small>${icon('lock')} Reach the ${c.cls} HP chapters</small>`;
      return `<div class="dcard carcard ${own ? 'owned' : can || c.boss ? '' : 'locked'}" style="--img:url(${art(`ui/cars/${c.id}.webp`)})"><b>${c.name}</b><small>${c.cls} HP class</small>${status}</div>`;
    };
    return `<h2>SHOP</h2>${tabs}${CLASSES.map((cls) => `<h4>${cls} HP</h4><div class="cards">${CARS.filter((c) => c.cls === cls).map(card).join('')}</div>`).join('')}`;
  }

  private archive(): string {
    const p = this.api.profile;
    const s = p.stats;
    const t = p.trophies;
    const best = Object.entries(s.bestLaps).sort((a, b) => a[1] - b[1]).slice(0, 6);
    return `<h2>TROPHY ARCHIVE</h2>
      <div class="archive">
        <div class="shelf"><h4>Story Chapters (${t.badges.length}/${CHAPTERS.length})</h4><div class="badges">${CHAPTERS.map((x) => `<span class="${t.badges.includes(x.index) ? 'on' : ''}" title="${x.title}">${x.index}</span>`).join('')}</div>
          <h4>Continental Cups</h4><div class="badges">${(Object.keys(CONTINENTS) as Continent[]).map((c) => `<span class="cupb ${t.cups.includes(c) ? 'on' : ''}" title="${CONTINENTS[c].name}">${CONTINENTS[c].name.slice(0, 2).toUpperCase()}</span>`).join('')}</div>
          <h4>Crowns</h4><div class="badges"><span class="cupb ${t.intercontinental ? 'on' : ''}" title="Intercontinental Crown">${icon('globe')}</span><span class="cupb ${t.worldCup ? 'on' : ''}" title="World Cup">${icon('trophy')}</span><span class="cupb ${t.chronoRelic ? 'on' : ''}" title="Samy's Chrono Relic">${icon('relic')}</span></div>
          <h4>Apex League Cups</h4><div class="badges">${CLASSES.map((c) => `<span class="cupb ${t.leagues.includes(c) ? 'on' : ''}">${c}</span>`).join('')}</div></div>
        <div class="stats"><h4>Career</h4>
          <div>Races <b>${s.races}</b></div><div>Wins <b>${s.wins}</b></div><div>Podiums <b>${s.podiums}</b></div>
          <div>Hits landed <b>${s.hits}</b></div><div>Ultimates <b>${s.ultimates}</b></div><div>Busted <b>${s.busts}</b></div>
          <div>Coins earned <b>${money(s.coinsEarned)}</b></div>
          <h4>Best laps</h4>${best.length ? best.map(([id, tm]) => `<div><span>${flag(trackById(id).flag)} ${trackById(id).name}</span> <b>${fmtTime(tm)}</b></div>`).join('') : '<small>—</small>'}
        </div>
      </div>`;
  }

  private settings(): string {
    const p = this.api.profile;
    return `<h2>SETTINGS</h2>
      <h4>Graphics</h4><div class="row">${(['auto', 'low', 'medium', 'high'] as const).map((q) => this.btn(q.toUpperCase(), 'quality', q, p.settings.quality === q ? 'on' : '')).join('')}</div>
      <h4>Sound</h4><div class="row">${this.btn(p.settings.muted ? `${icon('mute')} SOUND: OFF` : `${icon('sound')} SOUND: ON`, 'mute')}</div>
      <h4>Touch steering</h4><div class="row">${this.btn(`${icon('drag')} DRAG`, 'steer', 'drag', (p.settings.steer ?? 'drag') === 'drag' ? 'on' : '')}${this.btn(`${icon('tilt')} TILT`, 'steer', 'tilt', p.settings.steer === 'tilt' ? 'on' : '')}</div>
      ${this.state.steerNote ? `<p class="sub">${this.state.steerNote}</p>` : '<p class="sub">Tilt: hold the device the way you like at the start line — that angle is straight ahead.</p>'}
      ${this.api.canInstall() ? `<h4>App</h4><div class="row">${this.btn(`${icon('install')} INSTALL APP`, 'install')}</div>` : ''}
      <h4>Progress</h4><div class="row">${this.btn(`${icon('reset')} RESET ALL PROGRESS`, 'reset', '', 'danger')}</div>
      <p class="sub">Install from Chrome (menu → Install app) or Safari (Share → Add to Home Screen). Saves are stored on this device.</p>`;
  }

  private onlineScreen(): string {
    const p = this.api.profile;
    const o = this.api.online;
    const status = this.api.onlineStatus ? `<div class="banner ${/…$/.test(this.api.onlineStatus) ? '' : 'danger'}">${esc(this.api.onlineStatus)}</div>` : '';
    const me = `${driverById(p.selected.driver).name} · ${carById(p.selected.car).name}`;
    if (!o) {
      const code = String(this.state.joinCode ?? '');
      const pad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0'].map((k) => this.btn(k === 'del' ? icon('back') : k, 'on-key', k, 'key', `key:${k}`)).join('');
      const busy = this.api.onlineBusy;
      return `<h2>ONLINE RACING</h2>${status}
        <p class="sub">Free peer-to-peer rooms — no account, no server fees. One player hosts, friends join with the 5-digit code.</p>
        <div class="online">
          <div class="panel"><h3>Your racer</h3>
            <label class="namebox">Name <input id="net-name" maxlength="14" value="${esc(p.settings.name || driverById(p.selected.driver).name)}" data-nav data-key="net-name"></label>
            <p class="sub">${me}</p>
            ${this.btn(busy ? 'CONNECTING…' : `${icon('host')} HOST A ROOM`, 'on-host', '', 'primary big', 'on-host:', busy ? 'disabled' : '')}</div>
          <div class="panel"><h3>Join a room</h3>
            <div class="code">${Array.from({ length: 5 }, (_, i) => `<span>${code[i] ?? ''}</span>`).join('')}</div>
            <div class="keypad">${pad}</div>
            ${this.btn(busy ? 'CONNECTING…' : `${icon('join')} JOIN`, 'on-join', '', code.length === 5 ? 'primary' : '', 'on-join:', busy || code.length < 5 ? 'disabled' : '')}</div>
        </div>`;
    }
    const s = o.settings;
    const t = trackById(s.trackId);
    const host = o.role === 'host';
    const players = o.players.map((pl) => `<li class="${pl.id === o.me ? 'me' : ''}"><span style="background:${hex(driverById(pl.driverId).colors.paint)}"></span><b>${esc(pl.name)}</b><small>${driverById(pl.driverId).name} · ${carById(pl.carId).name}${pl.id === 'host' ? ' · HOST' : ''}</small></li>`).join('');
    const opts = host ? `
        <div class="row">${this.btn(icon('back'), 'on-track', 'prev', 'small', 'on-track:prev')}<b class="trkname">${flag(t.flag)} ${t.name}</b>${this.btn(icon('next'), 'on-track', 'next', 'small', 'on-track:next')}</div>
        <div class="row">${(['standard', 'elimination'] as const).map((f) => this.btn(FORMAT_LABEL[f], 'on-set', `format=${f}`, s.format === f ? 'on' : '')).join('')}</div>
        <div class="row">${this.btn(`${icon('forward')} Forward`, 'on-set', 'reverse=0', !s.reverse ? 'on' : '')}${this.btn(`${icon('reverse')} Reverse`, 'on-set', 'reverse=1', s.reverse ? 'on' : '')}</div>
        <div class="row">${CLASSES.map((c) => this.btn(`${c} HP`, 'on-set', `cls=${c}`, s.cls === c ? 'on' : '')).join('')}</div>
        ${this.btn(`START RACE (${o.players.length} player${o.players.length > 1 ? 's' : ''} + AI)`, 'on-start', '', 'primary big')}`
      : `<p class="trkname">${flag(t.flag)} ${t.name}${s.reverse ? ' (Reverse)' : ''} · ${FORMAT_LABEL[s.format]} · ${s.cls} HP</p><p class="sub waiting">Waiting for the host to start…</p>`;
    return `<h2>ROOM <span class="roomcode">${o.code}</span></h2>${status}
      <p class="sub">${host ? 'Share this code with friends. Everyone races the same track; empty grid slots are filled by AI.' : 'Connected.'} Cars race at the room's HP class with their own upgrades for that class.</p>
      <div class="online">
        <div class="panel"><h3>Players ${o.players.length}/${MAX_PLAYERS}</h3><ol class="players">${players}</ol></div>
        <div class="panel"><h3>Race</h3>${opts}${this.btn(host ? 'CLOSE ROOM' : 'LEAVE ROOM', 'on-leave', '', 'small danger')}</div>
      </div>`;
  }

  private howto(): string {
    return `<h2>HOW TO PLAY</h2><div class="howto">
      <p>Race 2 laps. <b>Drift</b> through corners to charge a mini-turbo (blue → orange → purple). Fill your <b>Nitro</b> bars and burn one for a boost.</p>
      <p>Pop the <b>pod bubbles</b> for Power-Up Pods (${PODS.length} kinds). Your <b>Signature Ultimate</b> lasts 5 s and can be used <b>once per lap</b> — it re-arms when you cross the line.</p>
      <p><b>Story:</b> beat a rival in their chapter final and they join your crew — then you can race as them. Any driver races any car you own.</p>
      <table><tr><th></th><th>Keyboard</th><th>Gamepad</th><th>Touch</th></tr>
      <tr><td>Steer</td><td>← → / A D</td><td>Left stick / D-pad</td><td>Drag left side</td></tr>
      <tr><td>Gas / Brake</td><td>↑ ↓ / W S</td><td>RT / LT (A / B)</td><td>Auto / ${icon('brake')}</td></tr>
      <tr><td>Drift</td><td>Space</td><td>RB</td><td>DRIFT</td></tr>
      <tr><td>Nitro</td><td>Shift</td><td>LB</td><td>${icon('nitro')}</td></tr>
      <tr><td>Power-up</td><td>E</td><td>X</td><td>${icon('gift')}</td></tr>
      <tr><td>Ultimate</td><td>Q</td><td>Y</td><td>${icon('bolt')}</td></tr>
      <tr><td>Pause</td><td>Esc</td><td>Start</td><td>${icon('pause')}</td></tr></table></div>`;
  }
}
