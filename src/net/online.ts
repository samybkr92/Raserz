// Free online play: peer-to-peer rooms over WebRTC (PeerJS public signalling, no game server).
// The host runs the authoritative race; guests send controls and render the host's snapshots.
import { Peer, type DataConnection } from 'peerjs';
import { driverById, carById } from '../data/roster';
import { trackById } from '../data/tracks';
import { CLASSES, type PowerClass, type StatKey } from '../data/economy';
import type { Controls } from '../game/kart';
import type { Snapshot, WireConfig, WireResult } from './sync';

export const PROTOCOL = 1;
export const MAX_PLAYERS = 8;
const PREFIX = 'wbr-room-';
const STATS: StatKey[] = ['speed', 'accel', 'handling', 'armor'];

export interface Hello {
  name: string; driverId: string; carId: string;
  levels: Partial<Record<PowerClass, Record<StatKey, number>>>; cosmetics: Record<string, string>; skin?: number;
}
export interface LobbyPlayer extends Hello { id: string }
export interface RoomSettings { trackId: string; format: 'standard' | 'elimination'; reverse: boolean; cls: PowerClass }

export type Msg =
  | { t: 'hello'; v: number; me: Hello }
  | { t: 'lobby'; players: LobbyPlayer[]; settings: RoomSettings }
  | { t: 'start'; cfg: WireConfig }
  | { t: 'ctl'; c: Controls }
  | { t: 'ready' }
  | { t: 'snap'; s: Snapshot }
  | { t: 'end'; r: WireResult }
  | { t: 'reject'; reason: string };

export interface SessionEvents {
  lobby(): void;
  start(cfg: WireConfig): void;
  snap(s: Snapshot): void;
  end(r: WireResult): void;
  control(peer: string, c: Controls): void;
  /** A guest finished loading the race. */
  ready(peer: string): void;
  left(peer: string): void;
  closed(reason: string): void;
}

/** Strip anything a remote peer could use to inject markup or break the sim. */
export function cleanHello(h: Partial<Hello> | undefined): Hello | null {
  if (!h || typeof h !== 'object') return null;
  const driver = driverById(String(h.driverId));
  const car = carById(String(h.carId));
  if (!driver || !car) return null;
  const levels: Hello['levels'] = {};
  for (const c of CLASSES) {
    const l = h.levels?.[c];
    if (l && typeof l === 'object') levels[c] = Object.fromEntries(STATS.map((s) => [s, Math.max(0, Math.min(5, Math.round(Number(l[s]) || 0)))])) as Record<StatKey, number>;
  }
  const cosmetics: Record<string, string> = {};
  for (const [k, v] of Object.entries(h.cosmetics ?? {}).slice(0, 8)) cosmetics[String(k).slice(0, 20)] = String(v).slice(0, 40);
  const name = String(h.name ?? '').replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 14) || driver.name;
  return { name, driverId: driver.id, carId: car.id, levels, cosmetics };
}

export function cleanControls(c: Partial<Controls> | undefined): Controls {
  const n = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number(v) || 0));
  return { throttle: n(c?.throttle, -1, 1), steer: n(c?.steer, -1, 1), drift: !!c?.drift, nitro: !!c?.nitro, item: !!c?.item, ult: !!c?.ult };
}

export function cleanSettings(s: Partial<RoomSettings> | undefined, fallback: RoomSettings): RoomSettings {
  const cls = Number(s?.cls) as PowerClass;
  return {
    trackId: s?.trackId && trackById(String(s.trackId)) ? String(s.trackId) : fallback.trackId,
    format: s?.format === 'elimination' ? 'elimination' : 'standard',
    reverse: !!s?.reverse,
    cls: CLASSES.includes(cls) ? cls : fallback.cls,
  };
}

function openPeer(id?: string): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
    const fail = (e: unknown) => { peer.destroy(); reject(e); };
    const timer = setTimeout(() => fail(new Error('Could not reach the matchmaking server. Check your connection.')), 12000);
    peer.once('open', () => { clearTimeout(timer); peer.off('error', fail); resolve(peer); });
    peer.once('error', (e) => { clearTimeout(timer); fail(e); });
  });
}

export class OnlineSession {
  players: LobbyPlayer[] = [];
  inRace = false;
  private conns = new Map<string, DataConnection>();
  private closed = false;

  private constructor(
    readonly role: 'host' | 'guest', readonly code: string, readonly me: string,
    private readonly peer: Peer, public settings: RoomSettings, private readonly ev: SessionEvents,
  ) {
    peer.on('disconnected', () => { if (!this.closed) peer.reconnect(); });
  }

  /** Open a room with a 5-digit code anyone can type on a pad or phone. */
  static async host(me: Hello, settings: RoomSettings, ev: SessionEvents): Promise<OnlineSession> {
    for (let attempt = 0; ; attempt++) {
      const code = String(10000 + Math.floor(Math.random() * 90000));
      try {
        const peer = await openPeer(PREFIX + code);
        const s = new OnlineSession('host', code, 'host', peer, settings, ev);
        s.players = [{ ...me, id: 'host' }];
        peer.on('connection', (c) => s.accept(c));
        return s;
      } catch (e) {
        if ((e as { type?: string }).type !== 'unavailable-id' || attempt >= 4) throw e;
      }
    }
  }

  static async join(code: string, me: Hello, ev: SessionEvents): Promise<OnlineSession> {
    const peer = await openPeer();
    const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
    const s = new OnlineSession('guest', code, peer.id, peer, { trackId: 'algiers', format: 'standard', reverse: false, cls: 250 }, ev);
    await new Promise<void>((resolve, reject) => {
      const done = (e?: Error) => { clearTimeout(timer); peer.off('error', onErr); if (e) { peer.destroy(); reject(e); } else resolve(); };
      const onErr = (e: { type?: string; message?: string }) => done(new Error(e.type === 'peer-unavailable' ? `Room ${code} not found` : e.message ?? 'Connection failed'));
      const timer = setTimeout(() => done(new Error(`Room ${code} not reachable`)), 15000);
      peer.on('error', onErr);
      conn.on('open', () => conn.send({ t: 'hello', v: PROTOCOL, me } satisfies Msg));
      conn.on('data', (raw) => {
        const m = raw as Msg;
        if (m?.t === 'reject') done(new Error(m.reason));
        else if (m?.t === 'lobby') { s.onGuestMessage(m); done(); }
      });
    });
    s.conns.set('host', conn);
    conn.removeAllListeners('data');
    conn.on('data', (raw) => s.onGuestMessage(raw as Msg));
    conn.on('close', () => s.shutdown('The host closed the room'));
    conn.on('error', () => s.shutdown('Lost connection to the host'));
    return s;
  }

  get isHost(): boolean { return this.role === 'host'; }

  // ---------- host ----------

  private accept(c: DataConnection): void {
    let joined = false;
    c.on('data', (raw) => {
      const m = raw as Msg;
      if (!joined) {
        if (m?.t !== 'hello') return;
        const reject = (reason: string) => { c.send({ t: 'reject', reason } satisfies Msg); setTimeout(() => c.close(), 300); };
        if (m.v !== PROTOCOL) return reject('Game versions differ — refresh both devices');
        if (this.inRace) return reject('Race in progress — try again after it ends');
        if (this.players.length >= MAX_PLAYERS) return reject('Room is full');
        const hello = cleanHello(m.me);
        if (!hello) return reject('Unknown driver or car');
        joined = true;
        this.conns.set(c.peer, c);
        this.players.push({ ...hello, id: c.peer });
        this.broadcastLobby();
        this.ev.lobby();
        return;
      }
      if (m?.t === 'ctl') this.ev.control(c.peer, cleanControls(m.c));
      else if (m?.t === 'ready') this.ev.ready(c.peer);
    });
    const gone = () => {
      if (!this.conns.delete(c.peer)) return;
      this.players = this.players.filter((p) => p.id !== c.peer);
      this.ev.left(c.peer);
      this.broadcastLobby();
      this.ev.lobby();
    };
    c.on('close', gone);
    c.on('error', gone);
  }

  setSettings(s: RoomSettings): void {
    this.settings = s;
    this.broadcastLobby();
  }

  broadcastLobby(): void {
    this.broadcast({ t: 'lobby', players: this.players, settings: this.settings });
  }

  broadcast(m: Msg): void {
    for (const c of this.conns.values()) if (c.open) c.send(m);
  }

  // ---------- guest ----------

  private onGuestMessage(m: Msg): void {
    switch (m?.t) {
      case 'lobby':
        this.players = (Array.isArray(m.players) ? m.players : []).slice(0, MAX_PLAYERS)
          .map((p) => { const h = cleanHello(p); return h ? { ...h, id: String(p.id) } : null; })
          .filter((p): p is LobbyPlayer => !!p);
        this.settings = cleanSettings(m.settings, this.settings);
        this.ev.lobby();
        break;
      case 'start': this.inRace = true; this.ev.start(m.cfg); break;
      case 'snap': this.ev.snap(m.s); break;
      case 'end': this.inRace = false; this.ev.end(m.r); break;
      case 'reject': this.shutdown(m.reason); break;
    }
  }

  sendControls(c: Controls): void { this.toHost({ t: 'ctl', c }); }
  sendReady(): void { this.toHost({ t: 'ready' }); }

  private toHost(m: Msg): void {
    const h = this.conns.get('host');
    if (h?.open) h.send(m);
  }

  /** Peers currently connected (host side). */
  get guests(): string[] { return [...this.conns.keys()]; }

  // ---------- both ----------

  private shutdown(reason: string): void {
    if (this.closed) return;
    this.close();
    this.ev.closed(reason);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const c of this.conns.values()) c.close();
    this.conns.clear();
    this.peer.destroy();
  }
}
