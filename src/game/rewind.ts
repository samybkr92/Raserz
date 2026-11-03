// Rewind: the last 10 seconds of the race kept as snapshots, ten a second. Holding rewind steps the race back
// through them; letting go resumes from that moment and drops the future that was undone.
import * as THREE from 'three';
import type { Race, RaceEvent, Entity } from './race';

const RATE = 10, SECONDS = 10, MAX = RATE * SECONDS;
/** Rewinds per race: enough to undo a mistake, not enough to replay a whole boss fight. */
export const REWINDS = 3;

type Bag = Record<string, unknown>;
interface Snap { race: Bag; karts: Map<number, Bag>; ais: Bag[]; entities: Entity[] }

function copy(v: unknown): unknown {
  if (v instanceof THREE.Vector3 || v instanceof THREE.Quaternion || v instanceof THREE.Color) return v.clone();
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, copy(x)]));
  if (v instanceof Set) return new Set(v);
  if (Array.isArray(v)) return v.map(copy);
  // Plain records are state; class instances (karts, defs, the track) are shared references.
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    const o: Bag = {};
    for (const [k, x] of Object.entries(v)) o[k] = copy(x);
    return o;
  }
  return v;
}

function capture(o: object, skip: string[] = []): Bag {
  const out: Bag = {};
  for (const [k, v] of Object.entries(o)) if (!skip.includes(k) && typeof v !== 'function') out[k] = copy(v);
  return out;
}

/** Write a snapshot back in place, so anything holding a reference (views, HUD) sees the restored values. */
function restore(o: object, bag: Bag): void {
  const t = o as Bag;
  for (const [k, v] of Object.entries(bag)) {
    const cur = t[k];
    if (cur instanceof THREE.Vector3 || cur instanceof THREE.Quaternion || cur instanceof THREE.Color) (cur as THREE.Vector3).copy(v as THREE.Vector3);
    else if (cur instanceof Map) { cur.clear(); for (const [a, b] of v as Map<unknown, unknown>) cur.set(a, copy(b)); }
    else if (cur instanceof Set) { cur.clear(); for (const a of v as Set<unknown>) cur.add(a); }
    else if (Array.isArray(cur) && Object.isFrozen(cur) === false && k !== 'events') { cur.length = 0; cur.push(...(copy(v) as unknown[])); }
    else if (cur && typeof cur === 'object' && Object.getPrototypeOf(cur) === Object.prototype) { for (const key of Object.keys(cur)) delete (cur as Bag)[key]; Object.assign(cur, copy(v)); }
    else t[k] = copy(v);
  }
}

export class Rewind {
  private snaps: Snap[] = [];
  private t = 0;
  /** Where the playhead sits while rewinding (index into snaps, fractional). */
  private head = -1;
  left = REWINDS;

  constructor(private readonly race: Race) {}

  get active(): boolean { return this.head >= 0; }
  /** Seconds of race that can be undone right now. */
  get available(): number { return this.snaps.length / RATE; }
  get canStart(): boolean { return this.left > 0 && this.snaps.length > RATE * 0.5 && this.race.phase === 'racing'; }

  /** Call after each race step while racing normally. */
  record(dt: number): void {
    if (this.active || this.race.phase !== 'racing') return;
    this.t += dt;
    if (this.t < 1 / RATE - 1e-6) return;
    this.t = Math.max(0, this.t - 1 / RATE);
    const r = this.race;
    this.snaps.push({
      race: capture(r, ['cfg', 'track', 'karts', 'player', 'ais', 'entities', 'events', 'result']),
      // By id: standings may reorder the kart list.
      karts: new Map(r.karts.map((k) => [k.id, capture(k, ['setup', 'id', 'isPlayer'])])),
      ais: r.ais.map((a) => capture(a, ['kart', 'race', 'seed'])),
      entities: r.entities.map((e) => ({ ...(copy({ ...e }) as Entity) })),
    });
    if (this.snaps.length > MAX) this.snaps.shift();
  }

  start(): boolean {
    if (!this.canStart) return false;
    this.left--;
    this.head = this.snaps.length - 1;
    return true;
  }

  /** While held: step back at twice real time and show that moment. */
  step(dt: number, events: RaceEvent[]): void {
    if (!this.active) return;
    this.head = Math.max(0, this.head - dt * RATE * 2);
    this.apply(this.snaps[Math.floor(this.head)], events);
  }

  /** Let go: resume from the shown moment and forget everything after it. */
  release(): void {
    if (!this.active) return;
    this.snaps.length = Math.floor(this.head) + 1;
    this.head = -1;
    this.t = 0;
  }

  private apply(s: Snap, events: RaceEvent[]): void {
    const r = this.race;
    restore(r, s.race);
    for (const k of r.karts) { const b = s.karts.get(k.id); if (b) restore(k, b); }
    r.ais.forEach((a, i) => restore(a, s.ais[i]));
    // Entities: drop what did not exist then, bring back what was there (the view follows the events).
    const then = new Map(s.entities.map((e) => [e.id, e]));
    for (const e of r.entities) if (!then.has(e.id)) events.push({ type: 'remove', e });
    const now = new Set(r.entities.map((e) => e.id));
    r.entities.length = 0;
    for (const e of s.entities) {
      const live = { ...(copy({ ...e }) as Entity) };
      r.entities.push(live);
      if (!now.has(e.id)) events.push({ type: 'spawn', e: live });
    }
  }
}
