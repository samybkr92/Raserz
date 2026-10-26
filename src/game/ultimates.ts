// The 22 Signature Ultimates (GDD 2): 5 seconds each, once per lap.
import * as THREE from 'three';
import { ULT_SECONDS, type Kart } from './kart';
import type { Race } from './race';
import { layTrail } from './pods';

const T = ULT_SECONDS;
export const TIME_STOP_FREEZE = ULT_SECONDS;

export function activateUltimate(race: Race, k: Kart): void {
  const ring = (color: number, size: number) => race.emit({ type: 'ring', pos: k.pos.clone(), color, size });
  const affect = (range: number, fn: (o: Kart) => void) => {
    for (const o of race.near(k, range)) if (!o.protectedNow && !o.has('cloak')) fn(o);
  };
  switch (k.driver.ultimate) {
    case 'time-stop': {
      // Shield/Aegis raised during the 0.5 s warning protects from the freeze.
      for (const o of race.active) {
        if (o === k) continue;
        if (o.has('reflect')) { o.fx.get('reflect')!.t = 0; o.addFx('invuln', T); race.emit({ type: 'msg', text: 'SHIELD HELD — NOT FROZEN!', color: '#7fe9ff', kart: o }); }
      }
      // Spec: rivals, traps and missiles freeze solid for the full 5 s while Samy speeds ahead.
      race.timeStop = { by: k, t: TIME_STOP_FREEZE };
      race.emit({ type: 'sfx', name: 'timestop' });
      break;
    }
    case 'quantum-shrink':
      ring(0x3ff2ff, 30); // holographic grid pulse
      affect(30, (o) => o.addFx('shrink', T));
      break;
    case 'tectonic-slam':
      ring(0xffb347, 60);
      race.emit({ type: 'burst', pos: k.pos.clone(), color: 0x8a6a4a, n: 36 }); // flying rock
      affect(80, (o) => o.addFx('wobble', T, 0.75));
      race.emit({ type: 'sfx', name: 'quake' });
      break;
    case 'bass-drop':
      k.data.pulse = 0;
      break;
    case 'sandstorm-shield':
      k.addFx('reflect', T);
      k.addFx('absorb', T, 0);
      break;
    case 'repulsor-ramp':
      k.addFx('reflect', T);
      k.addFx('ram', T);
      break;
    case 'bramble-trap':
      layTrail(race, k, 'bramble', T);
      // Roots also burst across the road ahead of the pack behind her.
      for (const o of race.active) if (o !== k && o.raceDist < k.raceDist && k.raceDist - o.raceDist < 120) {
        race.spawn('trail', race.track.sample(o.hit.s + 25, o.hit.lateral), o.forward, { owner: k, life: T, radius: 4, data: { flavour: 'bramble' } });
      }
      break;
    case 'airtime-surge':
      k.addFx('glide', T);
      k.boost(T, 1.12);
      break;
    case 'plunder-aura':
      k.addFx('aura', T, 25);
      break;
    case 'phosphor-trail':
      layTrail(race, k, 'phosphor', T);
      break;
    case 'mirage-clone':
      for (const side of [-1, 1]) race.spawn('decoy', k.pos.clone(), k.forward, { owner: k, life: T, radius: 1.5, data: { side } });
      k.addFx('decoy', T);
      break;
    case 'echo-blast':
      k.addFx('absorb', T, 0);
      break;
    case 'spectral-chain': {
      const t = race.ahead(k, 90);
      if (t && !t.protectedNow) {
        k.addFx('tether', T, 14, t);
        t.addFx('speedcap', T, 0.75);
        k.boost(T, 1.25);
        race.emit({ type: 'beam', from: k.pos.clone(), to: t.pos.clone(), color: 0x9b5cff });
      } else k.boost(T * 0.6, 1.15);
      break;
    }
    case 'hydro-surge':
      layTrail(race, k, 'hydro', T);
      k.boost(2, 1.1);
      for (const o of race.active) if (o !== k && o.raceDist < k.raceDist && k.raceDist - o.raceDist < 60 && !o.protectedNow) o.addFx('grip', 3, 0.25);
      break;
    case 'wind-cutter':
      for (const off of [-3, 0, 3]) {
        const p = k.pos.clone().addScaledVector(k.forward, 3).addScaledVector(new THREE.Vector3(-k.forward.z, 0, k.forward.x), off);
        race.spawn('blade', p.setY(k.pos.y + 1), k.forward, { owner: k, life: 2.5, radius: 2 });
      }
      k.boost(T * 0.6, 1.12);
      break;
    case 'drone-escort':
      k.addFx('drones', T);
      k.addFx('reflect', T);
      k.data.zap = 0;
      break;
    case 'hyper-draft':
      k.boost(T, 1.45);
      race.emit({ type: 'sfx', name: 'warp' });
      break;
    case 'optical-glitch':
      k.addFx('cloak', T);
      // Break existing locks.
      for (const e of race.entities) if (e.target === k && ['seeker', 'hackdrone', 'mud', 'web'].includes(e.kind)) e.target = undefined;
      break;
    case 'tesla-tether':
      affect(22, (o) => o.addFx('tesla', T, 0, k));
      break;
    case 'zero-g':
      ring(0xc8b4ff, 25);
      affect(25, (o) => { o.addFx('zerog', T); o.cancelDrift(); });
      break;
    case 'shadow-void':
      k.addFx('ghost', T);
      k.addFx('wallghost', T);
      k.addFx('invuln', T);
      break;
    case 'solar-flare':
      race.emit({ type: 'ring', pos: k.pos.clone(), color: 0xfff4b0, size: 60 });
      for (const o of race.active) if (o !== k && !o.protectedNow && !o.has('cloak')) o.addFx('blind', T, 3);
      race.emit({ type: 'sfx', name: 'flare' });
      break;
  }
  race.stats.ultimates++;
}

/** Ongoing per-frame behaviour while an ultimate is active. */
export function updateUltimate(race: Race, k: Kart, dt: number): void {
  switch (k.driver.ultimate) {
    case 'bass-drop': {
      k.data.pulse = (Number(k.data.pulse) || 0) - dt;
      if (Number(k.data.pulse) <= 0) {
        k.data.pulse = 1;
        race.emit({ type: 'ring', pos: k.pos.clone(), color: 0xb05cff, size: 14 }); // purple sound rings
        for (const o of race.near(k, 15)) {
          if (o.protectedNow) continue;
          o.addFx('itemlock', T);
          o.vel.addScaledVector(o.pos.clone().sub(k.pos).setY(0).normalize(), 10);
        }
      }
      break;
    }
    case 'sandstorm-shield':
      for (const o of race.active) {
        if (o === k || o.raceDist > k.raceDist || k.raceDist - o.raceDist > 30 || o.protectedNow) continue;
        o.addFx('blind', 0.6, 4);
      }
      break;
    case 'plunder-aura':
      for (const o of race.near(k, k.fxv('aura', 25))) {
        if (o.protectedNow) continue;
        o.addFx('itemlock', 0.3);
        const drain = Math.min(o.nitro, (0.5 / T) * dt);
        o.nitro -= drain;
        k.nitro = Math.min(1, k.nitro + drain);
      }
      break;
    case 'echo-blast':
      if (k.ultTime <= dt) {
        const stored = k.fxv('absorb');
        const radius = 10 + Math.min(stored, 4) * 3;
        race.emit({ type: 'ring', pos: k.pos.clone(), color: 0xff4f4f, size: radius });
        for (const o of race.near(k, radius)) race.strike(o, k, 'bust');
      }
      break;
    case 'drone-escort': {
      k.data.zap = (Number(k.data.zap) || 0) - dt;
      if (Number(k.data.zap) <= 0) {
        k.data.zap = 1.2;
        const target = race.near(k, 25).filter((o) => !o.protectedNow && !o.has('cloak')).sort((a, b) => a.pos.distanceTo(k.pos) - b.pos.distanceTo(k.pos))[0];
        if (target) {
          race.emit({ type: 'beam', from: k.pos.clone().setY(k.pos.y + 2.5), to: target.pos.clone(), color: 0x7fb4ff });
          target.hurt(34);
          target.addFx('speedcap', 0.8, 0.7);
        }
      }
      break;
    }
    case 'tesla-tether':
      for (const o of race.active) {
        const f = o.fx.get('tesla');
        if (!f || f.t <= 0 || f.src !== k) continue;
        // The further they get from Blitz, the slower they move.
        const d = o.pos.distanceTo(k.pos);
        o.addFx('speedcap', 0.1, THREE.MathUtils.clamp(1 - d / 70, 0.35, 1));
        if (Math.random() < 0.3) race.emit({ type: 'beam', from: k.pos.clone().setY(k.pos.y + 1.5), to: o.pos.clone().setY(o.pos.y + 1), color: 0x7af0ff });
      }
      break;
    case 'quantum-shrink':
    case 'repulsor-ramp':
    case 'airtime-surge':
    default:
      break;
  }
}
