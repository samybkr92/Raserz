// Meshes for race entities: projectiles, traps, pickups, gates, port containers.
import * as THREE from 'three';
import type { Entity } from '../game/race';
import type { Track } from '../game/track';

const M = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
const glow = (color: number, opacity = 0.9) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, toneMapped: false, depthWrite: false });

let padTex: THREE.CanvasTexture | null = null;
function padTexture(): THREE.CanvasTexture {
  if (padTex) return padTex;
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ff7a00'; g.fillRect(0, 0, 64, 128);
  g.fillStyle = '#ffe14d';
  for (const y of [8, 72]) { g.beginPath(); g.moveTo(32, y); g.lineTo(60, y + 40); g.lineTo(46, y + 40); g.lineTo(32, y + 20); g.lineTo(18, y + 40); g.lineTo(4, y + 40); g.closePath(); g.fill(); }
  padTex = new THREE.CanvasTexture(c);
  padTex.colorSpace = THREE.SRGBColorSpace;
  padTex.wrapT = THREE.RepeatWrapping;
  padTex.repeat.set(1, 2);
  return padTex;
}

let podTex: THREE.CanvasTexture | null = null;
function podTexture(): THREE.CanvasTexture {
  if (podTex) return podTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(50, 45, 5, 64, 64, 64);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, '#ffd23f'); gr.addColorStop(1, '#ff4f8b');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  g.font = '900 70px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = '#1a1426'; g.strokeText('?', 64, 70); g.fillStyle = '#fff'; g.fillText('?', 64, 70);
  podTex = new THREE.CanvasTexture(c);
  podTex.colorSpace = THREE.SRGBColorSpace;
  return podTex;
}

export function makeEntityMesh(e: Entity, track: Track, ownerModel?: THREE.Object3D): THREE.Object3D {
  const g = new THREE.Group();
  const add = (o: THREE.Object3D) => { o.castShadow = true; g.add(o); return o; };
  switch (e.kind) {
    case 'pad': {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 7), new THREE.MeshBasicMaterial({ map: padTexture(), toneMapped: false }));
      m.rotation.order = 'YXZ';
      m.rotation.set(-Math.PI / 2, Math.atan2(e.dir.x, e.dir.z) + Math.PI, 0);
      m.position.y = 0.07;
      g.add(m);
      break;
    }
    case 'podbox': {
      const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.1, 24, 16), new THREE.MeshStandardMaterial({ map: podTexture(), emissive: 0xffd23f, emissiveIntensity: 0.25, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.95 }));
      add(bubble);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.06, 8, 32), glow(0xffffff, 0.7));
      g.add(halo);
      break;
    }
    case 'gate': {
      const w = e.radius;
      const yaw = Math.atan2(e.dir.x, e.dir.z);
      const holder = new THREE.Group();
      holder.rotation.y = yaw;
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 7, 10), M(0x1a1426)); p.position.set(s * w, 3.5, 0); holder.add(p); }
      const arch = new THREE.Mesh(new THREE.BoxGeometry(w * 2 + 0.7, 0.7, 0.7), glow(0x7dff6a));
      arch.position.y = 7;
      holder.add(arch);
      const curtain = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, 7), glow(0x7dff6a, 0.12));
      curtain.position.y = 3.5;
      (curtain.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
      holder.add(curtain);
      g.add(holder);
      break;
    }
    case 'seeker': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.4, 10), M(0xd0d6e0, { metalness: 0.6 }));
      body.rotation.x = Math.PI / 2;
      add(body);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 10), M(0xff3b3b));
      tip.rotation.x = Math.PI / 2; tip.position.z = 0.95;
      add(tip);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.25, 1, 8), glow(0x3fb6ff));
      fl.rotation.x = -Math.PI / 2; fl.position.z = -1.1;
      g.add(fl);
      break;
    }
    case 'frost': add(new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshStandardMaterial({ color: 0xbff4ff, emissive: 0x5fc8ff, emissiveIntensity: 1.2, roughness: 0.1 }))); break;
    case 'mud': add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.6, 1), M(0x6b4a2a, { roughness: 1 }))); break;
    case 'web': add(new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.08, 6, 12), M(0xffffff))); break;
    case 'hackdrone': {
      add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.3, 0.8), M(0x2b2b3a, { metalness: 0.6 })));
      for (const [x, z] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 12), glow(0x3ff2ff, 0.6)); r.position.set(x, 0.2, z); g.add(r); }
      break;
    }
    case 'blade': {
      const m = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 6, 24, Math.PI), glow(0xffffff, 0.8));
      m.rotation.x = Math.PI / 2;
      g.add(m);
      break;
    }
    case 'decoy': {
      if (ownerModel) {
        const clone = ownerModel.clone(true);
        clone.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.material = glow(0x7affe0, 0.35); });
        g.add(clone);
      }
      break;
    }
    case 'mine': {
      if (e.data.bomb) {
        add(new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), M(0x1a1426, { metalness: 0.3 })));
        const fuse = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), glow(0xff3b3b));
        fuse.position.y = 0.8;
        fuse.userData.blink = true;
        g.add(fuse);
      } else {
        add(new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, 0.35, 16), M(0x3a3f4a, { metalness: 0.5 })));
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), glow(0xff3b3b));
        l.position.y = 0.25;
        l.userData.blink = true;
        g.add(l);
      }
      break;
    }
    case 'slick': {
      const m = new THREE.Mesh(new THREE.CircleGeometry(2.4, 24), new THREE.MeshStandardMaterial({ color: 0x7dff3a, emissive: 0x2f8a14, roughness: 0.1, transparent: true, opacity: 0.9 }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.08;
      g.add(m);
      break;
    }
    case 'spikes': {
      const yaw = Math.atan2(e.dir.x, e.dir.z) + Math.PI / 2;
      const holder = new THREE.Group();
      holder.rotation.y = yaw;
      holder.add(new THREE.Mesh(new THREE.BoxGeometry(6, 0.12, 0.8), M(0x2b2b3a)));
      for (let i = -5; i <= 5; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 6), M(0xd0d6e0, { metalness: 0.9, roughness: 0.2 })); c.position.set(i * 0.5, 0.3, 0); holder.add(c); }
      g.add(holder);
      break;
    }
    case 'mist': {
      for (let i = 0; i < 5; i++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(2 + Math.random() * 1.5, 12, 8), new THREE.MeshStandardMaterial({ color: 0x9adf7a, transparent: true, opacity: 0.35, roughness: 1, depthWrite: false }));
        m.position.set((Math.random() - 0.5) * 5, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 5);
        g.add(m);
      }
      break;
    }
    case 'barrier': {
      const yaw = Math.atan2(e.dir.x, e.dir.z) + Math.PI / 2;
      const m = add(new THREE.Mesh(new THREE.BoxGeometry(4.6, 1.8, 1.4), M(0xbfbfb8, { roughness: 0.95 })));
      m.position.y = 0.9; m.rotation.y = yaw;
      break;
    }
    case 'spring': {
      for (let i = 0; i < 4; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 6, 16), M(0xd0d6e0, { metalness: 0.9 })); t.rotation.x = Math.PI / 2; t.position.y = 0.2 + i * 0.25; g.add(t); }
      const plate = add(new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.15, 20), M(0xff3fa4)));
      plate.position.y = 1.2;
      break;
    }
    case 'well': {
      const m = new THREE.Mesh(new THREE.RingGeometry(1, e.radius, 48, 1), new THREE.MeshBasicMaterial({ color: 0x9b5cff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.2;
      g.add(m);
      const core = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), glow(0x2a0a4a, 0.95));
      core.position.y = 1.4;
      g.add(core);
      g.userData.spin = 2;
      break;
    }
    case 'trail': {
      const col: Record<string, number> = { heat: 0xff7a1f, inferno: 0xff3b1f, phosphor: 0x8aff3a, bramble: 0x3a7a2a, hydro: 0x3fb6ff };
      const c = col[String(e.data.flavour)] ?? 0xffffff;
      const m = new THREE.Mesh(new THREE.CircleGeometry(2.2, 16), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.7, toneMapped: false, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.09;
      g.add(m);
      if (e.data.flavour !== 'hydro' && e.data.flavour !== 'bramble') {
        const f = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.2, 8), glow(c, 0.8));
        f.position.y = 1.1; f.userData.flicker = true;
        g.add(f);
      }
      if (e.data.flavour === 'bramble') for (let i = 0; i < 4; i++) { const v = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.15, 6, 10, Math.PI), M(0x2f6a2a)); v.position.set((Math.random() - 0.5) * 3, 0, (Math.random() - 0.5) * 3); v.rotation.y = Math.random() * 3; g.add(v); }
      break;
    }
    case 'container': {
      const yaw = Math.atan2(e.dir.x, e.dir.z);
      const box = add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 6), M([0xd23b2b, 0x1f6bd9, 0x2fa84f, 0xffb01f][e.id % 4], { metalness: 0.3, roughness: 0.5 })));
      box.rotation.y = yaw;
      box.position.y = 1.3;
      box.name = 'box';
      const warn = new THREE.Mesh(new THREE.RingGeometry(2.4, 3, 32), glow(0xffd23f, 0.8));
      warn.rotation.x = -Math.PI / 2; warn.position.y = 0.1; warn.name = 'warn';
      g.add(warn);
      break;
    }
    case 'tumbleweed': add(new THREE.Mesh(new THREE.IcosahedronGeometry(1.2, 1), new THREE.MeshStandardMaterial({ color: 0xb8904a, wireframe: true }))); break;
  }
  g.position.copy(e.pos);
  if (e.kind === 'pad' || e.kind === 'gate' || e.kind === 'container') g.position.y = track.heightAt(Number(e.data.s ?? track.query(e.pos.x, e.pos.z).s));
  return g;
}

export function updateEntityMesh(o: THREE.Object3D, e: Entity, track: Track, time: number): void {
  switch (e.kind) {
    case 'podbox':
      o.visible = Number(e.data.respawn) <= 0;
      o.rotation.y = time * 1.6;
      o.position.y = e.pos.y + Math.sin(time * 3 + e.id) * 0.2;
      return;
    case 'pad': return;
    case 'gate': return;
    case 'container': {
      const st = Number(e.data.state);
      o.position.set(e.pos.x, track.heightAt(Number(e.data.s)), e.pos.z);
      const box = o.getObjectByName('box')!;
      box.position.y = 1.3 + Number(e.data.y);
      box.visible = st !== 0 || Number(e.data.timer) < 1.5;
      o.getObjectByName('warn')!.visible = st === 1 || (st === 0 && Number(e.data.timer) < 1.5);
      return;
    }
    default:
      o.position.copy(e.pos);
      if (['seeker', 'frost', 'mud', 'web', 'hackdrone', 'blade'].includes(e.kind)) o.rotation.y = Math.atan2(e.dir.x, e.dir.z);
      if (e.kind === 'tumbleweed') o.rotation.x = time * 5;
      if (o.userData.spin) o.rotation.y = time * o.userData.spin;
      o.traverse((c) => {
        if (c.userData.blink) c.visible = Math.sin(time * 12) > 0;
        if (c.userData.flicker) c.scale.setScalar(0.8 + Math.random() * 0.4);
      });
  }
}
