// Racecraft rewards: slipstream, near misses and overtakes each top up the nitro and tell the player.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Race } from '../src/game/race';
import { trackById } from '../src/data/tracks';
import { aiSetup } from '../src/game/setup';
import { noControls, type Kart, type Controls } from '../src/game/kart';

const DT = 1 / 60;

function setup() {
  const entrants = ['teko', 'rook'].map((id, i) => ({ ...aiSetup(id, 500, 0.5), isPlayer: i === 0, skill: 1 }));
  const race = new Race({ track: trackById('autobahn'), reverse: false, laps: 2, format: 'standard', entrants, pods: false });
  // Rivals hold still until placed (the bonuses only start a few seconds into the race).
  for (const ai of race.ais) ai.think = () => noControls();
  for (let t = 0; t < 7; t += DT) race.update(DT, noControls());
  const t = race.track;
  let s0 = 300, best = Infinity;
  for (let s = 250; s < t.length - 300; s += 10) {
    if (t.jumpsS.some((j) => j > s - 60 && j < s + 120)) continue; // no kicker ramps on the test stretch
    let c = 0;
    for (let d = -30; d <= 70; d += 5) c += Math.abs(t.curvature[t.indexAt(s + d)]);
    if (c < best) { best = c; s0 = s; }
  }
  const p = race.player, rival = race.karts.find((k) => k !== p)!;
  const put = (k: Kart, s: number, lat: number, v: number) => { k.placeAt(t, s, lat); k.raceDist = s; k.vel.copy(k.forward).multiplyScalar(v); };
  return { race, p, rival, s0, put };
}

function lane(race: Race, k: Kart, lat: number, throttle: number): Controls {
  const target = race.track.sample(k.hit.s + 15, lat);
  let d = Math.atan2(target.x - k.pos.x, target.z - k.pos.z) - k.heading;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return { ...noControls(), throttle, steer: THREE.MathUtils.clamp(-d * 2.5, -1, 1) };
}

function toasts(race: Race, rival: Kart, seconds: number, pLat: number, rLat: number, rThrottle: number): string[] {
  const out: string[] = [];
  for (const ai of race.ais) ai.think = () => lane(race, rival, rLat, rThrottle);
  for (let t = 0; t < seconds; t += DT) {
    race.update(DT, lane(race, race.player, pLat, 1));
    for (const e of race.events) if (e.type === 'toast' && e.kart === race.player) out.push(e.text);
    race.events = [];
  }
  return out;
}

describe('racecraft', () => {
  it('slipstream: tucked in behind a rival tows the car and fills nitro', () => {
    const { race, p, rival, s0, put } = setup();
    put(p, s0, 0, 26); put(rival, s0 + 10, 0, 26);
    p.nitro = 0;
    const got = toasts(race, rival, 1.2, 0, 0, 1);
    expect(got).toContain('SLIPSTREAM');
    expect(p.nitro).toBeGreaterThan(0);
  });

  it('near miss: brushing past a slower rival without touching pays nitro', () => {
    const { race, p, rival, s0, put } = setup();
    put(p, s0 - 6, -1.6, 34); put(rival, s0, 1.6, 14);
    p.nitro = 0;
    const got = toasts(race, rival, 0.8, -1.6, 1.6, 0.2);
    expect(got).toContain('NEAR MISS  +NITRO');
    expect(p.nitro).toBeGreaterThanOrEqual(0.06);
  });

  it('no near miss when the cars touch', () => {
    const { race, p, rival, s0, put } = setup();
    put(p, s0 - 6, -0.6, 34); put(rival, s0, 0.6, 14);
    const got = toasts(race, rival, 0.8, -0.6, 0.6, 0.2);
    expect(got).not.toContain('NEAR MISS  +NITRO');
  });
});
