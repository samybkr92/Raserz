import { describe, it, expect } from 'vitest';
import { Race, type Format } from '../src/game/race';
import { AIDriver } from '../src/game/ai';
import { aiSetup } from '../src/game/setup';
import { noControls } from '../src/game/kart';
import {
  setupToWire, wireToConfig, encodeEvents, encodeSnapshot, applySnapshot, encodeResult, decodeResult, mergeRemote, ControlBuffer, type WireConfig,
} from '../src/net/sync';

// A circuit: the online race test needs a short lap (Algiers is a 23 km stage now).
function wire(format: Format, track = 'marrakech'): WireConfig {
  const host = { ...setupToWire(aiSetup('teko', 250, 0.5), 'host'), tag: 'HOST' };
  const guest = { ...setupToWire(aiSetup('mila', 250, 0.5), 'p1'), tag: 'GUEST' };
  const ais = ['rook', 'amine', 'samy'].map((id) => setupToWire(aiSetup(id, 250, 0.4), ''));
  for (const e of [host, guest]) e.skill = 1;
  return { trackId: track, reverse: false, laps: 1, format, entrants: [host, guest, ...ais] };
}

/** Host and client in lock-step: the client only ever sees snapshots, like over the wire. */
function playOnline(format: Format) {
  const w = JSON.parse(JSON.stringify(wire(format))) as WireConfig;
  const host = new Race(wireToConfig(w, 'host'));
  const client = new Race(wireToConfig(JSON.parse(JSON.stringify(w)), 'p1'));
  const hostPilot = new AIDriver(host.player, host, 3);
  // The guest is driven from the client's own view of the race.
  const guestPilot = new AIDriver(client.player, client, 4);
  const buf = new ControlBuffer();
  const dt = 1 / 60;
  let pending: ReturnType<typeof encodeEvents> = [];
  const seen = { spawns: 0, msgs: new Set<string>(), maxErr: 0, ents: 0 };
  let t = 0;
  for (let f = 0; !host.done && t < 400; f++, t += dt) {
    const go = host.phase === 'countdown';
    buf.push(go ? { ...noControls(), throttle: 1 } : guestPilot.think(dt));
    if (f % 2 === 0) { const c = buf.take(); if (c) mergeRemote(host, client.player.id, JSON.parse(JSON.stringify(c))); }
    host.update(dt, go ? { ...noControls(), throttle: 1 } : hostPilot.think(dt));
    pending.push(...encodeEvents(host.events));
    host.events = [];
    if (f % 3 === 0) {
      applySnapshot(client, JSON.parse(JSON.stringify(encodeSnapshot(host, pending))));
      pending = [];
      for (const ev of client.events) {
        if (ev.type === 'spawn') seen.spawns++;
        if (ev.type === 'msg') seen.msgs.add(ev.text);
      }
      client.events = [];
      for (const k of host.karts) seen.maxErr = Math.max(seen.maxErr, k.pos.distanceTo(client.karts[k.id].pos));
      seen.ents = Math.max(seen.ents, client.entities.length);
    }
  }
  return { host, client, seen, w };
}

describe('online sync', () => {
  it('wire config: each peer drives its own kart, AIs only run on the host', () => {
    const w = wire('standard');
    const h = new Race(wireToConfig(w, 'host'));
    const c = new Race(wireToConfig(w, 'p1'));
    expect(h.player.setup.tag).toBe('HOST');
    expect(c.player.setup.tag).toBe('GUEST');
    expect(h.ais.length).toBe(3);
    expect(c.ais.length).toBe(0);
    expect(h.karts.map((k) => k.driver.id)).toEqual(c.karts.map((k) => k.driver.id));
    expect(h.entities.length).toBe(c.entities.length);
  });

  it('a standard race replicates to the client and both see the same result', () => {
    const { host, client, seen } = playOnline('standard');
    expect(host.done).toBe(true);
    // The guest kart actually raced (driven only by networked controls).
    expect(host.karts[1].finished || host.karts[1].raceDist > host.track.length * 0.8).toBe(true);
    expect(seen.maxErr).toBeLessThan(0.05);
    expect(seen.spawns).toBeGreaterThan(0);
    const res = decodeResult(client, JSON.parse(JSON.stringify(encodeResult(host, host.outcome!))));
    client.setOutcome(res);
    expect(client.done).toBe(true);
    expect(res.entries.map((e) => e.kart.id)).toEqual(host.outcome!.entries.map((e) => e.kart.id));
    expect(res.entries[res.playerPlace - 1].kart).toBe(client.player);
    expect(res.entries.find((e) => e.isPlayer)!.name).toBe('GUEST');
  });

  it('elimination online ends when every human is out or the field is down to one', () => {
    const { host, seen } = playOnline('elimination');
    expect(host.done).toBe(true);
    expect([...seen.msgs].some((m) => /ELIMINATED/.test(m))).toBe(true);
  });

  it('a dropped guest is taken over by the AI', () => {
    const w = wire('standard');
    const host = new Race(wireToConfig(w, 'host'));
    host.dropRemote(1);
    expect(host.karts[1].setup.remote).toBe(false);
    const pilot = new AIDriver(host.player, host, 3);
    for (let t = 0; t < 30; t += 1 / 60) { host.update(1 / 60, host.phase === 'countdown' ? { ...noControls(), throttle: 1 } : pilot.think(1 / 60)); host.events = []; }
    expect(host.karts[1].raceDist).toBeGreaterThan(50);
  });

  it('control buffer never loses a one-shot tap', () => {
    const b = new ControlBuffer();
    b.push({ ...noControls(), item: true });
    b.push({ ...noControls(), throttle: 1 });
    const c = b.take()!;
    expect(c.item).toBe(true);
    expect(c.throttle).toBe(1);
    expect(b.take()).toBeNull();
  });
});
