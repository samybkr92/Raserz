// Every Power-Up Pod and every Signature Ultimate, used in a live race with rivals placed
// ahead, behind and alongside — checks no errors and that the intended effect lands.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { Race, type RaceEvent } from '../src/game/race';
import { usePod } from '../src/game/pods';
import { trackById } from '../src/data/tracks';
import { aiSetup } from '../src/game/setup';
import { PODS, type PodId } from '../src/data/powerups';
import { DRIVERS } from '../src/data/roster';
import { noControls, type Kart, type Controls } from '../src/game/kart';

const DT = 1 / 60;

function setup(playerId = 'teko', others = ['rook', 'mila', 'ox']) {
  const ids = [playerId, ...others];
  const entrants = ids.map((id, i) => ({ ...aiSetup(id, 500, 0.5), isPlayer: i === 0, skill: 1 }));
  const race = new Race({ track: trackById('autobahn'), reverse: false, laps: 2, format: 'standard', entrants, pods: true });
  for (let t = 0; t < 4; t += DT) race.update(DT, noControls());
  const [p, ahead, behind, side] = race.karts.slice().sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer));
  // Put everyone on a straight away from the start line, all moving.
  const t = race.track;
  // The straightest 100 m stretch (real street circuits have few long straights).
  let s0 = 300, best = Infinity;
  for (let s = 250; s < t.length - 300; s += 10) {
    let c = 0;
    for (let d = -30; d <= 70; d += 5) c += Math.abs(t.curvature[t.indexAt(s + d)]);
    if (c < best) { best = c; s0 = s; }
  }
  const put = (k: Kart, s: number, lat: number) => { k.placeAt(t, s, lat); k.raceDist = s; k.vel.copy(k.forward).multiplyScalar(18); };
  // The car behind is far enough back that dropped traps have armed (0.6 s) by the time it arrives.
  put(p, s0, -2); put(ahead, s0 + 28, -2); put(behind, s0 - 22, -2); put(side, s0, 3);
  race.updateStandings();
  race.events = [];
  return { race, p, ahead, behind, side };
}

/** Simple lane-keeping driver for everyone (no AI items/ultimates interfering). */
function drive(race: Race, k: Kart, extra: Partial<Controls> = {}): Controls {
  const t = race.track;
  const target = t.sample(k.hit.s + 15, THREE.MathUtils.clamp(k.hit.lateral, -5, 5));
  let d = Math.atan2(target.x - k.pos.x, target.z - k.pos.z) - k.heading;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return { ...noControls(), throttle: 0.6, steer: THREE.MathUtils.clamp(-d * 2.5, -1, 1), ...extra };
}

function run(race: Race, seconds: number, playerExtra: Partial<Controls> = {}): RaceEvent[] {
  const events: RaceEvent[] = [];
  // Freeze AI drivers' own decisions (no items or ultimates): drive them with the lane keeper.
  const thinks = race.ais.map((ai) => ai.think);
  for (const ai of race.ais) ai.think = () => drive(race, ai.kart);
  for (let t = 0; t < seconds; t += DT) {
    const extra = t === 0 ? playerExtra : {};
    race.update(DT, drive(race, race.player, extra));
    events.push(...race.events);
    race.events = [];
  }
  race.ais.forEach((ai, i) => { ai.think = thinks[i]; });
  return events;
}

const busted = (ev: RaceEvent[], k: Kart) => ev.some((e) => e.type === 'bust' && e.kart === k);
const spawned = (ev: RaceEvent[], kind: string) => ev.filter((e) => e.type === 'spawn' && e.e.kind === kind).length;

describe('power-up pods', () => {
  const cases: Record<PodId, (c: ReturnType<typeof setup>, ev: RaceEvent[]) => void> = {
    'plasma-nitro': ({ p }, ev) => { expect(p.boostTime > 0 || ev.some((e) => e.type === 'sfx')).toBe(true); expect(spawned(ev, 'trail')).toBeGreaterThan(3); },
    'plasma-seeker': ({ ahead }, ev) => { expect(spawned(ev, 'seeker')).toBe(1); expect(busted(ev, ahead)).toBe(true); },
    'gravity-well': (_, ev) => expect(spawned(ev, 'well')).toBe(1),
    'reflect-aegis': ({ p }) => expect(p.has('reflect')).toBe(true),
    'pulse-mine': ({ behind }, ev) => { expect(spawned(ev, 'mine')).toBe(1); expect(busted(ev, behind)).toBe(true); },
    'kinetic-wave': ({ side }) => expect(side.has('speedcap') || side.damage > 0).toBe(true),
    'toxic-mist': ({ behind }, ev) => { expect(spawned(ev, 'mist')).toBe(3); expect(behind.damage > 0 || behind.has('blind')).toBe(true); },
    'mag-tether': ({ p, ahead }) => expect(p.fx.get('tether')?.src).toBe(ahead),
    'overload-bolt': ({ ahead }) => expect(ahead.has('itemlock')).toBe(true),
    'steel-spikes': ({ behind }, ev) => { expect(spawned(ev, 'spikes')).toBe(1); expect(behind.has('grip')).toBe(true); },
    'frost-cannon': ({ ahead }) => expect(ahead.has('wobble')).toBe(true),
    'piston-ram': ({ side }) => expect(side.damage).toBeGreaterThan(0),
    'mud-splat': ({ ahead }) => expect(ahead.fxv('blind')).toBe(1),
    'glider-booster': ({ p }) => expect(p.has('glide')).toBe(true),
    'double-pod': ({ p }) => expect(p.slots.length).toBe(2),
    'slime-slick': ({ behind }, ev) => { expect(spawned(ev, 'slick')).toBe(1); expect(busted(ev, behind)).toBe(true); },
    'hack-drone': ({ race }, ev) => {
      // The drone flies to the race leader and wipes their stored pods (it can take a moment to catch a fast leader).
      const msg = ev.find((e) => e.type === 'msg' && / HACKED$/.test(e.text)) as { text: string } | undefined;
      expect(msg, 'drone reached the leader').toBeDefined();
      const hit = race.karts.find((k) => `${k.driver.name.toUpperCase()} HACKED` === msg!.text)!;
      expect(hit.slots).toHaveLength(0);
    },
    'concrete-barrier': (_, ev) => expect(spawned(ev, 'barrier')).toBe(1),
    'siphon-beam': ({ p, ahead }) => { expect(ahead.ult).toBeLessThan(0.8); expect(p.ult).toBeGreaterThan(0.1); },
    'parachute-trap': ({ race }) => { const leader = race.karts.find((k) => k.place === 1 && !k.isPlayer)!; expect(leader.has('chute')).toBe(true); },
    'spring-board': ({ behind }, ev) => { expect(spawned(ev, 'spring')).toBe(1); expect(behind.airTime > 0 || behind.airborne || ev.some((e) => e.type === 'sfx' && e.name === 'spring')).toBe(true); },
    'web-launcher': ({ ahead }) => expect(ahead.has('nonitro') && ahead.has('nodrift')).toBe(true),
    'phase-shift': ({ p }) => expect(p.has('ghost')).toBe(true),
    'tick-tock-bomb': (_, ev) => { expect(ev.some((e) => e.type === 'spawn' && e.e.kind === 'mine' && e.e.data.bomb)).toBe(true); expect(ev.some((e) => e.type === 'bust')).toBe(true); },
    'inferno-line': ({ behind }, ev) => { expect(spawned(ev, 'trail')).toBeGreaterThan(5); expect(behind.has('burn') || behind.damage > 0).toBe(true); },
  };
  for (const pod of PODS) {
    it(pod.name, () => {
      const c = setup();
      const leader = c.race.karts.find((k) => k.place === 1)!;
      leader.slots = ['shield' as never];
      c.ahead.ult = 0.8;
      c.ahead.nitro = 1;
      const durations: Partial<Record<PodId, number>> = { 'tick-tock-bomb': 9, 'pulse-mine': 3, 'slime-slick': 3, 'frost-cannon': 1.5, 'hack-drone': 1.2 };
      const evStart: RaceEvent[] = [];
      usePod(c.race, c.p, pod.id);
      evStart.push(...c.race.events);
      c.race.events = [];
      const checkEarly: PodId[] = ['reflect-aegis', 'mag-tether', 'overload-bolt', 'glider-booster', 'double-pod', 'phase-shift', 'parachute-trap', 'siphon-beam'];
      const ev = checkEarly.includes(pod.id) ? evStart.concat(run(c.race, 0.5)) : evStart.concat(run(c.race, durations[pod.id] ?? 4));
      cases[pod.id](c, ev);
    });
  }
});

describe('signature ultimates', () => {
  for (const d of DRIVERS) {
    it(`${d.name}: ${d.ultimateName}`, () => {
      const others = ['rook', 'mila', 'ox', 'gena', 'amine'].filter((x) => x !== d.id).slice(0, 3);
      const c = setup(d.id, others);
      const { race, p, ahead, behind, side } = c;
      p.ult = 1;
      ahead.ult = 0.5;
      ahead.nitro = behind.nitro = side.nitro = 1;
      const ev = run(race, d.ultimate === 'echo-blast' ? 5.6 : d.ultimate === 'time-stop' ? 1.2 : 1.0, { ult: true });
      expect(ev.some((e) => e.type === 'ult' && e.kart === p), 'ultimate fired').toBe(true);
      expect(p.ultLapUsed).toBeGreaterThan(0);
      const rivals = [ahead, behind, side];
      switch (d.ultimate) {
        case 'time-stop': expect(race.timeStop?.by).toBe(p); expect(rivals.every((k) => k.has('timestop'))).toBe(true); break;
        case 'quantum-shrink': expect(side.has('shrink')).toBe(true); break;
        case 'tectonic-slam': expect(rivals.every((k) => k.has('wobble'))).toBe(true); break;
        case 'bass-drop': expect(side.has('itemlock')).toBe(true); break;
        case 'sandstorm-shield': expect(p.has('reflect')).toBe(true); expect(behind.has('blind')).toBe(true); break;
        case 'repulsor-ramp': expect(p.has('ram') && p.has('reflect')).toBe(true); break;
        case 'bramble-trap': expect(ev.some((e) => e.type === 'spawn' && e.e.data.flavour === 'bramble')).toBe(true); break;
        case 'airtime-surge': expect(p.has('glide')).toBe(true); break;
        case 'plunder-aura': expect(side.has('itemlock')).toBe(true); expect(side.nitro).toBeLessThan(1); break;
        case 'phosphor-trail': expect(ev.some((e) => e.type === 'spawn' && e.e.data.flavour === 'phosphor')).toBe(true); break;
        case 'mirage-clone': expect(spawned(ev, 'decoy')).toBe(2); break;
        case 'echo-blast': expect(ev.some((e) => e.type === 'ring' && e.color === 0xff4f4f)).toBe(true); break;
        case 'spectral-chain': expect(ahead.has('speedcap')).toBe(true); expect(p.has('tether')).toBe(true); break;
        case 'hydro-surge': expect(behind.fxv('grip', 1)).toBeLessThan(0.5); break;
        case 'wind-cutter': expect(spawned(ev, 'blade')).toBe(3); break;
        case 'drone-escort': expect(p.has('drones')).toBe(true); expect(rivals.some((k) => k.damage > 0)).toBe(true); break;
        case 'hyper-draft': expect(p.boostMul).toBeGreaterThan(1.4); break;
        case 'optical-glitch': expect(p.has('cloak')).toBe(true); break;
        case 'tesla-tether': expect(side.has('tesla')).toBe(true); break;
        case 'zero-g': expect(side.has('zerog')).toBe(true); break;
        case 'shadow-void': expect(p.has('ghost') && p.has('wallghost') && p.has('invuln')).toBe(true); break;
        case 'solar-flare': expect(rivals.every((k) => k.fxv('blind') === 3)).toBe(true); break;
      }
      // Once per lap: a second press on the same lap does nothing.
      p.ult = 1;
      const again = run(race, 0.3, { ult: true });
      expect(again.some((e) => e.type === 'ult' && e.kart === p)).toBe(false);
    });
  }

  it('re-arms on the next lap', () => {
    const { race, p } = setup('vali');
    p.ult = 1;
    run(race, 0.2, { ult: true });
    expect(p.ultTime).toBeGreaterThan(0);
    // Jump to the next lap.
    p.raceDist += race.track.length;
    p.ultTime = 0;
    p.ult = 1;
    const ev = run(race, 0.2, { ult: true });
    expect(ev.some((e) => e.type === 'ult' && e.kart === p)).toBe(true);
  });

  it('a shield raised in the 0.5 s warning protects from Time Stop', () => {
    const { race, p, ahead } = setup('teko', ['samy', 'mila', 'ox']);
    const samy = race.karts.find((k) => k.driver.id === 'samy')!;
    samy.ult = 1;
    // Samy fires: give him the controls by temporarily making the race think he pressed it.
    (race as unknown as { tryUltimate(k: Kart): void }).tryUltimate(samy);
    expect(samy.ultWindup).toBeGreaterThan(0);
    p.addFx('reflect', 8);
    run(race, 0.8);
    expect(race.timeStop?.by).toBe(samy);
    expect(p.has('timestop')).toBe(false);
    expect(ahead === samy || ahead.has('timestop')).toBe(true);
  });
});
