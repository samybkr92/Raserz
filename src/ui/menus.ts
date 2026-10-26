// All menu screens: main menu, campaign, quick race, cups, leagues, garage, shop, archive, settings.
import { DRIVERS, CARS, CONTINENTS, driverById, carById, type Continent } from '../data/roster';
import { TRACKS, trackById } from '../data/tracks';
import { SECTIONS, sectionRaces, SAMY_EARLY_SECTION, SAMY_FINALE_HP } from '../data/campaign';
import { PODS } from '../data/powerups';
import { CLASSES, STATS, UPGRADE_LEVELS, upgradeCost, CLASS_SWAP_COST, COSMETICS, type PowerClass, type CosmeticSlot } from '../data/economy';
import {
  type Profile, unlockedSection, sectionCleared, samyEarlyAvailable, driverPurchasable, buyDriver, buyCosmetic, equipCosmetic,
  carLevels, carHP, buyUpgrade, swapClass, maxClassUnlocked, ownedClasses, harmony,
} from '../core/profile';
import { type Tournament, playerRace, standings, isFinished } from '../core/tournament';
import type { Format } from '../game/race';
import { MAX_PLAYERS, type LobbyPlayer, type RoomSettings } from '../net/online';
import type { NavAction } from '../input';
import { Focus } from './focus';
import { fmtTime } from './hud';

export interface GameApi {
  profile: Profile;
  save(): void;
  sfx(name: string): void;
  quickRace(o: { track: string; format: Format; reverse: boolean; cls: PowerClass }): void;
  campaignRace(section: number, index: number): void;
  samyEarly(): void;
  newTournament(kind: 'continental' | 'intercontinental' | 'worldcup' | 'league', args: Record<string, string | number>): void;
  tournamentRace(): void;
  dropTournament(): void;
  showroom(mode: 'title' | 'garage' | 'archive' | 'track', arg?: string): void;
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

type ScreenId = 'title' | 'main' | 'campaign' | 'section' | 'quick' | 'cups' | 'tournament' | 'leagues' | 'garage' | 'shop' | 'archive' | 'settings' | 'howto' | 'online';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const money = (n: number) => n.toLocaleString('en-US');
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const FORMAT_LABEL: Record<string, string> = { standard: '🏁 Standard', elimination: '💀 Elimination', chrono: '⏱ Chronometer', boss: '👑 Boss 1v1' };

export class Menus {
  private root = document.getElementById('ui')!;
  readonly focus = new Focus(this.root);
  private screen: ScreenId = 'title';
  private stack: ScreenId[] = [];
  private state: Record<string, string | number> = { section: 1, garageTab: 'tune', shopTab: 'drivers', quickTrack: 'algiers', quickFormat: 'standard', quickReverse: 0, quickClass: 250, leagueClass: 250, leagueLen: 4, cupContinent: 'africa', hubMode: 'campaign' };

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
      case 'qg': ok(); this.state.garageTab = v === 'drivers' ? 'drivers' : 'style'; this.state.styleSlot = v === 'drivers' ? '' : v; this.open('garage'); break;
      case 'back': this.back(); break;
      case 'start': ok(); this.open('main'); break;
      case 'section': ok(); this.state.section = Number(v); this.open('section'); break;
      case 'race': ok(); this.api.campaignRace(Number(this.state.section), Number(v)); break;
      case 'samy': ok(); this.api.samyEarly(); break;
      case 'set': { const [k, val] = v.split('='); this.state[k] = isNaN(Number(val)) ? val : Number(val); ok(); this.render(true); if (k === 'quickTrack') this.api.showroom('track', val); break; }
      case 'quick-go': ok(); this.api.quickRace({ track: String(this.state.quickTrack), format: this.state.quickFormat as Format, reverse: !!this.state.quickReverse, cls: Number(this.state.quickClass) as PowerClass }); break;
      case 'cup': ok(); this.api.newTournament('continental', { continent: v }); break;
      case 'inter': ok(); this.api.newTournament('intercontinental', {}); break;
      case 'worldcup': ok(); this.api.newTournament('worldcup', {}); break;
      case 'league': ok(); this.api.newTournament('league', { cls: Number(this.state.leagueClass), len: Number(this.state.leagueLen) }); break;
      case 't-race': ok(); this.api.tournamentRace(); break;
      case 't-drop': this.api.dropTournament(); this.api.sfx('select'); this.open('main', false); this.stack = ['title']; break;
      case 'pick-driver': {
        p.selected.driver = v;
        const sig = driverById(v).carId;
        if (p.cars[sig]) p.selected.car = sig;
        ok(); this.api.save(); this.render(true); this.api.showroom('garage');
        break;
      }
      case 'pick-car': p.selected.car = v; ok(); this.api.save(); this.render(true); this.api.showroom('garage'); break;
      case 'upgrade': buy(buyUpgrade(p, p.selected.car, v as never)); break;
      case 'class': buy(swapClass(p, p.selected.car, Number(v) as PowerClass)); break;
      case 'equip': { const done = equipCosmetic(p, p.selected.car, v); this.api.sfx(done ? 'select' : 'deny'); this.api.save(); this.render(true); this.api.showroom('garage'); break; }
      case 'buy-cos': { const done = buyCosmetic(p, v); if (done) equipCosmetic(p, p.selected.car, v); buy(done); this.api.showroom('garage'); break; }
      case 'buy-driver': { const [id, cur] = v.split(':'); buy(buyDriver(p, id, cur as 'coins' | 'gold')); break; }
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
        const i = TRACKS.findIndex((t) => t.id === o.settings.trackId);
        const next = TRACKS[(i + (v === 'prev' ? -1 : 1) + TRACKS.length) % TRACKS.length];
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
        ${this.stack.length ? '<button class="back" data-nav data-act="back">◀ BACK</button>' : '<span></span>'}
        <div class="wallet"><span class="coin">🪙 ${money(p.coins)}</span><span class="gold">💎 ${money(p.gold)}</span></div></header>`;
    this.root.innerHTML = `<section class="screen s-${this.screen}">${bar}${body}</section>`;
    const slot = this.screen === 'garage' && this.state.styleSlot ? this.root.querySelector<HTMLElement>(`.cos[data-slot="${this.state.styleSlot}"] [data-nav]`) : null;
    this.state.styleSlot = '';
    const want = slot ?? (focusKey ? this.root.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusKey)}"]`) : null);
    if (want) this.focus.set(want); else this.focus.reset();
    const mode = this.screen === 'garage' ? 'garage' : this.screen === 'archive' ? 'archive' : this.screen === 'quick' ? 'track' : 'title';
    if (!keepFocus) this.api.showroom(mode, mode === 'track' ? String(this.state.quickTrack) : undefined);
  }

  private screenHtml(): string {
    switch (this.screen) {
      case 'title': return this.title();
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
    return `<div class="logo"><div class="l1">WORLD</div><div class="l2">BUGGY RACING</div><div class="l3">22 drivers · 22 countries · 313 races</div></div>
      <div class="col">${this.btn('PRESS START', 'start', '', 'primary big')}</div>
      <p class="hint">Keyboard · Gamepad · Touch</p>`;
  }

  /** Landing hub (Master Spec §1): top bar, mode carousel, quick garage bar, PLAY. */
  private main(): string {
    const p = this.api.profile;
    const d = driverById(p.selected.driver);
    const car = p.cars[p.selected.car];
    const t = p.tournament as Tournament | null;
    const live = t && !isFinished(t) ? t : null;
    const sec = unlockedSection(p);
    const s = SECTIONS[sec - 1];
    const next = Math.min(sectionCleared(p, sec) + 1, s.races);
    const cont = CONTINENTS[d.continent];
    const modes: [string, string, string, string][] = [
      ['campaign', '🗺️', 'CLASSIC CAMPAIGN', `Section ${sec}: ${s.name} · race ${next}/${s.races}`],
      ['continental', '🏆', 'CONTINENTAL CUPS', live?.kind === 'continental' ? `▶ Continue: ${live.title}` : `${cont.icon} ${cont.name} Cup with ${d.name}`],
      ['intercontinental', '🌐', 'INTERCONTINENTAL CUP', live?.kind === 'intercontinental' ? `▶ Continue: ${live.title}` : p.trophies.cups.length ? 'Cup of Champions' : '🔒 Win a continental cup first'],
      ['worldcup', '🌍', 'WORLD CUP', live?.kind === 'worldcup' ? `▶ Continue: ${live.title}` : '16 drivers · knockout to the final'],
      ['leagues', '📊', 'APEX HP LEAGUES', live?.kind === 'league' ? `▶ Continue: ${live.title}` : '250 · 500 · 750 · 1000 HP'],
      ['quick', '🏁', 'QUICK RACE', 'Any track · any mode'],
      ['online', '📡', 'ONLINE', `Free rooms · up to ${MAX_PLAYERS} players`],
    ];
    const sel = String(this.state.hubMode);
    const cur = modes.find((m) => m[0] === sel) ?? modes[0];
    const quick: [string, string, string][] = [['finish', '🎨', 'PAINT'], ['rims', '🛞', 'RIMS'], ['livery', '🏁', 'LIVERY'], ['underglow', '💡', 'UNDERGLOW'], ['drivers', '👥', 'DRIVERS']];
    return `<div class="lightleak"></div>
      <header class="hub-top">
        <button class="pilot" data-nav data-act="qg" data-v="drivers" data-key="hub:pilot"><span class="avatar" style="--c:${hex(d.colors.paint)}">${d.flag}</span>
          <span class="tag"><b>${esc(p.settings.name || d.name)}</b><small>${d.name} · ${carById(p.selected.car).name} · ${carHP(car)} HP</small></span></button>
        <div class="hub-right">
          <span class="coin">🪙 ${money(p.coins)}</span><span class="gold">💎 ${money(p.gold)}</span>
          <button class="iconbtn" data-nav data-act="go" data-v="archive" data-key="hub:archive" title="Trophy Archive">🏆<i>${this.trophyCount()}</i></button>
          <button class="iconbtn" data-nav data-act="go" data-v="shop" data-key="hub:shop" title="Shop">🛒</button>
          <button class="iconbtn" data-nav data-act="go" data-v="howto" data-key="hub:howto" title="How to play">❔</button>
          <button class="iconbtn" data-nav data-act="go" data-v="settings" data-key="hub:settings" title="Settings">⚙️</button>
        </div>
      </header>
      <nav class="modes">${modes.map(([id, icon, name, sub]) => `<button class="mode ${id === sel ? 'on' : ''}" data-nav data-act="hub-mode" data-v="${id}" data-key="mode:${id}">
        <span class="mi">${icon}</span><b>${name}</b><small>${sub}</small></button>`).join('')}</nav>
      <div class="quickbar">${quick.map(([id, icon, name]) => `<button class="qg" data-nav data-act="qg" data-v="${id}" data-key="qg:${id}"><span>${icon}</span><small>${name}</small></button>`).join('')}</div>
      <button class="play primary" data-nav data-act="play" data-key="hub:play">PLAY<small>${cur[1]} ${cur[2]}</small></button>`;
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
        const s = SECTIONS[sec - 1];
        const next = Math.min(sectionCleared(p, sec) + 1, s.races);
        const car = p.cars[p.selected.car];
        const finaleLock = sec === 20 && next === s.races && (car.cls !== 1000 || carHP(car) < SAMY_FINALE_HP);
        this.state.section = sec;
        if (!car.levels[s.cls] || finaleLock) { this.open('section'); return; }
        this.api.campaignRace(sec, next);
        return;
      }
      case 'continental': {
        const d = driverById(p.selected.driver);
        this.api.newTournament('continental', { continent: d.continent });
        return;
      }
      case 'intercontinental':
        if (p.trophies.cups.length) this.api.newTournament('intercontinental', {}); else this.open('cups');
        return;
      case 'worldcup': this.api.newTournament('worldcup', {}); return;
      case 'leagues': this.open('leagues'); return;
      case 'quick': this.open('quick'); return;
      case 'online': this.open('online'); return;
    }
  }

  private trophyCount(): number {
    const t = this.api.profile.trophies;
    return t.badges.length + t.cups.length + Number(t.intercontinental) + Number(t.worldCup) + t.leagues.length + Number(t.chronoRelic);
  }

  private campaign(): string {
    const p = this.api.profile;
    const open = unlockedSection(p);
    const groups = CLASSES.map((cls) => {
      const secs = SECTIONS.filter((s) => s.cls === cls);
      return `<div class="group g${cls}"><h3>${cls} HP CLASS</h3><div class="secs">${secs.map((s) => {
        const locked = s.index > open;
        const done = p.campaign.bosses.includes(s.index);
        const boss = driverById(s.boss);
        const prog = sectionCleared(p, s.index);
        return `<button class="sec ${locked ? 'locked' : ''} ${done ? 'done' : ''}" data-nav data-act="${locked ? '' : 'section'}" data-v="${s.index}" data-key="sec:${s.index}">
          <span class="num">${s.index}</span><b>${s.name}</b><small>${trackById(s.track).flag} Boss: ${boss.name}</small>
          <div class="bar"><i style="width:${(prog / s.races) * 100}%"></i></div><small>${locked ? '🔒' : done ? '✅ Boss beaten' : `${prog}/${s.races} races`}</small></button>`;
      }).join('')}</div></div>`;
    }).join('');
    const samy = samyEarlyAvailable(p)
      ? `<div class="banner danger">${this.btn('⏱ CHALLENGE SAMY EARLY — Algiers Capital Clash (1v1, high risk!)', 'samy', '', 'primary')}</div>`
      : open >= SAMY_EARLY_SECTION && p.campaign.samyBeaten ? '<div class="banner">✅ Samy defeated — Chrono Phantom unlocked</div>' : '';
    return `<h2>CLASSIC CAMPAIGN</h2>${samy}<div class="campaign">${groups}</div>`;
  }

  private section(): string {
    const p = this.api.profile;
    const s = SECTIONS[Number(this.state.section) - 1];
    const races = sectionRaces(s);
    const cleared = sectionCleared(p, s.index);
    const car = p.cars[p.selected.car];
    const hasClass = !!car.levels[s.cls];
    const boss = driverById(s.boss);
    return `<h2>SECTION ${s.index}: ${s.name.toUpperCase()}</h2>
      <p class="sub">${s.cls} HP class · Boss: ${boss.name} ${boss.flag} · Reward: ${s.reward}</p>
      ${hasClass ? '' : `<div class="banner danger">Your ${carById(p.selected.car).name} needs the ${s.cls} HP engine — ${this.btn('OPEN GARAGE', 'go', 'garage', 'small')}</div>`}
      ${s.index === 20 && carHP(car) < SAMY_FINALE_HP ? `<div class="banner danger">The Algiers Finale boss race needs a fully upgraded 1000 HP car (${SAMY_FINALE_HP} HP). Yours: ${carHP(car)} HP — ${this.btn('UPGRADE', 'go', 'garage', 'small')}</div>` : ''}
      <div class="races">${races.map((r) => {
        const finaleLock = s.index === 20 && r.format === 'boss' && (car.cls !== 1000 || carHP(car) < SAMY_FINALE_HP);
        const locked = r.index > cleared + 1 || !hasClass || finaleLock;
        const done = r.index <= cleared;
        const t = trackById(r.track);
        return `<button class="race ${locked ? 'locked' : ''} ${done ? 'done' : ''} ${r.format}" data-nav data-act="${locked ? '' : 'race'}" data-v="${r.index}" data-key="race:${r.index}">
          <span class="num">${r.index}</span><b>${FORMAT_LABEL[r.format]}</b><small>${t.flag} ${t.name}${r.reverse ? ' (Reverse)' : ''}</small>
          <small>${done ? '✅' : locked ? '🔒' : r.format === 'boss' ? 'Win 1st' : r.format === 'chrono' ? 'Beat the clock' : 'Top 3 to clear'}</small></button>`;
      }).join('')}</div>`;
  }

  private quick(): string {
    const p = this.api.profile;
    const car = p.cars[p.selected.car];
    const classes = ownedClasses(car);
    if (!classes.includes(Number(this.state.quickClass) as PowerClass)) this.state.quickClass = classes[classes.length - 1];
    const tr = trackById(String(this.state.quickTrack));
    return `<h2>QUICK RACE</h2>
      <div class="quick">
        <div class="tracks">${TRACKS.map((t) => `<button class="trk ${t.id === tr.id ? 'on' : ''}" data-nav data-act="set" data-v="quickTrack=${t.id}" data-key="trk:${t.id}" style="--a:${hex(t.palette.skyTop)};--b:${hex(t.palette.ground)}"><span>${t.flag}</span><b>${t.name}</b></button>`).join('')}</div>
        <div class="opts">
          <h3>${tr.flag} ${tr.name}</h3><p class="sub">${tr.city} · ${tr.sectors.map((s) => s.name).join(' → ')}</p>
          <div class="row">${(['standard', 'elimination', 'chrono'] as const).map((f) => this.btn(FORMAT_LABEL[f], 'set', `quickFormat=${f}`, this.state.quickFormat === f ? 'on' : '')).join('')}</div>
          <div class="row">${this.btn('Forward', 'set', 'quickReverse=0', !this.state.quickReverse ? 'on' : '')}${this.btn('Reverse', 'set', 'quickReverse=1', this.state.quickReverse ? 'on' : '')}</div>
          <div class="row">${classes.map((c) => this.btn(`${c} HP`, 'set', `quickClass=${c}`, Number(this.state.quickClass) === c ? 'on' : '')).join('')}</div>
          ${this.harmonyNote(tr.id)}
          ${this.btn('RACE!', 'quick-go', '', 'primary big')}
        </div>
      </div>`;
  }

  private harmonyNote(trackId: string): string {
    const p = this.api.profile;
    const h = harmony(p.selected.driver, p.selected.car, trackId);
    return h.level ? `<p class="harmony h${h.level}">✨ Harmony Lv${h.level}: +${Math.round(h.recovery * 100)}% crash recovery, +${Math.round(h.nitroGain * 100)}% nitro gain${h.level === 2 ? ', halo aura + golden rims' : ''}</p>` : '';
  }

  private cups(): string {
    const p = this.api.profile;
    const conts = (Object.keys(CONTINENTS) as Continent[]).map((c) => {
      const mine = p.drivers.filter((id) => driverById(id).continent === c);
      const won = p.trophies.cups.includes(c);
      const sel = driverById(p.selected.driver).continent === c;
      return `<div class="cup ${won ? 'won' : ''}"><h3>${CONTINENTS[c].icon} ${CONTINENTS[c].name} Cup ${won ? '🏆' : ''}</h3>
        <small>${DRIVERS.filter((d) => d.continent === c).map((d) => d.flag + ' ' + d.name).join(' · ')}</small>
        ${sel ? this.btn(`ENTER WITH ${driverById(p.selected.driver).name.toUpperCase()}`, 'cup', c, 'primary')
          : mine.length ? `<small>Select ${mine.map((id) => driverById(id).name).join(' / ')} in the Garage to enter</small>${this.btn('GARAGE', 'go', 'garage', 'small')}`
          : '<small>🔒 You need a driver from this continent</small>'}</div>`;
    }).join('');
    const inter = p.trophies.cups.length > 0;
    return `<h2>CHAMPIONSHIP CUPS</h2>
      <div class="cups">${conts}</div>
      <div class="cups wide">
        <div class="cup ${p.trophies.intercontinental ? 'won' : ''}"><h3>🌐 Intercontinental Cup of Champions</h3><small>4 continental champions → semi (top 2) → 1v1 final for the Intercontinental Crown</small>
          ${inter ? this.btn('ENTER', 'inter', '', 'primary') : '<small>🔒 Win any Continental Cup first</small>'}</div>
        <div class="cup ${p.trophies.worldCup ? 'won' : ''}"><h3>🏆 World Cup</h3><small>16 drivers · Round of 16 (4 heats) → Quarter-finals → Semi-final → 1v1 Grand Final</small>
          ${this.btn('ENTER', 'worldcup', '', 'primary')}</div>
      </div>`;
  }

  private tournament(): string {
    const t = this.api.profile.tournament as Tournament | null;
    if (!t) return '<h2>No tournament in progress</h2>';
    const next = playerRace(t);
    const rounds = t.kind === 'league' ? '' : t.rounds.map((r, i) => `<div class="round ${i === t.current ? 'now' : ''}"><h4>${r.name}</h4>${r.races.map((race) => `
        <div class="heat"><small>${race.label} · ${trackById(race.track).flag} ${trackById(race.track).name}</small>
        <ol>${(race.result ?? race.entrants).map((id, k) => `<li class="${id === t.player ? 'me' : ''} ${race.result && k < race.advance ? 'adv' : ''}">${driverById(id).flag} ${driverById(id).name}</li>`).join('')}</ol></div>`).join('') || '<small>—</small>'}</div>`).join('');
    const table = t.kind === 'league' ? `<table class="standings"><tr><th>#</th><th>Driver</th><th>Pts</th></tr>${standings(t).map(([id, pts], i) => `<tr class="${id === t.player ? 'me' : ''}"><td>${i + 1}</td><td>${driverById(id).flag} ${driverById(id).name}</td><td>${pts}</td></tr>`).join('')}</table>
        <p class="sub">Race ${Math.min(t.current + 1, t.rounds.length)} of ${t.rounds.length} · Points 10-8-6-5-4-3-2-1</p>` : '';
    const status = isFinished(t)
      ? `<div class="banner ${t.champion === t.player ? '' : 'danger'}">${t.champion === t.player ? '🏆 CHAMPION!' : `Champion: ${driverById(t.champion!).name}`}${t.playerOutRound ? ` — you went out in ${t.playerOutRound}` : ''}</div>${this.btn('FINISH', 't-drop', '', 'primary')}`
      : next ? `${this.btn(`RACE: ${next.label} · ${trackById(next.track).name}`, 't-race', '', 'primary big')}` : '';
    return `<h2>${t.title}</h2>${status}${table}<div class="bracket">${rounds}</div>${!isFinished(t) ? this.btn('ABANDON', 't-drop', '', 'small') : ''}`;
  }

  private leagues(): string {
    const p = this.api.profile;
    const car = p.cars[p.selected.car];
    return `<h2>APEX HORSEPOWER LEAGUES</h2><p class="sub">8 drivers · points per race 10-8-6-5-4-3-2-1 · highest total wins the HP League Cup</p>
      <div class="row">${CLASSES.map((c) => this.btn(`${c} HP ${p.trophies.leagues.includes(c) ? '🏆' : ''}`, 'set', `leagueClass=${c}`, Number(this.state.leagueClass) === c ? 'on' : '', `lc:${c}`, car.levels[c] ? '' : 'disabled')).join('')}</div>
      <div class="row">${[4, 6, 8, 10].map((n) => this.btn(`${n} tracks`, 'set', `leagueLen=${n}`, Number(this.state.leagueLen) === n ? 'on' : '', `ll:${n}`)).join('')}</div>
      ${car.levels[Number(this.state.leagueClass)] ? this.btn('START LEAGUE', 'league', '', 'primary big') : `<p class="sub">Your car needs the ${this.state.leagueClass} HP engine (Garage).</p>`}`;
  }

  private garage(): string {
    const p = this.api.profile;
    const tab = String(this.state.garageTab);
    const d = driverById(p.selected.driver);
    const car = carById(p.selected.car);
    const st = p.cars[car.id];
    const lv = carLevels(st);
    const maxCls = maxClassUnlocked(p);
    const tabs = `<div class="tabs">${[['tune', 'TUNING'], ['drivers', 'DRIVERS'], ['cars', 'CARS'], ['style', 'COSMETICS']].map(([k, n]) => this.btn(n, 'set', `garageTab=${k}`, tab === k ? 'on' : '', `gt:${k}`)).join('')}<small>LB/RB or [ ] to switch</small></div>`;
    let content = '';
    if (tab === 'tune') {
      content = `<div class="tune"><h3>${car.name} — <b>${carHP(st)} HP</b></h3>
        <div class="row">${CLASSES.map((c) => {
          const owned = !!st.levels[c];
          const locked = c > maxCls;
          return this.btn(`${c} HP${owned ? '' : locked ? ' 🔒' : ` · 🪙${money(CLASS_SWAP_COST[c])}`}`, 'class', String(c), st.cls === c ? 'on' : '', `cls:${c}`, locked ? 'disabled' : '');
        }).join('')}</div>
        ${STATS.map((s) => {
          const l = lv[s.key];
          const cost = l < UPGRADE_LEVELS ? upgradeCost(st.cls, l + 1) : 0;
          return `<div class="stat"><span>${s.name}</span><div class="pips">${Array.from({ length: UPGRADE_LEVELS }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div>
            ${l < UPGRADE_LEVELS ? this.btn(`+10 HP · 🪙${money(cost)}`, 'upgrade', s.key, p.coins >= cost ? '' : 'poor', `up:${s.key}`) : '<b class="max">MAX</b>'}</div>`;
        }).join('')}
        <p class="sub">Each class: base → +200 HP max (4 stats × 5 levels). Unlock bigger engines by reaching that class group in the campaign.</p></div>`;
    } else if (tab === 'drivers') {
      content = `<div class="cards">${DRIVERS.map((x) => {
        const own = p.drivers.includes(x.id);
        return `<button class="dcard ${own ? '' : 'locked'} ${x.id === d.id ? 'on' : ''}" data-nav data-act="${own ? 'pick-driver' : ''}" data-v="${x.id}" data-key="dr:${x.id}" style="--c:${hex(x.colors.paint)}">
          <span class="flag">${x.flag}</span><b>${x.name}</b><small>${x.tier} · ${x.stat}</small><small>${x.ultimateName}</small>${own ? '' : '<small>🔒</small>'}</button>`;
      }).join('')}</div>
      <div class="detail"><b>${d.flag} ${d.name}</b> — ${d.country}, ${CONTINENTS[d.continent].name} · Stat ${d.stat}<br>⚡ <b>${d.ultimateName}</b>: ${d.ultimateDesc} <small>(5 s, once per lap)</small><br>
      Signature car: <b>${carById(d.carId).name}</b> · Home track: <b>${trackById(d.homeTrack).name}</b></div>`;
    } else if (tab === 'cars') {
      const owned = CARS.filter((c) => p.cars[c.id]);
      content = `<div class="cards">${owned.map((c) => `<button class="dcard ${c.id === car.id ? 'on' : ''}" data-nav data-act="pick-car" data-v="${c.id}" data-key="car:${c.id}">
          <b>${c.name}</b><small>${carHP(p.cars[c.id])} HP · ${p.cars[c.id].cls} class</small>${c.id === d.carId ? '<small>✨ Signature</small>' : ''}</button>`).join('')}</div>
        <p class="sub">Drive ${d.name}'s signature car for Harmony Lv1; add the home track (${trackById(d.homeTrack).name}) for Lv2.</p>`;
    } else {
      const slots: CosmeticSlot[] = ['finish', 'livery', 'rims', 'underglow', 'exhaust'];
      content = slots.map((slot) => `<div class="cos" data-slot="${slot}"><h4>${slot.toUpperCase()}</h4><div class="row">${COSMETICS.filter((c) => c.slot === slot && (!c.exclusive || p.cosmetics.includes(c.id))).map((c) => {
        const own = p.cosmetics.includes(c.id);
        const eq = st.cosmetics[slot] === c.id;
        const price = c.gold ? `💎${c.gold}` : c.coins ? `🪙${money(c.coins)}` : 'Free';
        return this.btn(`${c.name}${eq ? ' ✓' : own ? '' : ` · ${price}`}`, own ? 'equip' : 'buy-cos', c.id, eq ? 'on' : '', `cos:${c.id}`);
      }).join('')}</div></div>`).join('');
    }
    return `<h2>GARAGE</h2>${tabs}<div class="garage">${content}</div>`;
  }

  private shop(): string {
    const p = this.api.profile;
    const tab = String(this.state.shopTab);
    const tabs = `<div class="tabs">${this.btn('DRIVERS', 'set', 'shopTab=drivers', tab === 'drivers' ? 'on' : '', 'st:d')}${this.btn('COSMETICS', 'set', 'shopTab=cos', tab === 'cos' ? 'on' : '', 'st:c')}</div>`;
    if (tab === 'cos') {
      return `<h2>SHOP</h2>${tabs}<div class="cards">${COSMETICS.filter((c) => !c.exclusive).map((c) => {
        const own = p.cosmetics.includes(c.id);
        const price = c.gold ? `💎${c.gold}` : c.coins ? `🪙${money(c.coins)}` : 'Free';
        return `<button class="dcard ${own ? 'owned' : ''}" data-nav data-act="${own ? '' : 'buy-cos'}" data-v="${c.id}" data-key="sc:${c.id}"><b>${c.name}</b><small>${c.slot}</small><small>${own ? 'Owned' : price}</small></button>`;
      }).join('')}</div>`;
    }
    return `<h2>SHOP</h2>${tabs}<div class="cards">${DRIVERS.filter((d) => d.acquire.kind === 'shop').map((d) => {
      const own = p.drivers.includes(d.id);
      const can = driverPurchasable(p, d);
      const a = d.acquire as { coins: number; gold: number; unlockSection: number };
      return `<div class="dcard shopcard ${own ? 'owned' : can ? '' : 'locked'}" style="--c:${hex(d.colors.paint)}"><span class="flag">${d.flag}</span><b>${d.name}</b><small>${d.stat} · ${carById(d.carId).name}</small><small>${d.ultimateName}</small>
        ${own ? '<small>Owned</small>' : can ? `${this.btn(`🪙${money(a.coins)}`, 'buy-driver', `${d.id}:coins`, p.coins >= a.coins ? '' : 'poor', `bd:${d.id}:c`)}${this.btn(`💎${money(a.gold)}`, 'buy-driver', `${d.id}:gold`, p.gold >= a.gold ? '' : 'poor', `bd:${d.id}:g`)}` : `<small>🔒 Beat Section ${a.unlockSection}</small>`}</div>`;
    }).join('')}<div class="dcard locked"><span class="flag">🇩🇿</span><b>Samy</b><small>385 · Chrono Phantom</small><small>UNBUYABLE — beat him 1v1 in Algiers</small></div></div>`;
  }

  private archive(): string {
    const p = this.api.profile;
    const s = p.stats;
    const t = p.trophies;
    const best = Object.entries(s.bestLaps).sort((a, b) => a[1] - b[1]).slice(0, 6);
    return `<h2>TROPHY ARCHIVE</h2>
      <div class="archive">
        <div class="shelf"><h4>Section Boss Badges (${t.badges.length}/20)</h4><div class="badges">${SECTIONS.map((x) => `<span class="${t.badges.includes(x.index) ? 'on' : ''}" title="${x.name}">${x.index}</span>`).join('')}</div>
          <h4>Continental Cups</h4><div class="badges">${(Object.keys(CONTINENTS) as Continent[]).map((c) => `<span class="cupb ${t.cups.includes(c) ? 'on' : ''}">${CONTINENTS[c].icon}</span>`).join('')}</div>
          <h4>Crowns</h4><div class="badges"><span class="cupb ${t.intercontinental ? 'on' : ''}">🌐</span><span class="cupb ${t.worldCup ? 'on' : ''}">🏆</span><span class="cupb ${t.chronoRelic ? 'on' : ''}" title="Samy's Chrono Relic">⏱</span></div>
          <h4>Apex League Cups</h4><div class="badges">${CLASSES.map((c) => `<span class="cupb ${t.leagues.includes(c) ? 'on' : ''}">${c}</span>`).join('')}</div></div>
        <div class="stats"><h4>Career</h4>
          <div>Races <b>${s.races}</b></div><div>Wins <b>${s.wins}</b></div><div>Podiums <b>${s.podiums}</b></div>
          <div>Hits landed <b>${s.hits}</b></div><div>Ultimates <b>${s.ultimates}</b></div><div>Busted <b>${s.busts}</b></div>
          <div>Coins earned <b>${money(s.coinsEarned)}</b></div>
          <h4>Best laps</h4>${best.length ? best.map(([id, tm]) => `<div>${trackById(id).flag} ${trackById(id).name} <b>${fmtTime(tm)}</b></div>`).join('') : '<small>—</small>'}
        </div>
      </div>`;
  }

  private settings(): string {
    const p = this.api.profile;
    return `<h2>SETTINGS</h2>
      <h4>Graphics</h4><div class="row">${(['auto', 'low', 'medium', 'high'] as const).map((q) => this.btn(q.toUpperCase(), 'quality', q, p.settings.quality === q ? 'on' : '')).join('')}</div>
      <h4>Sound</h4><div class="row">${this.btn(p.settings.muted ? 'SOUND: OFF' : 'SOUND: ON', 'mute')}</div>
      <h4>Touch steering</h4><div class="row">${this.btn('👆 DRAG', 'steer', 'drag', (p.settings.steer ?? 'drag') === 'drag' ? 'on' : '')}${this.btn('📱 TILT', 'steer', 'tilt', p.settings.steer === 'tilt' ? 'on' : '')}</div>
      ${this.state.steerNote ? `<p class="sub">${this.state.steerNote}</p>` : '<p class="sub">Tilt: hold the device the way you like at the start line — that angle is straight ahead.</p>'}
      ${this.api.canInstall() ? `<h4>App</h4><div class="row">${this.btn('INSTALL APP', 'install')}</div>` : ''}
      <h4>Progress</h4><div class="row">${this.btn('RESET ALL PROGRESS', 'reset', '', 'danger')}</div>
      <p class="sub">Install from Chrome (⋮ → Install app) or Safari (Share → Add to Home Screen). Saves are stored on this device.</p>`;
  }

  private onlineScreen(): string {
    const p = this.api.profile;
    const o = this.api.online;
    const status = this.api.onlineStatus ? `<div class="banner ${/…$/.test(this.api.onlineStatus) ? '' : 'danger'}">${esc(this.api.onlineStatus)}</div>` : '';
    const me = `${driverById(p.selected.driver).flag} ${driverById(p.selected.driver).name} · ${carById(p.selected.car).name}`;
    if (!o) {
      const code = String(this.state.joinCode ?? '');
      const pad = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0'].map((k) => this.btn(k === 'del' ? '⌫' : k, 'on-key', k, 'key', `key:${k}`)).join('');
      const busy = this.api.onlineBusy;
      return `<h2>ONLINE RACING</h2>${status}
        <p class="sub">Free peer-to-peer rooms — no account, no server fees. One player hosts, friends join with the 5-digit code.</p>
        <div class="online">
          <div class="panel"><h3>Your racer</h3>
            <label class="namebox">Name <input id="net-name" maxlength="14" value="${esc(p.settings.name || driverById(p.selected.driver).name)}" data-nav data-key="net-name"></label>
            <p class="sub">${me}</p>
            ${this.btn(busy ? 'CONNECTING…' : 'HOST A ROOM', 'on-host', '', 'primary big', 'on-host:', busy ? 'disabled' : '')}</div>
          <div class="panel"><h3>Join a room</h3>
            <div class="code">${Array.from({ length: 5 }, (_, i) => `<span>${code[i] ?? ''}</span>`).join('')}</div>
            <div class="keypad">${pad}</div>
            ${this.btn(busy ? 'CONNECTING…' : 'JOIN', 'on-join', '', code.length === 5 ? 'primary' : '', 'on-join:', busy || code.length < 5 ? 'disabled' : '')}</div>
        </div>`;
    }
    const s = o.settings;
    const t = trackById(s.trackId);
    const host = o.role === 'host';
    const players = o.players.map((pl) => `<li class="${pl.id === o.me ? 'me' : ''}"><span>${driverById(pl.driverId).flag}</span><b>${esc(pl.name)}</b><small>${driverById(pl.driverId).name} · ${carById(pl.carId).name}${pl.id === 'host' ? ' · HOST' : ''}</small></li>`).join('');
    const opts = host ? `
        <div class="row">${this.btn('◀', 'on-track', 'prev', 'small', 'on-track:prev')}<b class="trkname">${t.flag} ${t.name}</b>${this.btn('▶', 'on-track', 'next', 'small', 'on-track:next')}</div>
        <div class="row">${(['standard', 'elimination'] as const).map((f) => this.btn(FORMAT_LABEL[f], 'on-set', `format=${f}`, s.format === f ? 'on' : '')).join('')}</div>
        <div class="row">${this.btn('Forward', 'on-set', 'reverse=0', !s.reverse ? 'on' : '')}${this.btn('Reverse', 'on-set', 'reverse=1', s.reverse ? 'on' : '')}</div>
        <div class="row">${CLASSES.map((c) => this.btn(`${c} HP`, 'on-set', `cls=${c}`, s.cls === c ? 'on' : '')).join('')}</div>
        ${this.btn(`START RACE (${o.players.length} player${o.players.length > 1 ? 's' : ''} + AI)`, 'on-start', '', 'primary big')}`
      : `<p class="trkname">${t.flag} ${t.name}${s.reverse ? ' (Reverse)' : ''} · ${FORMAT_LABEL[s.format]} · ${s.cls} HP</p><p class="sub waiting">Waiting for the host to start…</p>`;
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
      <p>Pop the <b>? bubbles</b> for Power-Up Pods (${PODS.length} kinds). Your <b>Signature Ultimate</b> lasts 5 s and can be used <b>once per lap</b> — it re-arms when you cross the line.</p>
      <p><b>Harmony:</b> drive your driver's signature car (Lv1) on their home track (Lv2) for faster crash recovery and more nitro.</p>
      <table><tr><th></th><th>Keyboard</th><th>Gamepad</th><th>Touch</th></tr>
      <tr><td>Steer</td><td>← → / A D</td><td>Left stick / D-pad</td><td>Drag left side</td></tr>
      <tr><td>Gas / Brake</td><td>↑ ↓ / W S</td><td>RT / LT (A / B)</td><td>Auto / ▼</td></tr>
      <tr><td>Drift</td><td>Space</td><td>RB</td><td>DRIFT</td></tr>
      <tr><td>Nitro</td><td>Shift</td><td>LB</td><td>NITRO</td></tr>
      <tr><td>Power-up</td><td>E</td><td>Ⓧ</td><td>🎁</td></tr>
      <tr><td>Ultimate</td><td>Q</td><td>Ⓨ</td><td>⚡</td></tr>
      <tr><td>Pause</td><td>Esc</td><td>Start</td><td>❚❚</td></tr></table></div>`;
  }
}
