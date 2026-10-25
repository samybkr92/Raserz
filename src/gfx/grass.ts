// Instanced grass tufts and flowers with wind sway — fills the verges so tracks feel lush.
import * as THREE from 'three';
import type { Track } from '../game/track';

function bladeTexture(flowers: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 46; i++) {
    const x = 6 + Math.random() * 116, h = 50 + Math.random() * 74, lean = (Math.random() - 0.5) * 26;
    const grad = g.createLinearGradient(0, 128, 0, 128 - h);
    grad.addColorStop(0, '#2f5a1f'); grad.addColorStop(0.6, '#6fae3a'); grad.addColorStop(1, '#b8e07a');
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(x - 2.5, 128); g.quadraticCurveTo(x + lean * 0.5, 128 - h * 0.6, x + lean, 128 - h); g.lineTo(x + 2.5, 128); g.fill();
  }
  if (flowers) for (let i = 0; i < 7; i++) {
    const x = 14 + Math.random() * 100, y = 30 + Math.random() * 50;
    g.fillStyle = ['#ffd23f', '#ff5fa2', '#ffffff', '#9b7bff', '#ff8a3a'][i % 5];
    for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.26) * 4, y + Math.sin(k * 1.26) * 4, 3.4, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffe14d'; g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildGrass(track: Track, heightAt: (x: number, z: number) => number, count: number, tint: number): { mesh: THREE.InstancedMesh; tick: (t: number) => void } {
  // Three crossed quads per tuft.
  const quads: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 3; k++) {
    const q = new THREE.PlaneGeometry(1.6, 1, 1, 2);
    q.translate(0, 0.5, 0);
    q.rotateY((k / 3) * Math.PI);
    quads.push(q);
  }
  const geo = mergeSimple(quads);
  const mat = new THREE.MeshStandardMaterial({ map: bladeTexture(true), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: tint });
  const uniforms = { uTime: { value: 0 } };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sway = sin(uTime * 1.8 + wp.x * 0.15 + wp.z * 0.11) * 0.18 * position.y;
      transformed.x += sway; transformed.z += sway * 0.6;`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  let n = 0;
  for (let tries = 0; tries < count * 4 && n < count; tries++) {
    const sd = Math.random() * track.length;
    const i = track.indexAt(sd);
    const side = Math.random() < 0.5 ? -1 : 1;
    // Dense on the verge just beyond the barriers, thinning out further away.
    const off = track.wallAt(i) + 1.2 + Math.pow(Math.random(), 2.2) * 55;
    track.sample(sd, side * off, p);
    const h = track.query(p.x, p.z, i);
    if (Math.abs(h.lateral) < track.wallAt(h.index) + 0.8) continue;
    p.y = heightAt(p.x, p.z) - 0.05;
    const sc = 0.7 + Math.random() * 0.9;
    s.set(sc, sc * (0.8 + Math.random() * 0.6), sc);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * Math.PI);
    mesh.setMatrixAt(n, m.compose(p, q, s));
    mesh.setColorAt(n, col.setHSL(0.22 + Math.random() * 0.08, 0.5, 0.45 + Math.random() * 0.2));
    n++;
  }
  mesh.count = n;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, tick: (t) => { uniforms.uTime.value = t; } };
}

/** Minimal geometry merge (positions, normals, uvs) without pulling in BufferGeometryUtils. */
function mergeSimple(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let off = 0;
  for (const g of geos) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(0, 1, 0); uv.push(u.getX(i), u.getY(i)); }
    void n;
    const ix = g.getIndex()!;
    for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + off);
    off += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}
