import { ITEMS, POWERS, RACE, type ItemId } from './content';
import type { Race } from './race';
import type { InputMode } from './input';

const ORDINAL = ['th', 'st', 'nd', 'rd'];
const ordinal = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ORDINAL[n % 10] ?? 'th');
const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

export function formatTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

export class Hud {
  private readonly root = document.getElementById('hud')!;
  private readonly pos = this.root.querySelector('.hud-pos')!;
  private readonly lap = this.root.querySelector('.hud-lap')!;
  private readonly time = this.root.querySelector('.hud-time')!;
  private readonly item = this.root.querySelector<HTMLElement>('.hud-item')!;
  private readonly itemIcon = this.root.querySelector('.item-icon')!;
  private readonly itemKey = this.root.querySelector('.item-key')!;
  private readonly power = this.root.querySelector<HTMLElement>('.hud-power')!;
  private readonly powerRing = this.root.querySelector<HTMLElement>('.power-ring')!;
  private readonly powerIcon = this.root.querySelector('.power-icon')!;
  private readonly powerLabel = this.root.querySelector('.power-label')!;
  private readonly speed = this.root.querySelector('.hud-speed b')!;
  private readonly msg = this.root.querySelector<HTMLElement>('.hud-msg')!;
  private readonly count = this.root.querySelector<HTMLElement>('.hud-count')!;
  private readonly map = this.root.querySelector<HTMLCanvasElement>('.hud-map')!;
  private readonly mapCtx = this.map.getContext('2d')!;
  private mapPath: Path2D | null = null;
  private mapXf = { ox: 0, oz: 0, s: 1 };
  private msgTimer = 0;
  private rollTick = 0;
  private last = { pos: '', lap: '', item: '', power: '', label: '' };

  show(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
  }

  bind(race: Race): void {
    // Precompute the minimap outline for this track.
    const pts = race.track.points;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    const pad = 16, size = this.map.width - pad * 2;
    const s = size / Math.max(maxX - minX, maxZ - minZ);
    this.mapXf = { ox: pad + (size - (maxX - minX) * s) / 2 - minX * s, oz: pad + (size - (maxZ - minZ) * s) / 2 - minZ * s, s };
    const path = new Path2D();
    pts.forEach((p, i) => {
      const x = p.x * s + this.mapXf.ox, y = p.z * s + this.mapXf.oz;
      if (i === 0) path.moveTo(x, y); else path.lineTo(x, y);
    });
    path.closePath();
    this.mapPath = path;
    this.last = { pos: '', lap: '', item: '', power: '', label: '' };
    this.count.textContent = '';
    this.message('');
  }

  message(text: string, color = '#ffffff'): void {
    this.msg.textContent = text;
    this.msg.style.color = color;
    this.msg.classList.remove('show');
    if (text) {
      void this.msg.offsetWidth;
      this.msg.classList.add('show');
      this.msgTimer = 1.4;
    }
  }

  countdown(n: number): void {
    this.count.textContent = n > 0 ? String(n) : 'GO!';
    this.count.classList.toggle('go', n === 0);
    this.count.classList.remove('pop');
    void this.count.offsetWidth;
    this.count.classList.add('pop');
    if (n === 0) setTimeout(() => { if (this.count.textContent === 'GO!') this.count.textContent = ''; }, 900);
  }

  update(dt: number, race: Race, mode: InputMode): void {
    const p = race.player;
    const n = race.karts.length;
    const posKey = `${p.place}/${n}`;
    if (posKey !== this.last.pos) {
      this.pos.innerHTML = `<b>${p.place}</b><sup>${ordinal(p.place)}</sup><small>/${n}</small>`;
      this.last.pos = posKey;
    }
    const lap = Math.min(Math.max(p.lap, 1), RACE.laps);
    const lapKey = p.finished ? 'done' : String(lap);
    if (lapKey !== this.last.lap) {
      this.lap.innerHTML = p.finished ? '<b>FINISHED</b>' : `LAP <b>${lap}</b>/${RACE.laps}`;
      if (lap === RACE.laps && !p.finished && this.last.lap !== '') this.message('FINAL LAP!', '#ffd23f');
      this.last.lap = lapKey;
    }
    this.time.textContent = formatTime(p.finished ? p.finishTime : race.time);
    this.speed.textContent = String(Math.round(Math.max(0, p.speed) * 3.6));

    // Item slot with a short roulette spin on pickup.
    let icon = p.item ? ITEMS[p.item].icon : '';
    if (p.itemRoll > 0) {
      this.rollTick -= dt;
      if (this.rollTick <= 0) { this.rollTick = 0.07; this.last.item = ''; }
      icon = this.last.item || ITEMS[ITEM_IDS[Math.floor(Math.random() * ITEM_IDS.length)]].icon;
    }
    if (icon !== this.itemIcon.textContent) this.itemIcon.textContent = icon;
    this.last.item = icon;
    this.item.classList.toggle('rolling', p.itemRoll > 0);
    const keys = { keyboard: ['E', 'Q'], gamepad: ['Ⓧ', 'Ⓨ'], touch: ['', ''] }[mode];
    this.itemKey.textContent = p.item && p.itemRoll <= 0 ? keys[0] : '';

    const power = POWERS[p.def.power];
    this.powerRing.style.setProperty('--p', p.power.toFixed(3));
    if (this.last.power !== power.icon) { this.powerIcon.textContent = power.icon; this.last.power = power.icon; }
    const ready = p.power >= 1;
    this.power.classList.toggle('ready', ready);
    const label = ready ? `${power.name.toUpperCase()} READY! ${keys[1] ? '[' + keys[1] + ']' : ''}` : power.name;
    if (label !== this.last.label) { this.powerLabel.textContent = label; this.last.label = label; }

    if (this.msgTimer > 0) {
      this.msgTimer -= dt;
      if (this.msgTimer <= 0) this.msg.classList.remove('show');
    }
    this.drawMap(race);
  }

  private drawMap(race: Race): void {
    const g = this.mapCtx, { ox, oz, s } = this.mapXf;
    g.clearRect(0, 0, this.map.width, this.map.height);
    if (!this.mapPath) return;
    g.lineJoin = 'round';
    g.strokeStyle = '#1a1426';
    g.lineWidth = 14;
    g.stroke(this.mapPath);
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    g.stroke(this.mapPath);
    for (const k of [...race.karts].sort((a, b) => Number(a.isPlayer) - Number(b.isPlayer))) {
      const x = k.pos.x * s + ox, y = k.pos.z * s + oz;
      g.beginPath();
      g.arc(x, y, k.isPlayer ? 8 : 6, 0, Math.PI * 2);
      g.fillStyle = '#' + k.def.colors.body.toString(16).padStart(6, '0');
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = k.isPlayer ? '#ffffff' : '#1a1426';
      g.stroke();
    }
  }
}
