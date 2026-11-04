// Ties the race simulation to visuals: track, karts, entities, effects, events.
import * as THREE from 'three';
import type { Race, RaceEvent, Entity } from '../game/race';
import { DRIFT_COLORS } from '../game/kart';
import { atmosphereFor } from '../data/atmosphere';
import { buildTrackView, type TrackView } from './trackView';
import { WetMirror } from './wetMirror';
import { CarProbe } from './carProbe';
import { KartView } from './kartView';
import { Effects } from './effects';
import { makeEntityMesh, updateEntityMesh } from './entityView';
import { buildPuddles, type PuddleView } from './puddles';
import { BrakingLine } from './brakingLine';
import { buildFlags, type FlagsView } from './flags';
import { buildRamps } from './ramps';

const SURFACE_DUST: Record<string, number> = { dirt: 0xb8915a, sand: 0xe8c890, snow: 0xffffff, wet: 0xc8d8e8, cobble: 0xd8d0c0, asphalt: 0xe8e8f0 };

export class RaceView {
  readonly group = new THREE.Group();
  readonly effects = new Effects();
  readonly karts: KartView[] = [];
  private trackView: TrackView | null = null;
  private entityMeshes = new Map<number, THREE.Object3D>();
  private lastWheel = new Map<number, THREE.Vector3[]>();
  private time = 0;

  private readonly wet: number;
  /** Wet-road reflection (set on wet tracks at high quality; the stage renders it each frame). */
  mirror: WetMirror | null = null;
  private reticles: THREE.Sprite[] = [];
  private puddles: PuddleView | null = null;
  private flags: FlagsView | null = null;
  /** Braking-line assist ahead of the player (mode set from the player's settings). */
  brakingLine: BrakingLine | null = null;
  /** Fires when a kart near the camera hits standing water (audio). */
  onSplash: ((power: number) => void) | null = null;
  private splashT = 0;
  /** Rival cars far from the camera this frame (skipped by the reflection passes). */
  readonly farKarts: THREE.Object3D[] = [];
  private reticleMat: THREE.SpriteMaterial | null = null;

  constructor(readonly race: Race) {
    this.wet = atmosphereFor(race.track.def.id).wet;
  }

  async build(density: number, quality: 'low' | 'medium' | 'high' | 'ultra' = 'ultra'): Promise<void> {
    this.trackView = await buildTrackView(this.race.track, density, quality);
    this.group.add(this.trackView.group, this.effects.group);
    this.puddles = buildPuddles(this.race.track, atmosphereFor(this.race.track.def.id).weather.includes('rain'));
    if (this.puddles) this.group.add(this.puddles.mesh);
    this.brakingLine = new BrakingLine(this.race.track);
    this.group.add(this.brakingLine.mesh);
    const ramps = buildRamps(this.race.track);
    if (ramps) this.group.add(ramps);
    // The host country's flags along the route.
    this.flags = buildFlags(this.race.track, this.race.track.def.flag);
    if (this.flags) this.group.add(this.flags.group);
    for (const k of this.race.karts) {
      const v = new KartView(k, this.group, !!this.race.track.def.palette.night);
      this.karts.push(v);
      this.group.add(v.root);
    }
    await Promise.all(this.karts.map((k) => k.load()));
    for (const e of this.race.entities) this.addEntity(e);
    if (quality === 'ultra') {
      // Ultra: the world mirrored in the wet road, and live reflections in the player's car.
      const wet = this.trackView.wet;
      if (this.wet >= 0.45 && wet.mats.length) {
        const m = new WetMirror(0.5);
        for (const { mat, wet: w } of wet.mats) m.attach(mat, w);
        for (const o of wet.flat) m.hide(o);
        if (this.puddles) {
          // Puddles are the sharpest mirrors of all.
          m.attach(this.puddles.mat, 1.1);
          this.puddles.mat.customProgramCacheKey = () => 'raserz-puddle-mirror';
          m.hide(this.puddles.mesh);
        }
        if (this.brakingLine) m.hide(this.brakingLine.mesh);
        this.mirror = m;
      }
      const pv = this.karts.find((v) => v.kart.isPlayer);
      if (pv) {
        this.probe = new CarProbe(pv.root);
        pv.useEnvMap(this.probe.texture);
      }
    }
  }

  /** Ultra: live reflection probe around the player's car (the stage refreshes it before each frame). */
  probe: CarProbe | null = null;

  private addEntity(e: Entity): void {
    const owner = e.owner ? this.karts.find((k) => k.kart === e.owner)?.root : undefined;
    const m = makeEntityMesh(e, this.race.track, owner);
    this.entityMeshes.set(e.id, m);
    this.group.add(m);
  }

  /** Visual reactions to simulation events; returns them for HUD/audio consumers. */
  consume(events: RaceEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'spawn': this.addEntity(ev.e); break;
        case 'remove': {
          const m = this.entityMeshes.get(ev.e.id);
          if (m) { this.group.remove(m); this.entityMeshes.delete(ev.e.id); }
          break;
        }
        case 'burst': this.effects.burst(ev.pos, ev.color, ev.n); break;
        case 'ring': this.effects.ring(ev.pos, ev.color, ev.size); break;
        case 'beam': this.effects.beam(ev.from, ev.to, ev.color); break;
        case 'eliminated': this.effects.burst(ev.kart.pos.clone().setY(ev.kart.pos.y + 1), 0xff3b3b, 40); break;
        default: break;
      }
    }
  }

  /** Camera position, so rivals right in front of the lens can fade out. */
  readonly camera = new THREE.Vector3();

  update(dt: number): void {
    this.time += dt;
    const race = this.race;
    this.trackView?.update(dt, this.time, this.camera);
    if (this.mirror) this.mirror.planeY = race.track.heightAt(race.player.hit.s) + 0.03;
    this.puddles?.update(this.time);
    this.flags?.update(this.time);
    this.brakingLine?.update(race.player, race.phase !== 'done');
    this.splashT -= dt;
    this.farKarts.length = 0;
    for (const v of this.karts) {
      const k = v.kart;
      const ground = race.track.heightAt(k.hit.s);
      const camD = k.isPlayer ? 99 : k.pos.distanceTo(this.camera);
      v.update(dt, ground, THREE.MathUtils.clamp((camD - 1.9) / 1.4, 0, 1));
      // Rivals beyond ~20 m swap to a merged stand-in (a few draw calls instead of ~130), beyond 140 m without a
      // shadow; the player's car keeps everything.
      v.setLod(k.isPlayer || camD < 22 ? 0 : camD < 140 ? 1 : 2);
      if (!k.isPlayer && camD > 30) this.farKarts.push(v.root);
      if (k.eliminated) continue;
      // Tyre effects.
      const back = k.pos.clone().addScaledVector(k.forward, -1.4);
      const right = new THREE.Vector3(-k.forward.z, 0, k.forward.x);
      const wheels = [back.clone().addScaledVector(right, -0.95), back.clone().addScaledVector(right, 0.95)];
      const sliding = (k.drifting || Math.abs(k.vel.dot(right)) > 4) && !k.airborne && k.speed > 6;
      const prev = this.lastWheel.get(k.id);
      if (sliding && prev) for (let i = 0; i < 2; i++) this.effects.skid(prev[i].clone().setY(ground), wheels[i].clone().setY(ground));
      this.lastWheel.set(k.id, wheels);
      if (k.drifting && k.driftLevel > 0 && Math.random() < 0.8) for (const w of wheels) this.effects.spark(w.clone().setY(ground + 0.3), DRIFT_COLORS[k.driftLevel], 3);
      const dustC = k.onRoad ? SURFACE_DUST[k.surface] : SURFACE_DUST.dirt;
      if ((k.drifting || !k.onRoad || k.surface === 'dirt' || k.surface === 'sand' || k.surface === 'snow') && Math.abs(k.speed) > 8 && Math.random() < (k.surface === 'snow' ? (k.drifting ? 0.08 : 0.02) : k.drifting ? 0.3 : 0.12)) this.effects.dust(wheels[Math.random() < 0.5 ? 0 : 1].clone().setY(ground), dustC, 1, 0.45);
      if (k.wallHit > 0.2) this.effects.spark(k.pos.clone().setY(k.pos.y + 0.8), 0x38bdf8, 6, 3);
      // Wet tracks: water spray off the rear tyres.
      // (Not for the player's own kart: the camera sits right in that spray.)
      // The spray is unlit: at night it takes the dark of the street, not a white glow.
      if (this.wet >= 0.5 && !k.isPlayer && k.onRoad && Math.abs(k.speed) > 12 && Math.random() < 0.25) this.effects.dust(wheels[Math.random() < 0.5 ? 0 : 1].clone().setY(ground + 0.1), this.race.track.def.palette.night ? 0x4a525c : 0xdfe8ff, 1, 0.16);
      // Standing water: a sheet of spray off every tyre, and a hiss when it is close to the camera.
      if (k.puddle > 0.12 && Math.abs(k.speed) > 9) {
        const night = this.race.track.def.palette.night;
        for (const w of wheels) if (Math.random() < 0.75) this.effects.dust(w.clone().setY(ground + 0.2), night ? 0x5a636e : 0xe8f0fa, k.isPlayer ? 1 : 2, 0.35 + k.puddle * 0.5);
        if (this.splashT <= 0 && (k.isPlayer || camD < 30)) {
          this.splashT = 0.45;
          this.onSplash?.(k.puddle * Math.min(1, Math.abs(k.speed) / 30) * (k.isPlayer ? 1 : 0.6));
        }
      }
      if (k.boostTime > 0 && Math.random() < (k.isPlayer ? 0.12 : 0.3)) this.effects.dust(back.clone().setY(k.pos.y + 0.6), 0x9fdcff, 1, k.isPlayer ? 0.22 : 0.35);
      // Slipstream: wisps of air streaming past the car in the tow.
      if (k.has('draft') && Math.random() < (k.isPlayer ? 0.7 : 0.2)) this.effects.dust(k.pos.clone().addScaledVector(right, (Math.random() - 0.5) * 3.2).setY(ground + 0.4 + Math.random() * 1.1), 0xe6efff, 1, 0.1);
      // Boost: sparks scraping off the under-tray behind the car.
      if (k.boostTime > 0 && !k.airborne && k.speed > 15 && Math.random() < 0.55) this.effects.spark(back.clone().setY(ground + 0.12), Math.random() < 0.5 ? 0x38bdf8 : 0xf43f5e, 2.2, 2);
      if (k.landImpact > 0.5) this.effects.dust(k.pos.clone().setY(ground), dustC, 4, 1.1);
    }
    for (const e of race.entities) {
      const m = this.entityMeshes.get(e.id);
      if (!m) continue;
      updateEntityMesh(m, e, race.track, this.time);
      // Pods, pads and props far down the road are a few pixels: skip their draw calls until they come near.
      const far = m.position.distanceToSquared(this.camera) > 220 * 220;
      if (far) { if (m.visible) { m.visible = false; m.userData.farHidden = true; } }
      else if (m.userData.farHidden) { m.visible = true; m.userData.farHidden = false; }
    }
    this.updateLocks();
    this.effects.update(dt);
  }

  /** Plasma Seeker: a red locking crosshair over every kart a missile is homing on. */
  private updateLocks(): void {
    const locks = this.race.entities.filter((e) => !e.dead && e.kind === 'seeker' && e.target && !e.target.eliminated);
    if (locks.length && !this.reticleMat) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d')!;
      g.strokeStyle = '#ff2a3a'; g.lineWidth = 7; g.shadowColor = '#ff2a3a'; g.shadowBlur = 10;
      g.beginPath(); g.arc(64, 64, 42, 0, Math.PI * 2); g.stroke();
      for (const [x1, y1, x2, y2] of [[64, 4, 64, 34], [64, 94, 64, 124], [4, 64, 34, 64], [94, 64, 124, 64]]) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      this.reticleMat = new THREE.SpriteMaterial({ map: t, depthTest: false, toneMapped: false, transparent: true });
    }
    while (this.reticles.length < locks.length) {
      const sp = new THREE.Sprite(this.reticleMat!);
      sp.renderOrder = 20;
      this.reticles.push(sp);
      this.group.add(sp);
    }
    this.reticles.forEach((sp, i) => {
      const e = locks[i];
      sp.visible = !!e;
      if (!e) return;
      sp.position.copy(e.target!.pos).add(new THREE.Vector3(0, 2.6, 0));
      sp.scale.setScalar(2.4 + Math.sin(this.time * 12) * 0.25);
      sp.material.rotation = this.time * 2.5;
    });
  }

  /** Free GPU memory for the whole race scene (shared model data simply re-uploads if used again). */
  dispose(): void {
    this.mirror?.dispose();
    this.mirror = null;
    this.probe?.dispose();
    this.probe = null;
    for (const v of this.karts) v.dispose();
    const seen = new Set<object>();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose(); }
      const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
      for (const mat of mats) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture && !seen.has(v)) { seen.add(v); v.dispose(); }
        mat.dispose();
      }
    });
  }
}
