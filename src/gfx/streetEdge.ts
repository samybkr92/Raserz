// City streets instead of a race circuit's edges: a granite kerb with a real step, a raised pavement in the country's
// paving, a slim steel railing along the outer edge, and street trees in iron grates behind it.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { streetStyle, type Paving, type StreetStyle } from '../data/streets';
import { buildStreetTrees, type StreetTree } from './streetTrees';

const KERB_W = 0.32, KERB_H = 0.15, OUTER = 2.4;

/** Paving pattern on a canvas: colour map (joints dark) also used as a bump map. Tile = 2 x 2 m. */
function pavingTexture(kind: Paving): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  let seed = kind.length * 977;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const fill = (hex: string, x: number, y: number, w: number, h: number, vary: number) => {
    const col = new THREE.Color(hex).offsetHSL(0, 0, (rnd() - 0.5) * vary);
    g.fillStyle = `#${col.getHexString()}`;
    g.fillRect(x, y, w, h);
  };
  const joint = (hex: string) => { g.fillStyle = hex; g.fillRect(0, 0, 512, 512); };
  if (kind === 'wave') {
    // Black and white Portuguese pavement in waves (the Copacabana promenade).
    for (let y = 0; y < 512; y += 4) for (let x = 0; x < 512; x += 4) {
      const w = Math.sin((x / 512) * Math.PI * 4) * 60 + 256;
      const band = Math.floor(((y - w + 512) % 256) / 64) % 2;
      fill(band ? '#1c1d1f' : '#e9e6df', x, y, 4, 4, 0.05);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let i = 0; i < 2600; i++) g.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5);
  } else if (kind === 'brick') {
    joint('#5a4a44');
    for (let y = 0, r = 0; y < 512; y += 32, r++) for (let x = -64; x < 512; x += 64) fill('#8e4b3c', x + (r % 2) * 32 + 2, y + 2, 60, 28, 0.12);
  } else if (kind === 'setts') {
    joint('#2a2a2c');
    for (let y = 0; y < 512; y += 32) for (let x = 0; x < 512; x += 32) fill('#5e5d5b', x + 2, y + 2, 28, 28, 0.18);
  } else {
    const base = { 'slab-dark': '#4b4e53', 'slab-light': '#a9aaa8', stone: '#cdbfa6', marble: '#ddd8cf', granite: '#7c7d80' }[kind] ?? '#8a8a8a';
    const jointCol = kind === 'marble' ? '#b9b3a8' : kind === 'stone' ? '#9c907a' : '#2c2e31';
    joint(jointCol);
    // Large slabs in staggered courses (60 x 40 cm at 2 m per tile).
    const sw = kind === 'granite' ? 64 : 154, shh = kind === 'granite' ? 64 : 102;
    for (let y = 0, r = 0; y < 512; y += shh, r++) for (let x = -sw; x < 512; x += sw) fill(base, x + (r % 2) * (sw / 2) + 2, y + 2, sw - 4, shh - 4, kind === 'marble' ? 0.04 : 0.1);
    // Speckle and wear.
    for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + rnd() * 0.06})`; g.fillRect(rnd() * 512, rnd() * 512, 2, 2); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A strip following the route at lateral offsets a(i)..b(i), height y(i), UVs in metres / tile. */
function strip(track: Track, side: number, a: (i: number) => number, b: (i: number) => number, ya: number, yb: number, tile: number): THREE.BufferGeometry {
  const N = track.n, last = track.closed ? N : N - 1;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= last; j++) {
    const i = j % N, p = track.points[i], r = track.rights[i];
    const la = side * a(i), lb = side * b(i);
    const v = (j === N ? track.length : track.dist[i]) / tile;
    pos.push(p.x + r.x * la, p.y + ya, p.z + r.z * la, p.x + r.x * lb, p.y + yb, p.z + r.z * lb);
    uv.push(a(i) / tile, v, b(i) / tile, v);
    // Faces up (and the kerb faces towards the road) on both sides: rights = tangent x up.
    if (j < last) { const k = j * 2; if (side > 0) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); else idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface StreetEdges { group: THREE.Group; flat: THREE.Object3D[] }

export function buildStreetEdges(track: Track, style: StreetStyle = streetStyle(track.def.id), withTrees = true): StreetEdges {
  const group = new THREE.Group();
  group.name = 'street-edges';
  const flat: THREE.Object3D[] = [];
  const kerbMat = new THREE.MeshStandardMaterial({ color: style.kerb, roughness: 0.7 });
  const pave = pavingTexture(style.paving);
  const paveMat = new THREE.MeshStandardMaterial({ map: pave, bumpMap: pave, bumpScale: 1.2, roughness: style.paving === 'marble' ? 0.45 : 0.88 });
  const W = (i: number) => track.width[i];
  for (const side of [-1, 1]) {
    // Kerb: the vertical face up from the road, then its top.
    const face = new THREE.Mesh(strip(track, side, W, W, 0.02, KERB_H, 1), kerbMat);
    const top = new THREE.Mesh(strip(track, side, W, (i) => W(i) + KERB_W, KERB_H, KERB_H, 1), kerbMat);
    // Pavement out to the building line.
    const walk = new THREE.Mesh(strip(track, side, (i) => W(i) + KERB_W, (i) => track.wallAt(i) + OUTER, KERB_H, KERB_H, 2), paveMat);
    for (const m of [face, top, walk]) { m.receiveShadow = true; group.add(m); }
    flat.push(top, walk);
  }
  // Railing: slim posts every 2.5 m and two rails, on the line the cars cannot cross.
  const railMat = new THREE.MeshStandardMaterial({ color: style.rail, metalness: 0.75, roughness: 0.35, side: THREE.DoubleSide });
  const posts: THREE.Matrix4[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const from = track.closed ? 0 : 6, to = track.closed ? track.length : track.length - 6;
  for (const side of [-1, 1]) {
    for (const [lo, hi] of [[0.55, 0.62], [0.98, 1.05]] as const) {
      const rail = new THREE.Mesh(strip(track, side, (i) => track.wallAt(i) + 0.02, (i) => track.wallAt(i) + 0.06, KERB_H + lo, KERB_H + hi, 1), railMat);
      group.add(rail);
    }
    for (let s = from; s < to; s += 2.5) {
      const i = track.indexAt(s);
      const p = track.sample(s, side * (track.wallAt(i) + 0.04));
      p.y += KERB_H + 0.55;
      posts.push(m.compose(p, q, one).clone());
    }
  }
  const postGeo = new THREE.BoxGeometry(0.05, 1.1, 0.05);
  const postMesh = new THREE.InstancedMesh(postGeo, railMat, posts.length);
  posts.forEach((pm, i) => postMesh.setMatrixAt(i, pm));
  postMesh.computeBoundingSphere();
  group.add(postMesh);

  // Street trees in square iron grates, behind the railing.
  if (withTrees && style.trees.length) {
    // Trees go in 1.5 km pieces along the route so a long stage only draws the stretch in view.
    const pieces = new Map<number, StreetTree[]>();
    const grates: THREE.Matrix4[] = [];
    let k = 0;
    const skip = (s: number) => (track.closed ? Math.min(s, track.length - s) < 30 : Math.abs(s - track.startS) < 30 || Math.abs(s - track.finishS) < 30);
    for (const side of [-1, 1]) {
      for (let s = from + (side > 0 ? style.spacing / 2 : 0); s < to; s += style.spacing) {
        if (skip(s)) continue;
        const i = track.indexAt(s);
        const p = track.sample(s, side * (track.wallAt(i) + 1.2));
        p.y += KERB_H;
        const t = track.tangents[i];
        const yaw = Math.atan2(t.x, t.z);
        const piece = Math.floor(s / 1500);
        if (!pieces.has(piece)) pieces.set(piece, []);
        pieces.get(piece)!.push({ p, yaw, species: style.trees[k++ % style.trees.length], scale: 0.88 + ((k * 37) % 10) * 0.025 });
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        grates.push(new THREE.Matrix4().compose(p.clone().setY(p.y + 0.012), q, one));
      }
    }
    for (const list of pieces.values()) group.add(buildStreetTrees(list));
    const grate = new THREE.InstancedMesh(new THREE.BoxGeometry(1.3, 0.02, 1.3), new THREE.MeshStandardMaterial({ color: 0x1d1e20, metalness: 0.6, roughness: 0.6 }), grates.length);
    grates.forEach((g, i) => grate.setMatrixAt(i, g));
    grate.computeBoundingSphere();
    grate.receiveShadow = true;
    group.add(grate);
  }
  return { group, flat };
}
