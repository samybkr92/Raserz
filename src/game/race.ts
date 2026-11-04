// Multi-mode race controller (GDD 3.1, 8.1): standard, elimination, chronometer, boss 1v1, heats.
import * as THREE from 'three';
import type { TrackDef } from '../data/tracks';
import { PODS, type PodId } from '../data/powerups';
import { Track } from './track';
import { Kart, noControls, RADIUS, ULT_SECONDS, type Controls, type KartSetup } from './kart';
import { usePod } from './pods';
import { activateUltimate, updateUltimate } from './ultimates';
import { AIDriver, STAGE_BOSS, ultLeg } from './ai';

export type Format = 'standard' | 'elimination' | 'chrono' | 'boss' | 'heat' | 'league';

export interface RaceConfig {
  track: TrackDef;
  reverse: boolean;
  laps: number;
  format: Format;
  entrants: KartSetup[];
  pods: boolean;
  eliminationEvery?: number;
  /** 0..1 extra AI difficulty (campaign ramp). */
  difficulty?: number;
  /** Online: keep the entrant order as the grid and end when every human has finished. */
  online?: boolean;
}

export type EntityKind =
  | 'seeker' | 'frost' | 'mud' | 'web' | 'hackdrone' | 'blade' | 'decoy'
  | 'mine' | 'slick' | 'spikes' | 'mist' | 'barrier' | 'spring' | 'well' | 'trail' | 'container' | 'tumbleweed'
  | 'pad' | 'podbox' | 'gate';

export interface Entity {
  id: number;
  kind: EntityKind;
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  owner?: Kart;
  target?: Kart;
  life: number;
  radius: number;
  arm: number;
  hint: number;
  /** Kind-specific: trail flavour, respawn timer, gate bonus, falling state… */
  data: Record<string, number | string>;
  dead?: boolean;
}

export type RaceEvent =
  | { type: 'spawn'; e: Entity }
  | { type: 'remove'; e: Entity }
  | { type: 'burst'; pos: THREE.Vector3; color: number; n?: number }
  | { type: 'ring'; pos: THREE.Vector3; color: number; size: number }
  | { type: 'beam'; from: THREE.Vector3; to: THREE.Vector3; color: number }
  | { type: 'msg'; text: string; color?: string; kart?: Kart }
  /** Small side note for a driver (slipstream, overtake), under the RANK box. */
  | { type: 'toast'; text: string; kart: Kart }
  | { type: 'sfx'; name: string; kart?: Kart }
  | { type: 'bust'; kart: Kart }
  | { type: 'eliminated'; kart: Kart }
  | { type: 'ult'; kart: Kart }
  | { type: 'lap'; kart: Kart; lap: number }
  | { type: 'countdown'; n: number };

export interface ResultEntry { driverId: string; name: string; time: number; estimated: boolean; eliminated: boolean; isPlayer: boolean; kart: Kart }
export interface RaceResult { entries: ResultEntry[]; playerPlace: number; success?: boolean; chronoLeft?: number; bestLap?: number }

const COUNTDOWN = 2.4;

export class Race {
  readonly cfg: RaceConfig;
  readonly track: Track;
  readonly karts: Kart[] = [];
  readonly player: Kart;
  readonly ais: AIDriver[] = [];
  readonly entities: Entity[] = [];
  events: RaceEvent[] = [];
  phase: 'countdown' | 'racing' | 'done' = 'countdown';
  countdown = COUNTDOWN;
  time = 0;
  timeStop: { by: Kart; t: number } | null = null;
  chronoLeft = 0;
  readonly stats = { ultimates: 0 };
  private nextId = 1;
  private elimTimer = 0;
  private doneTimer = 0;
  private result: RaceResult | null = null;
  private rockets = new Set<Kart>();

  constructor(cfg: RaceConfig) {
    this.cfg = cfg;
    this.track = new Track(cfg.track, cfg.reverse);
    const n = cfg.entrants.length;
    // Grid: player starts mid-pack in big fields, alongside in 1v1s.
    const order = [...cfg.entrants];
    if (n > 2 && !cfg.online) {
      const pi = order.findIndex((e) => e.isPlayer);
      const [p] = order.splice(pi, 1);
      order.splice(Math.min(n - 1, Math.floor(n * 0.6)), 0, p);
    }
    order.forEach((setup0, i) => {
      // Samy at full strength (the finale) on a long point-to-point stage brings his best car: one more upgrade
      // level on every stat (he would otherwise lose the corners of 20+ km to a fully upgraded player every time).
      // Chapter rivals, and Samy's first duel in Algiers, race as they are.
      // (Samy's first duel, in Algiers, gets one more speed level only: hard, not the finale.)
      const samy = cfg.format === 'boss' && !this.track.closed && !setup0.isPlayer && setup0.driver.id === 'samy';
      const finale = samy && Math.min(...Object.values(setup0.levels)) >= 3;
      const setup = finale
        ? { ...setup0, levels: Object.fromEntries(Object.entries(setup0.levels).map(([k2, v]) => [k2, Math.min(5, v + STAGE_BOSS.levels)])) as typeof setup0.levels }
        : samy ? { ...setup0, levels: { ...setup0.levels, speed: Math.min(5, setup0.levels.speed + STAGE_BOSS.duelSpeed) } } : setup0;
      const k = new Kart(i, setup);
      const row = Math.floor(i / 2), col = i % 2;
      k.placeAt(this.track, this.track.startS - 12 - row * 9.5 - col * 3.5, col ? 2.8 : -2.8);
      this.karts.push(k);
      if (!setup.isPlayer && !setup.remote) this.ais.push(new AIDriver(k, this, i));
    });
    this.player = this.karts.find((k) => k.isPlayer)!;
    if (cfg.format === 'chrono') this.chronoLeft = this.chronoStart();
    this.buildTrackFeatures();
    this.updateStandings();
  }

  get laps(): number {
    // A point-to-point stage is run once, start line to finish line.
    if (!this.track.closed) return 1;
    return this.cfg.format === 'elimination' ? 99 : this.cfg.format === 'chrono' ? 1 : this.cfg.laps;
  }
  get active(): Kart[] { return this.karts.filter((k) => !k.eliminated); }

  // ---------- setup ----------

  /** A clean lap's time: the car's pace on the straights, held to the track's safe corner speeds through the bends
   *  (a hypercar cannot use its top speed in Monaco's hairpins). */
  private estLap(): number {
    // Safe speeds assume a base car's grip; a grippier (higher-class) car corners faster by the square root.
    const t = this.track, top = this.player.topSpeed * 0.76, ds = t.length / t.n, corner = 0.9 * Math.sqrt(this.player.grip / 14.2);
    const i0 = t.closed ? 0 : t.indexAt(t.startS), i1 = t.closed ? t.n : t.indexAt(t.finishS);
    let time = 0;
    for (let i = i0; i < i1; i++) time += ds / Math.min(top, t.safeSpeed[i] * corner);
    return time;
  }

  private chronoStart(): number {
    return Math.round(this.estLap() * 0.36);
  }

  private buildTrackFeatures(): void {
    const t = this.track;
    for (const s of t.spots(4, 0.12)) {
      const pos = t.sample(s, ((Math.round(s) % 3) - 1) * 2.8);
      this.spawn('pad', pos, t.tangents[t.indexAt(s)].clone(), { life: Infinity, radius: 3.4, data: { s } });
    }
    if (this.cfg.pods && this.cfg.format !== 'chrono') {
      for (const s of t.spots(5, 0.28)) {
        const w = t.halfWidthAt(t.indexAt(s));
        for (const lat of [-0.66, -0.22, 0.22, 0.66]) {
          this.spawn('podbox', t.sample(s, lat * w).add(new THREE.Vector3(0, 1.3, 0)), new THREE.Vector3(), { life: Infinity, radius: 2.4, data: { respawn: 0 } });
        }
      }
    }
    if (this.cfg.format === 'chrono') {
      const gates = 6;
      const bonus = Math.round(((this.estLap() * this.laps - this.chronoStart()) / (gates * this.laps)) * 0.93 * 10) / 10;
      for (let g = 0; g < gates; g++) {
        const s = ((g + 0.5) / gates) * t.length;
        this.spawn('gate', t.sample(s, 0), t.tangents[t.indexAt(s)].clone(), { life: Infinity, radius: t.halfWidthAt(t.indexAt(s)) + 1, data: { s, bonus, passed: 0 } });
      }
    }
    // Track-specific hazards.
    for (const hz of this.cfg.track.hazards ?? []) {
      if (hz === 'containers') {
        // Port of Algiers: cranes drop containers onto the dock lanes.
        for (const f of [0.08, 0.15, 0.24]) {
          const s = f * t.length;
          this.spawn('container', t.sample(s, 0), t.tangents[t.indexAt(s)].clone(), { life: Infinity, radius: 3, data: { s, timer: 2 + f * 20, lane: 0, state: 0, y: 30 } });
        }
      }
      if (hz === 'tumbleweed') {
        for (const f of [0.2, 0.45, 0.7]) {
          const s = f * t.length;
          this.spawn('tumbleweed', t.sample(s, -t.wallAt(t.indexAt(s)) + 2), t.rights[t.indexAt(s)].clone(), { life: Infinity, radius: 1.3, data: { s, phase: f * 7 } });
        }
      }
    }
  }

  // ---------- entity helpers used by pods/ultimates ----------

  spawn(kind: EntityKind, pos: THREE.Vector3, dir: THREE.Vector3, o: Partial<Entity> = {}): Entity {
    const e: Entity = {
      id: this.nextId++, kind, pos: pos.clone(), dir: dir.clone(), life: 10, radius: 2, arm: 0, hint: -1, data: {}, ...o,
    };
    this.entities.push(e);
    this.events.push({ type: 'spawn', e });
    return e;
  }

  kill(e: Entity): void {
    if (e.dead) return;
    e.dead = true;
    this.events.push({ type: 'remove', e });
  }

  emit(ev: RaceEvent): void {
    this.events.push(ev);
  }

  /** Nearest active rival ahead in the race order (optionally within a distance). */
  ahead(k: Kart, maxGap = Infinity): Kart | null {
    return this.active
      .filter((o) => o !== k && o.raceDist > k.raceDist && o.raceDist - k.raceDist < maxGap && !o.finished)
      .sort((a, b) => a.raceDist - b.raceDist)[0] ?? null;
  }

  leader(except?: Kart): Kart | null {
    return [...this.active].filter((o) => o !== except && !o.finished).sort((a, b) => a.place - b.place)[0] ?? null;
  }

  near(k: Kart, range: number): Kart[] {
    return this.active.filter((o) => o !== k && o.pos.distanceTo(k.pos) < range);
  }

  /** A hit attempt from `src` on `victim`. Handles shields, reflect, invulnerability, stats. */
  strike(victim: Kart, src: Kart | undefined, kind: 'bust' | 'hurt', amount = 0): boolean {
    if (victim.eliminated || victim.has('timestop') && this.timeStop?.by !== src) return false;
    const landed = kind === 'bust' ? victim.bust() : (victim.hurt(amount), true);
    if (kind === 'bust') {
      if (landed) {
        this.emit({ type: 'bust', kart: victim });
        this.emit({ type: 'burst', pos: victim.pos.clone().setY(victim.pos.y + 1), color: 0xff5fa2, n: 22 });
        if (src && src !== victim) src.hitsLanded++;
        if (victim.isPlayer) this.emit({ type: 'msg', text: 'BUSTED!', color: '#ff5fa2' });
        else if (src?.isPlayer) this.emit({ type: 'msg', text: `HIT ${victim.driver.name.toUpperCase()}!`, color: '#7dff6a' });
      } else {
        this.emit({ type: 'burst', pos: victim.pos.clone().setY(victim.pos.y + 1), color: 0x7fe9ff, n: 10 });
        if (victim.isPlayer) this.emit({ type: 'msg', text: 'BLOCKED!', color: '#7fe9ff' });
      }
    }
    return landed;
  }

  // ---------- loop ----------

  /** Latest controls of network-driven karts (online host). */
  readonly remote = new Map<number, Controls>();

  /** A remote human left: an AI takes over their kart. */
  dropRemote(id: number): void {
    const k = this.karts[id];
    if (!k || !k.setup.remote) return;
    k.setup.remote = false;
    this.remote.delete(id);
    this.ais.push(new AIDriver(k, this, id));
  }

  get humans(): Kart[] { return this.karts.filter((k) => k.isPlayer || k.setup.remote); }

  update(dt: number, input: Controls): void {
    this.events = this.events.length > 400 ? [] : this.events;
    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after >= 1 && after <= 3) this.emit({ type: 'countdown', n: after });
      if (input.throttle > 0.5 && this.countdown < 0.8) this.rockets.add(this.player);
      if (input.throttle > 0.5 && this.countdown > 1.2) this.rockets.delete(this.player);
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.emit({ type: 'countdown', n: 0 });
        if (this.rockets.has(this.player)) { this.player.boost(1.2); this.emit({ type: 'msg', text: 'ROCKET LAUNCH!', color: '#38bdf8' }); }
        for (const ai of this.ais) if (Math.random() < 0.35) ai.kart.boost(0.8);
      }
      return;
    }
    if (this.phase === 'done') return;
    this.time += dt;

    // Time Stop: everyone except Samy is frozen; projectiles and traps freeze too.
    if (this.timeStop) {
      this.timeStop.t -= dt;
      if (this.timeStop.t <= 0) this.timeStop = null;
    }

    const controls = new Map<Kart, Controls>();
    controls.set(this.player, this.player.finished && this.autopilot ? this.autopilot.think(dt) : input);
    if (this.player.finished && !this.autopilot) this.autopilot = new AIDriver(this.player, this, 99);
    for (const ai of this.ais) controls.set(ai.kart, ai.think(dt));
    for (const [id, c] of this.remote) {
      const k = this.karts[id];
      if (!k?.setup.remote) continue;
      if (k.finished) { this.remotePilots.set(id, this.remotePilots.get(id) ?? new AIDriver(k, this, 50 + id)); controls.set(k, this.remotePilots.get(id)!.think(dt)); }
      else controls.set(k, c);
      // One-shot buttons are consumed once.
      this.remote.set(id, { ...c, item: false, ult: false, nitro: false });
    }

    for (const k of this.karts) {
      if (k.eliminated) continue;
      const frozen = this.timeStop && this.timeStop.by !== k && !k.has('invuln');
      if (frozen) { k.addFx('timestop', 0.05); continue; }
      const c = controls.get(k) ?? noControls();
      if (k.finished) { c.item = false; c.ult = false; c.throttle = Math.min(c.throttle, 0.7); }
      if (c.item && k.slots.length && k.podCharge <= 0 && !k.has('itemlock') && !k.busted) {
        const pod = k.slots.shift()!;
        if (k.slots.length === 0) k.capacity = 1;
        usePod(this, k, pod);
      }
      if (c.ult) this.tryUltimate(k);
      if (k.ultWindup > 0) {
        k.ultWindup -= dt;
        if (k.ultWindup <= 0) this.fireUltimate(k);
      }
      if (k.ultTime > 0) updateUltimate(this, k, dt);
      const lapBefore = k.lapOf(this.track.lapLength);
      k.update(dt, c, this.track, this.time);
      if (k.stunt) {
        if (k.isPlayer) {
          this.emit({ type: 'msg', text: k.stunt, color: k.stunt === 'BAD LANDING' ? '#ff3b3b' : '#ffffff' });
          this.emit({ type: 'sfx', name: k.stunt === 'BAD LANDING' ? 'bump' : k.stunt.startsWith('CLEAN') ? 'boost' : 'trick', kart: k });
        }
        k.stunt = null;
      }
      const lapAfter = k.lapOf(this.track.lapLength);
      if (lapAfter > lapBefore && lapAfter >= 2) this.onLap(k, lapAfter);
      this.kartFx(k);
      this.ongoingFx(k, dt);
    }

    this.collideKarts();
    this.updateEntities(dt);
    this.updateStandings();
    this.slipstream(dt);
    this.overtakes();
    this.nearMisses();
    this.updateMode(dt);
  }

  /** Slipstream: tucked in 4–22 m behind another car, inside its lane, for 0.6 s — its tow lifts your top speed
   *  by 6% and charges nitro. Pulling out to pass is how you use it. */
  private slipstream(dt: number): void {
    for (const k of this.active) {
      if (k.finished || k.speed < 15) { k.draftT = 0; continue; }
      if (k.airborne) continue; // a crest hop holds the tow, it doesn't break it
      const f = k.forward;
      let towed = false;
      for (const o of this.active) {
        if (o === k) continue;
        const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z;
        const along = dx * f.x + dz * f.z;
        if (along < 4 || along > 22) continue;
        if (Math.abs(dx * f.z - dz * f.x) < 2.2) { towed = true; break; }
      }
      const was = k.draftT > 0.6;
      k.draftT = towed ? k.draftT + dt : Math.max(0, k.draftT - dt * 3);
      if (k.draftT > 0.6) {
        k.addFx('draft', 0.3);
        k.nitro = Math.min(1, k.nitro + 0.05 * dt);
        if (!was) this.emit({ type: 'toast', text: 'SLIPSTREAM', kart: k });
      }
    }
  }

  /** Threading past a rival at speed with a hand's width to spare (no contact) is worth a little nitro. */
  private nearMisses(): void {
    if (this.time < 2.5) return;
    for (const k of this.active) {
      if (k.finished || k.busted || k.speed < 24 || this.time - (k.data.touchT ?? -9) < 0.6 || this.time < (k.data.missT ?? 0)) continue;
      for (const o of this.active) {
        if (o === k || o.busted || o.has('ghost')) continue;
        const dx = o.pos.x - k.pos.x, dz = o.pos.z - k.pos.z, d2 = dx * dx + dz * dz;
        const r = RADIUS * 2;
        if (d2 < r * r || d2 > (r + 0.9) ** 2 || Math.abs(o.pos.y - k.pos.y) > 1.2) continue;
        // Side by side and closing past it: the gap is beside the car, not a nose-to-tail tow.
        const along = (dx * k.forward.x + dz * k.forward.z) / Math.sqrt(d2);
        const passing = (k.vel.x - o.vel.x) * k.forward.x + (k.vel.z - o.vel.z) * k.forward.z;
        if (Math.abs(along) > 0.55 || passing < 5) continue;
        k.data.missT = this.time + 1.8;
        k.nitro = Math.min(1, k.nitro + 0.06);
        this.emit({ type: 'toast', text: 'NEAR MISS  +NITRO', kart: k });
        break;
      }
    }
  }

  /** Every car passed on track is worth a little nitro (eliminations and busts don't count). */
  private overtakes(): void {
    if (this.time < 2.5) { for (const k of this.karts) k.data.lastPlace = k.place; return; }
    for (const k of this.active) {
      const before = k.data.lastPlace ?? k.place;
      if (k.place < before && !k.finished && !k.busted) {
        const passed = this.active.filter((o) => o !== k && o.place > k.place && (o.data.lastPlace ?? o.place) < before && !o.busted).length;
        if (passed > 0) {
          k.nitro = Math.min(1, k.nitro + 0.07 * passed);
          this.emit({ type: 'toast', text: passed > 1 ? `${passed} OVERTAKES  +NITRO` : 'OVERTAKE  +NITRO', kart: k });
        }
      }
      k.data.lastPlace = k.place;
    }
  }

  private autopilot: AIDriver | null = null;
  private remotePilots = new Map<number, AIDriver>();

  private tryUltimate(k: Kart): void {
    const lap = Math.max(1, this.track.legOf(k.raceDist, ultLeg(k)));
    if (k.ult < 1 || k.ultLapUsed === lap || k.busted || k.ultTime > 0 || k.ultWindup > 0 || k.finished) return;
    k.ult = 0;
    k.ultLapUsed = lap;
    if (k.driver.ultimate === 'time-stop') {
      // Telegraph: 0.5 s ticking-clock + cyan headlights before the freeze (counterplay window).
      k.ultWindup = 0.5;
      this.emit({ type: 'sfx', name: 'tick', kart: k });
      if (!k.isPlayer) this.emit({ type: 'msg', text: 'TIME STOP INCOMING!', color: '#3ff2ff' });
      return;
    }
    this.fireUltimate(k);
  }

  private fireUltimate(k: Kart): void {
    k.ultTime = ULT_SECONDS;
    activateUltimate(this, k);
    this.emit({ type: 'ult', kart: k });
    if (k.isPlayer) this.emit({ type: 'msg', text: k.driver.ultimateName.toUpperCase() + '!', color: '#38bdf8' });
  }

  private onLap(k: Kart, lap: number): void {
    const t = this.time - k.lapStart;
    k.lapTimes.push(t);
    k.lapStart = this.time;
    this.emit({ type: 'lap', kart: k, lap });
    if (k.isPlayer && lap === this.laps && this.cfg.format !== 'elimination') this.emit({ type: 'msg', text: 'FINAL LAP!', color: '#f43f5e' });
    if (k.isPlayer && this.cfg.format !== 'elimination' && lap <= this.laps) this.emit({ type: 'msg', text: 'ULTIMATE RE-ARMED', color: '#3ff2ff' });
  }

  private kartFx(k: Kart): void {
    if (k.landImpact > 0.6) this.emit({ type: 'burst', pos: k.pos.clone(), color: 0xe8e0d0, n: 6 });
  }

  /** Per-frame status effects shared by pods and ultimates. */
  private ongoingFx(k: Kart, dt: number): void {
    if (k.has('burn')) k.hurt(k.fxv('burn') * dt);
    const tether = k.fx.get('tether');
    if (tether && tether.t > 0 && tether.src) {
      const to = tether.src.pos.clone().sub(k.pos).setY(0);
      if (to.length() > 4) k.vel.addScaledVector(to.normalize(), tether.v * dt);
      k.boost(0.1);
    }
    // Trail emitters drop a hazard segment every few meters.
    for (const tr of k.trails) {
      tr.t -= dt;
      tr.gap -= Math.abs(k.speed) * dt;
      if (tr.gap <= 0 && tr.t > 0) {
        tr.gap = 3.2;
        const pos = k.pos.clone().addScaledVector(k.forward, -2.5);
        this.spawn('trail', pos, k.forward, { owner: k, life: tr.flavour === 'hydro' ? 4 : 6, radius: 2.2, data: { flavour: tr.flavour } });
      }
    }
    k.trails = k.trails.filter((tr) => tr.t > 0);
  }

  private collideKarts(): void {
    const ks = this.active;
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) {
      const a = ks[i], b = ks[j];
      if (a.has('ghost') || b.has('ghost') || a.has('timestop') || b.has('timestop')) continue;
      if (Math.abs(a.pos.y - b.pos.y) > 1.6) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d2 = dx * dx + dz * dz;
      const r = RADIUS * 2 * (a.has('shrink') || b.has('shrink') ? 0.75 : 1);
      if (d2 > r * r || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), nx = dx / d, nz = dz / d;
      a.data.touchT = b.data.touchT = this.time;
      const total = a.mass + b.mass;
      const push = r - d;
      a.pos.x -= nx * push * (b.mass / total); a.pos.z -= nz * push * (b.mass / total);
      b.pos.x += nx * push * (a.mass / total); b.pos.z += nz * push * (a.mass / total);
      const vrel = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
      if (vrel < 0) {
        const j = (-1.4 * vrel) / total;
        a.vel.x -= nx * j * b.mass; a.vel.z -= nz * j * b.mass;
        b.vel.x += nx * j * a.mass; b.vel.z += nz * j * a.mass;
        if ((a.isPlayer || b.isPlayer) && -vrel > 4) this.emit({ type: 'sfx', name: 'bump' });
      }
      this.contactRules(a, b);
      this.contactRules(b, a);
    }
  }

  /** Abilities that trigger on contact (Teko squish, Ox ramp, Zipo-style ram auras, bomb pass). */
  private contactRules(a: Kart, b: Kart): void {
    if (a.bumpCooldown > 0) return;
    if (a.has('ram') && this.strike(b, a, 'bust')) { b.vy = 9; b.airborne = true; a.bumpCooldown = 0.4; }
    if (a.driver.ultimate === 'quantum-shrink' && a.ultTime > 0 && b.has('shrink')) { this.strike(b, a, 'bust'); a.bumpCooldown = 0.4; }
    const bomb = this.entities.find((e) => e.kind === 'mine' && e.data.bomb && e.target === a && !e.dead);
    if (bomb && !b.has('ghost')) {
      bomb.target = b;
      a.bumpCooldown = b.bumpCooldown = 0.8;
      this.emit({ type: 'msg', text: 'CORE PASSED!', color: '#f43f5e' });
    }
  }

  private updateEntities(dt: number): void {
    const frozenWorld = this.timeStop !== null;
    for (const e of this.entities) {
      if (e.dead) continue;
      if (frozenWorld && e.owner !== this.timeStop!.by && e.kind !== 'pad' && e.kind !== 'gate') continue;
      e.life -= dt;
      e.arm -= dt;
      if (e.life <= 0) { this.expire(e); continue; }
      stepEntity(this, e, dt);
    }
    for (let i = this.entities.length - 1; i >= 0; i--) if (this.entities[i].dead) this.entities.splice(i, 1);
  }

  private expire(e: Entity): void {
    if (e.kind === 'mine' && e.data.bomb && e.target) {
      // Tick-Tock detonation.
      this.emit({ type: 'ring', pos: e.target.pos.clone(), color: 0xff5a1f, size: 10 });
      for (const k of this.near(e.target, 8).concat(e.target)) this.strike(k, e.owner, 'bust');
    }
    this.kill(e);
  }

  /** Random pod weighted by race position (leaders get defence, the pack gets attack). */
  rollPod(k: Kart): PodId {
    const f = (k.place - 1) / Math.max(1, this.active.length - 1);
    const band = f < 0.2 ? 0 : f < 0.65 ? 1 : 2;
    const total = PODS.reduce((n, p) => n + p.weight[band], 0);
    let r = Math.random() * total;
    for (const p of PODS) { r -= p.weight[band]; if (r <= 0) return p.id; }
    return 'plasma-nitro';
  }

  givePod(k: Kart): void {
    if (k.slots.length >= k.capacity) return;
    let pod = this.rollPod(k);
    if (pod === 'double-pod') {
      k.capacity = 2;
      while (k.slots.length < 2) {
        do pod = this.rollPod(k); while (pod === 'double-pod');
        k.slots.push(pod);
      }
      if (k.isPlayer) this.emit({ type: 'msg', text: 'TWIN CORE!', color: '#38bdf8' });
    } else {
      k.slots.push(pod);
    }
    k.podCharge = 0.8;
    if (k.isPlayer) this.emit({ type: 'sfx', name: 'pickup' });
  }

  updateStandings(): void {
    const total = this.laps * this.track.lapLength;
    for (const k of this.karts) {
      if (!k.finished && !k.eliminated && this.cfg.format !== 'elimination' && k.raceDist >= total) {
        k.finished = true;
        k.finishTime = this.time;
        k.slots = [];
        if (k.isPlayer) this.emit({ type: 'msg', text: 'CHECKERED FLAG!', color: '#38bdf8' });
      }
    }
    const order = [...this.karts].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (a.eliminated && b.eliminated) return b.finishTime - a.finishTime; // later elimination ranks higher
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.raceDist - a.raceDist;
    });
    order.forEach((k, i) => (k.place = i + 1));
  }

  private updateMode(dt: number): void {
    const f = this.cfg.format;
    if (f === 'elimination') {
      this.elimTimer += dt;
      const every = this.cfg.eliminationEvery ?? 15;
      if (this.elimTimer >= every && this.active.length > 1) {
        this.elimTimer = 0;
        const last = [...this.active].sort((a, b) => a.raceDist - b.raceDist)[0];
        last.eliminated = true;
        last.finishTime = this.time;
        this.emit({ type: 'eliminated', kart: last });
        this.emit({ type: 'ring', pos: last.pos.clone(), color: 0xff3b3b, size: 8 });
        this.emit({ type: 'msg', text: last.isPlayer ? 'ELIMINATED!' : `${last.driver.name.toUpperCase()} ELIMINATED`, color: '#ff5f5f' });
        this.updateStandings();
      }
      if ((this.cfg.online ? this.humans.every((k) => k.eliminated) : this.player.eliminated) || this.active.length === 1) this.finish();
      return;
    }
    if (f === 'chrono') {
      this.chronoLeft -= dt;
      if (this.chronoLeft <= 0) { this.chronoLeft = 0; this.finish(false); return; }
      if (this.player.finished) this.finish(true);
      return;
    }
    if (this.cfg.online) {
      const humans = this.humans.filter((k) => !k.eliminated);
      if (humans.some((k) => k.finished)) this.doneTimer += dt;
      if ((humans.every((k) => k.finished) && this.doneTimer > 2.5) || this.doneTimer > 30) this.finish();
      return;
    }
    if (this.player.finished) {
      this.doneTimer += dt;
      if (this.doneTimer > 2.5) this.finish();
    }
  }

  setEliminationIn(v: number): void { this.elimTimer = (this.cfg.eliminationEvery ?? 15) - v; }

  get eliminationIn(): number {
    return Math.max(0, (this.cfg.eliminationEvery ?? 15) - this.elimTimer);
  }

  private finish(success?: boolean): void {
    if (this.phase === 'done') return;
    this.phase = 'done';
    const total = this.laps * this.track.lapLength;
    const entries: ResultEntry[] = [...this.karts].sort((a, b) => a.place - b.place).map((k) => {
      let time = k.finishTime, estimated = false;
      if (!k.finished && !k.eliminated) {
        const avg = Math.max(k.raceDist, 1) / Math.max(this.time, 1);
        time = this.cfg.format === 'elimination' ? this.time : this.time + (total - k.raceDist) / Math.max(avg, 5);
        estimated = this.cfg.format !== 'elimination';
      }
      return { driverId: k.driver.id, name: k.driver.name, time, estimated, eliminated: k.eliminated, isPlayer: k.isPlayer, kart: k };
    });
    if (this.cfg.format !== 'elimination') entries.sort((a, b) => a.time - b.time);
    const playerPlace = entries.findIndex((e) => e.isPlayer) + 1;
    const best = this.player.lapTimes.length ? Math.min(...this.player.lapTimes) : undefined;
    this.result = { entries, playerPlace, success, chronoLeft: this.cfg.format === 'chrono' ? this.chronoLeft : undefined, bestLap: best };
  }

  /** Online client: adopt the host's final result. */
  setOutcome(r: RaceResult): void { this.result = r; this.phase = 'done'; }

  get done(): boolean { return this.phase === 'done'; }
  get outcome(): RaceResult | null { return this.result; }
}

/** Per-kind entity behaviour (projectiles home, hazards trigger on contact). */
function stepEntity(race: Race, e: Entity, dt: number): void {
  const t = race.track;
  // Karts frozen by Time Stop are outside time: nothing (not even Samy's own traps) acts on them.
  const touching = (k: Kart, r = e.radius) => !k.eliminated && !k.has('ghost') && !k.has('glide') && !k.has('timestop') &&
    (k.pos.x - e.pos.x) ** 2 + (k.pos.z - e.pos.z) ** 2 < (r + 1) ** 2 && Math.abs(k.pos.y - e.pos.y) < 3;

  switch (e.kind) {
    case 'pad':
      for (const k of race.active) if (touching(k) && k.boostTime < 0.9 && !k.airborne) { k.boost(1.1); if (k.isPlayer) race.emit({ type: 'sfx', name: 'boost' }); }
      return;
    case 'podbox':
      if (Number(e.data.respawn) > 0) { e.data.respawn = Number(e.data.respawn) - dt; return; }
      for (const k of race.active) {
        if (!touching(k)) continue;
        e.data.respawn = 3;
        race.emit({ type: 'burst', pos: e.pos.clone(), color: 0x38bdf8, n: 12 });
        race.givePod(k);
        break;
      }
      return;
    case 'gate':
      if (!e.data.passed) {
        const p = race.player;
        if (Math.abs(t.deltaS(Number(e.data.s), p.hit.s)) < 6 && Math.abs(p.hit.lateral) < e.radius + 2) {
          e.data.passed = 1;
          race.chronoLeft += Number(e.data.bonus);
          race.emit({ type: 'msg', text: `+${Number(e.data.bonus).toFixed(1)}s`, color: '#7dff6a' });
          race.emit({ type: 'sfx', name: 'gate' });
        }
      } else if (Math.abs(t.deltaS(Number(e.data.s), race.player.hit.s)) > t.length * 0.4) {
        e.data.passed = 0; // re-arm for the next lap
      }
      return;
    case 'seeker': case 'frost': case 'mud': case 'web': case 'hackdrone': {
      const hit = t.query(e.pos.x, e.pos.z, e.hint);
      e.hint = hit.index;
      const tgt = e.target && !e.target.eliminated && !e.target.has('cloak') ? e.target : null;
      const decoy = tgt && race.entities.find((d) => d.kind === 'decoy' && d.owner === tgt && !d.dead);
      const aimAt = decoy ? decoy.pos : tgt?.pos;
      const speed = e.kind === 'hackdrone' ? 70 : e.kind === 'frost' ? 75 : 62;
      let aim: THREE.Vector3;
      if (aimAt && aimAt.distanceTo(e.pos) < 55 && e.kind !== 'frost') aim = aimAt.clone().sub(e.pos).setY(0).normalize();
      else aim = t.sample(hit.s + 18, THREE.MathUtils.clamp(hit.lateral, -4, 4)).sub(e.pos).setY(0).normalize();
      e.dir.lerp(aim, 1 - Math.exp(-6 * dt)).normalize();
      e.pos.addScaledVector(e.dir, speed * dt);
      const lim = t.wallAt(hit.index) - 0.8;
      if (Math.abs(hit.lateral) > lim) e.pos.addScaledVector(hit.right, -Math.sign(hit.lateral) * (Math.abs(hit.lateral) - lim));
      e.pos.y = t.heightAt(hit.s) + 1.2;
      if (decoy && decoy.pos.distanceTo(e.pos) < 2.5) { race.emit({ type: 'burst', pos: decoy.pos.clone(), color: 0x7affe0, n: 14 }); race.kill(decoy); race.kill(e); return; }
      for (const k of race.active) {
        if (k === e.owner && e.arm > -0.3) continue;
        if (!touching(k, 1.2)) continue;
        if (k.has('reflect') && e.kind !== 'frost' && e.owner && e.owner !== k) {
          // Reflect Aegis / Repulsor: send it back to its owner.
          e.target = e.owner; e.owner = k; e.arm = 0; e.dir.multiplyScalar(-1);
          race.emit({ type: 'msg', text: 'REFLECTED!', color: '#7fe9ff', kart: k });
          return;
        }
        hitBy(race, e, k);
        race.kill(e);
        return;
      }
      return;
    }
    case 'blade': {
      e.pos.addScaledVector(e.dir, 80 * dt);
      const hit = t.query(e.pos.x, e.pos.z, e.hint);
      e.hint = hit.index;
      e.dir.lerp(t.tangents[hit.index], 0.2).normalize();
      e.pos.y = t.heightAt(hit.s) + 1;
      for (const h of race.entities) {
        if (h.dead || !['mine', 'slick', 'spikes', 'mist', 'barrier', 'spring', 'well', 'trail', 'tumbleweed'].includes(h.kind)) continue;
        if (h.pos.distanceTo(e.pos) < h.radius + 3) { race.emit({ type: 'burst', pos: h.pos.clone(), color: 0xffffff, n: 10 }); race.kill(h); }
      }
      for (const k of race.active) if (k !== e.owner && touching(k, 2)) { k.vel.addScaledVector(t.rights[k.hit.index], (Math.random() < 0.5 ? -1 : 1) * 8); }
      return;
    }
    case 'decoy': {
      const o = e.owner!;
      e.pos.copy(o.pos).addScaledVector(new THREE.Vector3(-o.forward.z, 0, o.forward.x), Number(e.data.side) * 4).addScaledVector(o.forward, -2);
      return;
    }
    case 'mine': {
      if (e.data.bomb) {
        if (e.target) e.pos.copy(e.target.pos).setY(e.target.pos.y + 2.2);
        return;
      }
      if (e.arm > 0) return;
      for (const k of race.active) if (touching(k)) {
        if (race.strike(k, e.owner, 'bust')) k.nitro = 0;
        race.emit({ type: 'ring', pos: e.pos.clone(), color: 0xff5a1f, size: 5 });
        race.kill(e);
        return;
      }
      return;
    }
    case 'slick':
      if (e.arm > 0) return;
      for (const k of race.active) if (touching(k) && !k.airborne) { race.strike(k, e.owner, 'bust'); race.kill(e); return; }
      return;
    case 'spikes':
      if (e.arm > 0) return;
      for (const k of race.active) if (k !== e.owner && touching(k)) { k.addFx('grip', 4, 0.45); k.addFx('speedcap', 4, 0.8); k.hurt(4 * dt * 60 * 0.1); }
      return;
    case 'mist':
      for (const k of race.active) if (k !== e.owner && touching(k)) { k.addFx('blind', 1.2, 2); k.hurt(10 * dt); }
      return;
    case 'barrier':
      for (const k of race.active) {
        if (!touching(k, e.radius + 0.4) || k.has('ghost')) continue;
        const n = k.pos.clone().sub(e.pos).setY(0).normalize();
        k.pos.copy(e.pos).addScaledVector(n, e.radius + RADIUS + 0.5).setY(k.pos.y);
        const into = -(k.vel.x * n.x + k.vel.z * n.z);
        if (into > 0) { k.vel.addScaledVector(n, into * 1.4); k.vel.multiplyScalar(0.5); if (into > 14) race.strike(k, e.owner, 'bust'); else k.hurt(into * 1.2); }
      }
      return;
    case 'spring':
      if (e.arm > 0) return;
      for (const k of race.active) if (touching(k) && !k.airborne) { k.vy = 14; k.airborne = true; k.speed *= 0.6; k.vel.multiplyScalar(0.6); race.emit({ type: 'sfx', name: 'spring' }); race.kill(e); return; }
      return;
    case 'well':
      for (const k of race.active) {
        if (k === e.owner || k.has('ghost') || k.has('timestop')) continue;
        const d = k.pos.distanceTo(e.pos);
        if (d < e.radius) {
          const pull = k.pos.clone().sub(e.pos).setY(0).normalize().multiplyScalar(-18 * dt * (1 - d / e.radius));
          k.vel.add(pull.multiplyScalar(10));
          k.addFx('speedcap', 0.3, 0.6);
        }
      }
      return;
    case 'trail': {
      const flavour = String(e.data.flavour);
      for (const k of race.active) {
        if (k === e.owner || !touching(k)) continue;
        if (flavour === 'heat' || flavour === 'inferno' || flavour === 'phosphor') { k.addFx('burn', 2.5, flavour === 'phosphor' ? 14 : 9, e.owner); k.addFx('speedcap', 1, 0.85); }
        else if (flavour === 'bramble') k.addFx('speedcap', 3, 0.6);
        else if (flavour === 'hydro') { k.addFx('grip', 3, 0.25); }
      }
      return;
    }
    case 'container': {
      // Crane cycle: warn (shadow) → drop → sit as obstacle → lift.
      e.data.timer = Number(e.data.timer) - dt;
      const s = Number(e.data.s);
      if (e.data.state === 0) {
        // Hanging under the gantry: the trolley carries it across to the lane it will drop on.
        const target = t.sample(s, Number(e.data.lane));
        const d = target.clone().sub(e.pos).setY(0), len = d.length();
        if (len > 1e-3) e.pos.addScaledVector(d, Math.min(1, (9 * dt) / len));
        if (Number(e.data.timer) <= 0) { e.data.state = 1; e.data.timer = 1.4; e.pos.copy(target); }
      } else if (e.data.state === 1) {
        e.data.y = Math.max(0, Number(e.data.y) - 40 * dt * (1.4 - Number(e.data.timer)));
        if (Number(e.data.timer) <= 0 || Number(e.data.y) <= 0) {
          e.data.state = 2; e.data.timer = 5; e.data.y = 0;
          race.emit({ type: 'ring', pos: e.pos.clone(), color: 0xf43f5e, size: 6 });
          for (const k of race.active) if (touching(k, 3)) race.strike(k, undefined, 'bust');
        }
      } else if (e.data.state === 2) {
        for (const k of race.active) {
          if (!touching(k, 2.6) || k.has('ghost')) continue;
          const n = k.pos.clone().sub(e.pos).setY(0).normalize();
          k.pos.copy(e.pos).addScaledVector(n, 2.6 + RADIUS).setY(k.pos.y);
          const into = -(k.vel.x * n.x + k.vel.z * n.z);
          if (into > 0) { k.vel.addScaledVector(n, into * 1.3); k.vel.multiplyScalar(0.6); k.hurt(into); }
        }
        if (Number(e.data.timer) <= 0) { e.data.state = 3; e.data.timer = 1.5; }
      } else if (e.data.state === 3) {
        e.data.y = Math.min(30, Number(e.data.y) + 25 * dt);
        if (Number(e.data.timer) <= 0) {
          e.data.state = 0; e.data.timer = 4 + Math.random() * 4; e.data.y = 30;
          e.data.lane = (Math.random() * 2 - 1) * (t.halfWidthAt(t.indexAt(s)) - 3);
        }
      }
      return;
    }
    case 'tumbleweed': {
      const s = Number(e.data.s);
      const i = t.indexAt(s);
      const w = t.wallAt(i) - 2;
      const ph = race.time * 0.25 + Number(e.data.phase);
      const lat = Math.sin(ph) * w;
      e.pos.copy(t.sample(s, lat)).setY(t.heightAt(s) + 1.2);
      for (const k of race.active) if (touching(k, 1.3) && k.bumpCooldown <= 0) { k.speed *= 0.7; k.vel.multiplyScalar(0.7); k.hurt(8); k.bumpCooldown = 1; }
      return;
    }
  }
}

function hitBy(race: Race, e: Entity, k: Kart): void {
  switch (e.kind) {
    case 'seeker': race.strike(k, e.owner, 'bust'); break;
    case 'frost':
      if (!k.protectedNow && !k.has('reflect')) { k.addFx('grip', 2.5, 0.12); k.addFx('wobble', 2.5, 0.6); k.hurt(10); race.emit({ type: 'burst', pos: k.pos.clone(), color: 0xbff4ff, n: 16 }); }
      else race.strike(k, e.owner, 'hurt', 0);
      break;
    case 'mud':
      if (!k.protectedNow) { k.addFx('blind', 4, 1); race.emit({ type: 'burst', pos: k.pos.clone(), color: 0x7a5230, n: 16 }); }
      break;
    case 'web':
      if (!k.protectedNow) { k.addFx('nonitro', 5); k.addFx('nodrift', 5); k.addFx('speedcap', 5, 0.85); k.cancelDrift(); race.emit({ type: 'burst', pos: k.pos.clone(), color: 0xffffff, n: 14 }); }
      break;
    case 'hackdrone':
      // Red laser from the drone erases the stored power-ups.
      race.emit({ type: 'beam', from: e.pos.clone(), to: k.pos.clone().setY(k.pos.y + 1), color: 0xff2a3a });
      if (!k.protectedNow) { k.slots = []; k.capacity = 1; race.emit({ type: 'msg', text: k.isPlayer ? 'POWER-UPS HACKED!' : `${k.driver.name.toUpperCase()} HACKED`, color: '#3ff2ff' }); }
      break;
  }
}
