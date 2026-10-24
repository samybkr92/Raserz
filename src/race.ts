import * as THREE from 'three';
import { DRIVERS, RACE, ITEMS, type DriverDef, type ItemId } from './content';
import { Kart, DRIFT_COLORS, type Controls, emptyControls } from './kart';
import { Track } from './track';
import type { TrackDef } from './tracks';
import { AIDriver } from './ai';
import { Effects } from './effects';
import type { Audio } from './audio';
import { toon, addOutline } from './materials';

export type RacePhase = 'countdown' | 'racing' | 'finished';

interface Orb { mesh: THREE.Mesh; pos: THREE.Vector3; dir: THREE.Vector3; owner: Kart; target: Kart | null; life: number; hint: number }
interface Slick { mesh: THREE.Mesh; pos: THREE.Vector3; owner: Kart; arm: number; life: number }
interface Bolt { mesh: THREE.Mesh; life: number }

export interface RaceResult { name: string; color: number; time: number; isPlayer: boolean; estimated: boolean }

const COUNTDOWN = 3.6;

export class Race {
  readonly scene = new THREE.Group();
  readonly track: Track;
  readonly karts: Kart[] = [];
  readonly player: Kart;
  readonly effects = new Effects();
  private readonly ais: AIDriver[] = [];
  private autopilot: AIDriver | null = null;
  private readonly orbs: Orb[] = [];
  private readonly slicks: Slick[] = [];
  private readonly bolts: Bolt[] = [];
  private readonly audio: Audio;
  private readonly orbGeo = new THREE.IcosahedronGeometry(0.75, 1);
  private readonly orbMat = new THREE.MeshBasicMaterial({ color: 0xc35cff });
  private readonly slickGeo = new THREE.CylinderGeometry(2.1, 2.3, 0.12, 20);
  private readonly slickMat = toon(0x7dff6a, { emissive: 0x1f6b14 });
  phase: RacePhase = 'countdown';
  countdown = COUNTDOWN;
  time = 0;
  private finishDelay = 0;
  private firstThrottleAt = -1;
  private readonly baseSkill: number;
  /** Short messages for the HUD ("Frozen!", "Blocked!", ...). */
  onMessage: (text: string, color?: string) => void = () => {};
  onCountdown: (n: number) => void = () => {};

  constructor(trackDef: TrackDef, playerDriver: DriverDef, audio: Audio, difficulty = 1) {
    this.audio = audio;
    this.baseSkill = 0.9 + difficulty * 0.06;
    this.track = new Track(trackDef);
    this.scene.add(this.track.group, this.effects.group);

    // Player plus everyone else on the roster.
    const rivals = DRIVERS.filter((d) => d.id !== playerDriver.id);
    const grid: DriverDef[] = [...rivals.slice(0, 4), playerDriver, ...rivals.slice(4)];
    grid.forEach((def, i) => {
      const k = new Kart(def, def === playerDriver);
      const row = Math.floor(i / 2), col = i % 2;
      k.placeAt(this.track, -8 - row * 7.5 - col * 2.5, col ? 4.2 : -4.2);
      this.karts.push(k);
      this.scene.add(k.root);
      if (!k.isPlayer) this.ais.push(new AIDriver(k, i * 0.37, this.baseSkill - 0.02 + (i % 3) * 0.015));
    });
    this.player = this.karts.find((k) => k.isPlayer)!;
    this.updateStandings();
  }

  get playerResultPlace(): number {
    return this.player.place;
  }

  update(dt: number, input: Controls): void {
    this.track.update(dt, this.time);
    this.effects.update(dt);

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const after = Math.ceil(this.countdown);
      if (after !== before && after > 0 && after <= 3) this.onCountdown(after);
      // Rocket start: press gas in the last moment before GO.
      if (input.throttle > 0.5 && this.firstThrottleAt < 0) this.firstThrottleAt = this.countdown;
      if (input.throttle <= 0) this.firstThrottleAt = -1;
      if (this.countdown <= 0) {
        this.phase = 'racing';
        this.onCountdown(0);
        if (this.firstThrottleAt >= 0 && this.firstThrottleAt < 0.9) {
          this.player.boost(1.1);
          this.audio.boost();
          this.onMessage('ROCKET START!', '#ffd23f');
        }
        for (const ai of this.ais) if (Math.random() < 0.4) ai.kart.boost(0.8);
      }
      for (const k of this.karts) k.update(0, emptyControls(), this.track);
      return;
    }

    this.time += dt;
    const controls = new Map<Kart, Controls>();
    // After the flag the player's kart drives itself for a victory lap.
    if (this.player.finished && !this.autopilot) this.autopilot = new AIDriver(this.player, 0.5, this.baseSkill);
    controls.set(this.player, this.autopilot ? this.autopilot.think(dt, this.track, this.karts, this.player, 0.85) : input);
    for (const ai of this.ais) controls.set(ai.kart, ai.think(dt, this.track, this.karts, this.player, this.baseSkill));

    for (const k of this.karts) {
      const c = controls.get(k)!;
      if (k.finished) { c.throttle = Math.min(c.throttle, 0.7); c.item = false; c.power = false; }
      this.applyMagnet(k, c);
      if (c.item && k.item && k.itemRoll <= 0) this.useItem(k);
      if (c.power && k.power >= 1 && !k.finished) this.usePower(k);
      const wasDrift = k.driftLevel;
      const wasBoost = k.boostTime;
      k.update(dt, c, this.track);
      if (k.isPlayer && wasDrift > 0 && !k.drifting && k.boostTime > wasBoost) this.audio.boost();
      this.emitKartFx(k);
    }

    this.collideKarts();
    this.checkPads();
    this.checkItemBoxes();
    this.updateOrbs(dt);
    this.updateSlicks(dt);
    this.updateBolts(dt);
    this.updateStandings();

    if (this.player.finished) {
      this.finishDelay += dt;
      if (this.finishDelay > 3 && this.phase === 'racing') this.phase = 'finished';
    }
  }

  private emitKartFx(k: Kart): void {
    const fx = this.effects;
    const back = k.pos.clone().addScaledVector(k.forward, -1.3);
    const right = new THREE.Vector3(-k.forward.z, 0, k.forward.x);
    if (k.drifting && k.driftLevel > 0 && Math.random() < 0.8) {
      for (const side of [-1, 1]) fx.spark(back.clone().addScaledVector(right, side * 1.0).setY(0.3), DRIFT_COLORS[k.driftLevel], 3);
    }
    if ((k.drifting || !k.onRoad) && Math.abs(k.speed) > 8 && Math.random() < 0.5) {
      fx.dust(back.clone().addScaledVector(right, (Math.random() - 0.5) * 2), k.onRoad ? 0xe8e8f0 : this.track.def.palette.shoulder);
    }
    if (k.wallHitTime > 0.2) fx.spark(k.pos.clone().setY(0.8), 0xffe14d, 6, 3);
    if (k.freezeTime > 0 && Math.random() < 0.3) fx.spark(k.pos.clone().setY(1.5), 0xbff4ff, 3);
  }

  private applyMagnet(k: Kart, c: Controls): void {
    if (k.magnetTime <= 0) return;
    const target = this.karts.filter((o) => o !== k && o.raceDist > k.raceDist).sort((a, b) => a.raceDist - b.raceDist)[0];
    if (!target) return;
    const desired = Math.atan2(target.pos.x - k.pos.x, target.pos.z - k.pos.z);
    let diff = desired - k.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    c.steer = THREE.MathUtils.clamp(c.steer * 0.3 + -diff * 2.2, -1, 1);
    c.throttle = 1;
    if (Math.random() < 0.5) this.effects.spark(k.pos.clone().setY(1.2), 0xff5fa2, 2);
  }

  private collideKarts(): void {
    const n = this.karts.length;
    const rad = 1.3;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const a = this.karts[i], b = this.karts[j];
      if (a.phaseTime > 0 || b.phaseTime > 0) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 > (rad * 2) ** 2 || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d, nz = dz / d;
      const push = (rad * 2 - d) / 2;
      a.pos.x -= nx * push; a.pos.z -= nz * push;
      b.pos.x += nx * push; b.pos.z += nz * push;
      const vrel = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
      if (vrel < 0) {
        const jImp = (-(1.4) * vrel) / 2;
        a.vel.x -= nx * jImp; a.vel.z -= nz * jImp;
        b.vel.x += nx * jImp; b.vel.z += nz * jImp;
        if ((a.isPlayer || b.isPlayer) && -vrel > 4) this.audio.blip(120, 0.12, 'square', 0.2, -40);
      }
      if (a.blazeTime > 0 && b.spinOut()) this.hitFx(b, a, true);
      if (b.blazeTime > 0 && a.spinOut()) this.hitFx(a, b, true);
    }
  }

  private checkPads(): void {
    for (const pad of this.track.boostPads) {
      for (const k of this.karts) {
        const dx = k.pos.x - pad.pos.x, dz = k.pos.z - pad.pos.z;
        if (dx * dx + dz * dz < 3.6 * 3.6 && k.boostTime < 0.9) {
          k.boost(1.1);
          if (k.isPlayer) this.audio.boost();
        }
      }
    }
  }

  private checkItemBoxes(): void {
    for (const slot of this.track.itemSlots) {
      if (!slot.mesh.visible) continue;
      for (const k of this.karts) {
        const dx = k.pos.x - slot.pos.x, dz = k.pos.z - slot.pos.z;
        if (dx * dx + dz * dz > 2.4 * 2.4) continue;
        slot.mesh.visible = false;
        slot.respawn = 2.5;
        this.effects.burst(slot.pos.clone().setY(1.2), 0xffd23f, 14);
        if (!k.item && !k.finished) {
          k.item = this.rollItem(k);
          k.itemRoll = 1.0;
          if (k.isPlayer) this.audio.pickup();
        }
        break;
      }
    }
  }

  private rollItem(k: Kart): ItemId {
    // Leaders get defensive items; the back of the pack gets catch-up tools.
    const f = (k.place - 1) / Math.max(this.karts.length - 1, 1);
    const w: Record<ItemId, number> = {
      nitro: 2 + 3 * f, shock: 1 + 3 * f, slick: 4 - 3 * f, shield: 3 - 2 * f,
    };
    let r = Math.random() * Object.values(w).reduce((a, b) => a + b, 0);
    for (const id of Object.keys(w) as ItemId[]) {
      r -= w[id];
      if (r <= 0) return id;
    }
    return 'nitro';
  }

  private useItem(k: Kart): void {
    const item = k.item!;
    k.item = null;
    if (k.isPlayer) this.onMessage(ITEMS[item].name.toUpperCase(), '#ffffff');
    switch (item) {
      case 'nitro':
        k.boost(1.6, 1.05);
        if (k.isPlayer) this.audio.boost();
        break;
      case 'shield':
        k.shieldTime = 8;
        break;
      case 'slick': {
        const pos = k.pos.clone().addScaledVector(k.forward, -3.2);
        const mesh = new THREE.Mesh(this.slickGeo, this.slickMat);
        mesh.position.set(pos.x, 0.08, pos.z);
        this.scene.add(mesh);
        this.slicks.push({ mesh, pos, owner: k, arm: 0.6, life: 40 });
        break;
      }
      case 'shock': {
        const ahead = this.karts
          .filter((o) => o !== k && o.raceDist > k.raceDist && o.raceDist - k.raceDist < 220 && !o.finished)
          .sort((a, b) => a.raceDist - b.raceDist)[0] ?? null;
        const mesh = new THREE.Mesh(this.orbGeo, this.orbMat);
        addOutline(mesh, 0.12);
        const pos = k.pos.clone().addScaledVector(k.forward, 2.6).setY(1);
        mesh.position.copy(pos);
        this.scene.add(mesh);
        this.orbs.push({ mesh, pos, dir: k.forward.clone(), owner: k, target: ahead, life: 7, hint: k.hit.index });
        if (k.isPlayer) this.audio.blip(520, 0.25, 'sawtooth', 0.2, 300);
        break;
      }
    }
  }

  private usePower(k: Kart): void {
    k.power = 0;
    const fx = this.effects;
    if (k.isPlayer) this.audio.power();
    switch (k.def.power) {
      case 'blaze':
        k.blazeTime = 2.6;
        k.boost(2.6, 1.15);
        fx.burst(k.pos.clone().setY(1), 0xff5a1f, 30);
        break;
      case 'frost':
        fx.ring(k.pos, 0x9fe8ff, 26, 0.7);
        fx.burst(k.pos.clone().setY(1), 0xbff4ff, 30);
        for (const o of this.karts) {
          if (o === k || o.pos.distanceTo(k.pos) > 26) continue;
          if (o.freeze(1.8)) this.reportHit(o, k, 'FROZEN!', '#9fe8ff');
        }
        break;
      case 'magnet':
        k.magnetTime = 2.8;
        k.boost(2.8, 1.1);
        break;
      case 'phase':
        k.phaseTime = 4;
        k.boost(1.0);
        break;
      case 'quake':
        k.boost(0.6);
        fx.ring(k.pos, 0xffd23f, 15, 0.5);
        fx.dust(k.pos, 0xd9b27a, 24);
        for (const o of this.karts) {
          if (o === k || o.pos.distanceTo(k.pos) > 15) continue;
          if (o.spinOut()) this.hitFx(o, k, true);
        }
        break;
      case 'storm':
        for (const o of this.karts) {
          if (o === k || o.raceDist <= k.raceDist || o.finished) continue;
          this.lightning(o);
          if (o.spinOut()) this.hitFx(o, k, true);
        }
        break;
    }
    if (k.isPlayer) this.onMessage(k.def.name.toUpperCase() + ' POWER!', '#ffd23f');
  }

  private lightning(target: Kart): void {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.6, 40, 6, 8, true),
      new THREE.MeshBasicMaterial({ color: 0xfff27a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    // Jag the bolt so it reads as lightning, not a pole.
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setX(i, pos.getX(i) + Math.sin(y * 1.7) * 0.8);
      pos.setZ(i, pos.getZ(i) + Math.cos(y * 2.3) * 0.6);
    }
    mesh.position.set(target.pos.x, 20, target.pos.z);
    this.scene.add(mesh);
    this.bolts.push({ mesh, life: 0.35 });
    this.effects.burst(target.pos.clone().setY(1), 0xfff27a, 16);
  }

  /** fromPower: superpower hits don't refill the meter (prevents chain-casting). */
  private hitFx(victim: Kart, attacker: Kart, fromPower = false): void {
    this.effects.burst(victim.pos.clone().setY(1), 0xff5fa2, 20);
    if (!fromPower) attacker.power = Math.min(1, attacker.power + RACE.powerFillPerItemHit);
    this.reportHit(victim, attacker, 'SPUN OUT!', '#ff5fa2');
  }

  private reportHit(victim: Kart, attacker: Kart, text: string, color: string): void {
    if (victim.isPlayer) { this.onMessage(text, color); this.audio.hit(); }
    else if (attacker.isPlayer) { this.onMessage('HIT ' + victim.def.name.toUpperCase() + '!', '#7dff6a'); this.audio.blip(880, 0.15, 'triangle', 0.25); }
  }

  private updateOrbs(dt: number): void {
    for (let i = this.orbs.length - 1; i >= 0; i--) {
      const o = this.orbs[i];
      o.life -= dt;
      const hit = this.track.query(o.pos.x, o.pos.z, o.hint);
      o.hint = hit.index;
      let aim: THREE.Vector3;
      if (o.target && !o.target.finished && o.target.pos.distanceTo(o.pos) < 45) {
        aim = o.target.pos.clone().sub(o.pos).setY(0).normalize();
      } else {
        aim = this.track.sample(hit.s + 16, THREE.MathUtils.clamp(hit.lateral, -4, 4)).sub(o.pos).setY(0).normalize();
      }
      o.dir.lerp(aim, 1 - Math.exp(-6 * dt)).normalize();
      o.pos.addScaledVector(o.dir, 52 * dt);
      const h2 = this.track.query(o.pos.x, o.pos.z, o.hint);
      const lim = this.track.wallLateral - 0.8;
      if (Math.abs(h2.lateral) > lim) o.pos.addScaledVector(h2.right, -Math.sign(h2.lateral) * (Math.abs(h2.lateral) - lim));
      o.pos.y = 1 + Math.sin(this.time * 12) * 0.15;
      o.mesh.position.copy(o.pos);
      o.mesh.rotation.y += dt * 8;
      if (Math.random() < 0.7) this.effects.spark(o.pos, 0xd99bff, 1.5);

      let done = o.life <= 0;
      for (const k of this.karts) {
        if (k === o.owner && o.life > 6.6) continue;
        if (k.pos.distanceTo(o.pos.clone().setY(0)) < 2.2) {
          if (k.spinOut()) this.hitFx(k, o.owner);
          else this.effects.burst(k.pos.clone().setY(1), 0x7fe9ff, 12);
          done = true;
          break;
        }
      }
      if (done) {
        this.scene.remove(o.mesh);
        this.orbs.splice(i, 1);
      }
    }
  }

  private updateSlicks(dt: number): void {
    for (let i = this.slicks.length - 1; i >= 0; i--) {
      const s = this.slicks[i];
      s.life -= dt;
      s.arm -= dt;
      s.mesh.scale.setScalar(1 + Math.sin(this.time * 4 + i) * 0.04);
      let done = s.life <= 0;
      for (const k of this.karts) {
        if (k === s.owner && s.arm > 0) continue;
        if (k.hop > 0.5) continue;
        const dx = k.pos.x - s.pos.x, dz = k.pos.z - s.pos.z;
        if (dx * dx + dz * dz < 2.4 * 2.4) {
          if (k.spinOut()) this.hitFx(k, s.owner);
          done = true;
          break;
        }
      }
      if (done) {
        this.scene.remove(s.mesh);
        this.slicks.splice(i, 1);
      }
    }
  }

  private updateBolts(dt: number): void {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      (b.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.life / 0.35);
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        b.mesh.geometry.dispose();
        (b.mesh.material as THREE.Material).dispose();
        this.bolts.splice(i, 1);
      }
    }
  }

  private updateStandings(): void {
    const total = RACE.laps * this.track.length;
    for (const k of this.karts) {
      if (!k.finished && k.raceDist >= total) {
        k.finished = true;
        k.finishTime = this.time;
        k.item = null;
        if (k.isPlayer) this.onMessage('FINISH!', '#ffd23f');
      }
    }
    const order = [...this.karts].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTime - b.finishTime;
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      return b.raceDist - a.raceDist;
    });
    order.forEach((k, i) => (k.place = i + 1));
  }

  results(): RaceResult[] {
    const total = RACE.laps * this.track.length;
    return [...this.karts]
      .map((k) => {
        let time = k.finishTime, estimated = false;
        if (!k.finished) {
          const avg = Math.max(k.raceDist, 1) / Math.max(this.time, 1);
          time = this.time + (total - k.raceDist) / Math.max(avg, 5);
          estimated = true;
        }
        return { name: k.def.name, color: k.def.colors.body, time, isPlayer: k.isPlayer, estimated };
      })
      .sort((a, b) => a.time - b.time);
  }

  dispose(): void {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
  }
}
