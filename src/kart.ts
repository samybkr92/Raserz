import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { DriverDef, ItemId } from './content';
import { RACE } from './content';
import type { Track, TrackHit } from './track';
import { toon, addOutline } from './materials';

export interface Controls {
  throttle: number; // -1..1
  steer: number; // -1 (left) .. 1 (right)
  drift: boolean;
  item: boolean; // edge-triggered
  power: boolean; // edge-triggered
}

export const emptyControls = (): Controls => ({ throttle: 0, steer: 0, drift: false, item: false, power: false });

/** Drift charge thresholds (seconds) and the boost each level grants. */
const DRIFT_LEVELS = [0.85, 1.8, 2.9];
const DRIFT_BOOST = [0, 0.75, 1.25, 1.85];
export const DRIFT_COLORS = [0xffffff, 0x3fb6ff, 0xff9a1f, 0xc35cff];

const BASE = {
  maxSpeed: 33,
  accel: 21,
  brake: 38,
  reverseMax: 9,
  turnRate: 2.25,
  grip: 9,
  driftGrip: 2.0,
  radius: 1.3,
};

export class Kart {
  readonly def: DriverDef;
  readonly isPlayer: boolean;
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group();
  private readonly spinner = new THREE.Group();
  private readonly wheels: THREE.Object3D[] = [];
  private readonly frontPivots: THREE.Object3D[] = [];
  private readonly flame: THREE.Mesh;
  private readonly flameMat: THREE.MeshBasicMaterial;
  private readonly shieldMesh: THREE.Mesh;
  private readonly bodyMats: THREE.MeshToonMaterial[] = [];

  // Physics
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  heading = 0;
  speed = 0; // forward component of vel
  onRoad = true;
  steerVis = 0;
  hop = 0;
  private hopV = 0;

  // Drift
  drifting = false;
  driftDir = 0;
  driftTime = 0;
  driftLevel = 0;

  // Status effects (seconds remaining)
  boostTime = 0;
  boostStrength = 1;
  spinTime = 0;
  freezeTime = 0;
  shieldTime = 0;
  phaseTime = 0;
  blazeTime = 0;
  magnetTime = 0;
  private spinAngle = 0;

  // Items and power
  item: ItemId | null = null;
  itemRoll = 0;
  power = 0;

  // Race
  readonly hit: TrackHit = { s: 0, lateral: 0, index: -1, point: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3() };
  raceDist = 0;
  private lastS = 0;
  lap = 0;
  finished = false;
  finishTime = 0;
  place = 1;
  wallHitTime = 0;
  /** AI-only top-speed tweak (skill + rubber banding). */
  speedScale = 1;

  constructor(def: DriverDef, isPlayer: boolean) {
    this.def = def;
    this.isPlayer = isPlayer;
    this.root.add(this.tilt);
    this.tilt.add(this.spinner);
    this.buildModel();

    this.flameMat = new THREE.MeshBasicMaterial({ color: 0xff9a1f, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.6, 10), this.flameMat);
    this.flame.rotation.x = -Math.PI / 2;
    this.flame.position.set(0, 0.62, -2.0);
    this.flame.visible = false;
    this.spinner.add(this.flame);

    this.shieldMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.1, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x7fe9ff, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    this.shieldMesh.position.y = 1;
    this.shieldMesh.visible = false;
    this.root.add(this.shieldMesh);
  }

  private buildModel(): void {
    const { body, accent, helmet } = this.def.colors;
    const s = this.spinner;
    const bodyMat = toon(body);
    const accentMat = toon(accent);
    this.bodyMats.push(bodyMat, accentMat);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, outline = 0.05) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      if (outline > 0) addOutline(m, outline);
      s.add(m);
      return m;
    };
    add(new RoundedBoxGeometry(1.7, 0.5, 2.7, 3, 0.2), bodyMat, 0, 0.55, 0);
    add(new RoundedBoxGeometry(1.25, 0.38, 1.0, 3, 0.16), accentMat, 0, 0.5, 1.45);
    add(new RoundedBoxGeometry(0.42, 0.42, 1.5, 3, 0.18), accentMat, 0.98, 0.5, -0.05);
    add(new RoundedBoxGeometry(0.42, 0.42, 1.5, 3, 0.18), accentMat, -0.98, 0.5, -0.05);
    add(new RoundedBoxGeometry(2.0, 0.12, 0.5, 2, 0.05), accentMat, 0, 1.35, -1.25);
    for (const x of [-0.6, 0.6]) add(new THREE.BoxGeometry(0.1, 0.55, 0.14), accentMat, x, 1.05, -1.25, 0);
    for (const x of [-0.35, 0.35]) {
      const pipe = add(new THREE.CylinderGeometry(0.13, 0.16, 0.5, 10), toon(0x8a8fa3), x, 0.62, -1.45, 0);
      pipe.rotation.x = Math.PI / 2;
    }
    // Driver: chunky torso + big cartoon helmet.
    add(new THREE.CapsuleGeometry(0.34, 0.35, 4, 10), toon(new THREE.Color(body).multiplyScalar(0.7).getHex()), 0, 1.15, -0.3);
    add(new THREE.SphereGeometry(0.52, 20, 14), toon(helmet), 0, 1.82, -0.25, 0.06);
    const visor = add(new THREE.SphereGeometry(0.4, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2.2), toon(0x1a1426, { emissive: 0x15204a }), 0, 1.8, 0.05, 0);
    visor.rotation.x = Math.PI / 2;
    add(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.15, 1.95, 0.4, 0);

    const tire = toon(0x2b2b3a);
    const hub = toon(accent);
    const wheel = (x: number, z: number, r: number, front: boolean) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, r, z);
      const spin = new THREE.Group();
      const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.42, 16), tire);
      t.rotation.z = Math.PI / 2;
      t.castShadow = true;
      addOutline(t, 0.05);
      const h = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.45, 0.44, 10), hub);
      h.rotation.z = Math.PI / 2;
      spin.add(t, h);
      pivot.add(spin);
      s.add(pivot);
      this.wheels.push(spin);
      if (front) this.frontPivots.push(pivot);
    };
    wheel(0.98, 1.0, 0.42, true);
    wheel(-0.98, 1.0, 0.42, true);
    wheel(1.02, -0.95, 0.5, false);
    wheel(-1.02, -0.95, 0.5, false);
  }

  get forward(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  get maxSpeed(): number {
    let m = BASE.maxSpeed * this.def.stats.speed * this.speedScale;
    if (!this.onRoad && this.phaseTime <= 0 && this.blazeTime <= 0) m *= 0.55;
    if (this.boostTime > 0) m *= 1.32 * this.boostStrength;
    if (this.freezeTime > 0) m *= 0.25;
    return m;
  }

  get invulnerable(): boolean {
    return this.phaseTime > 0 || this.blazeTime > 0;
  }

  /** Place the kart on the grid at lap distance s (negative = behind the line). */
  placeAt(track: Track, s: number, lateral: number): void {
    const p = track.sample(s, lateral);
    const t = track.tangentAt(s);
    this.pos.copy(p);
    this.heading = Math.atan2(t.x, t.z);
    this.vel.set(0, 0, 0);
    this.speed = 0;
    track.query(p.x, p.z, -1, this.hit);
    this.lastS = this.hit.s;
    this.raceDist = s < 0 ? s : track.deltaS(0, this.hit.s);
    this.syncVisual(0);
  }

  boost(seconds: number, strength = 1): void {
    this.boostTime = Math.max(this.boostTime, seconds);
    this.boostStrength = Math.max(this.boostTime > seconds ? this.boostStrength : 1, strength);
  }

  /** Returns true if the hit landed (false when blocked by shield or immunity). */
  spinOut(): boolean {
    if (this.invulnerable) return false;
    if (this.shieldTime > 0) { this.shieldTime = 0; return false; }
    this.spinTime = 1.15;
    this.cancelDrift();
    this.boostTime = 0;
    return true;
  }

  freeze(seconds: number): boolean {
    if (this.invulnerable) return false;
    if (this.shieldTime > 0) { this.shieldTime = 0; return false; }
    this.freezeTime = Math.max(this.freezeTime, seconds);
    this.cancelDrift();
    return true;
  }

  cancelDrift(): void {
    this.drifting = false;
    this.driftTime = 0;
    this.driftLevel = 0;
  }

  update(dt: number, c: Controls, track: Track): void {
    const stunned = this.spinTime > 0;
    const steerIn = stunned ? 0 : c.steer;
    const throttle = stunned ? 0 : c.throttle;

    // Ground state from the track.
    track.query(this.pos.x, this.pos.z, this.hit.index, this.hit);
    this.onRoad = Math.abs(this.hit.lateral) <= track.halfWidth + 1.4;

    const fwd = this.forward;
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    this.speed = this.vel.dot(fwd);
    let lateral = this.vel.dot(right);
    const stats = this.def.stats;
    const max = this.maxSpeed;

    // Longitudinal.
    if (this.boostTime > 0) {
      this.speed += (BASE.accel * 2.4) * dt;
    } else if (throttle > 0) {
      const a = BASE.accel * stats.accel * (this.speed < max * 0.5 ? 1.25 : 1);
      if (this.speed < max * throttle) this.speed += a * throttle * dt;
    } else if (throttle < 0) {
      if (this.speed > 0.5) this.speed -= BASE.brake * -throttle * dt;
      else this.speed = Math.max(this.speed - BASE.accel * 0.6 * -throttle * dt, -BASE.reverseMax);
    }
    // Rolling drag, plus a firm pull down when over the current cap (off-road, freeze).
    this.speed -= this.speed * (throttle === 0 ? 0.9 : 0.15) * dt;
    if (this.speed > max) this.speed = Math.max(max, this.speed - (this.speed - max) * 3.5 * dt - 6 * dt);

    // Drift state machine.
    if (!stunned && c.drift && !this.drifting && Math.abs(steerIn) > 0.25 && this.speed > 13 && this.hop <= 0.01) {
      this.drifting = true;
      this.driftDir = Math.sign(steerIn);
      this.driftTime = 0;
      this.hopV = 4.2;
    }
    if (this.drifting && (!c.drift || this.speed < 9 || stunned)) {
      const lvl = this.driftLevel;
      this.cancelDrift();
      if (lvl > 0 && !stunned) this.boost(DRIFT_BOOST[lvl], 1 + lvl * 0.03);
    }

    // Steering.
    // A little steering even when nearly stopped, so a kart can always turn away from a wall.
    const speedFactor = THREE.MathUtils.clamp(Math.abs(this.speed) / 7, throttle !== 0 ? 0.35 : 0, 1);
    let yawRate: number;
    if (this.drifting) {
      const tight = steerIn * this.driftDir; // -1 (wide) .. 1 (tight)
      yawRate = this.driftDir * BASE.turnRate * stats.handling * (0.78 + 0.42 * tight);
      this.driftTime += dt * (0.75 + 0.35 * Math.max(tight, 0));
      this.driftLevel = DRIFT_LEVELS.filter((t) => this.driftTime >= t).length;
      this.power = Math.min(1, this.power + RACE.powerFillPerDriftSecond * dt);
    } else {
      const highSpeedDamp = 1 - 0.3 * THREE.MathUtils.clamp(this.speed / BASE.maxSpeed, 0, 1);
      yawRate = steerIn * BASE.turnRate * stats.handling * speedFactor * highSpeedDamp * Math.sign(this.speed || 1);
    }
    if (stunned) {
      this.spinAngle += dt * 14;
      this.speed *= Math.exp(-2.2 * dt);
    }
    this.heading -= yawRate * dt;

    // Lateral grip: tires bite hard unless drifting.
    const grip = this.drifting ? BASE.driftGrip : BASE.grip;
    lateral *= Math.exp(-grip * dt);

    const nf = this.forward;
    const nr = new THREE.Vector3(-nf.z, 0, nf.x);
    this.vel.copy(nf).multiplyScalar(this.speed).addScaledVector(nr, lateral);
    this.pos.addScaledVector(this.vel, dt);

    // Barrier collision.
    track.query(this.pos.x, this.pos.z, this.hit.index, this.hit);
    const limit = track.wallLateral - BASE.radius;
    if (Math.abs(this.hit.lateral) > limit) {
      const side = Math.sign(this.hit.lateral);
      const push = Math.abs(this.hit.lateral) - limit;
      this.pos.addScaledVector(this.hit.right, -side * push);
      const into = this.vel.dot(this.hit.right) * side;
      if (into > 0) {
        this.vel.addScaledVector(this.hit.right, -side * into * 1.35);
        this.vel.multiplyScalar(into > 8 ? 0.82 : 0.96);
        if (into > 6) this.wallHitTime = 0.25;
        if (into > 10) this.cancelDrift();
      }
      // Arcade barrier: swing the nose along the wall instead of pinning against it.
      const f = this.forward;
      const facingWall = (f.x * this.hit.right.x + f.z * this.hit.right.z) * side;
      if (facingWall > 0.15) {
        const t = this.hit.tangent;
        const dir = f.x * t.x + f.z * t.z >= 0 ? 1 : -1;
        const target = Math.atan2(t.x * dir, t.z * dir);
        let d = target - this.heading;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        this.heading += d * Math.min(1, 7 * dt);
      }
    }

    // Vertical hop.
    this.hopV -= 22 * dt;
    this.hop = Math.max(0, this.hop + this.hopV * dt);
    if (this.hop === 0) this.hopV = 0;

    // Timers.
    const tick = (v: number) => Math.max(0, v - dt);
    this.boostTime = tick(this.boostTime);
    this.spinTime = tick(this.spinTime);
    this.freezeTime = tick(this.freezeTime);
    this.shieldTime = tick(this.shieldTime);
    this.phaseTime = tick(this.phaseTime);
    this.blazeTime = tick(this.blazeTime);
    this.magnetTime = tick(this.magnetTime);
    this.wallHitTime = tick(this.wallHitTime);
    if (this.spinTime === 0) this.spinAngle = 0;
    if (this.itemRoll > 0) this.itemRoll = tick(this.itemRoll);
    if (!this.finished) this.power = Math.min(1, this.power + RACE.powerFillPerSecond * dt);

    // Lap progress.
    const d = track.deltaS(this.lastS, this.hit.s);
    this.raceDist += d;
    this.lastS = this.hit.s;
    this.lap = Math.max(this.lap, Math.floor(this.raceDist / track.length) + 1);

    this.steerVis = THREE.MathUtils.lerp(this.steerVis, steerIn, 1 - Math.exp(-12 * dt));
    this.syncVisual(dt);
  }

  private syncVisual(dt: number): void {
    this.root.position.set(this.pos.x, this.hop, this.pos.z);
    this.root.rotation.y = this.heading;
    // Drift: swing the tail out; normal: lean into the turn.
    const targetYaw = this.drifting ? -this.driftDir * 0.42 : 0;
    const targetRoll = this.drifting ? this.driftDir * 0.1 : this.steerVis * 0.06 * Math.min(this.speed / 20, 1);
    const k = 1 - Math.exp(-10 * dt);
    this.tilt.rotation.y += (targetYaw - this.tilt.rotation.y) * k;
    this.tilt.rotation.z += (targetRoll - this.tilt.rotation.z) * k;
    this.tilt.rotation.x = THREE.MathUtils.lerp(this.tilt.rotation.x, this.boostTime > 0 ? -0.06 : 0, k);
    this.spinner.rotation.y = this.spinAngle;

    for (const w of this.wheels) w.rotation.x += (this.speed / 0.45) * dt;
    for (const p of this.frontPivots) p.rotation.y = -this.steerVis * 0.45;

    const boosting = this.boostTime > 0 || this.blazeTime > 0;
    this.flame.visible = boosting;
    if (boosting) {
      const f = 0.8 + Math.random() * 0.45;
      this.flame.scale.set(f, (this.blazeTime > 0 ? 1.8 : 1.1) * f, f);
      this.flameMat.color.setHex(this.blazeTime > 0 ? 0xff3b1f : 0xffa630);
    }
    this.shieldMesh.visible = this.shieldTime > 0;
    if (this.shieldMesh.visible) this.shieldMesh.rotation.y += dt * 2;

    // Status tints: frozen = icy, phased = ghostly.
    const frozen = this.freezeTime > 0, phased = this.phaseTime > 0;
    for (const m of this.bodyMats) {
      m.emissive.setHex(frozen ? 0x5fc8ff : this.blazeTime > 0 ? 0x7a1a00 : 0x000000);
      m.emissiveIntensity = frozen ? 0.7 : 0.5;
      m.transparent = phased;
      m.opacity = phased ? 0.45 : 1;
    }
  }
}
