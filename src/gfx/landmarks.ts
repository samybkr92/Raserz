// Procedural landmarks per track (stylised, original geometry — no external models).
import * as THREE from 'three';
import type { Track } from '../game/track';

type HeightFn = (x: number, z: number) => number;
type Rand = () => number;

const mats = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, o: { rough?: number; metal?: number; emissive?: number; ei?: number } = {}): THREE.MeshStandardMaterial {
  const key = `${color}:${o.rough}:${o.metal}:${o.emissive}:${o.ei}`;
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness: o.rough ?? 0.8, metalness: o.metal ?? 0, emissive: o.emissive ?? 0, emissiveIntensity: o.ei ?? 1 });
    mats.set(key, m);
  }
  return m;
}

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const me = new THREE.Mesh(geo, m);
  me.position.set(x, y, z);
  me.castShadow = true;
  me.receiveShadow = true;
  return me;
}

/** Point beside the track at lap distance s, `off` meters beyond the barrier. */
function beside(track: Track, s: number, side: number, off: number): { p: THREE.Vector3; yaw: number } {
  const i = track.indexAt(s);
  const p = track.sample(s, side * (track.wallAt(i) + off));
  const t = track.tangents[i];
  return { p, yaw: Math.atan2(t.x, t.z) };
}

function sectorRange(track: Track, name: string): [number, number] {
  const idx = track.sectors.findIndex((s) => s.name === name);
  let a = -1, b = -1;
  for (let i = 0; i < track.sectorAt.length; i++) if (track.sectorAt[i] === idx) { if (a < 0) a = track.dist[i]; b = track.dist[i]; }
  return a < 0 ? [0, track.length * 0.3] : [a, b];
}

/** A clear spot far from every part of the loop (for big landmarks). */
function farSpot(track: Track, s: number, side: number, off: number, minClear = 40): { p: THREE.Vector3; yaw: number } {
  for (let k = 0; k < 8; k++) {
    const b = beside(track, s, side, off + k * 25);
    const h = track.query(b.p.x, b.p.z);
    if (Math.abs(h.lateral) > track.wallAt(h.index) + minClear) return b;
  }
  return beside(track, s, side, off + 220);
}

function ground(g: THREE.Object3D, h: HeightFn, p: THREE.Vector3, yaw = 0): THREE.Object3D {
  g.position.set(p.x, h(p.x, p.z), p.z);
  g.rotation.y = yaw;
  return g;
}

// ---------- builders ----------

function maqamEchahid(): THREE.Group {
  const g = new THREE.Group();
  const concrete = mat(0xe8e2d6, { rough: 0.7 });
  // Three palm leaves rising and leaning together.
  const leaf = new THREE.Shape();
  leaf.moveTo(-4, 0);
  leaf.bezierCurveTo(-4.5, 14, -2.5, 30, 0, 44);
  leaf.bezierCurveTo(1.2, 30, 3, 14, 3, 0);
  leaf.lineTo(-4, 0);
  const geo = new THREE.ExtrudeGeometry(leaf, { depth: 1.4, bevelEnabled: true, bevelSize: 0.4, bevelThickness: 0.4, bevelSegments: 2, curveSegments: 18 });
  for (let k = 0; k < 3; k++) {
    const holder = new THREE.Group();
    holder.rotation.y = (k / 3) * Math.PI * 2;
    const m = mesh(geo, concrete, 0, 0, 5.5);
    m.rotation.x = -0.12;
    holder.add(m);
    g.add(holder);
  }
  g.add(mesh(new THREE.CylinderGeometry(3, 3.6, 4, 24), concrete, 0, 40, 0));
  g.add(mesh(new THREE.SphereGeometry(2.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), concrete, 0, 42, 0));
  // Plaza and eternal flame.
  g.add(mesh(new THREE.CylinderGeometry(24, 24, 0.6, 48), mat(0xd8cfbf), 0, 0.3, 0));
  g.add(mesh(new THREE.ConeGeometry(0.9, 2.6, 12), mat(0xff8a1f, { emissive: 0xff5a00, ei: 2.2 }), 0, 1.9, 0));
  return g;
}

function crane(): THREE.Group {
  const g = new THREE.Group();
  const steelCyan = mat(0x0284c7, { rough: 0.5, metal: 0.3 });
  for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) g.add(mesh(new THREE.BoxGeometry(0.8, 26, 0.8), steelCyan, x, 13, z));
  g.add(mesh(new THREE.BoxGeometry(8, 1.5, 8), steelCyan, 0, 26, 0));
  const boom = mesh(new THREE.BoxGeometry(1.2, 1.2, 34), steelCyan, 0, 27.5, -10);
  g.add(boom);
  g.add(mesh(new THREE.BoxGeometry(4, 3, 4), mat(0x2b2b3a), 0, 28.5, 4));
  return g;
}

function containerStack(rand: Rand): THREE.Group {
  const g = new THREE.Group();
  const colors = [0xd23b2b, 0x1f6bd9, 0x2fa84f, 0x06b6d4, 0x8a3fd9, 0xe8e8e8];
  for (let x = 0; x < 3; x++) for (let y = 0; y < 1 + Math.floor(rand() * 3); y++) {
    g.add(mesh(new THREE.BoxGeometry(2.6, 2.6, 6), mat(colors[Math.floor(rand() * colors.length)], { rough: 0.6, metal: 0.2 }), x * 2.8, 1.3 + y * 2.6, 0));
  }
  return g;
}

function cubeHouse(rand: Rand, palette: number[], domeColor?: number): THREE.Group {
  const g = new THREE.Group();
  const w = 4 + rand() * 4, d = 4 + rand() * 4, h = 3 + rand() * 6;
  const c = palette[Math.floor(rand() * palette.length)];
  g.add(mesh(new THREE.BoxGeometry(w, h, d), mat(c, { rough: 0.9 }), 0, h / 2, 0));
  if (rand() < 0.5) g.add(mesh(new THREE.BoxGeometry(w * 0.6, h * 0.5, d * 0.6), mat(c, { rough: 0.9 }), w * 0.15, h + h * 0.25, 0));
  // Windows/doors.
  const dark = mat(0x2a4a7a, { rough: 0.4 });
  g.add(mesh(new THREE.BoxGeometry(1, 1.4, 0.1), dark, -w * 0.2, h * 0.55, d / 2 + 0.05));
  g.add(mesh(new THREE.BoxGeometry(1, 2, 0.1), domeColor !== undefined ? mat(domeColor) : dark, w * 0.2, 1, d / 2 + 0.05));
  if (domeColor !== undefined && rand() < 0.35) g.add(mesh(new THREE.SphereGeometry(Math.min(w, d) * 0.35, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(domeColor, { rough: 0.4 }), 0, h, 0));
  return g;
}

function tower(height: number, color: number, segments = 4): THREE.Group {
  // Lattice-style tapered tower (Tokyo Tower / Paris-like).
  const g = new THREE.Group();
  const m = mat(color, { rough: 0.5, metal: 0.4 });
  const leg = new THREE.CylinderGeometry(0.5, 1, height, 6);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    const lm = mesh(leg, m, Math.cos(a) * height * 0.09, height / 2, Math.sin(a) * height * 0.09);
    lm.rotation.z = Math.cos(a) * 0.17;
    lm.rotation.x = -Math.sin(a) * 0.17;
    g.add(lm);
  }
  for (let i = 1; i <= segments; i++) {
    const y = (i / (segments + 1)) * height;
    const r = height * 0.18 * (1 - y / height) + 0.8;
    g.add(mesh(new THREE.BoxGeometry(r * 2, 0.8, r * 2), m, 0, y, 0));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.2, 0.6, height * 0.25, 6), m, 0, height * 1.1, 0));
  return g;
}

function mountain(rand: Rand, h: number, color: number, snowCap: boolean): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.ConeGeometry(h * 0.9, h, 7 + Math.floor(rand() * 4), 3);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < h / 2 - 1) { pos.setX(i, pos.getX(i) * (0.85 + rand() * 0.3)); pos.setZ(i, pos.getZ(i) * (0.85 + rand() * 0.3)); }
  geo.computeVertexNormals();
  g.add(mesh(geo, mat(color, { rough: 1 }), 0, h / 2, 0));
  if (snowCap) g.add(mesh(new THREE.ConeGeometry(h * 0.33, h * 0.36, 9), mat(0xffffff, { rough: 0.6 }), 0, h * 0.83, 0));
  return g;
}

function mesa(rand: Rand, color: number): THREE.Group {
  const g = new THREE.Group();
  const h = 40 + rand() * 50, r = 30 + rand() * 40;
  g.add(mesh(new THREE.CylinderGeometry(r, r * 1.25, h, 9), mat(color, { rough: 1 }), 0, h / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(r * 1.02, r, 4, 9), mat(new THREE.Color(color).multiplyScalar(1.15).getHex(), { rough: 1 }), 0, h + 1, 0));
  return g;
}

function pyramid(size: number): THREE.Mesh {
  const m = mesh(new THREE.ConeGeometry(size * 0.75, size, 4), mat(0xe0b878, { rough: 0.95 }), 0, size / 2, 0);
  m.rotation.y = Math.PI / 4;
  return m;
}

function obelisk(h: number): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.9, 1.3, h, 4), mat(0xd8b070), 0, h / 2, 0));
  g.add(mesh(new THREE.ConeGeometry(1.0, 2, 4), mat(0x38bdf8, { metal: 0.6, rough: 0.3 }), 0, h + 1, 0));
  return g;
}

function colosseum(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xd9b88a, { rough: 0.95 });
  const ring = new THREE.CylinderGeometry(38, 40, 26, 48, 1, true, 0, Math.PI * 1.5);
  const m = mesh(ring, stone, 0, 13, 0);
  (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  g.add(m);
  const arch = new THREE.BoxGeometry(3, 5, 2.4);
  const dark = mat(0x5a4632);
  for (let lvl = 0; lvl < 3; lvl++) for (let k = 0; k < 36; k++) {
    const a = (k / 48) * Math.PI * 2;
    if (a > Math.PI * 1.5) continue;
    const am = mesh(arch, dark, Math.cos(a) * 40.2, 4 + lvl * 8, Math.sin(a) * 40.2);
    am.rotation.y = -a;
    g.add(am);
  }
  return g;
}


function pagoda(): THREE.Group {
  const g = new THREE.Group();
  const red = mat(0xc8302b), roof = mat(0x2b4a3a, { rough: 0.6 });
  for (let i = 0; i < 5; i++) {
    const r = 7 - i * 1.1;
    g.add(mesh(new THREE.BoxGeometry(r * 1.4, 3.2, r * 1.4), red, 0, 1.6 + i * 4.2, 0));
    g.add(mesh(new THREE.ConeGeometry(r * 1.4, 1.6, 4), roof, 0, 3.8 + i * 4.2, 0).rotateY(Math.PI / 4));
  }
  return g;
}

function torii(): THREE.Group {
  const g = new THREE.Group();
  const red = mat(0xe83a2b, { rough: 0.5 });
  for (const x of [-4, 4]) g.add(mesh(new THREE.CylinderGeometry(0.5, 0.6, 9, 10), red, x, 4.5, 0));
  g.add(mesh(new THREE.BoxGeometry(12, 0.9, 1.1), red, 0, 9.2, 0));
  g.add(mesh(new THREE.BoxGeometry(10, 0.6, 0.8), red, 0, 7.6, 0));
  return g;
}

function neonSign(rand: Rand): THREE.Group {
  const g = new THREE.Group();
  const cols = [0xff3fa4, 0x2fe0ff, 0x38bdf8, 0x7dff6a, 0xb45cff];
  const c = cols[Math.floor(rand() * cols.length)];
  const h = 10 + rand() * 18;
  const w = 8 + rand() * 6, d = 8 + rand() * 6;
  g.add(mesh(new THREE.BoxGeometry(w, h, d), mat(0x2a2f50, { rough: 0.5 }), 0, h / 2, 0));
  // Lit windows and a big neon sign on the track-facing side.
  for (let y = 2; y < h - 2; y += 3) g.add(mesh(new THREE.BoxGeometry(w * 0.8, 0.8, 0.1), mat(0xfff0c0, { emissive: 0xffe0a0, ei: 0.8 }), 0, y, d / 2 + 0.05));
  for (let i = 0; i < 3; i++) g.add(mesh(new THREE.BoxGeometry(w * 0.9, 1.4, 0.3), mat(c, { emissive: c, ei: 3.5 }), 0, h * (0.35 + i * 0.22), d / 2 + 0.3));
  g.add(mesh(new THREE.BoxGeometry(0.4, h * 0.5, w * 0.5), mat(c, { emissive: c, ei: 3 }), w / 2 + 0.3, h * 0.6, 0));
  return g;
}

function skyscraper(rand: Rand, tint: number): THREE.Group {
  const g = new THREE.Group();
  const h = 50 + rand() * 90, w = 12 + rand() * 10;
  const glass = mat(tint, { rough: 0.15, metal: 0.8 });
  g.add(mesh(new THREE.BoxGeometry(w, h, w), glass, 0, h / 2, 0));
  g.add(mesh(new THREE.BoxGeometry(w * 0.7, h * 0.2, w * 0.7), glass, 0, h + h * 0.1, 0));
  return g;
}

function needleTower(): THREE.Group {
  const g = new THREE.Group();
  const glass = mat(0xc8d8e8, { rough: 0.1, metal: 0.9 });
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.CylinderGeometry(7 - i, 8 - i, 40, 6), glass, 0, 20 + i * 40, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.3, 1.5, 60, 6), glass, 0, 270, 0));
  return g;
}

function sailHotel(): THREE.Group {
  const g = new THREE.Group();
  const sail = new THREE.Shape();
  sail.moveTo(0, 0); sail.quadraticCurveTo(26, 40, 4, 110); sail.lineTo(0, 110); sail.lineTo(0, 0);
  const m = mesh(new THREE.ExtrudeGeometry(sail, { depth: 18, bevelEnabled: false, curveSegments: 20 }), mat(0xf4f6fa, { rough: 0.3 }));
  m.position.z = -9;
  g.add(m);
  g.add(mesh(new THREE.BoxGeometry(3, 115, 3), mat(0xd0d6e0, { metal: 0.6 }), 0, 57, 0));
  return g;
}

function archTower(): THREE.Group {
  // Tall tapered tower with an arch cut-out near the top.
  const g = new THREE.Group();
  const glass = mat(0x8fb4d0, { rough: 0.12, metal: 0.85 });
  g.add(mesh(new THREE.BoxGeometry(22, 150, 14), glass, 0, 75, 0));
  g.add(mesh(new THREE.TorusGeometry(10, 2.2, 10, 24, Math.PI), mat(0xd0d6e0, { metal: 0.8, rough: 0.2 }), 0, 158, 0));
  for (const x of [-9, 9]) g.add(mesh(new THREE.BoxGeometry(4, 16, 14), glass, x, 158, 0));
  return g;
}

function clockTower(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xc8b48a, { rough: 0.9 });
  g.add(mesh(new THREE.BoxGeometry(10, 60, 10), stone, 0, 30, 0));
  g.add(mesh(new THREE.BoxGeometry(12, 12, 12), stone, 0, 66, 0));
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    const face = mesh(new THREE.CircleGeometry(4.2, 32), mat(0xfff6d8, { emissive: 0xfff2c0, ei: 0.4 }));
    face.position.set(Math.sin(r) * 6.05, 66, Math.cos(r) * 6.05);
    face.rotation.y = r;
    g.add(face);
  }
  g.add(mesh(new THREE.ConeGeometry(8.5, 22, 4), mat(0x3a4a5a, { rough: 0.6 }), 0, 83, 0).rotateY(Math.PI / 4));
  return g;
}

function castle(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xa8a090, { rough: 0.95 });
  g.add(mesh(new THREE.BoxGeometry(40, 16, 30), stone, 0, 8, 0));
  for (const [x, z] of [[-20, -15], [20, -15], [-20, 15], [20, 15]]) {
    g.add(mesh(new THREE.CylinderGeometry(5, 5.5, 26, 16), stone, x, 13, z));
    g.add(mesh(new THREE.ConeGeometry(6, 9, 16), mat(0x3a5a8a), x, 30.5, z));
  }
  g.add(mesh(new THREE.BoxGeometry(14, 30, 14), stone, 0, 15, 0));
  return g;
}

function windmill(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(2.5, 3.5, 12, 12), mat(0xf4f0e8), 0, 6, 0));
  g.add(mesh(new THREE.ConeGeometry(3.2, 3, 12), mat(0x8a5a3a), 0, 13.5, 0));
  const blades = new THREE.Group();
  blades.position.set(0, 11, 3.3);
  for (let k = 0; k < 4; k++) {
    const b = mesh(new THREE.BoxGeometry(1.2, 9, 0.2), mat(0xffffff), 0, 4.5, 0);
    const holder = new THREE.Group();
    holder.rotation.z = (k / 4) * Math.PI * 2;
    holder.add(b);
    blades.add(holder);
  }
  blades.userData.spin = 0.8;
  g.add(blades);
  return g;
}

function yurt(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(4, 4, 3, 20), mat(0xf4ecdc), 0, 1.5, 0));
  g.add(mesh(new THREE.ConeGeometry(4.4, 2.4, 20), mat(0xe8dcc0), 0, 4.2, 0));
  g.add(mesh(new THREE.BoxGeometry(1.4, 2, 0.2), mat(0xc8302b), 0, 1, 4.05));
  return g;
}

function lighthouse(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.CylinderGeometry(2.6 - i * 0.15, 2.8 - i * 0.15, 4, 16), mat(i % 2 ? 0xffffff : 0xd21f2b), 0, 2 + i * 4, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.6, 12), mat(0xfff4b0, { emissive: 0xfff0a0, ei: 2 }), 0, 25.3, 0));
  g.add(mesh(new THREE.ConeGeometry(2.2, 2.4, 12), mat(0x2b2b3a), 0, 27.8, 0));
  return g;
}

function bullRing(): THREE.Group {
  const g = new THREE.Group();
  const m = mesh(new THREE.CylinderGeometry(26, 27, 12, 40, 1, true), mat(0xe8d8b8, { rough: 0.9 }), 0, 6, 0);
  (m.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
  g.add(m);
  g.add(mesh(new THREE.TorusGeometry(26.5, 0.8, 8, 40), mat(0xb83a2a), 0, 12, 0).rotateX(Math.PI / 2));
  return g;
}

function volcano(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(22, 110, 120, 18, 1, true), mat(0x4a4a4a, { rough: 1 }), 0, 60, 0));
  g.add(mesh(new THREE.CircleGeometry(22, 18), mat(0xff5a1f, { emissive: 0xff3a00, ei: 2 }), 0, 119, 0).rotateX(-Math.PI / 2));
  return g;
}

function papelPicado(track: Track, h: HeightFn): THREE.Group {
  const g = new THREE.Group();
  const cols = [0xff3fa4, 0x06b6d4, 0x2fe0ff, 0x7dff6a, 0xb45cff];
  for (let k = 0; k < 10; k++) {
    const s = (k / 10) * track.length + 30;
    const i = track.indexAt(s);
    const p = track.sample(s, 0);
    const t = track.tangents[i];
    const holder = new THREE.Group();
    holder.position.set(p.x, h(p.x, p.z) + 7, p.z);
    holder.rotation.y = Math.atan2(t.x, t.z) + Math.PI / 2;
    const w = (track.wallAt(i)) * 2;
    for (let f = 0; f < 14; f++) {
      const flag = mesh(new THREE.PlaneGeometry(1.4, 1.8), new THREE.MeshStandardMaterial({ color: cols[f % cols.length], side: THREE.DoubleSide, roughness: 0.8 }));
      flag.position.set(0, -0.9 - Math.sin((f / 13) * Math.PI) * 1.2, -w / 2 + (f / 13) * w);
      flag.rotation.y = Math.PI / 2;
      flag.castShadow = false;
      holder.add(flag);
    }
    g.add(holder);
  }
  return g;
}

function stepPyramid(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.BoxGeometry(40 - i * 6, 5, 40 - i * 6), mat(0xb89a6a, { rough: 0.95 }), 0, 2.5 + i * 5, 0));
  g.add(mesh(new THREE.BoxGeometry(6, 6, 6), mat(0x9a7a4a), 0, 33, 0));
  return g;
}

function sugarloaf(): THREE.Group {
  const g = new THREE.Group();
  const s = mesh(new THREE.SphereGeometry(60, 20, 14), mat(0x5a7a4a, { rough: 1 }), 0, 30, 0);
  s.scale.set(0.8, 1.6, 0.8);
  g.add(s);
  return g;
}

function tableMountain(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(160, 220, 90, 10), mat(0x7a7a6a, { rough: 1 }), 0, 45, 0));
  g.add(mesh(new THREE.BoxGeometry(260, 6, 80), mat(0xf4f6fa, { rough: 1 }), 0, 92, 0));
  return g;
}

function yacht(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(4, 2, 14), mat(0xffffff, { rough: 0.3 }), 0, 1, 0));
  g.add(mesh(new THREE.BoxGeometry(3, 1.8, 6), mat(0x1d3c78, { rough: 0.2, metal: 0.4 }), 0, 2.9, -1));
  return g;
}

function arc(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xe8dcc0, { rough: 0.9 });
  g.add(mesh(new THREE.BoxGeometry(10, 40, 18), stone, -14, 20, 0));
  g.add(mesh(new THREE.BoxGeometry(10, 40, 18), stone, 14, 20, 0));
  g.add(mesh(new THREE.BoxGeometry(38, 12, 18), stone, 0, 46, 0));
  return g;
}

function favela(rand: Rand): THREE.Group {
  return cubeHouse(rand, [0xff8a5a, 0x38bdf8, 0x5fc8ff, 0x7dff6a, 0xff5fa2, 0xf4ecdc]);
}

function carnivalFloat(rand: Rand): THREE.Group {
  const g = new THREE.Group();
  const c = [0xff3fa4, 0x06b6d4, 0x1fbf6a, 0x2fe0ff][Math.floor(rand() * 4)];
  g.add(mesh(new THREE.BoxGeometry(5, 2, 12), mat(c, { rough: 0.4 }), 0, 1.5, 0));
  g.add(mesh(new THREE.SphereGeometry(3, 16, 12), mat(0x38bdf8, { metal: 0.6, rough: 0.3 }), 0, 5, 2));
  g.add(mesh(new THREE.ConeGeometry(1.4, 5, 8), mat(c, { emissive: c, ei: 0.6 }), 0, 6, -3));
  return g;
}

function redBus(): THREE.Group {
  const g = new THREE.Group();
  const red = mat(0xd21f2b, { rough: 0.4 });
  g.add(mesh(new THREE.BoxGeometry(2.6, 4.2, 9), red, 0, 2.6, 0));
  g.add(mesh(new THREE.BoxGeometry(2.7, 0.8, 8.4), mat(0x1a1a2a, { rough: 0.2 }), 0, 3.4, 0));
  g.add(mesh(new THREE.BoxGeometry(2.7, 0.8, 8.4), mat(0x1a1a2a, { rough: 0.2 }), 0, 1.8, 0));
  return g;
}

function cypress(): THREE.Mesh {
  const m = mesh(new THREE.ConeGeometry(1.4, 12, 10), mat(0x2f5a2f, { rough: 1 }), 0, 6, 0);
  m.scale.set(1, 1, 1);
  return m;
}

function logCabin(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(8, 4, 6), mat(0x8a5a3a), 0, 2, 0));
  g.add(mesh(new THREE.ConeGeometry(6, 3, 4), mat(0xe8f0f8), 0, 5.5, 0).rotateY(Math.PI / 4));
  return g;
}

function stoneChurch(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xa8805a, { rough: 0.95 });
  g.add(mesh(new THREE.CylinderGeometry(8, 8, 8, 16), stone, 0, 4, 0));
  g.add(mesh(new THREE.ConeGeometry(9.5, 6, 16), mat(0x6a4a2a), 0, 11, 0));
  return g;
}

function stupa(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(8, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xffffff, { rough: 0.6 }), 0, 0, 0));
  g.add(mesh(new THREE.ConeGeometry(2, 9, 12), mat(0x38bdf8, { metal: 0.6, rough: 0.3 }), 0, 12, 0));
  return g;
}

function medinaGate(): THREE.Group {
  const g = new THREE.Group();
  const clay = mat(0xc87a4a, { rough: 0.95 });
  g.add(mesh(new THREE.BoxGeometry(8, 16, 6), clay, -9, 8, 0));
  g.add(mesh(new THREE.BoxGeometry(8, 16, 6), clay, 9, 8, 0));
  g.add(mesh(new THREE.BoxGeometry(26, 5, 6), clay, 0, 18.5, 0));
  g.add(mesh(new THREE.TorusGeometry(5, 1, 8, 20, Math.PI), mat(0x1f7a4a), 0, 13, 3.1));
  return g;
}

// ---------- placement ----------

export function buildLandmarks(track: Track, h: HeightFn, rand: Rand): THREE.Group {
  const g = new THREE.Group();
  const L = track.length;
  const add = (o: THREE.Object3D, b: { p: THREE.Vector3; yaw: number }, scale = 1) => { ground(o, h, b.p, b.yaw); o.scale.setScalar(scale); g.add(o); };
  const along = (from: number, to: number, count: number, side: number | 'both', off: [number, number], make: () => THREE.Object3D, scale: [number, number] = [1, 1]) => {
    for (let k = 0; k < count; k++) {
      const s = from + ((k + rand() * 0.6) / count) * (to - from);
      const sd = side === 'both' ? (k % 2 ? 1 : -1) : side;
      const b = beside(track, s, sd, off[0] + rand() * (off[1] - off[0]));
      const hit = track.query(b.p.x, b.p.z);
      if (Math.abs(hit.lateral) < track.wallAt(hit.index) + off[0] - 1) continue;
      b.yaw += sd > 0 ? Math.PI / 2 : -Math.PI / 2;
      add(make(), b, scale[0] + rand() * (scale[1] - scale[0]));
    }
  };

  for (const id of track.def.landmarks) {
    switch (id) {
      case 'maqam-echahid': { const [a, b] = sectorRange(track, 'Maqam Echahid'); add(maqamEchahid(), farSpot(track, (a + b) / 2, -1, 50)); break; }
      case 'port-cranes': { const [a, b] = sectorRange(track, 'Port of Algiers'); along(a, b, 4, 1, [14, 24], crane); along(a, b, 10, 'both', [8, 30], () => containerStack(rand)); break; }
      case 'kasbah': { const [a, b] = sectorRange(track, 'Kasbah'); along(a, b, 40, 'both', [2.5, 14], () => cubeHouse(rand, [0xffffff, 0xf4f0e8, 0xe8f0f8], 0x2f6bd9), [0.9, 1.3]); break; }
      case 'tokyo-tower': add(tower(80, 0xff4a2b, 5), farSpot(track, L * 0.3, 1, 90)); break;
      case 'neon-signs': along(0, L, 26, 'both', [6, 30], () => neonSign(rand)); break;
      case 'torii': add(torii(), beside(track, L * 0.55, -1, 3)); break;
      case 'mountains': case 'jagged-peaks':
        for (let k = 0; k < 8; k++) add(mountain(rand, 120 + rand() * 120, track.def.palette.snow ? 0x8a9aaa : 0x7a8a6a, id === 'mountains' || rand() < 0.4), farSpot(track, (k / 8) * L, k % 2 ? 1 : -1, 260 + rand() * 120, 120));
        break;
      case 'log-cabins': along(0, L, 8, 'both', [10, 40], logCabin); break;
      case 'clock-tower': add(clockTower(), farSpot(track, L * 0.15, 1, 50)); break;
      case 'castle': add(castle(), farSpot(track, L * 0.6, -1, 80)); break;
      case 'red-buses': along(0, L, 6, 'both', [4, 10], redBus); break;
      case 'medina-gate': add(medinaGate(), beside(track, L * 0.04, 1, 4)); break;
      case 'clay-walls': along(0, L, 30, 'both', [3, 16], () => cubeHouse(rand, [0xc87a4a, 0xd98a5a, 0xb86a3a])); break;
      case 'palm-oasis': along(L * 0.6, L * 0.9, 1, -1, [30, 40], () => new THREE.Group()); break;
      case 'windmills': along(0, L, 6, 'both', [20, 60], windmill, [1, 1.4]); break;
      case 'gantry-signs': break;
      case 'volcano': add(volcano(), farSpot(track, L * 0.4, -1, 260, 150)); break;
      case 'waterfall': case 'rope-bridge': break;
      case 'red-rock': add(mesa(rand, 0xc8503a), farSpot(track, L * 0.3, 1, 160, 100)); break;
      case 'reef-coast': case 'nile': case 'dunes': case 'marigolds': break;
      case 'table-mountain': add(tableMountain(), farSpot(track, L * 0.5, 1, 420, 220)); break;
      case 'lighthouse': add(lighthouse(), farSpot(track, L * 0.75, -1, 40)); break;
      case 'yurts': along(0, L, 12, 'both', [12, 50], yurt); break;
      case 'stupa-hill': add(stupa(), farSpot(track, L * 0.55, 1, 70)); break;
      case 'arch-tower': add(archTower(), farSpot(track, L * 0.25, -1, 90)); break;
      case 'skyscrapers': along(0, L, 22, 'both', [30, 110], () => skyscraper(rand, track.def.id === 'dubai' ? 0x8fb4d0 : 0x9fc0d8)); break;
      case 'stone-church': add(stoneChurch(), farSpot(track, L * 0.2, -1, 40)); break;
      case 'papel-picado': g.add(papelPicado(track, h)); break;
      case 'pyramid-step': add(stepPyramid(), farSpot(track, L * 0.45, 1, 70)); break;
      case 'sugarloaf': add(sugarloaf(), farSpot(track, L * 0.15, 1, 220, 120)); break;
      case 'favela-houses': { const [a, b] = sectorRange(track, 'Favela Climb'); along(a, b, 36, 'both', [3, 22], () => favela(rand)); break; }
      case 'carnival-floats': { const [a, b] = sectorRange(track, 'Sambadrome'); along(a, b, 8, 'both', [4, 10], () => carnivalFloat(rand)); break; }
      case 'pagoda': add(pagoda(), farSpot(track, L * 0.35, 1, 50)); break;
      case 'lattice-tower': add(tower(90, 0x7a6a5a, 4), farSpot(track, L * 0.62, -1, 90)); break;
      case 'arc': add(arc(), farSpot(track, L * 0.8, 1, 40)); break;
      case 'yachts': along(0, L, 8, 1, [60, 110], yacht); break;
      case 'needle-tower': add(needleTower(), farSpot(track, L * 0.35, 1, 140)); break;
      case 'sail-hotel': add(sailHotel(), farSpot(track, L * 0.7, -1, 160)); break;
      case 'mesas': for (let k = 0; k < 7; k++) add(mesa(rand, 0xb84a2a), farSpot(track, (k / 7) * L, k % 2 ? 1 : -1, 200 + rand() * 120, 100)); break;
      case 'colosseum': add(colosseum(), farSpot(track, L * 0.12, -1, 60)); break;
      case 'cypress': along(0, L, 40, 'both', [4, 30], cypress); break;
      case 'cliff-village': { const [a, b] = sectorRange(track, 'Amalfi Drop'); along(a, b, 24, 'both', [4, 26], () => cubeHouse(rand, [0xffe0b0, 0xffc8a0, 0xf4f0e8, 0xffd8d0])); break; }
      case 'blue-domes': case 'white-houses': { along(0, L, id === 'white-houses' ? 44 : 10, 'both', [3, 26], () => cubeHouse(rand, [0xffffff, 0xf8f8ff], 0x1f5fd9), [0.9, 1.3]); break; }
      case 'sea-cliffs': for (let k = 0; k < 6; k++) add(mesa(rand, 0xa8603a), farSpot(track, (k / 6) * L, 1, 180, 90)); break;
      case 'bull-ring': add(bullRing(), farSpot(track, L * 0.3, -1, 50)); break;
      case 'pyramids': for (const [f, sz, off] of [[0.2, 90, 160], [0.27, 70, 200], [0.33, 50, 170]] as const) add(pyramid(sz), farSpot(track, L * f, 1, off, 100)); break;
      case 'obelisks': along(0, L, 8, 'both', [4, 10], () => obelisk(14)); break;
      default: break;
    }
  }
  g.userData.animate = (t: number) => g.traverse((o) => { if (o.userData.spin) o.rotation.z = t * o.userData.spin; });
  return g;
}

// ---------- real-scale landmarks for real-map cities ----------

/** Scale a model so it stands `height` metres tall with its base at y = 0. */
function fit(o: THREE.Object3D, height: number): THREE.Group {
  const box = new THREE.Box3().setFromObject(o);
  const k = height / Math.max(box.max.y - box.min.y, 1e-3);
  o.scale.multiplyScalar(k);
  o.position.y -= box.min.y * k;
  const g = new THREE.Group();
  g.add(o);
  return g;
}

function londonEye(): THREE.Group {
  const g = new THREE.Group();
  const white = mat(0xf2f4f8, { rough: 0.35, metal: 0.6 });
  const wheel = new THREE.Group();
  wheel.position.y = 70;
  wheel.add(mesh(new THREE.TorusGeometry(60, 0.9, 8, 96), white));
  wheel.add(mesh(new THREE.TorusGeometry(56, 0.5, 6, 96), white));
  for (let k = 0; k < 32; k++) {
    const a = (k / 32) * Math.PI * 2;
    const spoke = mesh(new THREE.CylinderGeometry(0.12, 0.12, 58, 4), white, Math.cos(a) * 29, Math.sin(a) * 29, 0);
    spoke.rotation.z = a - Math.PI / 2;
    wheel.add(spoke);
    const pod = mesh(new THREE.SphereGeometry(2.2, 12, 8), mat(0xcfe6ff, { rough: 0.1, metal: 0.3, emissive: 0x8fb8ff, ei: 0.25 }), Math.cos(a) * 62.5, Math.sin(a) * 62.5, 0);
    pod.scale.set(1, 0.7, 1.5);
    wheel.add(pod);
  }
  wheel.add(mesh(new THREE.CylinderGeometry(3, 3, 6, 16), white).rotateX(Math.PI / 2));
  wheel.userData.spin = 0.02;
  g.add(wheel);
  for (const s of [-1, 1]) {
    const leg = mesh(new THREE.CylinderGeometry(0.9, 1.4, 76, 8), white, 0, 35, s * 10);
    leg.rotation.x = s * 0.28;
    g.add(leg);
  }
  return g;
}

function koutoubia(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xc9875a, { rough: 0.95 });
  g.add(mesh(new THREE.BoxGeometry(12.8, 69, 12.8), stone, 0, 34.5, 0));
  for (let i = 0; i < 4; i++) for (let k = -2; k <= 2; k++) {
    const m = mesh(new THREE.BoxGeometry(1.4, 2, 1.4), stone);
    const a = (i / 4) * Math.PI * 2;
    m.position.set(Math.cos(a) * 6 + Math.sin(a) * k * 2.6, 70, Math.sin(a) * 6 - Math.cos(a) * k * 2.6);
    g.add(m);
  }
  g.add(mesh(new THREE.BoxGeometry(6.5, 10, 6.5), stone, 0, 75, 0));
  g.add(mesh(new THREE.SphereGeometry(3.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x2f8a5a, { rough: 0.5 }), 0, 80, 0));
  const spireMat = mat(0x10b981, { rough: 0.25, metal: 0.9 });
  for (const [y, r] of [[85, 1.4], [87.5, 1.1], [89.5, 0.8]] as const) g.add(mesh(new THREE.SphereGeometry(r, 12, 8), spireMat, 0, y, 0));
  return g;
}

function minaret(h: number, color: number, cap: number): THREE.Group {
  const g = new THREE.Group();
  const m = mat(color, { rough: 0.85 });
  g.add(mesh(new THREE.CylinderGeometry(2.2, 2.4, h, 8), m, 0, h / 2, 0));
  g.add(mesh(new THREE.CylinderGeometry(3.2, 2.4, 1.2, 8), m, 0, h * 0.82, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.8, 2.2, h * 0.14, 8), m, 0, h + h * 0.07, 0));
  g.add(mesh(new THREE.ConeGeometry(2.1, h * 0.16, 8), mat(cap, { rough: 0.4 }), 0, h * 1.22, 0));
  return g;
}

function burjKhalifa(): THREE.Group {
  const g = new THREE.Group();
  const glass = mat(0xc4d4e2, { rough: 0.12, metal: 0.85 });
  let y = 0;
  const tiers = 14;
  for (let i = 0; i < tiers; i++) {
    const h = 44, r = 34 * (1 - i / (tiers + 2));
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const wing = mesh(new THREE.CylinderGeometry(r * 0.42, r * 0.45, h, 6), glass, Math.cos(a) * r * 0.45, y + h / 2, Math.sin(a) * r * 0.45);
      g.add(wing);
    }
    g.add(mesh(new THREE.CylinderGeometry(r * 0.38, r * 0.4, h, 6), glass, 0, y + h / 2, 0));
    y += h;
  }
  g.add(mesh(new THREE.CylinderGeometry(0.8, 4, 828 - y, 6), glass, 0, y + (828 - y) / 2, 0));
  return g;
}

function faisaliah(): THREE.Group {
  const g = new THREE.Group();
  const glass = mat(0x8fb0c8, { rough: 0.15, metal: 0.8 });
  const frame = mesh(new THREE.CylinderGeometry(1.2, 30, 267, 4), glass, 0, 133.5, 0);
  frame.rotation.y = Math.PI / 4;
  g.add(frame);
  g.add(mesh(new THREE.SphereGeometry(12, 24, 16), mat(0x38bdf8, { rough: 0.2, metal: 0.9, emissive: 0x06b6d4, ei: 0.35 }), 0, 200, 0));
  return g;
}

function sphinx(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xd6b07a, { rough: 0.95 });
  g.add(mesh(new THREE.BoxGeometry(14, 10, 50), stone, 0, 5, 6));
  g.add(mesh(new THREE.BoxGeometry(12, 9, 10), stone, 0, 14, -16));
  g.add(mesh(new THREE.BoxGeometry(9, 9, 8), stone, 0, 19, -20));
  for (const x of [-4.5, 4.5]) g.add(mesh(new THREE.BoxGeometry(4, 3, 18), stone, x, 1.5, -26));
  return g;
}

function christStatue(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xe8e6e0, { rough: 0.7, emissive: 0xfff2d8, ei: 0.15 });
  g.add(mesh(new THREE.BoxGeometry(8, 8, 8), stone, 0, 4, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.4, 3.6, 24, 10), stone, 0, 20, 0));
  g.add(mesh(new THREE.BoxGeometry(28, 2.6, 2.4), stone, 0, 30, 0));
  g.add(mesh(new THREE.SphereGeometry(1.8, 12, 10), stone, 0, 34, 0));
  return g;
}

function route66(): THREE.Group {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fbf6ea'; x.beginPath(); x.moveTo(20, 30); x.lineTo(236, 30); x.quadraticCurveTo(250, 160, 128, 240); x.quadraticCurveTo(6, 160, 20, 30); x.fill();
  x.lineWidth = 10; x.strokeStyle = '#1a1426'; x.stroke();
  x.fillStyle = '#1a1426'; x.textAlign = 'center'; x.font = '900 40px system-ui'; x.fillText('ROUTE', 128, 92); x.font = '900 96px system-ui'; x.fillText('66', 128, 190);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  g.add(mesh(new THREE.CylinderGeometry(0.4, 0.4, 14, 8), mat(0x6a6a72, { metal: 0.6 }), 0, 7, 0));
  const sign = mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshStandardMaterial({ map: t, transparent: true, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.2 }), 0, 17, 0);
  g.add(sign);
  return g;
}

/** Iconic landmark at real scale (null where the real terrain or real buildings already show it). */
/** Notre-Dame d'Afrique: the neo-Byzantine basilica on its cliff above Bab El Oued, ochre stone banded in rose,
 *  a silver dome on a drum over the crossing, the square bell tower at the front with its own small dome. */
function notreDameAfrique(): THREE.Group {
  const g = new THREE.Group();
  const ochre = mat(0xd9b98a, { rough: 0.85 });
  const band = mat(0xb47a5e, { rough: 0.85 });
  const silver = mat(0xb9c2c8, { rough: 0.35, metal: 0.65 });
  // Nave and transept with banded walls (thin courses of darker stone).
  g.add(mesh(new THREE.BoxGeometry(16, 20, 46), ochre, 0, 10, 0));
  g.add(mesh(new THREE.BoxGeometry(32, 18, 14), ochre, 0, 9, 4));
  for (const y of [4, 8, 12, 16]) {
    g.add(mesh(new THREE.BoxGeometry(16.3, 0.7, 46.3), band, 0, y, 0));
    g.add(mesh(new THREE.BoxGeometry(32.3, 0.7, 14.3), band, 0, y, 4));
  }
  // Apse at the back.
  g.add(mesh(new THREE.CylinderGeometry(8, 8, 18, 20, 1, false, 0, Math.PI), ochre, 0, 9, 23));
  // Drum and dome over the crossing.
  g.add(mesh(new THREE.CylinderGeometry(8.5, 9, 7, 16), ochre, 0, 23.5, 4));
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    g.add(mesh(new THREE.BoxGeometry(1.2, 3.2, 0.4), mat(0x2b2620, { rough: 0.6 }), Math.sin(a) * 8.75, 23.5, 4 + Math.cos(a) * 8.75).rotateY(a));
  }
  g.add(mesh(new THREE.SphereGeometry(8.6, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), silver, 0, 27, 4));
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.7, 4, 8), silver, 0, 37, 4));
  g.add(mesh(new THREE.BoxGeometry(0.4, 2.4, 0.4), mat(0xd8c07a, { metal: 0.8, rough: 0.3 }), 0, 40, 4));
  g.add(mesh(new THREE.BoxGeometry(1.6, 0.4, 0.4), mat(0xd8c07a, { metal: 0.8, rough: 0.3 }), 0, 40.4, 4));
  // Bell tower at the front, with a smaller dome.
  g.add(mesh(new THREE.BoxGeometry(9, 32, 9), ochre, 0, 16, -27));
  for (const y of [6, 12, 18, 24]) g.add(mesh(new THREE.BoxGeometry(9.3, 0.7, 9.3), band, 0, y, -27));
  for (const [x, z, r] of [[0, -31.6, 0], [0, -22.4, 0], [4.6, -27, Math.PI / 2], [-4.6, -27, Math.PI / 2]] as const) {
    g.add(mesh(new THREE.BoxGeometry(2.4, 5, 0.3), mat(0x2b2620, { rough: 0.6 }), x, 27, z).rotateY(r));
  }
  g.add(mesh(new THREE.CylinderGeometry(3.8, 4.4, 3, 12), ochre, 0, 33.5, -27));
  g.add(mesh(new THREE.SphereGeometry(3.8, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), silver, 0, 35, -27));
  // Terrace and steps on the cliff top.
  g.add(mesh(new THREE.BoxGeometry(44, 1.2, 70), mat(0xcbbfa8, { rough: 0.9 }), 0, 0.3, -4));
  // Long axis along x, the way the placer lines a model up with the real footprint's long side.
  g.rotation.y = Math.PI / 2;
  const out = new THREE.Group();
  out.add(g);
  return out;
}

/** Djamaa El Djazair, the Great Mosque of Algiers on the bay: a square prayer hall under a broad white dome on an
 *  octagonal drum, the arcaded court, and the 265 m minaret, its shaft in a fine geometric lattice, with a lit
 *  lantern and a red aviation beacon at the top. */
function djamaaElDjazair(): THREE.Group {
  const g = new THREE.Group();
  const white = mat(0xf1eee6, { rough: 0.7 });
  const pale = mat(0xe2ded4, { rough: 0.75 });
  const glass = mat(0x8ea4b4, { rough: 0.2, metal: 0.6 });
  // Prayer hall and its dome.
  g.add(mesh(new THREE.BoxGeometry(140, 26, 140), white, 0, 13, 0));
  g.add(mesh(new THREE.BoxGeometry(142, 2, 142), pale, 0, 26, 0));
  g.add(mesh(new THREE.CylinderGeometry(30, 32, 14, 8), white, 0, 33, 0));
  g.add(mesh(new THREE.CylinderGeometry(30.5, 30.5, 3, 8), glass, 0, 36, 0));
  g.add(mesh(new THREE.SphereGeometry(29, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xf6f4ef, { rough: 0.45 }), 0, 40, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.4, 3.2, 6, 12), pale, 0, 71, 0));
  // Arcaded court between the hall and the minaret.
  for (const x of [-60, 60]) g.add(mesh(new THREE.BoxGeometry(14, 14, 130), pale, x, 7, -140));
  g.add(mesh(new THREE.BoxGeometry(134, 14, 14), pale, 0, 7, -208));
  g.add(mesh(new THREE.BoxGeometry(120, 0.6, 130), mat(0xd9d4c8, { rough: 0.6 }), 0, 0.3, -140));
  // The minaret: lattice shaft (a canvas pattern), four stages, the lantern, the finial and the beacon.
  const lat = latticeTexture();
  const shaft = new THREE.MeshStandardMaterial({ color: 0xf3f0e9, map: lat, roughness: 0.6 });
  const mz = -260;
  let y = 0;
  for (const [h, w] of [[70, 27], [70, 26], [70, 25], [30, 24]] as const) {
    const m = mesh(new THREE.BoxGeometry(w, h, w), shaft, 0, y + h / 2, mz);
    const uv = m.geometry.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 12), uv.getY(i) * (h / 12));
    g.add(m);
    y += h;
    g.add(mesh(new THREE.BoxGeometry(w + 1.4, 1.6, w + 1.4), pale, 0, y, mz));
  }
  const lantern = mat(0xfff1d2, { emissive: 0xffe6b8, ei: 1.6, rough: 0.3 });
  g.add(mesh(new THREE.BoxGeometry(21, 14, 21), lantern, 0, y + 7, mz));
  g.add(mesh(new THREE.BoxGeometry(23, 1.6, 23), pale, 0, y + 14.8, mz));
  g.add(mesh(new THREE.CylinderGeometry(6, 8, 8, 8), white, 0, y + 19.5, mz));
  g.add(mesh(new THREE.SphereGeometry(6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, y + 23.5, mz));
  g.add(mesh(new THREE.CylinderGeometry(0.4, 0.8, 9, 8), mat(0xd8c07a, { metal: 0.8, rough: 0.3 }), 0, y + 33, mz));
  const beacon = new THREE.Group();
  beacon.userData.blink = 1.8;
  const red = halo(0xff2a1a, 40);
  red.position.set(0, y + 38.5, mz);
  beacon.add(red);
  beacon.add(mesh(new THREE.SphereGeometry(1, 8, 6), mat(0xff3020, { emissive: 0xff2a1a, ei: 6 }), 0, y + 38.5, mz));
  g.add(beacon);
  return g;
}

/** A pierced geometric screen: eight-point stars in a square grid, white stone over shadow. */
function latticeTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#f3f0e9';
  x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#7f8790';
  for (const [cx, cy] of [[32, 32], [96, 32], [32, 96], [96, 96]]) {
    for (const r of [0, Math.PI / 4]) {
      x.save();
      x.translate(cx, cy);
      x.rotate(r);
      x.fillRect(-13, -13, 26, 26);
      x.restore();
    }
  }
  x.fillStyle = '#f3f0e9';
  for (const [cx, cy] of [[32, 32], [96, 32], [32, 96], [96, 96]]) { x.beginPath(); x.arc(cx, cy, 7, 0, Math.PI * 2); x.fill(); }
  x.fillStyle = '#9aa1a8';
  for (const [cx, cy] of [[0, 0], [64, 0], [0, 64], [64, 64], [128, 0], [0, 128], [128, 128], [64, 128], [128, 64]]) x.fillRect(cx - 4, cy - 4, 8, 8);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** The Fröttmaning football arena outside Munich: an elliptical ring of inflated diamond cushions (258 x 227 m,
 *  50 m high) that glows from inside at night. A generic model: no names, sponsors or club colours. */
function cushionArena(): THREE.Group {
  const g = new THREE.Group();
  // Profile (radius as a share of the half-axes, height in metres): out from the base, bulging, rolling over the top.
  const prof = [[0.84, 0], [0.9, 6], [0.96, 15], [1.0, 26], [0.99, 36], [0.95, 45], [0.88, 50], [0.78, 52.5], [0.66, 53]];
  const pts = prof.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 96);
  geo.scale(129, 1, 113.5);
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 72, uv.getY(i) * 7);
  const tex = cushionTexture();
  const skin = new THREE.MeshStandardMaterial({ color: 0xf2f4f6, map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide });
  const shell = mesh(geo, skin);
  shell.userData.ownGlow = true;
  g.add(shell);
  // The bowl inside the opening, dark, and the plinth the shell stands on.
  g.add(mesh(new THREE.CylinderGeometry(84, 70, 30, 48, 1, true).scale(1, 1, 0.88), mat(0x2a2d33, { rough: 0.9 }), 0, 38, 0));
  g.add(mesh(new THREE.CylinderGeometry(120, 124, 3, 64).scale(1, 1, 0.88), mat(0xb8b6b0, { rough: 0.9 }), 0, 1.5, 0));
  return g;
}

/** Diamond cushions: bright panels with soft seams, each a slightly different white. */
function cushionTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#9aa0a8';
  x.fillRect(0, 0, 128, 128);
  const dia = (cx: number, cy: number, v: number) => {
    const grd = x.createRadialGradient(cx, cy, 2, cx, cy, 34);
    grd.addColorStop(0, `rgb(${v},${v},${v + 4})`);
    grd.addColorStop(1, `rgb(${v - 40},${v - 38},${v - 34})`);
    x.fillStyle = grd;
    x.beginPath(); x.moveTo(cx, cy - 30); x.lineTo(cx + 30, cy); x.lineTo(cx, cy + 30); x.lineTo(cx - 30, cy); x.closePath(); x.fill();
  };
  dia(64, 64, 246); dia(0, 0, 238); dia(128, 0, 240); dia(0, 128, 236); dia(128, 128, 242);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** The Frauenkirche: two 99 m brick towers capped by green copper onion domes, Munich's skyline signature. */
function frauenkirche(): THREE.Group {
  const g = new THREE.Group();
  const brick = mat(0x9a5a44, { rough: 0.9 });
  const copper = mat(0x5f9a86, { rough: 0.55, metal: 0.35 });
  g.add(mesh(new THREE.BoxGeometry(40, 37, 108), brick, 0, 18.5, 30));
  g.add(mesh(new THREE.BoxGeometry(41, 2, 109), mat(0x6e3e30, { rough: 0.9 }), 0, 37, 30));
  // Steep roof over the nave.
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 23, 32, 4, 1), mat(0x7a4a3a, { rough: 0.85 }));
  roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, 2.6); roof.position.set(0, 53, 30);
  g.add(roof);
  for (const x of [-12, 12]) {
    g.add(mesh(new THREE.BoxGeometry(17, 70, 17), brick, x, 35, -30));
    g.add(mesh(new THREE.CylinderGeometry(8.6, 9.6, 12, 8), brick, x, 76, -30));
    const dome = mesh(new THREE.SphereGeometry(9, 20, 14), copper, x, 88, -30);
    dome.scale.set(1, 1.15, 1);
    g.add(dome);
    g.add(mesh(new THREE.ConeGeometry(3.4, 9, 12), copper, x, 97.5, -30));
    g.add(mesh(new THREE.CylinderGeometry(0.25, 0.25, 4, 6), mat(0xd8c07a, { metal: 0.8, rough: 0.3 }), x, 103, -30));
  }
  return g;
}

/** The Friedensengel: a gilded angel on a Corinthian column above the terraces on the Isar's east bank. */
function friedensengel(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xd8d2c4, { rough: 0.8 });
  const gold = mat(0xe0b54a, { rough: 0.25, metal: 0.9 });
  g.add(mesh(new THREE.BoxGeometry(18, 4, 18), stone, 0, 2, 0));
  g.add(mesh(new THREE.BoxGeometry(10, 9, 10), stone, 0, 8.5, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.7, 2, 22, 16), stone, 0, 24, 0));
  g.add(mesh(new THREE.BoxGeometry(4.6, 1.6, 4.6), stone, 0, 35.8, 0));
  // The angel: a slim gilded figure with raised wings.
  g.add(mesh(new THREE.CylinderGeometry(0.5, 0.9, 4.6, 10), gold, 0, 39, 0));
  g.add(mesh(new THREE.SphereGeometry(0.55, 10, 8), gold, 0, 41.8, 0));
  for (const sx of [-1, 1]) {
    const wing = mesh(new THREE.BoxGeometry(0.25, 3.6, 1.6), gold, sx * 1.2, 41, -0.3);
    wing.rotation.z = sx * -0.5;
    g.add(wing);
  }
  return g;
}

export function cityLandmark(name: string, rand: Rand): { obj: THREE.Object3D; clear: number } | null {
  void rand;
  switch (name) {
    case 'maqam-echahid': return { obj: fit(maqamEchahid(), 92), clear: 45 };
    case 'notre-dame-afrique': return { obj: notreDameAfrique(), clear: 40 };
    case 'cushion-arena': return { obj: cushionArena(), clear: 140 };
    case 'frauenkirche': return { obj: frauenkirche(), clear: 60 };
    case 'friedensengel': return { obj: friedensengel(), clear: 0 };
    case 'djamaa-el-djazair': return { obj: djamaaElDjazair(), clear: 0 };
    case 'ketchaoua': { const g = new THREE.Group(); for (const x of [-14, 14]) { const m = minaret(30, 0xf6f2ea, 0x2f8a5a); m.position.x = x; g.add(m); } return { obj: g, clear: 0 }; }
    case 'tokyo-tower': return { obj: fit(tower(80, 0xff4a2b, 5), 333), clear: 55 };
    case 'big-ben': return { obj: fit(clockTower(), 96), clear: 14 };
    case 'london-eye': return { obj: londonEye(), clear: 30 };
    case 'koutoubia': return { obj: koutoubia(), clear: 12 };
    case 'olympic-tower': return { obj: fit(needleTower(), 291), clear: 20 };
    case 'kingdom-centre': return { obj: fit(archTower(), 302), clear: 50 };
    case 'al-faisaliah': return { obj: faisaliah(), clear: 40 };
    case 'fasil-ghebbi': return { obj: fit(castle(), 32), clear: 45 };
    case 'corcovado': return { obj: christStatue(), clear: 0 };
    case 'eiffel-tower': return { obj: fit(tower(80, 0x7a6450, 4), 330), clear: 70 };
    case 'burj-khalifa': return { obj: burjKhalifa(), clear: 70 };
    case 'route-66': return { obj: route66(), clear: 0 };
    case 'siegestor': return { obj: fit(arc(), 21), clear: 20 };
    case 'first-pass': { const g = new THREE.Group(); const base = mesh(new THREE.BoxGeometry(36, 12, 22), mat(0x8f8a80, { rough: 0.95 }), 0, 6, 0); g.add(base); const t = fit(pagoda(), 16); t.position.y = 12; g.add(t); return { obj: g, clear: 25 }; }
    case 'colosseum': return { obj: fit(colosseum(), 48), clear: 110 };
    case 'great-pyramid': return { obj: fit(pyramid(100), 139), clear: 140 };
    case 'sphinx': return { obj: sphinx(), clear: 40 };
    case 'cap-carbon': return { obj: capLighthouse(), clear: 0 };
    case 'yemma-gouraya': return { obj: gourayaFort(), clear: 0 };
    case 'port-bejaia': return { obj: portCranes(4), clear: 0 };
    case 'empire-state': return { obj: empireState(), clear: 40 };
    case 'casino': return { obj: casino(), clear: 30 };
    case 'hagia-sophia': return { obj: domedMosque(4, 0x8a9096), clear: 45 };
    case 'blue-mosque': return { obj: domedMosque(6, 0x6a7e9a), clear: 45 };
    case 'gateway-of-india': return { obj: fit(arc(), 26), clear: 20 };
    case 'gyeongbokgung': return { obj: fit(pagoda(), 20), clear: 30 };
    case 'namsan-tower': return { obj: fit(needleTower(), 236), clear: 20 };
    case 'marina-bay-sands': return { obj: marinaBaySands(), clear: 70 };
    case 'oriental-pearl': return { obj: orientalPearl(), clear: 60 };
    case 'shanghai-tower': return { obj: shanghaiTower(), clear: 70 };
    case 'jin-mao': return { obj: jinMao(), clear: 50 };
    case 'swfc': return { obj: worldFinancialCenter(), clear: 60 };
    case 'obelisco': return { obj: obelisco(), clear: 15 };
    default: return null;
  }
}

/** Cap Carbon (Bejaia): white stone lighthouse with its keeper's house, lamp lit day and night. */
/** A soft additive glow card that faces the camera (floodlights, beacons), unaffected by fog. */
function halo(color: number, size: number, opacity = 1): THREE.Sprite {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  sp.scale.setScalar(size);
  return sp;
}

let haloTex: THREE.CanvasTexture | null = null;
function haloTexture(): THREE.CanvasTexture {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

/** Yemma Gouraya: the old fort on the summit above Bejaia (lit by the city glow), a red beacon blinking over it. */
function gourayaFort(): THREE.Group {
  const g = fit(castle(), 38);
  const beacon = new THREE.Group();
  beacon.userData.blink = 1.6;
  const red = halo(0xff2a1a, 34);
  red.position.y = 52;
  beacon.add(red);
  beacon.add(mesh(new THREE.SphereGeometry(0.9, 8, 6), mat(0xff3020, { emissive: 0xff2a1a, ei: 6 }), 0, 52, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.25, 0.35, 16, 6), mat(0x2a2c30, { metal: 0.6, rough: 0.5 }), 0, 44, 0));
  g.add(beacon);
  return g;
}

function capLighthouse(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xf2efe8, { rough: 0.85 });
  g.add(mesh(new THREE.BoxGeometry(14, 6, 9), stone, -9, 3, 0));
  g.add(mesh(new THREE.BoxGeometry(14.6, 0.6, 9.6), mat(0xb8603e, { rough: 0.8 }), -9, 6.3, 0));
  g.add(mesh(new THREE.CylinderGeometry(2.4, 3.0, 20, 8), stone, 0, 10, 0));
  g.add(mesh(new THREE.CylinderGeometry(3.4, 3.4, 0.6, 12), mat(0x2a2c30, { metal: 0.6, rough: 0.4 }), 0, 20.3, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.8, 12), mat(0xfff6dc, { emissive: 0xfff2c8, ei: 3.5 }), 0, 22, 0));
  g.add(mesh(new THREE.ConeGeometry(2.3, 2.2, 12), mat(0x2a2c30, { metal: 0.6, rough: 0.4 }), 0, 24.5, 0));
  // The light: two opposed beams sweeping the storm, fading with distance (cityView spins `spinY` groups).
  const beam = new THREE.Group();
  beam.position.y = 22;
  beam.userData.spinY = 0.7;
  const fadeTex = beamTexture();
  for (const dir of [1, -1]) {
    // Long enough to sweep the bay and the town below the cape through the rain.
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 60, 1600, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff0d0, map: fadeTex, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cone.rotation.z = (dir * Math.PI) / 2;
    cone.position.x = dir * 801;
    cone.rotation.y = 0;
    beam.add(cone);
  }
  g.add(beam);
  const lamp = halo(0xfff2d0, 60, 0.9);
  lamp.position.y = 22;
  g.add(lamp);
  return g;
}

let beamTex: THREE.CanvasTexture | null = null;
/** Brightest at the lamp, gone by the far end; soft at the edges of the cone. */
function beamTexture(): THREE.CanvasTexture {
  if (beamTex) return beamTex;
  const c = document.createElement('canvas');
  c.width = 32; c.height = 256;
  const x = c.getContext('2d')!;
  const gr = x.createLinearGradient(0, 0, 0, 256);
  // Canvas top = the cone's narrow end at the lamp (texture v = 1).
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, 32, 256);
  beamTex = new THREE.CanvasTexture(c);
  return beamTex;
}

/** Oriental Pearl Tower: three inclined legs and three columns carrying the two great spheres, the small pod and the
 *  mast (468 m); the spheres glow magenta at night. */
function orientalPearl(): THREE.Group {
  const g = new THREE.Group();
  const conc = mat(0xd8d4cc, { rough: 0.6 });
  const pearl = mat(0xc83a7a, { rough: 0.25, metal: 0.4, emissive: 0xff3a9a, ei: 0.55 });
  const pod = mat(0xc8ccd4, { rough: 0.3, metal: 0.5, emissive: 0x8ab8ff, ei: 0.4 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = mesh(new THREE.CylinderGeometry(3.4, 4.2, 120, 12), conc, Math.cos(a) * 24, 56, Math.sin(a) * 24);
    leg.rotation.set(Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32);
    g.add(leg);
    g.add(mesh(new THREE.CylinderGeometry(4.5, 4.5, 330, 12), conc, Math.cos(a) * 7, 165, Math.sin(a) * 7));
  }
  g.add(mesh(new THREE.SphereGeometry(25, 32, 20), pearl, 0, 93, 0));
  for (const y of [150, 185, 220]) g.add(mesh(new THREE.SphereGeometry(5.5, 16, 10), pearl, 0, y, 0));
  g.add(mesh(new THREE.SphereGeometry(22.5, 32, 20), pearl, 0, 272, 0));
  g.add(mesh(new THREE.SphereGeometry(7.5, 20, 12), pod, 0, 342, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.8, 3.2, 118, 10), mat(0xe0e2e6, { metal: 0.8, rough: 0.3 }), 0, 409, 0));
  return g;
}

/** Shanghai Tower (632 m): a rounded-triangle glass tower that twists 120 degrees as it tapers, lit crown at night. */
function shanghaiTower(): THREE.Group {
  const g = new THREE.Group();
  const H = 580, rings = 48, seg = 36;
  const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const f = i / rings, y = f * H;
    const R = 38 * (1 - 0.5 * f) * (1 - 0.18 * f * f), twist = f * (Math.PI * 2) / 3;
    for (let j = 0; j <= seg; j++) {
      const th = (j / seg) * Math.PI * 2;
      // Rounded triangle with the notch that runs up one corner.
      const r = R * (1 + 0.1 * Math.cos(3 * th)) * (1 - 0.06 * Math.exp(-((th - Math.PI / 3) ** 2) * 40));
      pos.push(Math.cos(th + twist) * r, y, Math.sin(th + twist) * r);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    const a = i * (seg + 1) + j, b = a + seg + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  g.add(mesh(geo, mat(0x9fb4c8, { rough: 0.12, metal: 0.85, emissive: 0x2a4a6a, ei: 0.35 })));
  const top = 38 * 0.5 * 0.82;
  g.add(mesh(new THREE.CylinderGeometry(top * 0.7, top, 40, 24, 1, true), mat(0xdff4ff, { rough: 0.3, metal: 0.6, emissive: 0xbfe8ff, ei: 1.1 }), 0, H + 20, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.6, 1.6, 30, 8), mat(0xe0e2e6, { metal: 0.8, rough: 0.3 }), 0, H + 55, 0));
  return g;
}

/** Jin Mao Tower (421 m): a pagoda of setbacks, each tier an eighth shorter than the last, silver with lit bands. */
function jinMao(): THREE.Group {
  const g = new THREE.Group();
  const steel = mat(0xb8bcc4, { rough: 0.3, metal: 0.8 });
  const band = mat(0xffe2b0, { rough: 0.4, emissive: 0xffc878, ei: 1.2 });
  let y = 0, w = 54, h = 34;
  for (let i = 0; i < 13 && h > 2; i++) {
    g.add(mesh(new THREE.BoxGeometry(w, h, w), steel, 0, y + h / 2, 0));
    g.add(mesh(new THREE.BoxGeometry(w + 1.4, 1.2, w + 1.4), band, 0, y + h, 0));
    y += h;
    w *= 0.93;
    h *= 0.875;
    if (i === 0) h = 30;
  }
  g.add(mesh(new THREE.ConeGeometry(w * 0.6, 40, 8), steel, 0, y + 20, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.6, 1.4, 60, 8), steel, 0, y + 70, 0));
  for (const m of g.children) (m as THREE.Mesh).rotation.y = Math.PI / 4;
  return g;
}

/** Shanghai World Financial Center (492 m): a square tower narrowing to a blade, with the trapezoid opening at the top. */
function worldFinancialCenter(): THREE.Group {
  const g = new THREE.Group();
  const glass = mat(0x8a9cb0, { rough: 0.1, metal: 0.85, emissive: 0x1e3a5a, ei: 0.3 });
  const H = 492, open0 = 430, open1 = 474;
  // The body: a square plan whose two opposite faces lean in until they meet in a blade at the top.
  const body = (y0: number, y1: number, half: (y: number) => number): THREE.BufferGeometry => {
    const geo = new THREE.BoxGeometry(1, y1 - y0, 1, 1, 8, 1);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = y0 + (p.getY(i) + 0.5) * (y1 - y0);
      p.setXYZ(i, p.getX(i) * 58, y, p.getZ(i) * 2 * half(y));
    }
    geo.computeVertexNormals();
    return geo;
  };
  const half = (y: number) => 29 * (1 - 0.9 * (y / H));
  g.add(mesh(body(0, open0, half), glass));
  // Two side slabs around the opening, the bridge across its top.
  for (const x of [-1, 1]) {
    const side = mesh(new THREE.BoxGeometry(10, open1 - open0, 2 * half(open0)), glass, x * 24, (open0 + open1) / 2, 0);
    g.add(side);
  }
  g.add(mesh(new THREE.BoxGeometry(58, H - open1, 2 * half(open1)), glass, 0, (open1 + H) / 2, 0));
  g.add(mesh(new THREE.BoxGeometry(59, 1.2, 2 * half(open0) + 1), mat(0xdff2ff, { emissive: 0xbfe0ff, ei: 1.2 }), 0, open0, 0));
  return g;
}

/** Empire State Building: limestone setbacks, the lit crown and the mast. */
function empireState(): THREE.Group {
  const g = new THREE.Group();
  const lime = mat(0xcfc6b4, { rough: 0.75 });
  const tiers: [number, number, number][] = [[58, 0, 26], [44, 26, 230], [36, 230, 300], [26, 300, 330], [16, 330, 352]];
  for (const [w, y0, y1] of tiers) g.add(mesh(new THREE.BoxGeometry(w, y1 - y0, w * 0.8), lime, 0, (y0 + y1) / 2, 0));
  for (const x of [-15, 15]) g.add(mesh(new THREE.BoxGeometry(6, 200, 36), mat(0xb8b0a0, { rough: 0.8 }), x, 128, 0));
  g.add(mesh(new THREE.BoxGeometry(12, 26, 10), mat(0xfff4dc, { emissive: 0xffe8c0, ei: 1.2 }), 0, 365, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.6, 2.4, 70, 8), mat(0xd8d8d8, { metal: 0.8, rough: 0.3 }), 0, 413, 0));
  return g;
}

/** A great dome over a square hall, half-domes and semi-domes stepping down, minarets at the corners. */
function domedMosque(minarets: number, dome: number): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xd8c8a8, { rough: 0.85 });
  const lead = mat(dome, { rough: 0.5, metal: 0.3 });
  g.add(mesh(new THREE.BoxGeometry(64, 26, 64), stone, 0, 13, 0));
  g.add(mesh(new THREE.CylinderGeometry(15, 16, 8, 24), stone, 0, 30, 0));
  g.add(mesh(new THREE.SphereGeometry(16, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), lead, 0, 34, 0));
  for (const [x, z] of [[-24, 0], [24, 0], [0, -24], [0, 24]]) g.add(mesh(new THREE.SphereGeometry(9, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), lead, x, 26, z));
  const spots: [number, number][] = minarets === 6 ? [[-40, -40], [40, -40], [-40, 40], [40, 40], [-52, 0], [52, 0]] : [[-40, -40], [40, -40], [-40, 40], [40, 40]];
  for (const [x, z] of spots) { const m = minaret(58, 0xe8dcc8, dome); m.position.set(x, 0, z); g.add(m); }
  return g;
}

/** Marina Bay Sands: three towers carrying the long SkyPark across the top. */
function marinaBaySands(): THREE.Group {
  const g = new THREE.Group();
  const glass = mat(0xb8cad8, { rough: 0.15, metal: 0.8 });
  for (const x of [-60, 0, 60]) {
    g.add(mesh(new THREE.BoxGeometry(26, 194, 14), glass, x, 97, -6));
    g.add(mesh(new THREE.BoxGeometry(26, 194, 14), glass, x, 97, 8).rotateY(0.12));
  }
  g.add(mesh(new THREE.BoxGeometry(340, 8, 38), mat(0xe8ecf0, { rough: 0.4, metal: 0.4 }), 20, 198, 0));
  return g;
}

/** The Obelisco of Buenos Aires: a white obelisk on the avenue. */
function obelisco(): THREE.Group {
  const g = new THREE.Group();
  const white = mat(0xf0ede6, { rough: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(3.4 / Math.SQRT2, 6.8 / Math.SQRT2, 63, 4).rotateY(Math.PI / 4), white, 0, 31.5, 0));
  g.add(mesh(new THREE.ConeGeometry(3.4 / Math.SQRT2, 4.5, 4).rotateY(Math.PI / 4), white, 0, 65.2, 0));
  return g;
}

/** Monte-Carlo casino: Beaux-Arts front, two corner towers and a copper-green dome. */
function casino(): THREE.Group {
  const g = new THREE.Group();
  const stone = mat(0xe8dcc4, { rough: 0.7 });
  const copper = mat(0x5a9a82, { rough: 0.5, metal: 0.4 });
  g.add(mesh(new THREE.BoxGeometry(60, 18, 30), stone, 0, 9, 0));
  for (const x of [-26, 26]) {
    g.add(mesh(new THREE.BoxGeometry(9, 30, 9), stone, x, 15, -12));
    g.add(mesh(new THREE.ConeGeometry(6, 9, 4).rotateY(Math.PI / 4), copper, x, 34.5, -12));
  }
  g.add(mesh(new THREE.SphereGeometry(9, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), copper, 0, 18, 2));
  g.add(mesh(new THREE.BoxGeometry(60, 1.2, 1), mat(0xfff0d0, { emissive: 0xffe8c0, ei: 1.5 }), 0, 17.5, -15.2));
  return g;
}

/** Port dressing: a row of gantry cranes and stacked shipping containers. */
export function portCranes(count: number): THREE.Group {
  const g = new THREE.Group();
  for (let k = 0; k < count; k++) {
    const c = fit(crane(), 52);
    c.position.x = k * 34;
    g.add(c);
  }
  return g;
}
