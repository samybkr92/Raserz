// Track runtime: centerline with elevation, jumps, per-sector width/surface, queries, racing line.
// Pure geometry (no rendering) so it runs in tests too.
import * as THREE from 'three';
import type { TrackDef, Surface, Sector } from '../data/tracks';
import { buildLoop, buildOpen } from '../path';
import { REAL_TRACKS, type RealTrack } from '../data/realTracks';
import { atmosphereFor } from '../data/atmosphere';

/** A stunt ramp on half the road: a kicker launches straight, a roll ramp is tilted and throws the car into a barrel roll. */
/** A stage's once-per-lap rules (ultimates) reset every this many metres. */
export const STAGE_LEG = 3000;

export interface Ramp { s: number; lat: number; half: number; len: number; h: number; kind: 'kicker' | 'roll'; side: number }

/** Standing water on a wet road: an ellipse len x w metres at lap distance s, lateral offset lat. */
export interface Puddle { s: number; lat: number; len: number; w: number; deep: number }

export const SAMPLES = 2400;
export const RUNOFF = 2.6;
export const DEFAULT_RACE_LAPS = 4;
const START_FLAT = 70;
const JUMP_LEN = 22;
const JUMP_DROP = 22;
const JUMP_HEIGHT = 1.65;
export const TARGET_LENGTH = 2120;
/** Corner radius beyond the widest half-width: room for the run-off and barrier on the inside of a hairpin. */
const MIN_CORNER_MARGIN = 7.5;

interface Feature { at: number; amp: number; width: number }

/** Deterministic hairpins, S-bends, and braking zones per track so every layout has demanding corners. */
export function trackFeatures(id: string): Feature[] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  const count = 6;
  const out: Feature[] = [];
  for (let i = 0; i < count; i++) {
    const at = ((i + 0.18 + rnd() * 0.55) / count) * Math.PI * 2;
    const out_ = (i % 2 === 0) ? true : rnd() < 0.45;
    out.push({
      at,
      amp: out_ ? 0.42 + rnd() * 0.22 : -(0.24 + rnd() * 0.14),
      width: out_ ? 0.13 + rnd() * 0.045 : 0.14 + rnd() * 0.05,
    });
  }
  return out;
}

export interface Hit {
  s: number;
  lateral: number;
  index: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
}

export const newHit = (): Hit => ({ s: 0, lateral: 0, index: -1, point: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3() });

export class Track {
  readonly def: TrackDef;
  readonly reverse: boolean;
  readonly points: THREE.Vector3[] = [];
  readonly tangents: THREE.Vector3[] = [];
  readonly rights: THREE.Vector3[] = [];
  readonly dist: number[] = [];
  readonly width: number[] = [];
  readonly surfaces: Surface[] = [];
  /** Named stretches of the lap (real street names on real-map circuits); sectorAt indexes this. */
  readonly sectors: Sector[];
  readonly sectorAt: number[] = [];
  /** The real-world circuit this track was built from (absent for generated layouts). */
  readonly real: RealTrack | null;
  /** Signed curvature (1/m), + = turning right. */
  readonly curvature: number[] = [];
  /** AI racing line lateral offset and target speed. */
  readonly line: number[] = [];
  readonly safeSpeed: number[] = [];
  /** Fastest speed each sample itself can be taken at (no braking look-ahead): the braking-line assist. */
  readonly cornerSpeed: number[] = [];
  /** Standing water on wet tracks (aquaplaning in kart physics, mirror pools in the view). */
  readonly puddles: Puddle[] = [];
  /** Stunt ramps (point-to-point stages). */
  readonly ramps: Ramp[] = [];
  readonly jumpsS: number[] = [];
  length = 0;
  /** A loop (laps) or an open point-to-point stage from a start to a separate finish. */
  readonly closed: boolean;
  /** Number of samples along the centreline (stages scale it with their length). */
  readonly n: number;
  /** Start line and finish line along the path (a loop starts and finishes at 0). */
  startS = 0;
  finishS = 0;
  private grid = new Map<string, number[]>();

  /** Race distance of one lap (loop) or of the whole stage (start line to finish line). */
  /** Which leg a distance falls in, for once-per-lap rules (an ultimate): a lap on a circuit, every 3 km of a stage. */
  legOf(raceDist: number, leg = STAGE_LEG): number { return Math.floor(raceDist / (this.closed ? this.lapLength : leg)) + 1; }

  /** How far through the current leg, 0..1. */
  legFrac(raceDist: number): number { const L = this.closed ? this.lapLength : STAGE_LEG; return (((raceDist % L) + L) % L) / L; }

  get lapLength(): number { return this.closed ? this.length : this.finishS - this.startS; }

  /** Neighbour index: wraps on a loop, clamps at the ends of a stage. */
  ix(i: number): number {
    const n = this.n;
    return this.closed ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
  }

  constructor(def: TrackDef, reverse = false) {
    this.def = def;
    this.reverse = reverse;
    this.real = REAL_TRACKS[def.id] ?? null;
    this.sectors = this.real ? this.real.sectors.map((s) => ({ at: s.at, name: s.name })) : def.sectors;
    let loop: THREE.Vector3[];
    this.closed = !this.real?.open;
    let n = SAMPLES;
    if (this.real && !this.closed) {
      let len = 0;
      for (let i = 2; i < this.real.path.length; i += 2) len += Math.hypot(this.real.path[i] - this.real.path[i - 2], this.real.path[i + 1] - this.real.path[i - 1]);
      n = THREE.MathUtils.clamp(Math.round(len / 2.4), SAMPLES, 12000);
    }
    this.n = n;
    if (this.real && !this.closed) {
      // A stage: the real route from start to finish, corners tighter than the barriers rounded off.
      const control: [number, number][] = [];
      for (let i = 0; i < this.real.path.length; i += 2) control.push([this.real.path[i], this.real.path[i + 1]]);
      if (reverse) control.reverse();
      loop = buildOpen(control, n, Math.min(11.2, Math.max(...this.real.half)) + MIN_CORNER_MARGIN);
    } else if (this.real) {
      // Follow the real street centrelines; only corners tighter than the barriers get rounded off (a tighter one
      // folds the inner kerb and barrier over themselves). The city drops any building the rounded road reaches.
      const control: [number, number][] = [];
      for (let i = 0; i < this.real.path.length; i += 2) control.push([this.real.path[i], this.real.path[i + 1]]);
      if (reverse) control.reverse();
      loop = buildLoop(control, SAMPLES, Math.min(11.2, Math.max(...this.real.half)) + MIN_CORNER_MARGIN);
    } else {
      const features = trackFeatures(def.id);
      const shape = (R: number): [number, number][] => {
        const control: [number, number][] = [];
        const n = 180;
        for (let i = 0; i < n; i++) {
          const th = (i / n) * Math.PI * 2;
          let r = 1;
          for (const [k, a, ph] of def.lobes) r += a * 1.28 * Math.sin(k * th + ph);
          // Deep hairpins and technical S-bends.
          for (const f of features) {
            let d = th - f.at;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            r += f.amp * Math.exp(-((d / f.width) ** 2));
          }
          control.push([Math.cos(th) * R * r, Math.sin(th) * R * r]);
        }
        if (reverse) control.reverse();
        return control;
      };
      const minR = Math.max(def.halfWidth, ...def.sectors.map((s) => s.halfWidth ?? 0)) + MIN_CORNER_MARGIN;
      loop = buildLoop(shape(def.radius), SAMPLES, minR);
      // Scale to the calibrated 3-minute race target lap length (~2.12 km = ~60s/lap).
      const len0 = loop.reduce((n, p, i) => n + p.distanceTo(loop[this.ix(i + 1)]), 0);
      loop = buildLoop(shape(def.radius * (TARGET_LENGTH / len0)), SAMPLES, minR);
    }

    // Start on the straightest stretch so the grid and gantry sit on a straight.
    const turn = (i: number) => {
      const a = loop[this.ix(i - 6)], b = loop[i], c = loop[this.ix(i + 6)];
      const v1 = new THREE.Vector3().subVectors(b, a).normalize(), v2 = new THREE.Vector3().subVectors(c, b).normalize();
      return 1 - v1.dot(v2);
    };
    let bestStart = 0, bestScore = Infinity;
    if (this.closed) for (let i = 0; i < this.n; i += 8) {
      let sum = 0;
      for (let k = -60; k <= 30; k += 3) sum += turn(this.ix(i + k));
      if (sum < bestScore) { bestScore = sum; bestStart = i; }
    }
    loop = [...loop.slice(bestStart), ...loop.slice(0, bestStart)];

    let acc = 0;
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.n; i++) {
      const p = loop[i].clone();
      if (i > 0) acc += p.distanceTo(this.points[i - 1]);
      this.points.push(p);
      this.dist.push(acc);
      const t = new THREE.Vector3().subVectors(loop[this.ix(i + 1)], loop[this.ix(i - 1)]).setY(0).normalize();
      this.tangents.push(t);
      this.rights.push(new THREE.Vector3().crossVectors(t, up).normalize());
    }
    this.length = this.closed ? acc + this.points[n - 1].distanceTo(this.points[0]) : acc;
    // A stage: room for the grid behind the start line, and a run-off past the finish.
    if (!this.closed) { this.startS = Math.min(80, acc * 0.1); this.finishS = Math.max(this.startS + 200, acc - 150); }

    this.buildProfile();
    this.buildLine();
    for (let i = 0; i < this.n; i++) {
      const p = this.points[i];
      const key = this.cellKey(p.x, p.z);
      let arr = this.grid.get(key);
      if (!arr) this.grid.set(key, (arr = []));
      arr.push(i);
    }
    this.buildWallCaps();
  }

  /** Per-sample barrier offset limit: half the gap to any other part of the route running alongside (switchbacks). */
  private wallCap: number[] = [];

  private buildWallCaps(): void {
    const reach = 40;
    for (let i = 0; i < this.n; i++) {
      const p = this.points[i];
      let gap = Infinity;
      const cx = Math.floor(p.x / 30), cz = Math.floor(p.z / 30);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const j of this.grid.get(`${cx + dx},${cz + dz}`) ?? []) {
          if (Math.abs(this.deltaS(this.dist[i], this.dist[j])) < 150) continue;
          const d = Math.hypot(this.points[j].x - p.x, this.points[j].z - p.z);
          if (d < gap) gap = d;
        }
      }
      this.wallCap.push(gap < reach * 2 ? gap / 2 - 0.4 : Infinity);
    }
  }

  /** For each lap sample, the nearest sample of the real street path (windowed walk so close stretches never swap). */
  private realIndex(): number[] {
    const path = this.real!.path;
    const n = path.length / 2;
    const near = (i: number, from: number, span: number) => {
      const p = this.points[i];
      let best = from, bestD = Infinity;
      for (let k = -span; k <= span; k++) {
        const j = this.closed ? (((from + k) % n) + n) % n : Math.max(0, Math.min(n - 1, from + k));
        const d = (path[j * 2] - p.x) ** 2 + (path[j * 2 + 1] - p.z) ** 2;
        if (d < bestD) { bestD = d; best = j; }
      }
      return best;
    };
    const out: number[] = [];
    let j = near(0, 0, n);
    for (let i = 0; i < this.n; i++) {
      j = near(i, j, 12);
      // Lost the path (the smoothed line cut across a hairpin, so the nearest baked point stayed behind): find it
      // again further along, or the rest of a stage would read its elevation from the wrong place.
      const p = this.points[i];
      const off = (path[j * 2] - p.x) ** 2 + (path[j * 2 + 1] - p.z) ** 2;
      if (off > 25 * 25) {
        let best = j, bestD = off;
        for (let k = 1; k <= 600; k++) {
          const jj = this.closed ? (j + k) % n : Math.min(n - 1, j + k);
          const d = (path[jj * 2] - p.x) ** 2 + (path[jj * 2 + 1] - p.z) ** 2;
          if (d < bestD) { bestD = d; best = jj; }
        }
        j = best;
      }
      out.push(j);
    }
    return out;
  }

  private buildProfile(): void {
    const { def, length: L } = this;
    const smoothCircular = (arr: number[], windowMeters: number): number[] => {
      const w = Math.max(2, Math.round(windowMeters / Math.max(L / this.n, 0.25)));
      const out = new Array<number>(this.n);
      let sum = 0;
      for (let k = -w; k <= w; k++) sum += arr[this.ix(k)];
      const span = w * 2 + 1;
      for (let i = 0; i < this.n; i++) {
        out[i] = sum / span;
        sum += arr[this.ix(i + w + 1)] - arr[this.ix(i - w)];
      }
      return out;
    };

    if (this.real) {
      const r = this.real;
      const idx = this.realIndex();
      const n = r.elev.length;
      const order = r.sectors.map((s, i) => ({ at: s.at, i })).sort((a, b) => a.at - b.at);
      const rawW: number[] = [];
      const rawY: number[] = [];
      for (let i = 0; i < this.n; i++) {
        const j = idx[i];
        rawY.push(r.elev[j]);
        const ta = this.tangents[this.ix(i - 4)];
        const tb = this.tangents[this.ix(i + 4)];
        const turnMag = Math.abs(ta.x * tb.z - ta.z * tb.x);
        const cornerNarrow = Math.min(0.8, turnMag * 3.5);
        rawW.push(THREE.MathUtils.clamp(r.half[j] * 0.96 - cornerNarrow, 7.6, 11.2));
        // Weather surfaces (snow, wet, sand) cover the asphalt; cobbles and dirt stay what the street is.
        const real = r.surface[j];
        this.surfaces.push(real === 'asphalt' && ['snow', 'wet', 'sand'].includes(def.surface) ? def.surface : real);
        const f = j / n;
        let cur = order.length ? order[order.length - 1].i : 0;
        for (const o of order) if (f >= o.at) cur = o.i;
        this.sectorAt.push(cur);
      }
      // 3-pass wide circular Gaussian-like smoothing eliminates all nearest-neighbor stair-step artifacts
      const pass1 = smoothCircular(rawY, 56);
      const pass2 = smoothCircular(pass1, 34);
      let smoothY = smoothCircular(pass2, 18);
      // Where the smoothed line cuts across a hairpin the same drop comes over less road: re-smooth just those
      // stretches (and 40 m either side) until nothing is steeper than a real street (~30 %).
      for (let pass = 0; pass < 12; pass++) {
        const steep = new Array<number>(this.n).fill(0);
        let any = false;
        for (let i = 0; i < this.n - 1; i++) {
          const ds = Math.max(this.dist[i + 1] - this.dist[i], 0.05);
          if (Math.abs(smoothY[i + 1] - smoothY[i]) / ds > 0.3) { steep[i] = 1; any = true; }
        }
        if (!any) break;
        const reach = Math.round(40 / Math.max(L / this.n, 0.25));
        const mask = new Array<number>(this.n).fill(0);
        for (let i = 0; i < this.n; i++) if (steep[i]) for (let k = -reach; k <= reach; k++) mask[this.ix(i + k)] = 1;
        const wide = smoothCircular(smoothY, 50);
        smoothY = smoothY.map((y, i) => (mask[i] ? wide[i] : y));
      }
      const baseStartY = smoothY[0];
      for (let i = 0; i < this.n; i++) {
        const s = this.dist[i];
        const dStart = this.closed ? Math.min(s, L - s) : Math.abs(s - this.startS) + START_FLAT * 0.2;
        const blend = THREE.MathUtils.smoothstep(dStart, START_FLAT * 0.35, START_FLAT * 1.45);
        this.points[i].y = baseStartY + (smoothY[i] - baseStartY) * blend;
      }

      const smoothW = smoothCircular(rawW, 24);
      for (let i = 0; i < this.n; i++) this.width.push(smoothW[i]);

      this.jumpsS.push(...def.jumps.map((jf) => (this.reverse ? (1 - jf) : jf) * L));
      this.addJumps();
      return;
    }
    const fracs = def.sectors.map((s) => (this.reverse ? (1 - s.at) % 1 : s.at));
    // Sector lookup by lap fraction (reversed tracks mirror the fractions).
    const order = def.sectors.map((s, i) => ({ s, at: fracs[i], i })).sort((a, b) => a.at - b.at);
    const sectorOf = (f: number) => {
      let cur = order[order.length - 1];
      for (const o of order) if (f >= o.at) cur = o;
      return cur;
    };
    this.jumpsS.push(...def.jumps.map((j) => (this.reverse ? (1 - j) : j) * L));
    const rawW: number[] = [];
    for (let i = 0; i < this.n; i++) {
      const s = this.dist[i];
      const f = s / L;
      const sec = sectorOf(f);
      this.sectorAt.push(sec.i);
      const ta = this.tangents[this.ix(i - 4)];
      const tb = this.tangents[this.ix(i + 4)];
      const turnMag = Math.abs(ta.x * tb.z - ta.z * tb.x);
      const baseW = (sec.s.halfWidth ?? def.halfWidth) * 0.85 - Math.min(1.2, turnMag * 6.0);
      rawW.push(THREE.MathUtils.clamp(baseW, 5.2, 7.0));
      this.surfaces.push(sec.s.surface ?? def.surface);
      // Rolling hills, flattened around the start/finish straight.
      const { amp, count, phase } = def.hills;
      let y = amp * Math.sin((2 * Math.PI * count * s) / L + phase);
      y += amp * 0.35 * Math.sin((2 * Math.PI * (count * 2 + 1) * s) / L + phase * 1.7);
      const dStart = Math.min(s, L - s);
      y *= THREE.MathUtils.smoothstep(dStart, START_FLAT * 0.5, START_FLAT * 1.6);
      this.points[i].y = y;
    }
    // Smooth width changes over ~24 m.
    const smoothW = smoothCircular(rawW, 24);
    for (let i = 0; i < this.n; i++) this.width.push(smoothW[i]);
    this.addJumps();
  }

  /** Smooth motorsport crest rollers so cars get airtime at speed without stair-step ledges in the asphalt. */
  private addJumps(): void {
    const L = this.length;
    for (const js of this.jumpsS) {
      for (let i = 0; i < this.n; i++) {
        let d = this.dist[i] - js;
        if (d < -L / 2) d += L;
        if (d > L / 2) d -= L;
        let h = 0;
        if (d >= 0 && d < JUMP_LEN) {
          h = JUMP_HEIGHT * 0.5 * (1 - Math.cos((Math.PI * d) / JUMP_LEN));
        } else if (d >= JUMP_LEN && d < JUMP_LEN + JUMP_DROP) {
          h = JUMP_HEIGHT * 0.5 * (1 + Math.cos((Math.PI * (d - JUMP_LEN)) / JUMP_DROP));
        }
        this.points[i].y += h;
      }
    }
  }

  private buildLine(): void {
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const a = this.tangents[this.ix(i - 4)], b = this.tangents[this.ix(i + 4)];
      const ds = this.segLen(i) * 8;
      const cross = a.x * b.z - a.z * b.x; // + = turning left in x/z
      this.curvature.push(-cross / Math.max(ds, 1e-3));
    }
    // Racing line: drift to the outside before a bend, clip the inside apex.
    const look = Math.round(25 / (this.length / n));
    const raw: number[] = [];
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let k = 0; k < look; k++) c += this.curvature[this.ix(i + k)];
      c /= look;
      raw.push(THREE.MathUtils.clamp(c * 60, -1, 1) * this.width[i] * 0.62);
    }
    const sm = Math.round(18 / (this.length / n));
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -sm; k <= sm; k++) sum += raw[this.ix(i + k)];
      this.line.push(sum / (sm * 2 + 1));
    }
    // Safe cornering speed from radius (lateral grip ~30 m/s² race pace), worst case over the next 55 m.
    const radiusSpeed = this.curvature.map((c) => Math.sqrt(30 / Math.max(Math.abs(c), 1e-4)));
    const ahead = Math.round(55 / (this.length / n));
    for (let i = 0; i < n; i++) {
      let v = Infinity;
      for (let k = 0; k < ahead; k++) {
        const d = (k * this.length) / n;
        // Allow late race braking: v² ≤ v_corner² + 2·a·d with a ≈ 24 m/s².
        v = Math.min(v, Math.sqrt(radiusSpeed[this.ix(i + k)] ** 2 + 2 * 24 * d));
      }
      this.safeSpeed.push(v);
    }
    for (let i = 0; i < n; i++) {
      let v = Infinity;
      for (let k = -3; k <= 3; k++) v = Math.min(v, radiusSpeed[this.ix(i + k)]);
      this.cornerSpeed.push(v);
    }
    // Standing water only where it is actually raining (a damp sunset street stays a mirror, not a lake).
    const atmo = atmosphereFor(this.def.id);
    this.buildPuddles(atmo.weather.includes('rain') ? atmo.wet : 0, this.def.id);
    if (!this.closed) this.buildRamps();
  }

  /** Stunt ramps on the straightest stretches of a stage, about every 650 m, kickers and roll ramps in turn. */
  private buildRamps(): void {
    const step = 650;
    let k = 0;
    for (let s0 = this.startS + 320; s0 < this.finishS - 260; s0 += step) {
      let best = -1, bestC = Infinity;
      for (let s = s0 - 140; s <= s0 + 140; s += 10) {
        let c = 0;
        for (let d = -40; d <= 80; d += 8) c += Math.abs(this.curvature[this.indexAt(s + d)]);
        if (this.jumpsS.some((j) => Math.abs(j - s) < 90) || this.puddles.some((p) => Math.abs(p.s - s) < 40)) continue;
        if (c < bestC) { bestC = c; best = s; }
      }
      if (best < 0 || bestC > 0.35) continue;
      const i = this.indexAt(best);
      const side = k % 2 ? 1 : -1;
      const kind = k % 3 === 2 ? 'roll' : 'kicker';
      this.ramps.push({ s: best, lat: side * this.width[i] * 0.45, half: Math.min(2.8, this.width[i] * 0.42), len: 9, h: kind === 'roll' ? 1.5 : 1.7, kind, side });
      k++;
    }
  }

  /** Height a ramp adds to the road at (s, lat) (0 off every ramp). */
  rampAt(s: number, lat: number): number {
    for (const r of this.ramps) {
      const ds = s - r.s;
      if (ds < 0 || ds > r.len) continue;
      const dl = (lat - r.lat) / r.half;
      if (dl < -1 || dl > 1) continue;
      const rise = r.h * (ds / r.len);
      // A roll ramp is banked: higher on its outer side, so the car leaves it twisting.
      return r.kind === 'roll' ? rise * (0.45 + 0.55 * (0.5 + 0.5 * dl * r.side)) : rise;
    }
    return 0;
  }

  /** The ramp under (s, lat), if any. */
  rampUnder(s: number, lat: number): Ramp | null {
    for (const r of this.ramps) if (s >= r.s && s <= r.s + r.len && Math.abs(lat - r.lat) <= r.half) return r;
    return null;
  }

  /** Puddles on wet tracks: most gather along the edges, one in three spreads across the racing line. */
  private buildPuddles(wet: number, id: string): void {
    if (wet < 0.55) return;
    let seed = 7;
    for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    const count = Math.round((this.length / 160) * wet);
    for (let p = 0; p < count; p++) {
      const s = 80 + ((p + rnd() * 0.7) / count) * (this.length - 160);
      if (this.jumpsS.some((j) => Math.abs(this.deltaS(j, s)) < 35)) continue;
      const i = this.indexAt(s);
      const half = this.width[i];
      const len = 6 + rnd() * 10, w = 2.4 + rnd() * 3;
      const across = rnd() < 0.34;
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = across
        ? THREE.MathUtils.clamp(this.line[i] + (rnd() - 0.5) * 2.5, -half + w / 2, half - w / 2)
        : side * Math.max(0, half - w / 2 - 0.4 - rnd() * 1.6);
      this.puddles.push({ s, lat, len, w, deep: 0.65 + rnd() * 0.35 });
    }
  }

  /** Water depth 0..1 under a point of the road (0 when dry). */
  puddleAt(s: number, lat: number): number {
    let d = 0;
    for (const p of this.puddles) {
      const a = this.deltaS(p.s, s) / (p.len / 2);
      if (a > 1 || a < -1) continue;
      const b = (lat - p.lat) / (p.w / 2);
      const q = a * a + b * b;
      if (q < 1) d = Math.max(d, p.deep * Math.sqrt(1 - q));
    }
    return d;
  }

  private segLen(i: number): number {
    return this.points[i].distanceTo(this.points[this.ix(i + 1)]);
  }

  private cellKey(x: number, z: number): string {
    return `${Math.floor(x / 30)},${Math.floor(z / 30)}`;
  }

  wrapS(s: number): number {
    if (!this.closed) return Math.max(0, Math.min(this.length, s));
    return ((s % this.length) + this.length) % this.length;
  }

  indexAt(s: number): number {
    const w = this.wrapS(s);
    let lo = 0, hi = this.n - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.dist[mid] <= w) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /** Interpolated center-line position (with elevation) at lap distance s, shifted laterally. */
  sample(s: number, lateral = 0, out = new THREE.Vector3()): THREE.Vector3 {
    const i = this.indexAt(s);
    const j = this.ix(i + 1);
    const s0 = this.dist[i], s1 = j === 0 ? this.length : j === i ? s0 + 1 : this.dist[j];
    const f = THREE.MathUtils.clamp((this.wrapS(s) - s0) / Math.max(s1 - s0, 1e-6), 0, 1);
    out.lerpVectors(this.points[i], this.points[j], f);
    return out.addScaledVector(this.rights[i], lateral);
  }

  heightAt(s: number): number {
    const i = this.indexAt(s);
    const j = this.ix(i + 1);
    const s0 = this.dist[i], s1 = j === 0 ? this.length : j === i ? s0 + 1 : this.dist[j];
    const f = THREE.MathUtils.clamp((this.wrapS(s) - s0) / Math.max(s1 - s0, 1e-6), 0, 1);
    return this.points[i].y + (this.points[j].y - this.points[i].y) * f;
  }

  halfWidthAt(i: number): number {
    return this.width[i];
  }

  wallAt(i: number): number {
    // Where another part of the route runs alongside, the barrier stops halfway across the gap.
    return Math.max(this.width[i] + 0.3, Math.min(this.width[i] + RUNOFF, this.wallCap[i] ?? Infinity));
  }

  query(x: number, z: number, hint = -1, out: Hit = newHit()): Hit {
    let best = -1, bestD = Infinity;
    const scan = (i: number) => {
      const p = this.points[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    };
    if (hint >= 0) {
      for (let k = -50; k <= 50; k++) scan(this.ix(hint + k));
      // A hint can be stale after a teleport; fall back to the grid if we're far away.
      if (bestD > 60 * 60) best = -1;
    }
    if (best < 0) {
      bestD = Infinity;
      const cx = Math.floor(x / 30), cz = Math.floor(z / 30);
      for (let r = 0; r < 6 && best < 0; r++) {
        for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          for (const i of this.grid.get(`${cx + dx},${cz + dz}`) ?? []) scan(i);
        }
        // One more ring after the first hit to be sure the nearest is found.
        if (best >= 0) for (let dx = -r - 1; dx <= r + 1; dx++) for (let dz = -r - 1; dz <= r + 1; dz++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r + 1) continue;
          for (const i of this.grid.get(`${cx + dx},${cz + dz}`) ?? []) scan(i);
        }
      }
      if (best < 0) for (let i = 0; i < this.n; i++) scan(i);
    }
    const p = this.points[best], t = this.tangents[best], r = this.rights[best];
    const along = (x - p.x) * t.x + (z - p.z) * t.z;
    out.index = best;
    out.s = this.wrapS(this.dist[best] + along);
    out.lateral = (x - p.x) * r.x + (z - p.z) * r.z;
    out.point.copy(p);
    out.tangent.copy(t);
    out.right.copy(r);
    return out;
  }

  deltaS(a: number, b: number): number {
    let d = b - a;
    if (!this.closed) return d;
    if (d > this.length / 2) d -= this.length;
    if (d < -this.length / 2) d += this.length;
    return d;
  }

  /** Evenly spaced, low-curvature lap positions (boost pads, pod rows, gates). */
  spots(count: number, offset: number): number[] {
    const out: number[] = [];
    for (let k = 0; k < count; k++) {
      const target = this.wrapS(((k + offset) / count) * this.length);
      let best = target, bestC = Infinity;
      for (let d = -60; d <= 60; d += 5) {
        const s = this.wrapS(target + d);
        const i = this.indexAt(s);
        const tooCloseToJump = this.jumpsS.some((j) => Math.abs(this.deltaS(j, s)) < 40);
        const c = Math.abs(this.curvature[i]) + (tooCloseToJump ? 1 : 0) + (Math.min(s, this.length - s) < 50 ? 1 : 0);
        if (c < bestC) { bestC = c; best = s; }
      }
      out.push(best);
    }
    return out;
  }
}
