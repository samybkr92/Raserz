// Kart physics + race state. Rendering lives in src/gfx/kartView.ts.
import * as THREE from 'three';
import type { DriverDef, CarDef } from '../data/roster';
import type { PodId } from '../data/powerups';
import type { PowerClass, StatKey } from '../data/economy';
import type { Surface } from '../data/tracks';
import { Track, newHit } from './track';

export interface Controls {
  throttle: number;
  steer: number;
  drift: boolean;
  nitro: boolean; // edge
  item: boolean; // edge
  ult: boolean; // edge
}
export const noControls = (): Controls => ({ throttle: 0, steer: 0, drift: false, nitro: false, item: false, ult: false });

export interface KartSetup {
  driver: DriverDef;
  car: CarDef;
  cls: PowerClass;
  levels: Record<StatKey, number>;
  cosmetics: Record<string, string>;
  isPlayer: boolean;
  /** Driver outfit (0..3). */
  skin?: number;
  /** AI skill 0.85..1.1 (ignored for the player). */
  skill: number;
  /** Driven by another human over the network (online races). */
  remote?: boolean;
  /** Display name for online players. */
  tag?: string;
}

/** Named status effects with remaining time and a strength value. */
export type FxName =
  | 'timestop' | 'shrink' | 'wobble' | 'itemlock' | 'blind' | 'speedcap' | 'grip' | 'nonitro' | 'nodrift'
  | 'ghost' | 'wallghost' | 'invuln' | 'reflect' | 'glide' | 'zerog' | 'burn' | 'tether' | 'tesla' | 'cloak'
  | 'absorb' | 'drones' | 'decoy' | 'aura' | 'ram' | 'chute' | 'stuck' | 'draft';
export interface Fx { t: number; v: number; src?: Kart }

export const SURFACE: Record<Surface, { grip: number; speed: number; dust: number }> = {
  asphalt: { grip: 1, speed: 1, dust: 0 },
  wet: { grip: 0.8, speed: 0.99, dust: 0.2 },
  cobble: { grip: 0.92, speed: 0.98, dust: 0.1 },
  dirt: { grip: 0.86, speed: 0.97, dust: 1 },
  sand: { grip: 0.8, speed: 0.94, dust: 1 },
  snow: { grip: 0.72, speed: 0.95, dust: 0.8 },
};

const G = 24;
const DRIFT_LEVELS = [0.8, 1.7, 2.8];
const DRIFT_BOOST = [0, 0.7, 1.15, 1.7];
export const DRIFT_COLORS = [0xffffff, 0x3fb6ff, 0xff9a1f, 0xc35cff];
export const RADIUS = 1.4;
export const ULT_SECONDS = 5;

export class Kart {
  readonly id: number;
  readonly setup: KartSetup;
  readonly isPlayer: boolean;
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  heading = 0;
  speed = 0;
  vy = 0;
  airborne = false;
  airTime = 0;
  landImpact = 0;
  onRoad = true;
  surface: Surface = 'asphalt';
  pitch = 0;
  roll = 0;
  steerVis = 0;

  drifting = false;
  driftDir = 0;
  driftTime = 0;
  driftLevel = 0;

  nitro = 0.34; // 0..1, three bars
  boostTime = 0;
  /** Seconds spent in another car's slipstream (the tow kicks in after 0.6 s). */
  draftT = 0;
  /** Throttle applied this step (the view pops a backfire when it's lifted at speed). */
  throttleIn = 0;
  boostMul = 1;

  ult = 0; // charge 0..1
  ultLapUsed = -1;
  ultTime = 0; // active seconds remaining
  ultWindup = 0; // pre-activation cue (Samy)

  slots: PodId[] = [];
  capacity = 1;
  podCharge = 0;

  damage = 0;
  bustTime = 0;
  bustTotal = 0;
  readonly fx = new Map<FxName, Fx>();

  readonly hit = newHit();
  raceDist = 0;
  private lastS = 0;
  lap = 0;
  lapStart = 0;
  lapTimes: number[] = [];
  finished = false;
  finishTime = 0;
  eliminated = false;
  place = 1;
  wallHit = 0;
  bumpCooldown = 0;
  hitsLanded = 0;
  /** Active trail emitters (heat, inferno, phosphor, bramble, hydro). */
  trails: { flavour: string; t: number; gap: number }[] = [];
  /** Scratch state for abilities (pulse timers etc.). */
  data: Record<string, number> = {};

  // Derived handling numbers.
  readonly topSpeed: number;
  readonly accel: number;
  readonly turnRate: number;
  readonly grip: number;
  readonly armor: number;
  readonly mass: number;

  constructor(id: number, setup: KartSetup) {
    this.id = id;
    this.setup = setup;
    this.isPlayer = setup.isPlayer;
    const { levels: lv, car, driver, cls } = setup;
    const talent = 1 + (driver.stat - 350) * 0.0015;
    const ai = setup.isPlayer ? 1 : setup.skill;
    this.topSpeed = (19 + cls * 0.021 + lv.speed * 1.1) * (car.feel.speed ?? 1) * ai;
    this.accel = (14 + cls * 0.012 + lv.accel * 1.4) * car.feel.accel * talent;
    this.turnRate = 2.15 * (1 + lv.handling * 0.04) * car.feel.handling * talent;
    this.grip = 8.5 * (1 + lv.handling * 0.05);
    this.armor = lv.armor;
    this.mass = car.feel.weight;
  }

  get driver(): DriverDef { return this.setup.driver; }

  get forward(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  has(name: FxName): boolean {
    return (this.fx.get(name)?.t ?? 0) > 0;
  }

  fxv(name: FxName, fallback = 0): number {
    const f = this.fx.get(name);
    return f && f.t > 0 ? f.v : fallback;
  }

  addFx(name: FxName, t: number, v = 1, src?: Kart): void {
    const cur = this.fx.get(name);
    if (!cur || cur.t < t) this.fx.set(name, { t, v, src });
    else if (cur && name === 'speedcap') cur.v = Math.min(cur.v, v);
  }

  get busted(): boolean { return this.bustTime > 0; }
  get protectedNow(): boolean { return this.has('invuln') || this.has('ghost') || this.has('wallghost'); }

  /** Max speed after class, boosts, surface and status effects. */
  get maxSpeed(): number {
    let m = this.topSpeed * SURFACE[this.surface].speed;
    if (!this.onRoad && !this.has('glide') && !this.has('wallghost')) m *= 0.6;
    if (this.boostTime > 0) m *= 1.3 * this.boostMul;
    if (this.has('shrink')) m *= 0.7;
    if (this.has('speedcap')) m *= this.fxv('speedcap');
    if (this.has('chute')) m *= 0.62;
    if (this.has('draft')) m *= 1.06;
    if (!this.isPlayer && this.data.band) m *= this.data.band;
    return m;
  }

  placeAt(track: Track, s: number, lateral: number): void {
    const p = track.sample(s, lateral);
    const t = track.tangents[track.indexAt(s)];
    this.pos.copy(p);
    this.heading = Math.atan2(t.x, t.z);
    this.vel.set(0, 0, 0);
    this.speed = 0;
    track.query(p.x, p.z, -1, this.hit);
    this.lastS = this.hit.s;
    this.raceDist = s < 0 ? s : track.deltaS(0, this.hit.s);
  }

  boost(seconds: number, mul = 1): void {
    this.boostTime = Math.max(this.boostTime, seconds);
    this.boostMul = Math.max(this.boostTime > seconds ? this.boostMul : 1, mul);
  }

  /** Knock the driver out of the car. Returns false when blocked. */
  bust(seconds = 1.5): boolean {
    if (this.busted || this.has('invuln') || this.has('ghost')) return false;
    if (this.has('absorb')) { this.fx.get('absorb')!.v += 1; return false; }
    const shield = this.fx.get('reflect');
    if (shield && shield.t > 0) { shield.t = 0; return false; }
    const recover = (1 - this.armor * 0.04);
    this.bustTotal = this.bustTime = seconds * recover;
    this.cancelDrift();
    this.boostTime = 0;
    this.damage = 0;
    return true;
  }

  /** Chip damage; armor soaks some. Full damage = bust. */
  hurt(amount: number): boolean {
    if (this.protectedNow || this.busted) return false;
    if (this.has('absorb')) { this.fx.get('absorb')!.v += amount / 40; return false; }
    this.damage += amount * (1 - this.armor * 0.08);
    if (this.damage >= 100) return this.bust();
    return false;
  }

  cancelDrift(): void {
    this.drifting = false;
    this.driftTime = 0;
    this.driftLevel = 0;
  }

  update(dt: number, c: Controls, track: Track, raceTime: number): void {
    // Timers.
    for (const f of this.fx.values()) f.t = Math.max(0, f.t - dt);
    this.boostTime = Math.max(0, this.boostTime - dt);
    this.wallHit = Math.max(0, this.wallHit - dt);
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    this.landImpact = Math.max(0, this.landImpact - dt * 3);
    if (this.podCharge > 0) this.podCharge = Math.max(0, this.podCharge - dt);
    if (this.ultTime > 0) this.ultTime = Math.max(0, this.ultTime - dt);

    if (this.has('timestop')) return;

    const busted = this.bustTime > 0;
    if (busted) this.bustTime = Math.max(0, this.bustTime - dt);
    const zeroG = this.has('zerog');
    const glide = this.has('glide');
    let steer = busted || this.finished && !this.isPlayer ? 0 : c.steer;
    const throttle = busted ? 0 : c.throttle;
    this.throttleIn = throttle;
    if (this.has('wobble')) steer += Math.sin(raceTime * 9 + this.id) * this.fxv('wobble');
    steer = THREE.MathUtils.clamp(steer, -1, 1);

    track.query(this.pos.x, this.pos.z, this.hit.index, this.hit);
    const i = this.hit.index;
    const half = track.halfWidthAt(i);
    this.onRoad = Math.abs(this.hit.lateral) <= half + 1.2;
    this.surface = track.surfaces[i];
    const surf = SURFACE[this.surface];

    const fwd = this.forward;
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    this.speed = this.vel.x * fwd.x + this.vel.z * fwd.z;
    let lateral = this.vel.x * right.x + this.vel.z * right.z;
    const max = this.maxSpeed;
    const traction = this.airborne || zeroG ? 0 : 1;

    // Nitro: tap to burn one bar.
    if (c.nitro && !busted && this.nitro >= 0.33 && !this.has('nonitro')) {
      this.nitro -= 0.33;
      this.boost(1.3, 1.08);
    }

    // Longitudinal.
    if (traction) {
      if (this.boostTime > 0) this.speed += this.accel * 2.2 * dt;
      else if (throttle > 0) {
        const a = this.accel * (this.speed < max * 0.5 ? 1.25 : 1);
        if (this.speed < max * throttle) this.speed += a * throttle * dt;
      } else if (throttle < 0) {
        if (this.speed > 0.5) this.speed -= 34 * -throttle * dt;
        else this.speed = Math.max(this.speed - this.accel * 0.6 * -throttle * dt, -9);
      }
      this.speed -= this.speed * (throttle === 0 ? 0.8 : 0.12) * dt;
      if (this.speed > max) this.speed = Math.max(max, this.speed - (this.speed - max) * 3 * dt - 5 * dt);
      // Hills: gravity along the slope (softened for arcade feel).
      const slope = (track.heightAt(this.hit.s + 2) - track.heightAt(this.hit.s - 2)) / 4;
      const along = fwd.x * this.hit.tangent.x + fwd.z * this.hit.tangent.z;
      this.speed -= G * slope * along * 0.45 * dt;
    }
    if (busted) this.speed *= Math.exp(-3.5 * dt);
    if (glide) this.speed = Math.max(this.speed, max * 0.95);

    // Drift.
    const canDrift = !busted && !this.airborne && !this.has('nodrift');
    if (canDrift && c.drift && !this.drifting && Math.abs(steer) > 0.25 && this.speed > 12) {
      this.drifting = true;
      this.driftDir = Math.sign(steer);
      this.driftTime = 0;
      if (!this.airborne) { this.vy = 3.2; this.airborne = true; }
    }
    if (this.drifting && (!c.drift || this.speed < 8 || !canDrift && !this.airborne)) {
      const lvl = this.driftLevel;
      this.cancelDrift();
      if (lvl > 0) this.boost(DRIFT_BOOST[lvl], 1 + lvl * 0.03);
    }

    // Steering.
    const handling = (this.airborne ? 0.3 : 1) * (zeroG ? 0.15 : 1);
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 7, throttle !== 0 ? 0.35 : 0, 1);
    let yaw: number;
    if (this.drifting) {
      const tight = steer * this.driftDir;
      yaw = this.driftDir * this.turnRate * (0.8 + 0.42 * tight);
      this.driftTime += dt * (0.75 + 0.35 * Math.max(tight, 0));
      this.driftLevel = DRIFT_LEVELS.filter((x) => this.driftTime >= x).length;
      this.nitro = Math.min(1, this.nitro + 0.1 * dt);
      this.ult = Math.min(1, this.ult + 0.03 * dt);
    } else {
      const damp = 1 - 0.32 * THREE.MathUtils.clamp(this.speed / 40, 0, 1);
      yaw = steer * this.turnRate * speedFactor * damp * Math.sign(this.speed || 1);
    }
    if (zeroG) yaw = 2.5;
    this.heading -= yaw * handling * dt;

    // Lateral grip.
    let grip = (this.drifting ? 2.0 : this.grip) * surf.grip * this.fxv('grip', 1);
    if (!this.onRoad) grip *= 0.8;
    if (traction) lateral *= Math.exp(-grip * dt);

    // Safety net: no impulse stack-up may fling a kart faster than any real knockback.
    lateral = THREE.MathUtils.clamp(lateral, -40, 40);
    this.speed = THREE.MathUtils.clamp(this.speed, -40, 120);
    const nf = this.forward;
    const nr = new THREE.Vector3(-nf.z, 0, nf.x);
    this.vel.x = nf.x * this.speed + nr.x * lateral;
    this.vel.z = nf.z * this.speed + nr.z * lateral;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    // Barriers.
    track.query(this.pos.x, this.pos.z, this.hit.index, this.hit);
    const limit = track.wallAt(this.hit.index) - RADIUS;
    if (Math.abs(this.hit.lateral) > limit) {
      const side = Math.sign(this.hit.lateral);
      this.pos.addScaledVector(this.hit.right, -side * (Math.abs(this.hit.lateral) - limit));
      const into = (this.vel.x * this.hit.right.x + this.vel.z * this.hit.right.z) * side;
      if (into > 0) {
        this.vel.addScaledVector(this.hit.right, -side * into * 1.3);
        if (!this.has('wallghost')) this.vel.multiplyScalar(into > 8 ? 0.82 : 0.96);
        if (into > 6) { this.wallHit = 0.25; this.hurt(into * 0.8); }
        if (into > 10) this.cancelDrift();
      }
      const facing = (nf.x * this.hit.right.x + nf.z * this.hit.right.z) * side;
      if (facing > 0.15) {
        const t = this.hit.tangent;
        const dir = nf.x * t.x + nf.z * t.z >= 0 ? 1 : -1;
        let d = Math.atan2(t.x * dir, t.z * dir) - this.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.heading += d * Math.min(1, 7 * dt);
      }
    }

    // Vertical: follow the ground, launch off crests, glide/float effects.
    const ground = track.heightAt(this.hit.s);
    const hover = glide ? 3 : zeroG ? 4 : 0;
    if (hover > 0) {
      this.pos.y += (ground + hover - this.pos.y) * Math.min(1, 4 * dt);
      this.vy = 0;
      this.airborne = true;
    } else if (this.airborne) {
      this.vy -= G * dt;
      this.pos.y += this.vy * dt;
      this.airTime += dt;
      if (this.pos.y <= ground) {
        this.landImpact = Math.min(1, -this.vy / 12);
        this.pos.y = ground;
        this.vy = 0;
        this.airborne = false;
        this.airTime = 0;
      }
    } else {
      const predicted = this.pos.y + this.vy * dt - 0.5 * G * dt * dt;
      if (predicted > ground + 0.05 && this.vy > 1.5) {
        this.airborne = true;
        this.pos.y = predicted;
      } else {
        // Climb rate is bounded by what a slope can produce; a sudden height jump in the
        // ground lookup must not turn into a launch.
        const maxClimb = Math.abs(this.speed) * 0.45 + 2;
        this.vy = THREE.MathUtils.clamp((ground - this.pos.y) / Math.max(dt, 1e-4), -maxClimb * 2, maxClimb);
        this.pos.y = ground;
      }
    }

    if (this.pos.y > ground + 25) { this.pos.y = ground + 2; this.vy = 0; }

    // Body attitude from the slope (visual).
    const slopeF = (track.heightAt(this.hit.s + 2) - track.heightAt(this.hit.s - 2)) / 4;
    const alongF = nf.x * this.hit.tangent.x + nf.z * this.hit.tangent.z;
    this.pitch += (-Math.atan(slopeF * alongF) - this.pitch) * Math.min(1, 8 * dt);

    // Meters.
    const passive = 0.02;
    this.nitro = Math.min(1, this.nitro + passive * dt);
    if (!this.finished) this.ult = Math.min(1, this.ult + dt / 16);

    // Lap progress.
    const d = track.deltaS(this.lastS, this.hit.s);
    this.raceDist += d;
    this.lastS = this.hit.s;
    this.steerVis += (steer - this.steerVis) * Math.min(1, 12 * dt);
  }

  /** Current lap (1-based) from distance; 0 on the grid before the line. */
  lapOf(trackLength: number): number {
    return Math.floor(this.raceDist / trackLength) + 1;
  }
}
