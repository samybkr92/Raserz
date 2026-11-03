// Shadow rival: Raserz learns how you drive each track (where you sit on the road, how fast you take each part of
// it) and, in quick races, one rival drives your line back at you. Kept per track and direction in local storage.
import type { Race } from './race';
import type { Track } from './track';

const BINS = 240;
const KEY = 'raserz.shadow.';

export interface ShadowLine { lane: number[]; speed: number[]; laps: number }

const key = (track: Track) => `${KEY}${track.def.id}${track.reverse ? '.r' : ''}`;

export function loadShadow(track: Track): ShadowLine | null {
  try {
    const raw = globalThis.localStorage?.getItem(key(track));
    if (!raw) return null;
    const s = JSON.parse(raw) as ShadowLine;
    return s.lane?.length === BINS && s.speed?.length === BINS ? s : null;
  } catch {
    return null;
  }
}

/** Value of a per-bin table at lap distance s, interpolated between bins. */
export function shadowAt(table: number[], track: Track, s: number): number {
  const f = (track.wrapS(s) / track.length) * BINS;
  const i = Math.floor(f) % BINS, j = (i + 1) % BINS, t = f - Math.floor(f);
  return table[i] * (1 - t) + table[j] * t;
}

/** Watches the player during a race and, at the finish, folds the lap into the stored shadow. */
export class ShadowRecorder {
  private lane = new Float64Array(BINS);
  private speed = new Float64Array(BINS);
  private n = new Uint16Array(BINS);
  private saved = false;

  constructor(private readonly race: Race) {}

  record(): void {
    const r = this.race, k = r.player;
    if (r.phase !== 'racing' || k.finished || k.airborne || !k.onRoad || k.bustTime > 0 || k.speed < 5) return;
    const b = Math.floor((r.track.wrapS(k.hit.s) / r.track.length) * BINS) % BINS;
    this.lane[b] += k.hit.lateral;
    this.speed[b] += k.speed;
    this.n[b]++;
  }

  /** Save once the player has finished (only if they covered most of the lap cleanly). */
  save(): boolean {
    if (this.saved || !this.race.player.finished) return false;
    this.saved = true;
    let covered = 0;
    for (let i = 0; i < BINS; i++) if (this.n[i]) covered++;
    if (covered < BINS * 0.8) return false;
    const old = loadShadow(this.race.track);
    const lane: number[] = [], speed: number[] = [];
    for (let i = 0; i < BINS; i++) {
      // Gaps (a jump, a spin) borrow from the neighbours.
      let j = i, d = 0;
      while (!this.n[j] && d < BINS) { d++; j = (i + (d % 2 ? -1 : 1) * Math.ceil(d / 2) + BINS) % BINS; }
      const l = this.lane[j] / this.n[j], v = this.speed[j] / this.n[j];
      // Blend with what was learnt before: recent laps count most.
      const w = old ? 0.6 : 1;
      lane.push(+(old ? old.lane[i] * (1 - w) + l * w : l).toFixed(2));
      speed.push(+(old ? old.speed[i] * (1 - w) + v * w : v).toFixed(2));
    }
    try {
      globalThis.localStorage?.setItem(key(this.race.track), JSON.stringify({ lane, speed, laps: (old?.laps ?? 0) + 1 }));
    } catch {
      return false;
    }
    return true;
  }
}
