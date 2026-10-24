import * as THREE from 'three';
import type { Kart, Controls } from './kart';
import type { Track } from './track';

/** Simple racing-line follower with drift, item and power heuristics. */
export class AIDriver {
  readonly kart: Kart;
  private readonly seed: number;
  private itemDelay = 0;
  private powerDelay = 0;
  private driftHold = 0;
  private stuckTime = 0;
  private reverseTime = 0;
  private readonly tmp = new THREE.Vector3();

  constructor(kart: Kart, seed: number, skill: number) {
    this.kart = kart;
    this.seed = seed;
    kart.speedScale = skill;
    this.itemDelay = 1 + seed * 0.7;
  }

  think(dt: number, track: Track, karts: Kart[], player: Kart, baseSkill: number): Controls {
    const k = this.kart;
    const c: Controls = { throttle: 1, steer: 0, drift: false, item: false, power: false };

    // Rubber banding keeps the pack close to the player for a fun race.
    const gap = player.raceDist - k.raceDist;
    k.speedScale = baseSkill * THREE.MathUtils.clamp(1 + gap * 0.0011, 0.9, 1.1);

    // Target a point ahead on a personal, slowly weaving line.
    const look = 9 + Math.max(k.speed, 0) * 0.55;
    const s = k.hit.s + look;
    const lane = Math.sin(s / 70 + this.seed * 2.3) * track.halfWidth * 0.45;
    const target = track.sample(s, lane, this.tmp);
    const dx = target.x - k.pos.x, dz = target.z - k.pos.z;
    const desired = Math.atan2(dx, dz);
    let diff = desired - k.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    // heading decreases when steering right.
    c.steer = THREE.MathUtils.clamp(-diff * 2.6, -1, 1);

    // Read the bend ahead from the track itself so we can set up before hairpins.
    const tNow = track.tangentAt(k.hit.s);
    const tAhead = track.tangentAt(k.hit.s + 16 + Math.max(k.speed, 0) * 0.7);
    const bend = Math.acos(THREE.MathUtils.clamp(tNow.x * tAhead.x + tNow.z * tAhead.z, -1, 1));
    const corner = Math.abs(diff);
    const wantDir = Math.sign(c.steer);

    // Drift into real corners; release when the turn opens up or we've over-rotated.
    if (!k.drifting && k.speed > 16 && ((corner > 0.3) || (bend > 0.7 && corner > 0.15))) this.driftHold = 0.5 + corner;
    if (k.drifting) {
      this.driftHold -= dt;
      const overRotated = wantDir !== 0 && wantDir !== k.driftDir && corner > 0.12;
      if (overRotated) this.driftHold = 0;
      c.drift = !overRotated && (this.driftHold > 0 || (corner > 0.15 && k.driftLevel < 2));
      c.steer = THREE.MathUtils.clamp(c.steer * 1.2, -1, 1);
    } else {
      c.drift = this.driftHold > 0;
    }
    // Lift before tight bends at speed.
    if (bend > 0.85 && k.speed > 26 && !k.drifting) c.throttle = 0.35;
    if (corner > 0.9 && k.speed > 20) c.throttle = 0.2;

    // Recovery: if pinned and barely moving, back up while steering the other way.
    const disabled = k.spinTime > 0 || k.freezeTime > 0;
    if (!disabled && Math.abs(k.speed) < 2.5 && this.reverseTime <= 0) this.stuckTime += dt;
    else this.stuckTime = 0;
    if (this.stuckTime > 0.7) { this.reverseTime = 1.0; this.stuckTime = 0; }
    if (this.reverseTime > 0) {
      this.reverseTime -= dt;
      c.throttle = -1;
      c.steer = -Math.sign(c.steer || 1);
      c.drift = false;
    }

    // Items.
    if (k.item && k.itemRoll <= 0) {
      this.itemDelay -= dt;
      if (this.itemDelay <= 0) {
        const behind = karts.some((o) => o !== k && k.raceDist - o.raceDist > 0 && k.raceDist - o.raceDist < 18);
        const ahead = karts.some((o) => o !== k && o.raceDist - k.raceDist > 0 && o.raceDist - k.raceDist < 70);
        const use =
          (k.item === 'nitro' && corner < 0.15) ||
          (k.item === 'shock' && ahead) ||
          (k.item === 'slick' && behind) ||
          k.item === 'shield' ||
          this.itemDelay < -6;
        if (use) {
          c.item = true;
          this.itemDelay = 0.8 + Math.random() * 1.5;
        }
      }
    }

    // Superpower: fire soon after it's ready, with a little hesitation.
    if (k.power >= 1) {
      this.powerDelay += dt;
      if (this.powerDelay > 1.2 + this.seed) {
        const p = k.def.power;
        const near = karts.filter((o) => o !== k && o.pos.distanceTo(k.pos) < 22).length;
        if (p !== 'frost' || near > 0 || this.powerDelay > 6) {
          c.power = true;
          this.powerDelay = 0;
        }
      }
    }
    return c;
  }
}
