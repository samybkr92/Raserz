// Stunt ramps: steel kicker wedges and banked roll ramps on half the road, chevrons pointing up the slope.
import * as THREE from 'three';
import type { Track } from '../game/track';

function chevronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2e33'; g.fillRect(0, 0, 256, 512);
  // Diamond-plate speckle.
  g.fillStyle = 'rgba(255,255,255,0.06)';
  for (let y = 0; y < 512; y += 16) for (let x = (y / 16) % 2 ? 8 : 0; x < 256; x += 16) g.fillRect(x, y, 6, 3);
  g.fillStyle = '#f2f2f2';
  for (let y = 40; y < 512; y += 120) {
    g.beginPath(); g.moveTo(28, y + 60); g.lineTo(128, y); g.lineTo(228, y + 60); g.lineTo(228, y + 92); g.lineTo(128, y + 32); g.lineTo(28, y + 92); g.closePath(); g.fill();
  }
  g.fillStyle = '#e0242b'; g.fillRect(0, 0, 14, 512); g.fillRect(242, 0, 14, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** All the ramps of a route as one mesh. */
export function buildRamps(track: Track): THREE.Mesh | null {
  if (!track.ramps.length) return null;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, u0: number, u1: number, v0: number, v1: number) => {
    const k = pos.length / 3;
    for (const p of [a, b, c, d]) pos.push(p.x, p.y, p.z);
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
  };
  const STEPS = 10;
  for (const r of track.ramps) {
    const at = (f: number, l: number, top: boolean) => {
      const s = r.s + f * r.len;
      const p = track.sample(s, r.lat + l * r.half);
      if (top) p.y += track.rampAt(Math.min(s, r.s + r.len - 0.001), r.lat + l * r.half * 0.999) + 0.02;
      else p.y += 0.02;
      return p;
    };
    for (let k = 0; k < STEPS; k++) {
      const f0 = k / STEPS, f1 = (k + 1) / STEPS;
      // Top surface.
      quad(at(f0, -1, true), at(f0, 1, true), at(f1, 1, true), at(f1, -1, true), 0, 1, f0 * 2, f1 * 2);
      // Sides.
      for (const l of [-1, 1]) quad(at(f0, l, false), at(f1, l, false), at(f1, l, true), at(f0, l, true), 0, 0.05, f0, f1);
    }
    // Back face at the lip.
    quad(at(1, 1, false), at(1, -1, false), at(1, -1, true), at(1, 1, true), 0, 0.05, 0, 0.1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: chevronTexture(), metalness: 0.55, roughness: 0.45, side: THREE.DoubleSide }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'ramps';
  return mesh;
}
