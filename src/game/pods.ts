// Behaviour of the 25 Power-Up Pods (GDD 1.1).
import * as THREE from 'three';
import type { PodId } from '../data/powerups';
import type { Kart } from './kart';
import type { Race } from './race';

const behind = (k: Kart, d: number) => k.pos.clone().addScaledVector(k.forward, -d);
const ahead = (k: Kart, d: number) => k.pos.clone().addScaledVector(k.forward, d);

export function usePod(race: Race, k: Kart, pod: PodId): void {
  const sfx = (name: string) => race.emit({ type: 'sfx', name, kart: k });
  if (k.isPlayer) race.emit({ type: 'msg', text: podLabel(pod), color: '#ffffff' });
  switch (pod) {
    case 'plasma-nitro':
      k.boost(1.8, 1.12);
      layTrail(race, k, 'heat', 1.8);
      sfx('boost');
      break;
    case 'plasma-seeker': {
      const target = race.leader(k) && race.leader(k)!.place < k.place ? race.ahead(k, 140) ?? race.leader(k) : race.ahead(k, 140);
      race.spawn('seeker', ahead(k, 2.5).setY(k.pos.y + 1.2), k.forward, { owner: k, target: target ?? undefined, life: 7, radius: 1, arm: 0.2 });
      sfx('launch');
      break;
    }
    case 'gravity-well':
      race.spawn('well', ahead(k, 14), k.forward, { owner: k, life: 4, radius: 16 });
      sfx('well');
      break;
    case 'reflect-aegis':
      k.addFx('reflect', 8, 1);
      sfx('shield');
      break;
    case 'pulse-mine':
      race.spawn('mine', behind(k, 3.5), k.forward, { owner: k, life: 45, radius: 1.8, arm: 0.6 });
      break;
    case 'kinetic-wave':
      race.emit({ type: 'ring', pos: k.pos.clone(), color: 0x38bdf8, size: 12 });
      for (const o of race.near(k, 12)) {
        if (o.protectedNow) continue;
        const n = o.pos.clone().sub(k.pos).setY(0).normalize();
        o.vel.addScaledVector(n, 16);
        o.addFx('speedcap', 1.2, 0.7);
        o.hurt(15);
      }
      sfx('wave');
      break;
    case 'toxic-mist':
      for (let i = 0; i < 3; i++) race.spawn('mist', behind(k, 5 + i * 5), k.forward, { owner: k, life: 7, radius: 5 });
      break;
    case 'mag-tether': {
      const t = race.ahead(k, 70);
      if (t) { k.addFx('tether', 2.5, 22, t); race.emit({ type: 'beam', from: k.pos.clone(), to: t.pos.clone(), color: 0x3ff2ff }); }
      else k.boost(1);
      break;
    }
    case 'overload-bolt': {
      const top = race.active.filter((o) => o !== k && o.place <= 3);
      for (const o of top) {
        if (o.protectedNow) continue;
        o.addFx('itemlock', 4);
        race.emit({ type: 'beam', from: o.pos.clone().setY(o.pos.y + 30), to: o.pos.clone(), color: 0x7af0ff });
        race.emit({ type: 'burst', pos: o.pos.clone().setY(o.pos.y + 1), color: 0xbff8ff, n: 18 });
        if (o.isPlayer) race.emit({ type: 'msg', text: 'EMP! POWER-UPS LOCKED', color: '#7af0ff' });
      }
      sfx('zap');
      break;
    }
    case 'steel-spikes':
      race.spawn('spikes', behind(k, 4), k.forward, { owner: k, life: 30, radius: 3, arm: 0.5 });
      break;
    case 'frost-cannon':
      race.spawn('frost', ahead(k, 2.5).setY(k.pos.y + 1.2), k.forward, { owner: k, target: race.ahead(k, 80) ?? undefined, life: 3, radius: 1, arm: 0.1 });
      sfx('launch');
      break;
    case 'piston-ram': {
      const right = new THREE.Vector3(-k.forward.z, 0, k.forward.x);
      race.emit({ type: 'ring', pos: k.pos.clone(), color: 0xd0d6e0, size: 4 });
      for (const o of race.near(k, 7)) {
        if (o.protectedNow) continue;
        const side = Math.sign(o.pos.clone().sub(k.pos).dot(right)) || 1;
        o.vel.addScaledVector(right, side * 24);
        o.hurt(20);
      }
      sfx('ram');
      break;
    }
    case 'mud-splat':
      race.spawn('mud', ahead(k, 2.5).setY(k.pos.y + 1.2), k.forward, { owner: k, target: race.ahead(k, 90) ?? undefined, life: 4, radius: 1, arm: 0.1 });
      break;
    case 'glider-booster':
      k.addFx('glide', 2.8);
      k.boost(2.8, 1.05);
      sfx('glide');
      break;
    case 'double-pod':
      // Normally converted at pickup; if used directly, fill both slots.
      k.capacity = 2;
      while (k.slots.length < 2) {
        let next = race.rollPod(k);
        while (next === 'double-pod') next = race.rollPod(k);
        k.slots.push(next);
      }
      k.podCharge = 0.8;
      break;
    case 'slime-slick':
      race.spawn('slick', behind(k, 3.5), k.forward, { owner: k, life: 40, radius: 2.4, arm: 0.6 });
      break;
    case 'hack-drone': {
      const first = race.leader(k);
      race.spawn('hackdrone', ahead(k, 2.5).setY(k.pos.y + 2), k.forward, { owner: k, target: first ?? undefined, life: 9, radius: 1, arm: 0.2 });
      break;
    }
    case 'concrete-barrier':
      race.spawn('barrier', behind(k, 6), k.forward, { owner: k, life: 12, radius: 2.4 });
      break;
    case 'siphon-beam': {
      const t = race.ahead(k, 90);
      if (t) {
        const amount = t.ult * 0.25;
        t.ult -= amount;
        k.ult = Math.min(1, k.ult + Math.max(amount, 0.1));
        race.emit({ type: 'beam', from: t.pos.clone(), to: k.pos.clone(), color: 0xb05cff });
        race.emit({ type: 'burst', pos: k.pos.clone().setY(k.pos.y + 1), color: 0xc88cff, n: 12 });
      }
      break;
    }
    case 'parachute-trap': {
      const l = race.leader(k);
      if (l && l !== k && !l.protectedNow) {
        if (l.has('reflect')) { l.fx.get('reflect')!.t = 0; race.emit({ type: 'msg', text: 'BLOCKED!', color: '#7fe9ff', kart: l }); }
        else { l.addFx('chute', 5); if (l.isPlayer) race.emit({ type: 'msg', text: 'PARACHUTE! TOP SPEED DOWN', color: '#f43f5e' }); }
      }
      break;
    }
    case 'spring-board':
      race.spawn('spring', behind(k, 4), k.forward, { owner: k, life: 35, radius: 2, arm: 0.5 });
      break;
    case 'web-launcher':
      race.spawn('web', ahead(k, 2.5).setY(k.pos.y + 1.2), k.forward, { owner: k, target: race.ahead(k, 70) ?? undefined, life: 3.5, radius: 1, arm: 0.1 });
      break;
    case 'phase-shift':
      // Spec: ghost form (4 s) through cars, traps and walls (barriers no longer scrub speed).
      k.addFx('ghost', 4);
      k.addFx('wallghost', 4);
      sfx('phase');
      break;
    case 'tick-tock-bomb': {
      let target = race.leader(k);
      if (target === k || !target) target = race.active.find((o) => o.place === 2 && o !== k) ?? null;
      if (target) {
        race.spawn('mine', target.pos.clone(), k.forward, { owner: k, target, life: 5, radius: 1, data: { bomb: 1 } });
        race.emit({ type: 'msg', text: target.isPlayer ? 'PROXIMITY CORE! BUMP SOMEONE!' : 'PROXIMITY CORE ON THE LEADER', color: '#f43f5e' });
      }
      break;
    }
    case 'inferno-line':
      layTrail(race, k, 'inferno', 3.5);
      break;
  }
}

/** Drops trail segments behind the kart for a while (handled each frame by the race). */
export function layTrail(race: Race, k: Kart, flavour: string, seconds: number): void {
  k.trails.push({ flavour, t: seconds, gap: 0 });
  void race;
}

export function podLabel(pod: PodId): string {
  return pod.replace(/-/g, ' ').toUpperCase();
}
