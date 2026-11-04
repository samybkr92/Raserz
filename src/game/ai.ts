// AI drivers: racing line + corner speed, drifting, hazard avoidance, pod tactics, ultimates.
// Samy uses the dedicated Time Stop decision tree (GDD 6.3).
import * as THREE from 'three';
import { podById } from '../data/powerups';
import type { Kart, Controls } from './kart';
import type { Race } from './race';
import { shadowAt, type ShadowLine } from './shadow';
import { STAGE_LEG } from './track';

const ATTACK_ULTS = new Set(['quantum-shrink', 'tectonic-slam', 'bass-drop', 'plunder-aura', 'tesla-tether', 'zero-g', 'solar-flare', 'echo-blast']);
const SPEED_ULTS = new Set(['airtime-surge', 'hyper-draft', 'spectral-chain', 'wind-cutter', 'hydro-surge']);
const TRAIL_ULTS = new Set(['phosphor-trail', 'bramble-trap', 'sandstorm-shield']);

/** How a boss races a long point-to-point stage: extra upgrade levels, the band it keeps to the player, its pace edge. */
export const STAGE_BOSS = { levels: 1, floor: 1.0, cap: 1.06, pace: 1.035, paceMax: 1.08, stopLeg: 6000, duelSpeed: 1 };

/** Metres between two ultimates on a stage: Samy's Time Stop (a 5 s freeze of the whole field) recharges over a longer
 *  leg than the others, or ten minutes of stage would hand him a freeze every kilometre or two. */
export const ultLeg = (k: Kart): number => (k.driver.ultimate === 'time-stop' ? STAGE_BOSS.stopLeg : STAGE_LEG);

export class AIDriver {
  readonly kart: Kart;
  private readonly race: Race;
  private readonly seed: number;
  private itemDelay = 0;
  private ultDelay = 0;
  private stuck = 0;
  private reverse = 0;
  private driftHold = 0;
  /** Set in quick races for the rival that drives the player's own learnt line. */
  shadow: ShadowLine | null = null;
  private readonly tmp = new THREE.Vector3();

  constructor(kart: Kart, race: Race, seed: number) {
    this.kart = kart;
    this.race = race;
    this.seed = seed;
    this.itemDelay = 1 + (seed % 5) * 0.4;
  }

  think(dt: number): Controls {
    const k = this.kart, race = this.race, t = race.track;
    const c: Controls = { throttle: 1, steer: 0, drift: false, nitro: false, item: false, ult: false };
    if (k.busted) return c;

    // Rubber banding toward the player keeps the pack together (light in boss races); the story's difficulty ramp
    // sets how hard the field pushes (Samy is tuned through it: medium-hard in Algiers, very hard in Bejaia).
    const player = race.player;
    const gap = player.raceDist - k.raceDist;
    const boss = race.cfg.format === 'boss';
    const diff = boss ? 1 : 1 + (race.cfg.difficulty ?? 0) * 0.03;
    // On a long point-to-point stage a small pace edge piles up over 20+ km: the boss may close in harder there.
    // and never eases off when it leads (a long stage would hand the win back to a chaser).
    const S = STAGE_BOSS;
    const bossCap = t.closed ? 1.02 : S.cap, bossFloor = t.closed ? 0.95 : S.floor;
    k.data.band = THREE.MathUtils.clamp(1 + gap * (boss ? 0.0003 : 0.0009), boss ? bossFloor : 0.92, boss ? bossCap : 1.1) * diff;
    // A boss on a stage carries a little more straight-line pace, more while it chases (up to a limit).
    k.data.paceMul = boss && !t.closed ? THREE.MathUtils.clamp(S.pace + gap * 0.0005, S.pace, S.paceMax) : 1;

    // Look ahead along the racing line, with individual multi-lane spacing and active overtaking.
    const look = 11 + Math.max(k.speed, 0) * 0.44;
    const s = k.hit.s + look;
    const idx = t.indexAt(s);
    const personalLane = ((this.seed % 5) - 2) * 0.85 + Math.sin(this.seed * 1.7 + race.time * 0.18) * 0.75;
    let lane = this.shadow ? shadowAt(this.shadow.lane, t, s) : t.line[idx] + personalLane;
    // Active overtaking: pull out of the car ahead's wake to pass cleanly instead of ramming
    const carAhead = race.ahead(k, 18);
    if (carAhead) {
      const sidePass = carAhead.hit.lateral > 0 ? -1 : 1;
      lane = carAhead.hit.lateral + sidePass * 3.1;
    }
    for (const e of race.entities) {
      if (e.dead || !['mine', 'slick', 'spikes', 'barrier', 'spring', 'trail', 'well', 'container'].includes(e.kind) || e.owner === k) continue;
      const h = t.query(e.pos.x, e.pos.z, e.hint);
      const ds = t.deltaS(k.hit.s, h.s);
      if (ds > 3 && ds < look + 28 && Math.abs(h.lateral - lane) < e.radius + 2.4) {
        lane = h.lateral + (h.lateral > 0 ? -1 : 1) * (e.radius + 3.2);
      }
    }
    // Most drivers read the standing water and keep their tyres out of the deep puddles.
    if (k.isPlayer || this.seed % 3 !== 0) for (const p of t.puddles) {
      const ds = t.deltaS(k.hit.s, p.s);
      if (p.deep > 0.75 && ds > 2 && ds < look + 20 && Math.abs(p.lat - lane) < p.w / 2 + 1.4) {
        const dir = Math.abs(p.lat) > 2 ? -Math.sign(p.lat) : lane >= p.lat ? 1 : -1;
        lane = p.lat + dir * (p.w / 2 + 2);
      }
    }
    const half = t.halfWidthAt(idx) - 1.3;
    lane = THREE.MathUtils.clamp(lane, -half, half);
    if (k.has('blind')) lane += Math.sin(race.time * 3 + this.seed) * 4;
    const target = t.sample(s, lane, this.tmp);
    let d = Math.atan2(target.x - k.pos.x, target.z - k.pos.z) - k.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    c.steer = THREE.MathUtils.clamp(-d * 2.9, -1, 1);

    // Corner speed: brake for technical chicanes & hairpins; stay on throttle through sweepers.
    const band = k.isPlayer ? 1 : Number(k.data.band ?? 1);
    // The shadow brakes where you brake: your own speed through each part of the lap is its limit.
    const safe = this.shadow ? shadowAt(this.shadow.speed, t, k.hit.s + 6) * 1.05 * band : t.safeSpeed[t.indexAt(k.hit.s + 6)] * band * 1.1;
    if (k.speed > safe + 5.5) c.throttle = -0.35;
    else if (k.speed > safe + 1.8) c.throttle = 0.55;

    // Drift through real bends; release on over-rotation for drift boost exit.
    const corner = Math.abs(d);
    const bend = Math.abs(t.curvature[idx]);
    if (!k.drifting && k.speed > 15 && (corner > 0.26 || (bend > 0.018 && corner > 0.14))) this.driftHold = 0.55 + corner;
    if (k.drifting) {
      this.driftHold -= dt;
      const over = Math.sign(c.steer) !== 0 && Math.sign(c.steer) !== k.driftDir && corner > 0.12;
      if (over) this.driftHold = 0;
      c.drift = !over && (this.driftHold > 0 || (corner > 0.14 && k.driftLevel < 2));
      c.steer = THREE.MathUtils.clamp(c.steer * 1.25, -1, 1);
    } else c.drift = this.driftHold > 0;

    // Nitro on straights and corner exits.
    if (k.nitro >= 0.34 && bend < 0.009 && corner < 0.14 && k.boostTime <= 0) c.nitro = true;

    // Stuck recovery.
    const disabled = k.has('timestop') || k.has('zerog');
    if (!disabled && Math.abs(k.speed) < 2.5 && this.reverse <= 0) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 0.7) { this.reverse = 1; this.stuck = 0; }
    if (this.reverse > 0) { this.reverse -= dt; c.throttle = -1; c.steer = -Math.sign(c.steer || 1); c.drift = false; }

    // Off a ramp, about half the field throws a trick (the drift tap happens a beat into the air).
    if (k.airborne && k.rampAir && !k.trick && k.tricks === 0 && this.seed % 2 === 0) {
      c.drift = k.airTime > 0.18;
      if (c.drift) c.steer = this.seed % 4 === 0 ? 0 : (this.seed % 3 ? 1 : -1);
    }
    this.pods(dt, c);
    this.ultimate(dt, c);
    return c;
  }

  private pods(dt: number, c: Controls): void {
    const k = this.kart, race = this.race;
    if (!k.slots.length || k.podCharge > 0) return;
    this.itemDelay -= dt;
    if (this.itemDelay > 0) return;
    const pod = podById(k.slots[0]);
    const ahead = race.ahead(k, 80);
    const behind = race.active.some((o) => o !== k && k.raceDist - o.raceDist > 0 && k.raceDist - o.raceDist < 20);
    const threatened = race.entities.some((e) => !e.dead && e.target === k && ['seeker', 'hackdrone', 'mud', 'web'].includes(e.kind));
    let use = false;
    switch (pod.kind as string) {
      case 'boost': use = Math.abs(k.steerVis) < 0.3 || pod.id === 'mag-tether' && !!ahead; break;
      case 'projectile': case 'melee': case 'seeker': case 'attack': use = !!ahead || pod.id === 'kinetic-wave' && race.near(k, 12).length > 0 || pod.id === 'piston-ram' && race.near(k, 7).length > 0; break;
      case 'hazard': use = behind || pod.id === 'gravity-well' && !!ahead; break;
      case 'shield': case 'defense': use = threatened || k.place === 1 || pod.id === 'phase-shift'; break;
      case 'global': use = k.place > 3; break;
      case 'utility': use = true; break;
    }
    if (use || this.itemDelay < -8) { c.item = true; this.itemDelay = 0.6 + Math.random() * 1.4; }
  }

  private ultimate(dt: number, c: Controls): void {
    const k = this.kart, race = this.race;
    const lap = Math.max(1, race.track.legOf(k.raceDist, ultLeg(k)));
    if (k.ult < 1 || k.ultLapUsed === lap || k.ultTime > 0 || k.ultWindup > 0) return;
    if (k.driver.ultimate === 'time-stop') { c.ult = this.samyDecision(); return; }
    this.ultDelay += dt;
    const near = race.near(k, 25).length;
    const ahead = race.ahead(k, 90);
    const id = k.driver.ultimate;
    let go = false;
    if (ATTACK_ULTS.has(id)) go = near > 0;
    else if (SPEED_ULTS.has(id)) go = id === 'spectral-chain' ? !!ahead : Math.abs(k.steerVis) < 0.35;
    else if (TRAIL_ULTS.has(id)) go = race.active.some((o) => o !== k && k.raceDist - o.raceDist > 0 && k.raceDist - o.raceDist < 35);
    else go = race.entities.some((e) => !e.dead && e.target === k) || near > 1;
    // Don't hoard: use it before the lap (a stage's leg) ends.
    const lapFrac = race.track.legFrac(k.raceDist);
    if (go && this.ultDelay > 1 + (this.seed % 3) || lapFrac > 0.85 && this.ultDelay > 1) { c.ult = true; this.ultDelay = 0; }
  }

  /** GDD 6.3 — Samy's Time Stop triggers. */
  private samyDecision(): boolean {
    const k = this.kart, race = this.race, t = race.track;
    const player = race.player;
    // 1. Defensive intercept: a homing projectile aimed at Samy within 30 m.
    const incoming = race.entities.some((e) => !e.dead && e.target === k && ['seeker', 'hackdrone', 'mud', 'web', 'frost'].includes(e.kind) && e.pos.distanceTo(k.pos) < 30);
    if (incoming) return true;
    // On a stage the one run is the "final lap": its end game is the last fifth, the rest is fought like any lap.
    const lapFrac = t.closed ? ((k.raceDist % t.length) + t.length) % t.length / t.length : Math.min(1, Math.max(0, k.raceDist / t.lapLength));
    const finalLap = k.lapOf(t.lapLength) >= race.laps && (t.closed || lapFrac > 0.8);
    const gap = k.raceDist - player.raceDist;
    // 3. End-game clutch on the final lap.
    if (finalLap) {
      const straight = Math.abs(t.curvature[t.indexAt(k.hit.s + 30)]) < 0.006;
      if (gap > 0 && gap < 10 && lapFrac > 0.82 && straight) return true; // leading: break the slipstream
      const kasbah = t.sectors.findIndex((s) => s.name === 'Kasbah');
      const sector = t.sectorAt[k.hit.index];
      // Trailing: freeze them in the S-bends (the Kasbah on the Algiers circuit); on a stage, anywhere in the run-in.
      if (gap < 0 && (!t.closed || (kasbah < 0 ? lapFrac > 0.4 && lapFrac < 0.7 : sector === kasbah))) return true;
      return false;
    }
    // 2. Apex gap-freezer: a tight bend or a jump within 40 m, player close.
    const nearPlayer = Math.abs(gap) < 40;
    let bendAhead = false;
    for (let d = 10; d <= 40; d += 5) if (Math.abs(t.curvature[t.indexAt(k.hit.s + d)]) > 0.022) bendAhead = true;
    const jumpAhead = t.jumpsS.some((j) => { const dd = t.deltaS(k.hit.s, j); return dd > 0 && dd < 40; });
    return nearPlayer && (bendAhead || jumpAhead);
  }
}
