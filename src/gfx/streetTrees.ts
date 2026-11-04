// Street trees by species, each in its real crown form: clipped box and ball ficus, pleached plane curtains, columnar
// cypress, umbrella pines, ginkgo and conifer cones, date / fan / coconut palms; natural broadleaves use the photoreal
// impostors. One instanced trunk mesh and one crown mesh per species keeps a whole route to a few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Species } from '../data/streets';
import { impostorTrees, type TreeSpot } from './impostor';

export interface StreetTree { p: THREE.Vector3; yaw: number; species: Species; scale: number }

const NOISE = `
  float sh3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float sn3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(sh3(i), sh3(i + vec3(1,0,0)), f.x), mix(sh3(i + vec3(0,1,0)), sh3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(sh3(i + vec3(0,0,1)), sh3(i + vec3(1,0,1)), f.x), mix(sh3(i + vec3(0,1,1)), sh3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float sfbm(vec3 p) { return sn3(p) * 0.55 + sn3(p * 2.1) * 0.3 + sn3(p * 4.3) * 0.15; }`;

/** Foliage: lumpy leaf masses (vertex noise) with light and dark leaf clusters (fragment noise). */
function foliage(color: number, lump: number, freq: number): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${NOISE}\nvarying float vLeaf;\nvarying vec3 vLeafP;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec3 seedOff = vec3(0.0);
          #ifdef USE_INSTANCING
            seedOff = instanceMatrix[3].xyz * 0.37;
          #endif
          float n = sfbm(position * ${freq.toFixed(2)} + seedOff);
          transformed += normal * (n - 0.5) * ${(lump * 2).toFixed(3)};
          vLeaf = n;
          vLeafP = position * ${(freq * 3.1).toFixed(2)} + seedOff;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${NOISE}\nvarying float vLeaf;\nvarying vec3 vLeafP;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float c = sfbm(vLeafP);
          float fine = sn3(vLeafP * 3.7);
          diffuseColor.rgb *= mix(0.48, 1.3, c) * mix(0.78, 1.12, fine) * mix(0.85, 1.1, vLeaf);
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // Leaf clusters catch the light at their own angles.
          vec3 jit = vec3(sn3(vLeafP * 2.3), sn3(vLeafP * 2.3 + 7.1), sn3(vLeafP * 2.3 + 3.7)) - 0.5;
          normal = normalize(normal + jit * 1.4);
        }`);
  };
  mat.customProgramCacheKey = () => `raserz-foliage-${lump}-${freq}`;
  return mat;
}

const bark = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.92 });

let frondTex: THREE.CanvasTexture | null = null;
/** A palm frond: a midrib with leaflets angled out to both sides (alpha-tested). */
function frondTexture(): THREE.CanvasTexture {
  if (frondTex) return frondTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 512;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#d9e6c8';
  g.lineCap = 'round';
  for (let y = 20; y < 500; y += 7) {
    const len = 58 * Math.sin((y / 512) * Math.PI) + 6;
    g.lineWidth = 4;
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(64, y); g.lineTo(64 + s * len, y + len * 0.55); g.stroke(); }
  }
  g.lineWidth = 6; g.beginPath(); g.moveTo(64, 0); g.lineTo(64, 512); g.stroke();
  frondTex = new THREE.CanvasTexture(c);
  frondTex.colorSpace = THREE.SRGBColorSpace;
  return frondTex;
}

/** A palm crown: `n` fronds of `len` m radiating from the top, drooping by `droop`. */
function palmCrown(n: number, len: number, width: number, droop: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < n; k++) {
    const g = new THREE.PlaneGeometry(width, len, 1, 8);
    g.translate(0, len / 2, 0);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), f = y / len;
      // Arch out and droop towards the tip.
      pos.setZ(i, -y * 0.15);
      pos.setY(i, y * (1 - f * droop * 0.6) - f * f * droop * len * 0.45);
    }
    g.rotateX(-Math.PI / 2 + 0.6 + (k % 3) * 0.12);
    g.rotateY((k / n) * Math.PI * 2 + (k % 2) * 0.2);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

interface SpeciesDef {
  trunk: { h: number; r: number; color: number; lean?: number };
  crown: () => THREE.BufferGeometry;
  /** Crown centre height above the ground. */
  at: number;
  mat: () => THREE.Material;
  /** Crown keeps the road's direction (pleached curtains). */
  aligned?: boolean;
  skirt?: boolean;
}

const roundedBox = (w: number, h: number, d: number, round: number) => {
  const g = new THREE.BoxGeometry(w, h, d, 8, 6, 8);
  const p = g.getAttribute('position') as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const s = new THREE.Vector3(v.x / (w / 2), v.y / (h / 2), v.z / (d / 2));
    const sp = s.clone().normalize().multiplyScalar(Math.max(Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)));
    s.lerp(sp, round);
    p.setXYZ(i, s.x * (w / 2), s.y * (h / 2), s.z * (d / 2));
  }
  g.computeVertexNormals();
  return g;
};

const lathe = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 14);

const SPECIES: Partial<Record<Species, SpeciesDef>> = {
  'ficus-box': { trunk: { h: 2.4, r: 0.17, color: 0x6b6258 }, crown: () => roundedBox(3.1, 2.3, 3.1, 0.35), at: 3.5, mat: () => foliage(0x2c5a2a, 0.07, 1.4) },
  'ficus-ball': { trunk: { h: 2.3, r: 0.16, color: 0x6b6258 }, crown: () => new THREE.SphereGeometry(1.6, 18, 14), at: 3.6, mat: () => foliage(0x2e5d2b, 0.08, 1.4) },
  'plane-pleached': { trunk: { h: 2.8, r: 0.22, color: 0x8a8070 }, crown: () => roundedBox(5.2, 3.2, 1.7, 0.2), at: 4.6, mat: () => foliage(0x46702f, 0.12, 1.1), aligned: true },
  cypress: { trunk: { h: 0.8, r: 0.18, color: 0x5a4a3a }, crown: () => lathe([[0.01, 0], [0.75, 0.6], [0.95, 2.2], [0.85, 5.0], [0.45, 7.6], [0.01, 9.0]]), at: 0.6, mat: () => foliage(0x1f3d22, 0.13, 1.6) },
  'umbrella-pine': { trunk: { h: 7.2, r: 0.26, color: 0x7a5a42, lean: 0.06 }, crown: () => new THREE.SphereGeometry(1, 18, 10).scale(4.4, 1.25, 4.4), at: 8.0, mat: () => foliage(0x2f4f25, 0.34, 0.9) },
  cone: { trunk: { h: 2.0, r: 0.15, color: 0x6a5e52 }, crown: () => lathe([[0.01, 0], [1.9, 0.8], [1.6, 3.0], [0.9, 5.4], [0.01, 7.0]]), at: 1.6, mat: () => foliage(0x6a9a32, 0.22, 1.2) },
  conifer: {
    trunk: { h: 1.2, r: 0.2, color: 0x4a3a2c },
    crown: () => mergeGeometries([lathe([[0.01, 0], [2.6, 0.4], [0.01, 3.6]]), lathe([[0.01, 2.4], [2.0, 2.8], [0.01, 5.8]]), lathe([[0.01, 4.6], [1.3, 5.0], [0.01, 8.6]])])!,
    at: 0.8, mat: () => foliage(0x1e3a26, 0.18, 1.3),
  },
  'date-palm': { trunk: { h: 8.5, r: 0.34, color: 0x7a5d3e }, crown: () => palmCrown(18, 4.4, 1.3, 0.8), at: 8.5, mat: () => frondMat(0x7d9a52) },
  'fan-palm': { trunk: { h: 13.5, r: 0.27, color: 0x8a7458 }, crown: () => palmCrown(16, 2.6, 1.9, 0.5), at: 13.4, mat: () => frondMat(0x5d8a3a), skirt: true },
  coconut: { trunk: { h: 10, r: 0.22, color: 0x8f7a60, lean: 0.14 }, crown: () => palmCrown(14, 5.0, 1.2, 1.1), at: 10, mat: () => frondMat(0x6a9a36) },
};

function frondMat(color: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, map: frondTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.75 });
}

/** All the street trees of a route, one trunk and one crown instanced mesh per species. */
export function buildStreetTrees(trees: StreetTree[]): THREE.Group {
  const group = new THREE.Group();
  group.name = 'street-trees';
  const by = new Map<Species, StreetTree[]>();
  for (const t of trees) { const l = by.get(t.species) ?? []; l.push(t); by.set(t.species, l); }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const col = new THREE.Color();
  for (const [sp, list] of by) {
    if (sp === 'broadleaf' || sp === 'small-broadleaf') {
      const spots: TreeSpot[] = list.map((t) => ({ x: t.p.x, y: t.p.y, z: t.p.z, yaw: t.yaw, height: (sp === 'broadleaf' ? 11.5 : 6.5) * t.scale }));
      group.add(impostorTrees(sp === 'broadleaf' ? 'jacaranda' : 'small', spots));
      continue;
    }
    const def = SPECIES[sp];
    if (!def) continue;
    const trunkGeo = new THREE.CylinderGeometry(def.trunk.r * 0.72, def.trunk.r, def.trunk.h, 8);
    trunkGeo.translate(0, def.trunk.h / 2, 0);
    const trunks = new THREE.InstancedMesh(trunkGeo, bark(def.trunk.color), list.length);
    const crowns = new THREE.InstancedMesh(def.crown(), def.mat(), list.length);
    const skirt = def.skirt ? new THREE.InstancedMesh(new THREE.CylinderGeometry(0.9, 0.45, 3.2, 10, 1, true).translate(0, -1.4, 0), new THREE.MeshStandardMaterial({ color: 0x8a7656, roughness: 1, side: THREE.DoubleSide }), list.length) : null;
    list.forEach((t, i) => {
      const lean = def.trunk.lean ?? 0;
      e.set(lean * Math.sin(i * 2.3), t.yaw, lean * Math.cos(i * 1.7));
      q.setFromEuler(e);
      m.compose(t.p, q, s.setScalar(t.scale));
      trunks.setMatrixAt(i, m);
      // The crown sits on the (possibly leaning) trunk top.
      p.set(0, def.at * t.scale, 0).applyQuaternion(q).add(t.p);
      if (!def.aligned) q.setFromEuler(e.set(0, t.yaw + i * 1.3, 0));
      m.compose(p, q, s.setScalar(t.scale));
      crowns.setMatrixAt(i, m);
      // A little variety from tree to tree (brightness and a touch of yellow), never a different species colour.
      const v = 0.86 + ((i * 53) % 10) * 0.028;
      crowns.setColorAt(i, col.setRGB(v * (1 + ((i * 31) % 5) * 0.015), v, v * 0.96));
      if (skirt) skirt.setMatrixAt(i, m);
    });
    for (const o of [trunks, crowns, skirt]) {
      if (!o) continue;
      o.castShadow = true;
      o.receiveShadow = true;
      o.computeBoundingSphere();
      group.add(o);
    }
  }
  return group;
}
