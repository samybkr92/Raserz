// Roadside fill: no empty stretches along a circuit. Where the real map leaves the road bare, both sides are lined
// with street-front blocks and towers in the city's facade kit (back rows rising behind), or with the country's
// nature — rainforest, pine forest, highland, red outback, canyon country — so every metre of the lap has a backdrop.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { chunkByCell } from './assets';

type XZ = [number, number];
export type Biome = 'city' | 'forest' | 'highland' | 'outback' | 'canyon';

export interface FillProfile {
  biome: Biome;
  /** Street-front heights (m). */
  h?: [number, number];
  /** Tower share, min and max height. */
  towers?: [number, number, number];
  /** Building rows (frontage + back rows). */
  rows?: number;
  /** Share of office facades on mid-rise blocks. */
  offices?: number;
  /** Desert band behind the city (dunes, palms). */
  dunes?: boolean;
}

export const FILL: Record<string, FillProfile> = {
  algiers: { biome: 'city', h: [12, 26], towers: [0.05, 30, 48], rows: 2, offices: 0.1 },
  tokyo: { biome: 'city', h: [14, 40], towers: [0.3, 50, 140], rows: 3, offices: 0.5 },
  rocky: { biome: 'forest' },
  london: { biome: 'city', h: [12, 26], towers: [0.08, 50, 120], rows: 2, offices: 0.25 },
  marrakech: { biome: 'city', h: [6, 12], rows: 2, dunes: false },
  autobahn: { biome: 'city', h: [12, 22], towers: [0.05, 40, 80], rows: 2, offices: 0.3 },
  jungle: { biome: 'forest' },
  outback: { biome: 'outback' },
  cape: { biome: 'city', h: [8, 22], towers: [0.12, 40, 90], rows: 2, offices: 0.2 },
  steppe: { biome: 'city', h: [10, 26], towers: [0.1, 40, 80], rows: 2, offices: 0.2 },
  riyadh: { biome: 'city', h: [8, 20], towers: [0.3, 60, 180], rows: 3, offices: 0.4, dunes: true },
  simien: { biome: 'highland' },
  fiesta: { biome: 'city', h: [5, 10], rows: 2 },
  rio: { biome: 'city', h: [10, 30], towers: [0.18, 40, 100], rows: 2, offices: 0.2 },
  'great-wall': { biome: 'forest' },
  riviera: { biome: 'city', h: [16, 24], rows: 2, offices: 0.1 },
  dubai: { biome: 'city', h: [12, 30], towers: [0.6, 80, 280], rows: 3, offices: 0.3, dunes: true },
  colosseum: { biome: 'city', h: [12, 22], rows: 2 },
  santorini: { biome: 'city', h: [4, 8], rows: 2 },
  'costa-brava': { biome: 'city', h: [8, 18], rows: 2 },
  pharaohs: { biome: 'city', h: [6, 16], rows: 1, dunes: true },
  bejaia: { biome: 'city', h: [10, 22], towers: [0.04, 30, 45], rows: 2, offices: 0.05 },
  'new-york': { biome: 'city', h: [30, 80], towers: [0.6, 120, 320], rows: 3, offices: 0.7 },
  monaco: { biome: 'city', h: [15, 40], towers: [0.2, 50, 110], rows: 3, offices: 0.2 },
  bergen: { biome: 'city', h: [8, 14], rows: 2 },
  istanbul: { biome: 'city', h: [12, 24], towers: [0.08, 60, 120], rows: 2, offices: 0.15 },
  mumbai: { biome: 'city', h: [16, 40], towers: [0.3, 60, 180], rows: 3, offices: 0.3 },
  seoul: { biome: 'city', h: [20, 50], towers: [0.5, 80, 220], rows: 3, offices: 0.6 },
  singapore: { biome: 'city', h: [16, 40], towers: [0.55, 90, 250], rows: 3, offices: 0.6 },
  'buenos-aires': { biome: 'city', h: [16, 30], towers: [0.15, 60, 120], rows: 2, offices: 0.3 },
  queenstown: { biome: 'forest' },
};

export interface FillCtx {
  track: Track;
  rand: () => number;
  group: THREE.Group;
  /** Open ground: no real building, water, quay, landmark plot, and clear of every part of the circuit. */
  free(x: number, z: number): boolean;
  /** Parks and forest from the map (kept green rather than built over). */
  green(x: number, z: number): boolean;
  ground(x: number, z: number): number;
  plant(x: number, z: number, scale?: number): void;
  facades: number[];
  roofs: number[];
  shutters: boolean;
  /** City facade-kit material in atlas-repeat mode (reads the `uvTile` attribute), or a plain fallback. */
  wallMat: THREE.Material;
  quality: number;
}

// Facade atlas tiles (col, row) — see tools/blender/kit.py FACADE_TILES.
const T = {
  window: [[0, 0], [6, 0]], balcony: [[1, 0], [7, 0]], closed: [[2, 0], [3, 2]], small: [[3, 0], [0, 1]], top: [[4, 0], [1, 1]],
  arcade: [[2, 1], [3, 1]], shop: [[4, 1], [5, 1]], awning: [[6, 1], [7, 1]], curtain: [[0, 3], [1, 3]], office: [[2, 3], [3, 3]],
  curtainTop: [[4, 3], [5, 3]], officeTop: [[6, 3], [7, 3]],
} as const;
type Tile = keyof typeof T;
const BAY = 3.4, STOREY = 3.2, GROUND = 4.4, COLS = 8, ROWS = 4;

/** Spatial hash of placed footprints (fill vs fill, and trees vs fill). */
class Footprints {
  private cells = new Map<string, XZ[][]>();
  private key(x: number, z: number) { return `${Math.floor(x / 16)},${Math.floor(z / 16)}`; }
  add(q: XZ[]): void {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of q) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    for (let cx = Math.floor(x0 / 16); cx <= Math.floor(x1 / 16); cx++) for (let cz = Math.floor(z0 / 16); cz <= Math.floor(z1 / 16); cz++) {
      const k = `${cx},${cz}`;
      if (!this.cells.has(k)) this.cells.set(k, []);
      this.cells.get(k)!.push(q);
    }
  }
  hit(x: number, z: number, pad = 0): boolean {
    for (const dx of pad ? [-pad, 0, pad] : [0]) for (const dz of pad ? [-pad, 0, pad] : [0]) {
      const list = this.cells.get(this.key(x + dx, z + dz));
      if (list) for (const q of list) if (inQuad(x + dx, z + dz, q)) return true;
    }
    return false;
  }
}

function inQuad(x: number, z: number, q: XZ[]): boolean {
  let c = false;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) {
    const [xi, zi] = q[i], [xj, zj] = q[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

const area = (q: XZ[]) => { let a = 0; for (let i = 0; i < q.length; i++) { const [ax, az] = q[i], [bx, bz] = q[(i + 1) % q.length]; a += ax * bz - bx * az; } return a / 2; };

interface Block { q: XZ[]; h: number; kind: 'res' | 'office' | 'tower'; tint: THREE.Color; roof: THREE.Color; shopFront: number }

/** Street-front buildings: per-storey quads in the facade kit (repeat mode), flat roof slabs with a lip. */
function blockMeshes(ctx: FillCtx, blocks: Block[]): void {
  const { rand } = ctx;
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], tile: number[] = [], col: number[] = [];
  const rpos: number[] = [], rnrm: number[] = [], rcol: number[] = [];
  const pick = (t: Tile, lit: boolean): [number, number] => { const [c, r] = T[t][lit ? 1 : 0]; return [c / COLS, (r + 1) / ROWS]; };
  const quad = (
    a: XZ,
    b: XZ,
    y0: number,
    y1: number,
    bays: number,
    reps: number,
    tl: [number, number],
    c: THREE.Color,
    baseY: number,
    topY: number,
  ) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    // Outward normal for counter-clockwise rings in (x, z): right-hand side of the edge.
    const nx = dz / L, nz = -dx / L;
    const sunDot = nx * 0.58 + nz * 0.52;
    const wallShade = 0.68 + 0.32 * (0.5 + 0.5 * sunDot);
    const span = Math.max(4, topY - baseY);
    const ao0 = 0.62 + 0.38 * THREE.MathUtils.clamp((y0 - baseY) / span, 0, 1);
    const ao1 = 0.62 + 0.38 * THREE.MathUtils.clamp((y1 - baseY) / span, 0, 1);
    const s0 = wallShade * ao0, s1 = wallShade * ao1;

    // Wound so the front face looks along the outward normal (rings have positive area).
    const P = [[a[0], y0, a[1]], [b[0], y1, b[1]], [b[0], y0, b[1]], [a[0], y0, a[1]], [a[0], y1, a[1]], [b[0], y1, b[1]]];
    const S = [s0, s1, s0, s0, s1, s1];
    // Map to 8x8 PBR architectural facade texture (bays / 8 horizontally, reps / 8 vertically)
    const uMax = bays / 8;
    const vBot = y0 <= baseY + GROUND + 0.5 ? 1.0 : 0.875;
    const vTop = vBot - reps / 8;
    const U = [[0, vBot], [uMax, vTop], [uMax, vBot], [0, vBot], [0, vTop], [uMax, vTop]];
    for (let k = 0; k < 6; k++) {
      pos.push(...P[k]);
      nrm.push(nx, 0, nz);
      uv.push(...U[k]);
      tile.push(...tl);
      col.push(c.r * S[k], c.g * S[k], c.b * S[k]);
    }
  };
  const slab = (q: XZ[], y: number, t: number, c: THREE.Color) => {
    // Roof: a slab 0.6 m proud of the walls so the skyline has a crisp lip.
    const cx = q.reduce((s, p) => s + p[0], 0) / q.length, cz = q.reduce((s, p) => s + p[1], 0) / q.length;
    const o = q.map(([x, z]) => { const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1; return [x + (dx / d) * 0.6, z + (dz / d) * 0.6] as XZ; });
    const top = (a: XZ, b: XZ, cc: XZ) => { for (const p of [a, cc, b]) { rpos.push(p[0], y + t, p[1]); rnrm.push(0, 1, 0); rcol.push(c.r, c.g, c.b); } };
    top(o[0], o[1], o[2]); top(o[0], o[2], o[3]);
    for (let i = 0; i < 4; i++) {
      const a = o[i], b = o[(i + 1) % 4];
      const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = dz / L, nz = -dx / L;
      for (const [px, py, pz] of [[a[0], y, a[1]], [b[0], y + t, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], [a[0], y + t, a[1]], [b[0], y + t, b[1]]]) {
        rpos.push(px, py, pz); rnrm.push(nx, 0, nz); rcol.push(c.r * 0.78, c.g * 0.78, c.b * 0.78);
      }
    }
  };
  const extras: THREE.Matrix4[] = [];
  for (const b of blocks) {
    let g0 = Infinity;
    for (const [x, z] of b.q) g0 = Math.min(g0, ctx.ground(x, z));
    const base = g0 - 1.2, top = g0 + b.h;
    const tower = b.kind === 'tower', office = b.kind === 'office';
    // Tone down overly white facade tints so masonry relief and shadow sides read clearly
    const hsl = { h: 0, s: 0, l: 0 };
    b.tint.getHSL(hsl);
    b.tint.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), Math.min(0.82, hsl.l * 0.88));
    // Storey bands: shop floor, upper storeys (grouped on towers), top storey.
    const bands: [number, number, number, 'ground' | 'upper' | 'top'][] = [];
    let y = g0 + GROUND;
    bands.push([base, y, 1, 'ground']);
    const n = Math.max(1, Math.floor((top - y) / STOREY));
    const group = tower ? 4 : 1;
    for (let k = 0; k < n - 1; k += group) { const m = Math.min(group, n - 1 - k); bands.push([y, y + m * STOREY, m, 'upper']); y += m * STOREY; }
    bands.push([y, y + STOREY, 1, 'top']);
    y += STOREY;
    for (let e = 0; e < 4; e++) {
      const a = b.q[e], c = b.q[(e + 1) % 4];
      const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const bays = Math.max(1, Math.round(L / BAY));
      const front = e === b.shopFront;
      const resTile: Tile = ctx.shutters && rand() < 0.45 ? 'closed' : rand() < 0.35 ? 'balcony' : rand() < 0.3 ? 'small' : 'window';
      for (const [y0, y1, reps, kind] of bands) {
        const lit = rand() < (kind === 'ground' ? 0.6 : 0.3);
        let t: Tile;
        if (kind === 'ground') t = tower || office ? 'shop' : front ? (rand() < 0.5 ? 'awning' : rand() < 0.4 ? 'arcade' : 'shop') : rand() < 0.5 ? 'shop' : 'small';
        else if (kind === 'top') t = tower ? 'curtainTop' : office ? 'officeTop' : 'top';
        else t = tower ? 'curtain' : office ? 'office' : resTile;
        quad(a, c, y0, y1, bays, reps, pick(t, lit), b.tint, base, y);
      }
    }
    slab(b.q, y, 0.8, b.roof);
    // Rooftop clutter (water tanks, plant rooms) on low and mid-rise blocks.
    if (!tower && rand() < 0.55) {
      const cx = b.q.reduce((s, p) => s + p[0], 0) / 4, cz = b.q.reduce((s, p) => s + p[1], 0) / 4;
      const s = 1.6 + rand() * 1.8;
      extras.push(new THREE.Matrix4().compose(new THREE.Vector3(cx + (rand() - 0.5) * 4, y + 0.8, cz + (rand() - 0.5) * 4), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI), new THREE.Vector3(s, 1.2 + rand() * 1.6, s * (0.8 + rand() * 0.6))));
    }
  }
  if (pos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('uvTile', new THREE.Float32BufferAttribute(tile, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, ctx.wallMat);
    m.castShadow = false;
    m.receiveShadow = true;
    ctx.group.add(m);
  }
  if (rpos.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(rnrm, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(rcol, 3));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 }));
    m.castShadow = false;
    m.receiveShadow = true;
    ctx.group.add(m);
  }
  if (extras.length) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const im = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ color: 0x9aa2ad, roughness: 0.52, metalness: 0.45 }), extras.length);
    extras.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = false;
    ctx.group.add(im);
  }
}

// ---------- nature props (instanced, flat-shaded) ----------

function rockGeo(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const seen = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(k)) seen.set(k, 0.75 + r() * 0.5);
    const f = seen.get(k)!;
    p.setXYZ(i, p.getX(i) * f, Math.max(-0.3, p.getY(i) * f * 0.75), p.getZ(i) * f);
  }
  g.computeVertexNormals();
  return g;
}

function cactusGeo(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.32, 0.38, 5, 8);
  trunk.translate(0, 2.5, 0);
  parts.push(trunk);
  for (const [side, y, h] of [[-1, 1.8, 1.8], [1, 2.6, 1.4]]) {
    const arm = new THREE.CylinderGeometry(0.22, 0.24, 1.1, 7);
    arm.rotateZ(Math.PI / 2);
    arm.translate(side * 0.75, y, 0);
    const up = new THREE.CylinderGeometry(0.22, 0.24, h, 7);
    up.translate(side * 1.25, y + h / 2, 0);
    parts.push(arm, up);
  }
  return mergeGeos(parts);
}

function mergeGeos(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nrm: number[] = [];
  for (const p of parts) {
    const g = p.index ? p.toNonIndexed() : p;
    g.computeVertexNormals();
    pos.push(...(g.getAttribute('position').array as Float32Array));
    nrm.push(...(g.getAttribute('normal').array as Float32Array));
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

class Scatter {
  private sets = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material; ms: THREE.Matrix4[]; cs: THREE.Color[]; shadow: boolean }>();
  def(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): void { this.sets.set(name, { geo, mat, ms: [], cs: [], shadow }); }
  add(name: string, p: THREE.Vector3, yaw: number, scale: THREE.Vector3, c: THREE.Color): void {
    const s = this.sets.get(name)!;
    s.ms.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), scale));
    s.cs.push(c);
  }
  build(group: THREE.Group): void {
    for (const s of this.sets.values()) {
      if (!s.ms.length) continue;
      // One instanced mesh per 160 m cell so off-screen cells are culled.
      const tagged = s.ms.map((m, i) => Object.assign(m, { i }));
      for (const part of chunkByCell(tagged, 160)) {
        const im = new THREE.InstancedMesh(s.geo, s.mat, part.length);
        part.forEach((m, j) => { im.setMatrixAt(j, m); im.setColorAt(j, s.cs[m.i]); });
        im.castShadow = s.shadow;
        im.receiveShadow = true;
        im.computeBoundingSphere();
        group.add(im);
      }
    }
  }
}

/** Fill both sides of the whole lap. Returns a test for the placed footprints (trees elsewhere avoid them). */
export function fillRoadside(ctx: FillCtx, prof: FillProfile): (x: number, z: number) => boolean {
  const { track, rand } = ctx;
  const fp = new Footprints();
  const L = track.length;
  const v = new THREE.Vector3();
  const at = (s: number, lat: number): XZ => { track.sample(s, lat, v); return [v.x, v.z]; };
  const wallMax = (s0: number, s1: number) => { let w = 0; for (let s = s0; s <= s1 + 0.1; s += 3) w = Math.max(w, track.wallAt(track.indexAt(s))); return w; };
  const ok = (x: number, z: number, city: boolean) => ctx.free(x, z) && !fp.hit(x, z) && (!city || !ctx.green(x, z));

  // ---------- city blocks: frontage, then back rows rising behind ----------
  if (prof.biome === 'city') {
    const [h0, h1] = prof.h ?? [10, 24];
    const [tw, t0, t1] = prof.towers ?? [0, 0, 0];
    const rows = [
      { set: 6.5, d: [12, 20], w: [10, 22], hMul: 1, tower: tw * 0.5 },
      { set: 33, d: [14, 24], w: [12, 24], hMul: 1.35, tower: tw },
      { set: 64, d: [18, 30], w: [16, 30], hMul: 1.7, tower: Math.min(1, tw * 1.5) },
    ].slice(0, prof.rows ?? 2);
    const blocks: Block[] = [];
    for (const side of [-1, 1]) for (const row of rows) {
      let s = rand() * 8;
      while (s < L - 4) {
        const towerHere = rand() < row.tower;
        const w = towerHere ? 20 + rand() * 12 : row.w[0] + rand() * (row.w[1] - row.w[0]);
        const d = towerHere ? 20 + rand() * 12 : row.d[0] + rand() * (row.d[1] - row.d[0]);
        const wall = wallMax(s, s + w);
        const lat0 = wall + row.set + rand() * 2.5, lat1 = lat0 + d;
        let q = [at(s, side * lat0), at(s + w, side * lat0), at(s + w, side * lat1), at(s, side * lat1)];
        const a = area(q);
        if (a < 0) q = q.reverse();
        let good = Math.abs(a) > w * d * 0.55 && Math.abs(a) < w * d * 1.7;
        for (let u = 0; u <= 1 && good; u += 1 / 3) for (let t = 0; t <= 1 && good; t += 1 / 3) {
          const x = (q[0][0] * (1 - u) + q[1][0] * u) * (1 - t) + (q[3][0] * (1 - u) + q[2][0] * u) * t;
          const z = (q[0][1] * (1 - u) + q[1][1] * u) * (1 - t) + (q[3][1] * (1 - u) + q[2][1] * u) * t;
          if (!ok(x, z, true)) good = false;
        }
        if (!good) { s += 5; continue; }
        fp.add(q);
        const h = towerHere ? t0 + Math.pow(rand(), 1.5) * (t1 - t0) : (h0 + rand() * (h1 - h0)) * row.hMul;
        const kind = h > 45 ? 'tower' : h > 14 && rand() < (prof.offices ?? 0) ? 'office' : 'res';
        const tint = new THREE.Color(kind === 'tower' ? [0xcfe0f0, 0xa8c4dc, 0xe0e8ee, 0x9fb4c8][Math.floor(rand() * 4)] : ctx.facades[Math.floor(rand() * ctx.facades.length)]);
        tint.offsetHSL(0, 0, rand() * 0.06 - 0.03);
        // Shop fronts on the wall that faces the circuit.
        const [mx, mz] = at(s + w / 2, 0);
        let front = 0, best = Infinity;
        for (let e = 0; e < 4; e++) { const d2 = ((q[e][0] + q[(e + 1) % 4][0]) / 2 - mx) ** 2 + ((q[e][1] + q[(e + 1) % 4][1]) / 2 - mz) ** 2; if (d2 < best) { best = d2; front = e; } }
        blocks.push({ q, h, kind, tint, roof: new THREE.Color(ctx.roofs[Math.floor(rand() * ctx.roofs.length)]), shopFront: front });
        s += w + 0.8 + rand() * 2.5;
      }
    }
    blockMeshes(ctx, blocks);
  }

  // ---------- nature: trees in depth, rocks, bushes, cacti, termite mounds, dunes and buttes ----------
  const sc = new Scatter();
  const flat = () => new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true });
  sc.def('rock', rockGeo(7), flat());
  sc.def('rock2', rockGeo(31), flat());
  sc.def('bush', new THREE.IcosahedronGeometry(1, 1), flat());
  sc.def('cactus', cactusGeo(), flat());
  sc.def('mound', new THREE.ConeGeometry(1, 1, 7), flat());
  sc.def('dune', new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), false);
  sc.def('butte', new THREE.CylinderGeometry(0.82, 1, 1, 9, 3), flat());
  const C = (hex: number, jit = 0.05) => new THREE.Color(hex).offsetHSL(0, 0, (rand() - 0.5) * jit * 2);
  const P = (x: number, z: number, dy = 0) => new THREE.Vector3(x, ctx.ground(x, z) + dy, z);
  const S = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const q = ctx.quality;

  // Band out from the barrier and spacing per biome.
  const band = prof.biome === 'forest' ? 70 : prof.biome === 'highland' ? 60 : prof.biome === 'canyon' ? 90 : prof.biome === 'outback' ? 80 : 26;
  const step = prof.biome === 'forest' ? 6.5 / Math.sqrt(q) : prof.biome === 'city' ? 7 : 8.5 / Math.sqrt(q);
  for (const side of [-1, 1]) {
    for (let s = rand() * step; s < L; s += step) {
      const wall = track.wallAt(track.indexAt(s));
      for (let lat = wall + 3.6 + rand() * 2; lat < wall + band; lat += step * (0.8 + rand() * 0.6)) {
        const [x, z] = at(s + (rand() - 0.5) * step, side * lat);
        if (!ok(x, z, false)) continue;
        const r = rand();
        const near = lat - wall < 20;
        switch (prof.biome) {
          case 'forest':
            if (r < 0.74) ctx.plant(x, z, 0.9 + rand() * 0.5);
            else if (r < 0.9) sc.add('bush', P(x, z, 0.2), rand() * 6, S(1.4 + rand() * 1.6, 1 + rand() * 1.2, 1.4 + rand() * 1.6), C(0x3f6a2a, 0.08));
            else sc.add(rand() < 0.5 ? 'rock' : 'rock2', P(x, z), rand() * 6, S(1.2 + rand() * 2.4, 1 + rand() * 2, 1.2 + rand() * 2.4), C(0x8a8a84));
            break;
          case 'highland':
            if (r < 0.4) ctx.plant(x, z, 0.8 + rand() * 0.5);
            else if (r < 0.62) sc.add('bush', P(x, z, 0.1), rand() * 6, S(1 + rand(), 0.6 + rand() * 0.6, 1 + rand()), C(0x6a7a3a, 0.08));
            else sc.add(rand() < 0.5 ? 'rock' : 'rock2', P(x, z), rand() * 6, S(1.5 + rand() * 4, 1.2 + rand() * 3.5, 1.5 + rand() * 4), C(0x7a6e62));
            break;
          case 'outback':
            if (r < 0.22) ctx.plant(x, z, 0.8 + rand() * 0.5);
            else if (r < 0.52) sc.add('bush', P(x, z, 0.05), rand() * 6, S(0.9 + rand() * 0.8, 0.45 + rand() * 0.35, 0.9 + rand() * 0.8), C(0xb0a050, 0.08)); // spinifex
            else if (r < 0.72) sc.add('mound', P(x, z, -0.2), rand() * 6, S(0.9 + rand() * 0.6, 2 + rand() * 2.6, 0.9 + rand() * 0.6), C(0xb0582e)); // termite mounds
            else sc.add(rand() < 0.5 ? 'rock' : 'rock2', P(x, z), rand() * 6, S(1.4 + rand() * 3.5, 1 + rand() * 2.5, 1.4 + rand() * 3.5), C(0xa04a2a));
            break;
          case 'canyon':
            if (r < 0.14) ctx.plant(x, z, 0.7 + rand() * 0.4);
            else if (r < 0.42) sc.add('cactus', P(x, z, -0.1), rand() * 6, S(0.8 + rand() * 0.5, 0.7 + rand() * 0.6, 0.8 + rand() * 0.5), C(0x4a7a3a));
            else if (r < 0.6) sc.add('bush', P(x, z, 0.05), rand() * 6, S(0.9 + rand() * 0.7, 0.5 + rand() * 0.4, 0.9 + rand() * 0.7), C(0x8a8a5a, 0.08));
            else sc.add(rand() < 0.5 ? 'rock' : 'rock2', P(x, z), rand() * 6, S(1.5 + rand() * 4, 1.2 + rand() * 4, 1.5 + rand() * 4), C(0xb8603a));
            break;
          case 'city':
            // Gaps the blocks could not fill: street trees and planters, so no stretch reads as bare.
            if (near && r < 0.55) ctx.plant(x, z, 0.85 + rand() * 0.3);
            else if (r < 0.35) sc.add('bush', P(x, z, 0.1), rand() * 6, S(1 + rand() * 0.8, 0.7 + rand() * 0.5, 1 + rand() * 0.8), C(0x4f7a32, 0.08));
            break;
        }
      }
    }
    // Far features: buttes and mesas in canyon country, red rock outcrops in the outback, dunes past desert cities.
    if (prof.biome === 'canyon' || prof.biome === 'outback' || prof.dunes) {
      for (let s = rand() * 60; s < L; s += 45 + rand() * 50) {
        const wall = track.wallAt(track.indexAt(s));
        const lat = wall + (prof.dunes ? 70 : 60) + rand() * 160;
        const [x, z] = at(s, side * lat);
        if (!ok(x, z, false)) continue;
        if (prof.dunes) sc.add('dune', P(x, z, -1.5), rand() * 6, S(18 + rand() * 30, 5 + rand() * 9, 12 + rand() * 22), C(0xe2bf84));
        else if (prof.biome === 'canyon') sc.add('butte', P(x, z, -2), rand() * 6, S(14 + rand() * 26, 18 + rand() * 40, 14 + rand() * 26), C(0xb8562e));
        else sc.add(rand() < 0.5 ? 'rock' : 'rock2', P(x, z), rand() * 6, S(10 + rand() * 16, 6 + rand() * 10, 10 + rand() * 16), C(0xa8482a));
      }
    }
  }
  sc.build(ctx.group);
  return (x, z) => fp.hit(x, z, 2);
}
