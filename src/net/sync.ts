// Wire format for online races: kart setups, host snapshots, events and results.
// Pure data so it can be unit-tested without a network.
import * as THREE from 'three';
import { driverById, carById } from '../data/roster';
import { trackById } from '../data/tracks';
import type { PowerClass, StatKey } from '../data/economy';
import type { PodId } from '../data/powerups';
import { podLabel } from '../game/pods';
import { Race, type Entity, type EntityKind, type Format, type RaceConfig, type RaceEvent, type RaceResult } from '../game/race';
import type { Controls, FxName, KartSetup } from '../game/kart';

export interface WireSetup {
  driverId: string; carId: string; cls: PowerClass; levels: Record<StatKey, number>;
  cosmetics: Record<string, string>; skin?: number; skill: number; tag?: string;
  /** Peer that drives this kart ('' = AI, 'host' = the host). */
  peer: string;
}

export interface WireConfig { trackId: string; reverse: boolean; laps: number; format: Format; entrants: WireSetup[] }

export function setupToWire(s: KartSetup, peer: string): WireSetup {
  return { driverId: s.driver.id, carId: s.car.id, cls: s.cls, levels: { ...s.levels }, cosmetics: { ...s.cosmetics }, skin: s.skin, skill: s.skill, tag: s.tag, peer };
}

/** Build the RaceConfig a given peer runs: its own kart is the player, other humans are remote. */
export function wireToConfig(w: WireConfig, me: string): RaceConfig {
  return {
    track: trackById(w.trackId), reverse: w.reverse, laps: w.laps, format: w.format, pods: true, online: true,
    entrants: w.entrants.map((e) => ({
      driver: driverById(e.driverId), car: carById(e.carId), cls: e.cls, levels: { ...e.levels }, cosmetics: { ...e.cosmetics },
      skin: e.skin, skill: e.skill, tag: e.tag, isPlayer: e.peer === me,
      // On a client every other kart is driven by the host's snapshots, so none of them get a local AI.
      remote: e.peer !== me && (me !== 'host' || e.peer !== ''),
    })),
  };
}

// ---------- snapshots ----------

const r2 = (n: number) => Math.round(n * 100) / 100;
const v3 = (v: THREE.Vector3): [number, number, number] => [r2(v.x), r2(v.y), r2(v.z)];

type KartSnap = [
  id: number, pos: [number, number, number], vel: [number, number, number], heading: number, speed: number, vy: number,
  flags: number, driftDir: number, driftLevel: number, nitro: number, boostTime: number, ult: number, ultTime: number, ultWindup: number,
  slots: PodId[], damage: number, bustTime: number, bustTotal: number, fx: [FxName, number, number][], raceDist: number, lap: number,
  lapTimes: number[], finishTime: number, place: number, wallHit: number, pitch: number, roll: number, steerVis: number, landImpact: number, surface: string,
  hitsLanded: number,
];

type EntSnap = [id: number, kind: EntityKind, pos: [number, number, number], dir: [number, number, number], radius: number, owner: number, target: number, data: Entity['data'], life: number];

export type WireEvent =
  | { type: 'burst'; pos: number[]; color: number; n?: number }
  | { type: 'ring'; pos: number[]; color: number; size: number }
  | { type: 'beam'; from: number[]; to: number[]; color: number }
  | { type: 'msg'; text: string; color?: string; kart?: number }
  | { type: 'toast'; text: string; kart: number }
  | { type: 'sfx'; name: string; kart?: number }
  | { type: 'bust' | 'eliminated' | 'ult'; kart: number }
  | { type: 'lap'; kart: number; lap: number }
  | { type: 'countdown'; n: number };

export interface Snapshot {
  phase: Race['phase']; countdown: number; time: number; chronoLeft: number; elimIn: number;
  timeStop: [number, number] | null; karts: KartSnap[]; ents: EntSnap[]; events: WireEvent[];
}

const GLOBAL_MSG = /HACKED$|TICK-TOCK BOMB ON|BOMB PASSED|TIME STOP INCOMING/;

/** Kinds that never change after the race is built, so they are not streamed. */
const STATIC: EntityKind[] = ['pad', 'gate'];

/** Host → clients: serialise events, skipping messages that only make sense for the host's own kart. */
export function encodeEvents(events: RaceEvent[]): WireEvent[] {
  const out: WireEvent[] = [];
  for (const ev of events) {
    switch (ev.type) {
      case 'spawn': case 'remove': break;
      case 'burst': out.push({ type: 'burst', pos: v3(ev.pos), color: ev.color, n: ev.n }); break;
      case 'ring': out.push({ type: 'ring', pos: v3(ev.pos), color: ev.color, size: ev.size }); break;
      case 'beam': out.push({ type: 'beam', from: v3(ev.from), to: v3(ev.to), color: ev.color }); break;
      // Kart-less messages are mostly about the host's own kart; clients derive their own (see applySnapshot).
      case 'msg': if (ev.kart) out.push({ type: 'msg', text: ev.text, color: ev.color, kart: ev.kart.id }); else if (GLOBAL_MSG.test(ev.text)) out.push({ type: 'msg', text: ev.text, color: ev.color }); break;
      case 'toast': out.push({ type: 'toast', text: ev.text, kart: ev.kart.id }); break;
      case 'sfx': if (ev.kart) out.push({ type: 'sfx', name: ev.name, kart: ev.kart.id }); else if (ev.name === 'tick' || ev.name === 'timestop') out.push({ type: 'sfx', name: ev.name }); break;
      case 'bust': case 'eliminated': case 'ult': out.push({ type: ev.type, kart: ev.kart.id }); break;
      case 'lap': out.push({ type: 'lap', kart: ev.kart.id, lap: ev.lap }); break;
      case 'countdown': out.push({ type: 'countdown', n: ev.n }); break;
    }
  }
  return out;
}

export function encodeSnapshot(race: Race, events: WireEvent[]): Snapshot {
  return {
    phase: race.phase, countdown: r2(race.countdown), time: r2(race.time), chronoLeft: r2(race.chronoLeft), elimIn: r2(race.eliminationIn),
    timeStop: race.timeStop ? [race.timeStop.by.id, r2(race.timeStop.t)] : null,
    karts: race.karts.map((k) => [
      k.id, v3(k.pos), v3(k.vel), r2(k.heading), r2(k.speed), r2(k.vy),
      (k.airborne ? 1 : 0) | (k.onRoad ? 2 : 0) | (k.drifting ? 4 : 0) | (k.finished ? 8 : 0) | (k.eliminated ? 16 : 0),
      k.driftDir, k.driftLevel, r2(k.nitro), r2(k.boostTime), r2(k.ult), r2(k.ultTime), r2(k.ultWindup),
      [...k.slots], r2(k.damage), r2(k.bustTime), r2(k.bustTotal), [...k.fx].map(([n, f]) => [n, r2(f.t), r2(f.v)] as [FxName, number, number]),
      r2(k.raceDist), k.lap, k.lapTimes.map(r2), r2(k.finishTime), k.place, r2(k.wallHit), r2(k.pitch), r2(k.roll), r2(k.steerVis), r2(k.landImpact), k.surface,
      k.hitsLanded,
    ]),
    ents: race.entities.filter((e) => !e.dead && !STATIC.includes(e.kind)).map((e) => [
      e.id, e.kind, v3(e.pos), v3(e.dir), r2(e.radius), e.owner?.id ?? -1, e.target?.id ?? -1, e.data, Number.isFinite(e.life) ? r2(e.life) : -1,
    ]),
    events,
  };
}

/** Client: adopt the host's state. Entities are created/updated/removed to match. */
export function applySnapshot(race: Race, s: Snapshot): void {
  const me = race.player;
  const before = { slots: [...me.slots], finished: me.finished };
  race.phase = s.phase === 'done' ? 'racing' : s.phase; // the result arrives separately
  race.countdown = s.countdown;
  race.time = s.time;
  race.chronoLeft = s.chronoLeft;
  race.setEliminationIn(s.elimIn);
  race.timeStop = s.timeStop ? { by: race.karts[s.timeStop[0]], t: s.timeStop[1] } : null;
  for (const ks of s.karts) {
    const k = race.karts[ks[0]];
    if (!k) continue;
    k.pos.set(...ks[1]); k.vel.set(...ks[2]);
    k.heading = ks[3]; k.speed = ks[4]; k.vy = ks[5];
    const f = ks[6];
    k.airborne = !!(f & 1); k.onRoad = !!(f & 2); k.drifting = !!(f & 4); k.finished = !!(f & 8); k.eliminated = !!(f & 16);
    k.driftDir = ks[7]; k.driftLevel = ks[8]; k.nitro = ks[9]; k.boostTime = ks[10]; k.ult = ks[11]; k.ultTime = ks[12]; k.ultWindup = ks[13];
    k.slots = ks[14]; k.capacity = Math.max(1, ks[14].length); k.damage = ks[15]; k.bustTime = ks[16]; k.bustTotal = ks[17];
    k.fx.clear();
    for (const [n, t, v] of ks[18]) k.fx.set(n, { t, v });
    k.raceDist = ks[19]; k.lap = ks[20]; k.lapTimes = ks[21]; k.finishTime = ks[22]; k.place = ks[23]; k.wallHit = ks[24];
    k.pitch = ks[25]; k.roll = ks[26]; k.steerVis = ks[27]; k.landImpact = ks[28]; k.surface = ks[29] as typeof k.surface; k.hitsLanded = ks[30];
    race.track.query(k.pos.x, k.pos.z, k.hit.index, k.hit);
  }
  const seen = new Set<number>();
  const byId = new Map(race.entities.map((e) => [e.id, e]));
  for (const es of s.ents) {
    seen.add(es[0]);
    const owner = es[5] >= 0 ? race.karts[es[5]] : undefined, target = es[6] >= 0 ? race.karts[es[6]] : undefined;
    const e = byId.get(es[0]);
    if (e && !e.dead) {
      e.pos.set(...es[2]); e.dir.set(...es[3]); e.radius = es[4]; e.owner = owner; e.target = target; e.data = es[7]; e.life = es[8] < 0 ? Infinity : es[8];
    } else if (!e) {
      const ne: Entity = { id: es[0], kind: es[1], pos: new THREE.Vector3(...es[2]), dir: new THREE.Vector3(...es[3]), radius: es[4], owner, target, data: es[7], life: es[8] < 0 ? Infinity : es[8], arm: 0, hint: -1 };
      race.entities.push(ne);
      race.events.push({ type: 'spawn', e: ne });
    }
  }
  for (const e of race.entities) if (!e.dead && !STATIC.includes(e.kind) && !seen.has(e.id)) race.kill(e);
  for (let i = race.entities.length - 1; i >= 0; i--) if (race.entities[i].dead) race.entities.splice(i, 1);
  const msg = (text: string, color: string) => race.events.push({ type: 'msg', text, color });
  for (const w of s.events) {
    const ev = decodeEvent(race, w);
    race.events.push(ev);
    // Messages the host only raises for its own kart, rebuilt for this player.
    if (ev.type === 'bust' && ev.kart === me) msg('BUSTED!', '#ff5fa2');
    if (ev.type === 'ult' && ev.kart === me) msg(me.driver.ultimateName.toUpperCase() + '!', '#ffd23f');
    if (ev.type === 'eliminated') msg(ev.kart === me ? 'ELIMINATED!' : `${(ev.kart.setup.tag ?? ev.kart.driver.name).toUpperCase()} ELIMINATED`, '#ff5f5f');
    if (ev.type === 'lap' && ev.kart === me && race.cfg.format !== 'elimination') {
      if (ev.lap === race.laps) msg('FINAL LAP!', '#ffd23f');
      if (ev.lap <= race.laps) msg('ULTIMATE RE-ARMED', '#3ff2ff');
    }
  }
  if (me.slots.length > before.slots.length) race.events.push({ type: 'sfx', name: 'pickup' });
  else if (me.slots.length < before.slots.length && before.slots[0] && !s.events.some((e) => e.type === 'msg' && /HACKED/.test(e.text))) msg(podLabel(before.slots[0]), '#ffffff');
  if (me.finished && !before.finished) msg('FINISH!', '#ffd23f');
}

function decodeEvent(race: Race, ev: WireEvent): RaceEvent {
  const V = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
  const K = (id: number) => race.karts[id];
  switch (ev.type) {
    case 'burst': return { type: 'burst', pos: V(ev.pos), color: ev.color, n: ev.n };
    case 'ring': return { type: 'ring', pos: V(ev.pos), color: ev.color, size: ev.size };
    case 'beam': return { type: 'beam', from: V(ev.from), to: V(ev.to), color: ev.color };
    case 'msg': return { type: 'msg', text: ev.text, color: ev.color, kart: ev.kart === undefined ? undefined : K(ev.kart) };
    case 'toast': return { type: 'toast', text: ev.text, kart: K(ev.kart) };
    case 'sfx': return { type: 'sfx', name: ev.name, kart: ev.kart === undefined ? undefined : K(ev.kart) };
    case 'lap': return { type: 'lap', kart: K(ev.kart), lap: ev.lap };
    case 'countdown': return { type: 'countdown', n: ev.n };
    default: return { type: ev.type, kart: K(ev.kart) };
  }
}

/** Client prediction between snapshots: carry karts and projectiles along their velocity. */
export function extrapolate(race: Race, dt: number): void {
  if (race.phase !== 'racing' || race.timeStop) return;
  for (const k of race.karts) {
    if (k.eliminated || k.finished && k.speed < 1) continue;
    k.pos.addScaledVector(k.vel, dt);
    if (k.airborne) k.pos.y += k.vy * dt;
  }
}

// ---------- results ----------

export interface WireResult { entries: { kart: number; time: number; estimated: boolean; eliminated: boolean }[]; success?: boolean; bestLaps: Record<number, number> }

export function encodeResult(race: Race, r: RaceResult): WireResult {
  const bestLaps: Record<number, number> = {};
  for (const k of race.karts) if (k.lapTimes.length) bestLaps[k.id] = Math.min(...k.lapTimes);
  return { entries: r.entries.map((e) => ({ kart: e.kart.id, time: e.time, estimated: e.estimated, eliminated: e.eliminated })), success: r.success, bestLaps };
}

/** Rebuild the result from this peer's point of view (its own kart is the player). */
export function decodeResult(race: Race, w: WireResult): RaceResult {
  const entries = w.entries.map((e) => {
    const k = race.karts[e.kart];
    return { driverId: k.driver.id, name: k.setup.tag ?? k.driver.name, time: e.time, estimated: e.estimated, eliminated: e.eliminated, isPlayer: k.isPlayer, kart: k };
  });
  const playerPlace = entries.findIndex((e) => e.isPlayer) + 1;
  return { entries, playerPlace, success: w.success, bestLap: w.bestLaps[race.player.id] };
}

// ---------- controls ----------

/** Client side: merge one-shot buttons until the next send so a tap is never lost. */
export class ControlBuffer {
  private c: Controls | null = null;
  push(c: Controls): void {
    this.c = this.c ? { ...c, item: c.item || this.c.item, ult: c.ult || this.c.ult, nitro: c.nitro || this.c.nitro } : { ...c };
  }
  take(): Controls | null { const c = this.c; this.c = null; return c; }
}

/** Host side: one-shot buttons stay set until the race consumes them. */
export function mergeRemote(race: Race, id: number, c: Controls): void {
  const prev = race.remote.get(id);
  race.remote.set(id, prev ? { ...c, item: c.item || prev.item, ult: c.ult || prev.ult, nitro: c.nitro || prev.nitro } : c);
}
