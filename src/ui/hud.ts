// In-race HUD (DOM overlay).
import { podById } from '../data/powerups';
import type { Race } from '../game/race';
import type { InputMode } from '../input';
import { icon } from './icons';

const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
export const fmtTime = (t: number): string => { const m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`; };
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
/** Speedometer scale: arcade km/h (1.5x the simulation's metres per second), so street cars read like street cars. */
const KMH = 3.6 * 1.5;

export class Hud {
  private root = document.getElementById('hud')!;
  private lastCap = 1;
  private overlay = document.getElementById('fx-overlay')!;
  private els: Record<string, HTMLElement> = {};
  private map!: HTMLCanvasElement;
  private mapPath: Path2D | null = null;
  private xf = { ox: 0, oz: 0, s: 1 };
  private msgT = 0;
  private last: Record<string, string> = {};

  constructor() {
    // Layout after the key art: LAP and RANK boxes top-left, minimap bottom-left, speedometer with its turbo arc
    // bottom-right, the nitro button top-right (the ultimate under it), pods top-centre.
    const arc = (cls: string, r: number) => `<circle class="${cls}" cx="60" cy="60" r="${r}" pathLength="100" />`;
    this.root.innerHTML = `
      <div class="h-tl"><div class="h-box"><small>LAP</small><div class="h-lap"></div></div><div class="h-box"><small>RANK</small><div class="h-pos"></div></div></div>
      <div class="h-time"></div>
      <div class="h-toasts"></div>
      <div class="h-board"></div>
      <div class="h-slots"><div class="slot s0"><span></span><i></i></div><div class="slot s1"><span></span><i></i></div><b class="slot-key"></b></div>
      <div class="h-mode"></div>
      <div class="h-tr">
        <div class="h-nitro"><div class="n-ring"><span>${icon('nitro')}</span></div><small>NITRO</small></div>
        <div class="h-ult"><div class="ult-ring"><span></span></div><div class="ult-text"><b></b><small></small></div></div>
      </div>
      <div class="h-speed"><svg viewBox="0 0 120 120">${arc('sp-bg', 50)}${arc('sp-val', 50)}${arc('sp-tbg', 57)}${arc('sp-turbo', 57)}</svg><b>0</b><small>KM/H</small><em>TURBO</em></div>
      <div class="h-armor"><i></i></div>
      <canvas class="h-map" width="200" height="200"></canvas>
      <div class="h-msg"></div>
      <div class="h-count"></div>
      <div class="h-warn"></div>`;
    for (const k of ['pos', 'board', 'slots', 'lap', 'time', 'mode', 'ult', 'nitro', 'armor', 'speed', 'msg', 'count', 'warn']) this.els[k] = this.root.querySelector(`.h-${k}`)!;
    this.map = this.root.querySelector('.h-map')!;
  }

  show(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    if (!on) this.overlay.className = '';
  }

  bind(race: Race): void {
    const pts = race.track.points;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const p of pts) { a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.z); d = Math.max(d, p.z); }
    const pad = 18, size = this.map.width - pad * 2, s = size / Math.max(b - a, d - c);
    this.xf = { ox: pad + (size - (b - a) * s) / 2 - a * s, oz: pad + (size - (d - c) * s) / 2 - c * s, s };
    const path = new Path2D();
    pts.forEach((p, i) => (i ? path.lineTo(p.x * s + this.xf.ox, p.z * s + this.xf.oz) : path.moveTo(p.x * s + this.xf.ox, p.z * s + this.xf.oz)));
    path.closePath();
    this.mapPath = path;
    this.last = {};
    this.els.count.textContent = '';
    this.message('');
    this.els.warn.textContent = '';
    this.root.dataset.format = race.cfg.format;
  }

  /** Small side note under the LAP / RANK boxes (slipstream, overtakes); fades after 1.6 s. */
  toast(text: string): void {
    const box = this.root.querySelector('.h-toasts')!;
    const el = document.createElement('div');
    el.textContent = text;
    box.prepend(el);
    while (box.children.length > 3) box.lastElementChild!.remove();
    setTimeout(() => el.remove(), 1600);
  }

  message(text: string, color = '#fff'): void {
    const el = this.els.msg;
    el.textContent = text;
    el.style.color = color;
    el.classList.remove('show');
    if (text) { void el.offsetWidth; el.classList.add('show'); this.msgT = 1.5; }
  }

  countdown(n: number): void {
    const el = this.els.count;
    el.textContent = n > 0 ? String(n) : 'GO!';
    el.classList.toggle('go', n === 0);
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
    if (n === 0) setTimeout(() => { if (el.textContent === 'GO!') el.textContent = ''; }, 900);
  }

  private set(key: string, el: HTMLElement, html: string): void {
    if (this.last[key] === html) return;
    this.last[key] = html;
    el.innerHTML = html;
  }

  update(dt: number, race: Race, mode: InputMode): void {
    const p = race.player;
    const n = race.cfg.format === 'elimination' ? race.active.length : race.karts.length;
    const L = race.track.length;
    this.set('pos', this.els.pos, `<b>${p.place}</b><sup>${ord(p.place)}</sup><small>/${n}</small>`);
    void ord;
    const top = [...race.active].sort((a, b) => a.place - b.place).slice(0, 4);
    this.set('board', this.els.board, race.cfg.format === 'chrono' ? '' : top.map((k) => `<div class="${k.isPlayer ? 'me' : ''}"><i style="background:${hex(k.driver.colors.paint)}"></i>${k.place}. ${k.driver.name}</div>`).join(''));
    const lap = Math.min(Math.max(p.lapOf(L), 1), race.laps);
    this.set('lap', this.els.lap, race.cfg.format === 'elimination' ? `<b>${Math.max(p.lapOf(L), 1)}</b>` : p.finished ? '<b>FIN</b>' : `<b>${lap}</b><small>/${race.laps}</small>`);
    this.els.time.textContent = fmtTime(p.finished ? p.finishTime : race.time);
    if (race.cfg.format === 'elimination') this.set('mode', this.els.mode, `<span class="elim">ELIMINATION IN <b>${Math.ceil(race.eliminationIn)}</b></span>`);
    else if (race.cfg.format === 'chrono') this.set('mode', this.els.mode, `<span class="chrono ${race.chronoLeft < 5 ? 'low' : ''}">${icon('chrono')} <b>${race.chronoLeft.toFixed(1)}</b>s</span>`);
    else if (race.cfg.format === 'boss') { const boss = race.karts.find((k) => !k.isPlayer)!; this.set('mode', this.els.mode, `<span class="boss">${icon('boss')} ${boss.driver.id === 'samy' ? 'BOSS' : 'RIVAL'} <b>${boss.driver.name}</b></span>`); }
    else this.set('mode', this.els.mode, '');
    // Speedometer: the needle arc against the car's top speed (boost pushes past it), turbo arc for drift charge and boost.
    const sp = this.els.speed;
    sp.querySelector('b')!.textContent = String(Math.round(Math.max(0, p.speed) * KMH));
    sp.style.setProperty('--v', String(Math.min(1, Math.max(0, p.speed) / (p.topSpeed * 1.3))));
    const turbo = p.boostTime > 0 ? 1 : p.drifting ? Math.min(1, p.driftLevel / 3 + 0.08) : 0;
    sp.style.setProperty('--t', turbo.toFixed(3));
    sp.classList.toggle('boost', p.boostTime > 0);

    // Pod slots.
    const keys = { keyboard: ['E', 'Q', 'SHIFT'], gamepad: ['X', 'Y', 'LB'], touch: ['', '', ''] }[mode];
    const slotEls = this.els.slots.querySelectorAll<HTMLElement>('.slot');
    slotEls[1].classList.toggle('off', p.capacity < 2);
    // Double Pod: the HUD splits into two slots with a golden frame burst.
    if (p.capacity === 2 && this.lastCap < 2) { this.els.slots.classList.remove('burst'); void this.els.slots.offsetWidth; this.els.slots.classList.add('burst'); }
    this.lastCap = p.capacity;
    for (let i = 0; i < 2; i++) {
      const pod = p.slots[i];
      const span = slotEls[i].querySelector('span')!;
      if ((span.dataset.pod ?? '') !== (pod ?? '')) { span.dataset.pod = pod ?? ''; span.innerHTML = pod ? icon(podById(pod).id) : ''; }
      (slotEls[i].querySelector('i') as HTMLElement).style.setProperty('--c', i === 0 && pod ? String(p.podCharge / 0.8) : '0');
      slotEls[i].classList.toggle('locked', p.has('itemlock'));
    }
    const sk = this.els.slots.querySelector('.slot-key') as HTMLElement;
    sk.textContent = p.slots.length && p.podCharge <= 0 ? keys[0] : '';

    // Ultimate.
    const lapNow = Math.max(1, p.lapOf(L));
    const usedThisLap = p.ultLapUsed === lapNow;
    const ready = p.ult >= 1 && !usedThisLap && !p.finished;
    const ultEl = this.els.ult;
    ultEl.classList.toggle('ready', ready);
    ultEl.classList.toggle('active', p.ultTime > 0);
    (ultEl.querySelector('.ult-ring') as HTMLElement).style.setProperty('--p', p.ultTime > 0 ? String(p.ultTime / 5) : usedThisLap ? '0' : p.ult.toFixed(3));
    this.set('ultIcon', ultEl.querySelector('.ult-ring span') as HTMLElement, icon('bolt'));
    this.set('ultText', ultEl.querySelector('.ult-text') as HTMLElement,
      `<b>${p.driver.ultimateName}</b><small>${p.ultTime > 0 ? 'ACTIVE ' + p.ultTime.toFixed(1) + 's' : usedThisLap ? 'Used — re-arms next lap' : ready ? `READY! ${keys[1] ? '[' + keys[1] + ']' : ''}` : 'Charging…'}</small>`);

    // Nitro button: the ring fills in three charges.
    this.els.nitro.style.setProperty('--n', Math.max(0, Math.min(1, p.nitro)).toFixed(3));
    this.els.nitro.classList.toggle('ready', p.nitro >= 0.333 && !p.has('nonitro'));
    this.els.nitro.classList.toggle('blocked', p.has('nonitro'));
    (this.els.nitro.querySelector('small') as HTMLElement).dataset.key = keys[2];
    (this.els.armor.firstElementChild as HTMLElement).style.width = `${Math.max(0, 100 - p.damage)}%`;

    // Warnings and screen effects.
    const samy = race.karts.find((k) => k.driver.ultimate === 'time-stop' && !k.isPlayer);
    const warn = samy && samy.ultWindup > 0 ? `${icon('chrono')} TIME STOP — RAISE A SHIELD` : p.slots.length && race.entities.some((e) => !e.dead && e.target === p && ['seeker', 'hackdrone'].includes(e.kind)) ? `${icon('warning')} MISSILE LOCK` : '';
    this.set('warn', this.els.warn, warn);
    const blind = p.has('blind') ? p.fxv('blind') : -1;
    const frozen = p.has('wobble') && p.fxv('grip', 1) < 0.2;
    const fx = race.timeStop && race.timeStop.by !== p ? 'timestop' : blind === 3 ? 'flare' : blind === 1 ? 'mud' : blind === 2 ? 'smoke' : blind === 4 ? 'dust' : frozen ? 'frost' : p.has('zerog') ? 'zerog' : p.busted ? 'busted' : '';
    if (this.overlay.className !== fx) this.overlay.className = fx;

    if (this.msgT > 0) { this.msgT -= dt; if (this.msgT <= 0) this.els.msg.classList.remove('show'); }
    this.drawMap(race);
  }

  private drawMap(race: Race): void {
    const g = this.map.getContext('2d')!, { ox, oz, s } = this.xf;
    g.clearRect(0, 0, this.map.width, this.map.height);
    if (!this.mapPath) return;
    g.lineJoin = 'round';
    g.strokeStyle = '#000000'; g.lineWidth = 14; g.stroke(this.mapPath);
    g.strokeStyle = '#ffffff'; g.lineWidth = 7; g.stroke(this.mapPath);
    for (const e of race.entities) if (e.kind === 'container' && Number(e.data.state) >= 1 && Number(e.data.state) <= 2) {
      g.fillStyle = '#f87171'; g.fillRect(e.pos.x * s + ox - 4, e.pos.z * s + oz - 4, 8, 8);
    }
    for (const k of [...race.active].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer))) {
      if (k.has('cloak') && !k.isPlayer) continue;
      g.beginPath();
      g.arc(k.pos.x * s + ox, k.pos.z * s + oz, k.isPlayer ? 8 : 6, 0, Math.PI * 2);
      g.fillStyle = hex(k.driver.colors.paint);
      g.fill();
      g.lineWidth = 3; g.strokeStyle = k.isPlayer ? '#fff' : '#000'; g.stroke();
    }
  }
}
