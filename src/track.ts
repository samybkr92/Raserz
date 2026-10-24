import * as THREE from 'three';
import type { TrackDef } from './tracks';
import { toon, addOutline, canvasTexture, hex } from './materials';
import { buildLoop } from './path';

const SAMPLES = 1200;
/** Distance from road edge to the outer barrier (curb + sand run-off). */
const RUNOFF = 7;
const CURB = 1.4;

export interface TrackHit {
  /** Distance along the lap at the closest point, 0..length. */
  s: number;
  /** Signed lateral offset from the center line (+ = right of travel direction). */
  lateral: number;
  index: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
}

export class Track {
  readonly def: TrackDef;
  readonly group = new THREE.Group();
  readonly length: number;
  readonly halfWidth: number;
  readonly wallLateral: number;
  readonly points: THREE.Vector3[] = [];
  readonly tangents: THREE.Vector3[] = [];
  readonly rights: THREE.Vector3[] = [];
  readonly dist: number[] = [];
  readonly boostPads: { pos: THREE.Vector3; heading: number; s: number; lateral: number; mesh: THREE.Mesh }[] = [];
  readonly itemSlots: { pos: THREE.Vector3; mesh: THREE.Group; respawn: number }[] = [];
  private padTexture: THREE.CanvasTexture | null = null;

  constructor(def: TrackDef) {
    this.def = def;
    this.halfWidth = def.roadHalfWidth;
    this.wallLateral = def.roadHalfWidth + RUNOFF;

    // Keep every corner wider than the barrier so the inner wall never folds.
    const loop = buildLoop(def.points, SAMPLES, this.wallLateral + 5);
    const up = new THREE.Vector3(0, 1, 0);
    let acc = 0;
    for (let i = 0; i < SAMPLES; i++) {
      const p = loop[i];
      const t = new THREE.Vector3().subVectors(loop[(i + 1) % SAMPLES], loop[(i - 1 + SAMPLES) % SAMPLES]).setY(0).normalize();
      if (i > 0) acc += p.distanceTo(this.points[i - 1]);
      this.points.push(p);
      this.tangents.push(t);
      this.rights.push(new THREE.Vector3().crossVectors(t, up).normalize());
      this.dist.push(acc);
    }
    this.length = acc + this.points[SAMPLES - 1].distanceTo(this.points[0]);

    this.buildRoad();
    this.buildWalls();
    this.buildStartLine();
    this.buildEnvironment();
    this.buildBoostPads();
    this.buildItemBoxes();
  }

  /** Point on the center line at distance s, shifted laterally. */
  sample(s: number, lateral = 0, out = new THREE.Vector3()): THREE.Vector3 {
    const i = this.indexAt(s);
    const j = (i + 1) % SAMPLES;
    const s0 = this.dist[i];
    const s1 = j === 0 ? this.length : this.dist[j];
    const f = THREE.MathUtils.clamp((this.wrapS(s) - s0) / Math.max(s1 - s0, 1e-6), 0, 1);
    out.lerpVectors(this.points[i], this.points[j], f);
    const r = this.rights[i];
    return out.addScaledVector(r, lateral);
  }

  tangentAt(s: number): THREE.Vector3 {
    return this.tangents[this.indexAt(s)];
  }

  wrapS(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  private indexAt(s: number): number {
    const w = this.wrapS(s);
    let lo = 0, hi = SAMPLES - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (this.dist[mid] <= w) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /** Closest center-line point. Pass the previous index as a hint for a cheap local search. */
  query(x: number, z: number, hint = -1, out?: TrackHit): TrackHit {
    let best = 0, bestD = Infinity;
    const scan = (i: number) => {
      const p = this.points[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    };
    if (hint >= 0) {
      for (let k = -40; k <= 40; k++) scan((hint + k + SAMPLES) % SAMPLES);
    } else {
      for (let i = 0; i < SAMPLES; i++) scan(i);
    }
    // Project onto the neighboring segment for a smooth s/lateral.
    const p = this.points[best];
    const t = this.tangents[best];
    const along = (x - p.x) * t.x + (z - p.z) * t.z;
    const r = this.rights[best];
    const hit = out ?? { s: 0, lateral: 0, index: 0, point: new THREE.Vector3(), tangent: new THREE.Vector3(), right: new THREE.Vector3() };
    hit.index = best;
    hit.s = this.wrapS(this.dist[best] + along);
    hit.lateral = (x - p.x) * r.x + (z - p.z) * r.z;
    hit.point.copy(p);
    hit.tangent.copy(t);
    hit.right.copy(r);
    return hit;
  }

  /** Signed shortest delta between two lap distances. */
  deltaS(a: number, b: number): number {
    let d = b - a;
    if (d > this.length / 2) d -= this.length;
    if (d < -this.length / 2) d += this.length;
    return d;
  }

  update(dt: number, time: number): void {
    if (this.padTexture) this.padTexture.offset.y = -(time * 1.6) % 1;
    for (const slot of this.itemSlots) {
      if (slot.respawn > 0) {
        slot.respawn -= dt;
        if (slot.respawn <= 0) slot.mesh.visible = true;
      }
      if (slot.mesh.visible) {
        slot.mesh.rotation.y += dt * 1.8;
        slot.mesh.position.y = 1.2 + Math.sin(time * 3 + slot.pos.x) * 0.15;
      }
    }
  }

  // ---------- mesh building ----------

  /** A flat ribbon between two lateral offsets, with v running along the lap. */
  private ribbon(from: number, to: number, y: number, vScale: number, colorAt?: (i: number) => THREE.Color): THREE.BufferGeometry {
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (let i = 0; i <= SAMPLES; i++) {
      const k = i % SAMPLES;
      const p = this.points[k], r = this.rights[k];
      const v = (i === SAMPLES ? this.length : this.dist[k]) / vScale;
      pos.push(p.x + r.x * from, y, p.z + r.z * from, p.x + r.x * to, y, p.z + r.z * to);
      uv.push(0, v, 1, v);
      if (colorAt) {
        const c = colorAt(k);
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
      if (i < SAMPLES) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (colorAt) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  private buildRoad(): void {
    const pal = this.def.palette;
    const tex = canvasTexture(256, 256, (g) => {
      g.fillStyle = hex(pal.road);
      g.fillRect(0, 0, 256, 256);
      // Subtle speckle so the road reads as surface, not plastic.
      for (let i = 0; i < 900; i++) {
        g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
        g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
      }
      g.fillStyle = hex(pal.roadLine);
      g.fillRect(8, 0, 6, 256);
      g.fillRect(242, 0, 6, 256);
      g.fillRect(124, 0, 8, 120);
    });
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    const W = this.halfWidth;
    const road = new THREE.Mesh(this.ribbon(-W, W, 0.02, 14), toon(0xffffff, { map: tex }));
    road.receiveShadow = true;
    this.group.add(road);

    const a = new THREE.Color(pal.curbA), b = new THREE.Color(pal.curbB);
    const curbColor = (i: number) => (Math.floor(this.dist[i] / 3) % 2 ? a : b);
    const curbMat = toon(0xffffff, { vertexColors: true });
    for (const side of [-1, 1]) {
      const from = side * W, to = side * (W + CURB);
      const curb = new THREE.Mesh(this.ribbon(Math.min(from, to), Math.max(from, to), 0.04, 10, curbColor), curbMat);
      curb.receiveShadow = true;
      this.group.add(curb);
      const f2 = side * (W + CURB), t2 = side * (this.wallLateral + 1.5);
      const shoulder = new THREE.Mesh(this.ribbon(Math.min(f2, t2), Math.max(f2, t2), 0.015, 10), toon(pal.shoulder));
      shoulder.receiveShadow = true;
      this.group.add(shoulder);
    }
  }

  private buildWalls(): void {
    const pal = this.def.palette;
    const tex = canvasTexture(128, 32, (g) => {
      g.fillStyle = hex(pal.wallA);
      g.fillRect(0, 0, 128, 32);
      g.fillStyle = hex(pal.wallB);
      g.fillRect(64, 0, 64, 32);
    });
    tex.wrapS = THREE.RepeatWrapping;
    const mat = toon(0xffffff, { map: tex, side: THREE.DoubleSide });
    const H = 1.1;
    for (const side of [-1, 1]) {
      const lat = side * this.wallLateral;
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= SAMPLES; i++) {
        const k = i % SAMPLES;
        const p = this.points[k], r = this.rights[k];
        const u = (i === SAMPLES ? this.length : this.dist[k]) / 8;
        const x = p.x + r.x * lat, z = p.z + r.z * lat;
        pos.push(x, 0, z, x, H, z);
        uv.push(u, 0, u, 1);
        if (i < SAMPLES) {
          const a = i * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      const wall = new THREE.Mesh(g, mat);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.group.add(wall);
      // Rounded top rail.
      const rail = new THREE.Mesh(this.ribbon(lat - 0.35, lat + 0.35, H, 8), toon(pal.wallB));
      this.group.add(rail);
    }
  }

  private buildStartLine(): void {
    const W = this.halfWidth;
    const checker = canvasTexture(256, 32, (g) => {
      for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) {
        g.fillStyle = (x + y) % 2 ? '#111' : '#fff';
        g.fillRect(x * 16, y * 16, 16, 16);
      }
    });
    const line = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 2.4), toon(0xffffff, { map: checker }));
    line.rotation.x = -Math.PI / 2;
    line.receiveShadow = true;
    const p = this.points[0], t = this.tangents[0];
    const holder = new THREE.Group();
    holder.position.set(p.x, 0.05, p.z);
    holder.rotation.y = Math.atan2(t.x, t.z);
    holder.add(line);

    // Gantry arch with banner.
    const pal = this.def.palette;
    const pillarMat = toon(pal.wallA);
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, 9, 12), pillarMat);
      pillar.position.set(side * (W + 2.5), 4.5, 0);
      pillar.castShadow = true;
      addOutline(pillar, 0.08);
      holder.add(pillar);
    }
    const banner = canvasTexture(1024, 160, (g) => {
      g.fillStyle = '#1a1426';
      g.fillRect(0, 0, 1024, 160);
      g.fillStyle = hex(pal.wallA);
      g.fillRect(0, 0, 1024, 14);
      g.fillRect(0, 146, 1024, 14);
      g.font = '900 78px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffd23f';
      g.fillText('RASERZ  ·  ARENA CLASH', 512, 84);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry((W + 2.5) * 2 + 1.6, 2.2, 0.8), [
      toon(0x1a1426), toon(0x1a1426), toon(0x1a1426), toon(0x1a1426),
      toon(0xffffff, { map: banner }), toon(0xffffff, { map: banner }),
    ]);
    beam.position.set(0, 8.4, 0);
    beam.castShadow = true;
    holder.add(beam);
    this.group.add(holder);
  }

  private buildEnvironment(): void {
    const pal = this.def.palette;
    // Bounds of the loop to size the island.
    const box = new THREE.Box3().setFromPoints(this.points);
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2 + 60;

    const ground = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), toon(pal.ground));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(center.x, 0, center.z);
    ground.receiveShadow = true;
    this.group.add(ground);

    const beach = new THREE.Mesh(new THREE.RingGeometry(radius, radius + 30, 64), toon(pal.sand));
    beach.rotation.x = -Math.PI / 2;
    beach.position.set(center.x, -0.05, center.z);
    this.group.add(beach);

    const water = new THREE.Mesh(new THREE.RingGeometry(radius + 30, radius + 900, 64), new THREE.MeshBasicMaterial({ color: pal.water }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(center.x, -0.3, center.z);
    this.group.add(water);

    // Scenery scattered outside the barriers, kept clear of the track.
    const rng = mulberry32(hashString(this.def.id));
    const clear = this.wallLateral + 6;
    const foliageMats = pal.foliage.map((c) => toon(c));
    const trunkMat = toon(pal.trunk);
    const rockMat = toon(pal.rock);
    let placed = 0;
    for (let tries = 0; tries < 2600 && placed < 260; tries++) {
      const a = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * (radius - 6);
      const x = center.x + Math.cos(a) * d, z = center.z + Math.sin(a) * d;
      const hit = this.query(x, z);
      if (Math.abs(hit.lateral) < clear) continue;
      // Also keep clear of the start gantry and of distant loops crossing near this point.
      const obj = rng() < 0.72 ? this.makeTree(rng, foliageMats, trunkMat) : this.makeRock(rng, rockMat);
      obj.position.set(x, 0, z);
      obj.rotation.y = rng() * Math.PI * 2;
      this.group.add(obj);
      placed++;
    }
  }

  private makeTree(rng: () => number, leaves: THREE.Material[], trunkMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const s = 0.8 + rng() * 0.7;
    if (this.def.scenery === 'palms') {
      const h = 7 * s;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.25 * s, 0.4 * s, h, 7), trunkMat);
      trunk.position.y = h / 2;
      trunk.rotation.z = (rng() - 0.5) * 0.25;
      trunk.castShadow = true;
      g.add(trunk);
      const leaf = leaves[Math.floor(rng() * leaves.length)];
      for (let i = 0; i < 6; i++) {
        const frond = new THREE.Mesh(new THREE.ConeGeometry(0.9 * s, 4.2 * s, 4), leaf);
        const a = (i / 6) * Math.PI * 2;
        frond.position.set(Math.cos(a) * 1.6 * s, h - 0.2, Math.sin(a) * 1.6 * s);
        frond.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2);
        frond.castShadow = true;
        g.add(frond);
      }
    } else {
      const leaf = leaves[Math.floor(rng() * leaves.length)];
      const h = 4.5 * s;
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.7 * s, h, 4, 10), leaf);
      body.position.y = h / 2 + 0.6;
      body.castShadow = true;
      addOutline(body, 0.07);
      g.add(body);
      for (const side of [-1, 1]) {
        if (rng() < 0.3) continue;
        const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.45 * s, 1.6 * s, 4, 8), leaf);
        arm.position.set(side * 1.2 * s, h * (0.45 + rng() * 0.25), 0);
        arm.castShadow = true;
        g.add(arm);
      }
    }
    return g;
  }

  private makeRock(rng: () => number, mat: THREE.Material): THREE.Mesh {
    const s = 0.8 + rng() * 2.2;
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), mat);
    rock.scale.set(1, 0.6 + rng() * 0.4, 1);
    rock.position.y = s * 0.3;
    rock.castShadow = true;
    rock.receiveShadow = true;
    return rock;
  }

  private buildBoostPads(): void {
    this.padTexture = canvasTexture(64, 128, (g) => {
      g.fillStyle = '#ff8a00';
      g.fillRect(0, 0, 64, 128);
      g.fillStyle = '#ffe14d';
      for (const y of [8, 72]) {
        g.beginPath();
        g.moveTo(32, y);
        g.lineTo(60, y + 40);
        g.lineTo(46, y + 40);
        g.lineTo(32, y + 20);
        g.lineTo(18, y + 40);
        g.lineTo(4, y + 40);
        g.closePath();
        g.fill();
      }
    });
    this.padTexture.wrapT = THREE.RepeatWrapping;
    this.padTexture.repeat.set(1, 2);
    const mat = new THREE.MeshBasicMaterial({ map: this.padTexture });
    for (const pad of this.def.boostPads) {
      const s = pad.at * this.length;
      const pos = this.sample(s, pad.lateral);
      const t = this.tangentAt(s);
      const heading = Math.atan2(t.x, t.z);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(4, 7), mat);
      const holder = new THREE.Group();
      mesh.rotation.x = -Math.PI / 2;
      // Plane's +v points along -z after rotation; flip so arrows point along travel.
      mesh.rotation.z = Math.PI;
      holder.add(mesh);
      holder.position.set(pos.x, 0.06, pos.z);
      holder.rotation.y = heading;
      this.group.add(holder);
      this.boostPads.push({ pos, heading, s, lateral: pad.lateral, mesh });
    }
  }

  private buildItemBoxes(): void {
    const boxTex = canvasTexture(128, 128, (g) => {
      const grad = g.createLinearGradient(0, 0, 128, 128);
      grad.addColorStop(0, '#ff5fa2');
      grad.addColorStop(0.5, '#ffd23f');
      grad.addColorStop(1, '#3fb6ff');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      g.font = '900 92px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      g.strokeStyle = '#1a1426';
      g.lineWidth = 8;
      g.strokeText('?', 64, 70);
      g.fillText('?', 64, 70);
    });
    const mat = new THREE.MeshBasicMaterial({ map: boxTex, transparent: true, opacity: 0.92 });
    const geo = new THREE.BoxGeometry(1.6, 1.6, 1.6);
    const W = this.halfWidth;
    for (const at of this.def.itemRows) {
      const s = at * this.length;
      for (const lat of [-W * 0.66, -W * 0.22, W * 0.22, W * 0.66]) {
        const pos = this.sample(s, lat);
        const g = new THREE.Group();
        const box = new THREE.Mesh(geo, mat);
        box.rotation.set(0.6, 0, 0.6);
        addOutline(box, 0.1);
        g.add(box);
        g.position.set(pos.x, 1.2, pos.z);
        this.group.add(g);
        this.itemSlots.push({ pos, mesh: g, respawn: 0 });
      }
    }
  }
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
