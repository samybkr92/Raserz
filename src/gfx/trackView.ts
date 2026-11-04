// Builds the 3D world for a track: multi-band rubberized road, 3D rumble kerbs, motorsport barriers + posts,
// corner apex chevron boards, space-frame LED start/finish gantry, terrain, water, scenery, landmarks & cities.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { buildStreetEdges } from './streetEdge';
/** Last ribbon index: a loop runs past the end back to sample 0, a stage stops at its last sample. */
const END = (t: Track) => (t.closed ? t.n : t.n - 1);
import type { Scenery, Surface } from '../data/tracks';
import { stripeTexture, waterNormal, textTexture } from './textures';
import { pbrSet, SURFACE_SET, type SetKey } from './pbr';
import { instanceProp } from './assets';
import { buildLandmarks } from './landmarks';
import { buildGrass } from './grass';
import { buildTrackLights } from './trackLights';
import { atmosphereFor } from '../data/atmosphere';
import { buildCity, loadCityMap, type CityView } from './cityView';
import { buildCityArchitecture } from './cityArch';

const CURB = 1.35;

export interface TrackView {
  group: THREE.Group;
  wet: { mats: { mat: THREE.MeshStandardMaterial; wet: number }[]; flat: THREE.Object3D[] };
  update(dt: number, time: number, cam: THREE.Vector3): void;
}

export async function buildTrackView(track: Track, density: number, quality: 'low' | 'medium' | 'high' | 'ultra' = 'ultra'): Promise<TrackView> {
  const group = new THREE.Group();
  const pal = track.def.palette;
  const atmo = atmosphereFor(track.def.id);
  const water: THREE.Mesh[] = [];
  const wetMats: { mat: THREE.MeshStandardMaterial; wet: number }[] = [];
  const flat: THREE.Object3D[] = [];

  // ---------- road (subdivided across width with rubberized racing groove & slight crown) ----------
  const runs: { surface: Surface; from: number; to: number }[] = [];
  for (let i = 0; i < track.n; i++) {
    const s = track.surfaces[i];
    if (runs.length && runs[runs.length - 1].surface === s) runs[runs.length - 1].to = i;
    else runs.push({ surface: s, from: i, to: i });
  }
  if (track.closed && runs.length > 1 && runs[0].surface === runs[runs.length - 1].surface) {
    runs[0].from = runs[runs.length - 1].from - track.n;
    runs.pop();
  }
  const redDirt = ['outback', 'marrakech', 'cape'].includes(track.def.id);
  const tint = (c: number, k: number) => new THREE.Color(0xffffff).lerp(new THREE.Color(c), k);
  for (const run of runs) {
    const key: SetKey = run.surface === 'dirt' && redDirt ? 'dirt' : SURFACE_SET[run.surface];
    const tex = await pbrSet(key, run.surface === 'cobble' ? 4 : 3.2, run.surface === 'cobble' ? 4 : 2.6);
    if (tex.map) tex.map.anisotropy = 16;
    if (tex.normalMap) tex.normalMap.anisotropy = 16;
    const isPaved = ['asphalt', 'wet', 'cobble'].includes(run.surface);
    const geo = roadRibbon(track, run.from, Math.min(run.to + 1, END(track)), 0.03, 15, isPaved);
    const wet = Math.max(atmo.wet, run.surface === 'wet' ? 0.72 : 0) * (['dirt', 'sand', 'snow'].includes(run.surface) ? 0.4 : 1);
    const mat = new THREE.MeshPhysicalMaterial({
      ...tex,
      vertexColors: true,
      color: tint(pal.road, pal.night ? 0.52 : 0.16).multiplyScalar(1 - wet * 0.3),
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughness: 0.90 - wet * 0.58,
      metalness: 0.04,
      clearcoat: Math.max(isPaved ? 0.18 : 0, wet * (pal.night ? 0.55 : 0.88)),
      clearcoatRoughness: 0.09 + (1 - wet) * 0.22,
      envMapIntensity: pal.night ? 0.42 : 1.18 + wet * 1.25,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    flat.push(mesh);
    if (wet >= 0.45) wetMats.push({ mat, wet });
  }

  // Crisp painted road lines (reflective glass-bead road paint)
  const lineMat = new THREE.MeshStandardMaterial({
    color: pal.line,
    roughness: 0.45,
    emissive: pal.night ? pal.line : 0x000000,
    emissiveIntensity: pal.night ? 0.85 : 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const painted = (i: number) => ['asphalt', 'wet', 'cobble'].includes(track.surfaces[i]);
  for (const side of [-1, 1]) {
    const edge = ribbon(
      track,
      0,
      END(track),
      (i) => side * (track.width[i] - 0.42) - (painted(i) ? 0.15 : 0),
      (i) => side * (track.width[i] - 0.42) + (painted(i) ? 0.15 : 0),
      0.048,
      16,
    );
    const m = new THREE.Mesh(edge, lineMat);
    group.add(m);
    flat.push(m);
  }
  const dash = document.createElement('canvas');
  dash.width = 4;
  dash.height = 64;
  const dg = dash.getContext('2d')!;
  dg.fillStyle = '#fff';
  dg.fillRect(0, 0, 4, 28);
  const dashTex = new THREE.CanvasTexture(dash);
  dashTex.wrapT = THREE.RepeatWrapping;
  const center = ribbon(track, 0, END(track), (i) => (painted(i) ? -0.11 : 0), (i) => (painted(i) ? 0.11 : 0), 0.048, 9);
  const centerLine = new THREE.Mesh(
    center,
    new THREE.MeshStandardMaterial({
      color: pal.line,
      alphaMap: dashTex,
      transparent: true,
      roughness: 0.48,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      emissive: pal.night ? pal.line : 0,
      emissiveIntensity: pal.night ? 0.85 : 0,
    }),
  );
  group.add(centerLine);
  flat.push(centerLine);

  // ---------- 3D bevelled rumble kerbs + Shoulders ----------
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.52, metalness: 0.05 });
  const shoulderKey: SetKey = track.real
    ? 'cobble'
    : pal.snow
      ? 'snow'
      : track.def.scenery === 'desert'
        ? 'sand'
        : track.def.water && track.def.scenery === 'palms'
          ? 'sand'
          : 'gravel';
  const shoulderMat = new THREE.MeshStandardMaterial({
    ...(await pbrSet(shoulderKey, 1.4, 2.2)),
    color: track.real ? new THREE.Color(0xc8c2b6) : tint(pal.shoulder, 0.35),
    roughness: 0.96,
  });
  const ca = new THREE.Color(pal.curbA), cb = new THREE.Color(pal.curbB);
  // Real cities: a street, not a circuit (granite kerb, raised pavement, railing, street trees).
  const street = !!track.real;
  if (street) {
    const edges = buildStreetEdges(track);
    group.add(edges.group);
    flat.push(...edges.flat);
  }
  for (const side of street ? [] : [-1, 1]) {
    const curb = new THREE.Mesh(curbGeometry(track, side, ca, cb), curbMat);
    curb.receiveShadow = true;
    curb.castShadow = true;
    group.add(curb);
    flat.push(curb);

    const outer = (i: number) => side * (track.width[i] + CURB);
    const sh = ribbon(
      track,
      0,
      END(track),
      side < 0 ? (i) => -(track.wallAt(i) + 2.2) : outer,
      side < 0 ? outer : (i) => track.wallAt(i) + 2.2,
      0.02,
      12,
    );
    const shoulder = new THREE.Mesh(sh, shoulderMat);
    shoulder.receiveShadow = true;
    group.add(shoulder);
    flat.push(shoulder);
  }

  // ---------- Motorsport TecPro / Armco Barriers + Steel Support Posts + Corner Apex Chevrons ----------
  const stripe = stripeTexture(pal.wall, 0xf8fafc);
  const wallMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.42, metalness: 0.16 });
  for (const side of street ? [] : [-1, 1]) {
    const wall = new THREE.Mesh(barrierGeometry(track, side), wallMat);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }
  if (!street) group.add(buildBarrierPostsAndChevrons(track, !!pal.night));

  // ---------- Real City or Procedural Landscape ----------
  const cityMap = track.real ? await loadCityMap(track.def.id) : null;
  let city: CityView | null = null;
  if (cityMap) {
    city = await buildCity(track, cityMap, atmo, quality);
    group.add(city.group);
  }
  const terrain = city ? null : await buildTerrain(track);
  if (terrain) group.add(terrain.mesh);
  if (terrain && track.def.water) {
    const wmat = new THREE.MeshPhysicalMaterial({
      color: pal.water,
      roughness: 0.06,
      metalness: 0.2,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      normalMap: waterNormal(),
      transparent: true,
      opacity: 0.93,
      envMapIntensity: 1.35,
    });
    wmat.normalMap!.repeat.set(70, 70);
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), wmat);
    wm.rotation.x = -Math.PI / 2;
    wm.position.set(terrain.center.x, terrain.waterLevel, terrain.center.z);
    wm.receiveShadow = true;
    group.add(wm);
    water.push(wm);
  }

  // ---------- Space-Frame Start/Finish Race Gantry + Grid ----------
  group.add(buildGantry(track));
  // A stage finishes somewhere else: a second, chequered gantry at the finish line.
  if (!track.closed) group.add(buildGantry(track, track.finishS, false));

  // ---------- Jump Ramp Markings ----------
  for (const js of track.jumpsS) group.add(rampMarks(track, js));

  // ---------- Scenery ----------
  const rand = seeded(track.def.id.length * 977 + 13);
  const spots = terrain ? scatter(track, rand, Math.round(440 * density), 6, 110) : [];
  const sets = SCENERY_SETS[track.def.scenery];
  const byModel = new Map<string, THREE.Matrix4[]>();
  for (const p of spots) {
    if (!terrain) break;
    const pick = sets[Math.floor(rand() * sets.length)];
    const s = pick.scale[0] + rand() * (pick.scale[1] - pick.scale[0]);
    const y = terrain.heightAt(p.x, p.z) - 0.05;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(p.x, y, p.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2),
      new THREE.Vector3(s, s, s),
    );
    if (!byModel.has(pick.model)) byModel.set(pick.model, []);
    byModel.get(pick.model)!.push(m);
  }
  const near = (s: number, lat: number, rotY: number, scale: number) => {
    const p = track.sample(s, lat);
    const t = track.tangents[track.indexAt(s)];
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(t.x, t.z) + rotY);
    return new THREE.Matrix4().compose(p, q, new THREE.Vector3(scale, scale, scale));
  };
  const side = (k: string, m: THREE.Matrix4) => {
    if (!byModel.has(k)) byModel.set(k, []);
    byModel.get(k)!.push(m);
  };
  if (!city) {
    for (const d of [-40, -14, 12]) side('props/grandStandCovered.glb', near(d, -(track.wallAt(track.indexAt(d)) + 9), Math.PI / 2, 9));
    for (let d = -60; d <= 60; d += 30) side('props/bannerTowerRed.glb', near(d, track.wallAt(track.indexAt(d)) + 3, 0, 5));
  }
  for (let k = 0; k < (city ? 0 : 16); k++) {
    const s = (k / 16) * track.length;
    side(
      track.def.palette.night ? 'props/lightPostModern.glb' : 'props/flagRed.glb',
      near(s, (k % 2 ? 1 : -1) * (track.wallAt(track.indexAt(s)) + 1.5), 0, track.def.palette.night ? 6 : 4),
    );
    side('props/billboard.glb', near(s + track.length / 32, (k % 2 ? -1 : 1) * (track.wallAt(track.indexAt(s)) + 6), Math.PI / 2, 5));
  }
  await Promise.all([...byModel].map(async ([model, ms]) => group.add(await instanceProp(model, ms))));

  // ---------- Grass & Flowers on Green Tracks ----------
  let grassTick: ((t: number) => void) | null = null;
  const green = ['palms', 'pines', 'jungle', 'steppe', 'city', 'mediterranean', 'highland', 'savanna'].includes(track.def.scenery) && !pal.snow;
  if (green && terrain) {
    const grassTint = track.def.scenery === 'savanna' ? 0xd8c070 : track.def.scenery === 'steppe' ? 0xc8d080 : 0xffffff;
    const gr = buildGrass(track, terrain.heightAt, Math.round(9500 * density), grassTint);
    group.add(gr.mesh);
    grassTick = gr.tick;
  }

  // ---------- Landmarks & Procedural Boulevard Architecture (fallback when no real cityMap) ----------
  if (!city) {
    const groundFn = terrain ? terrain.heightAt : () => 0;
    group.add(buildCityArchitecture(track, groundFn, !!pal.night));
    group.add(buildLandmarks(track, groundFn, rand));
  }

  // ---------- Atmosphere Lights ----------
  const lights = buildTrackLights(track, atmo, quality, !city);
  group.add(lights.group);

  return {
    group,
    wet: { mats: wetMats, flat },
    update(dt, time, cam) {
      lights.update(dt, time, cam);
      city?.update(dt, time, cam);
      for (const w of water) {
        const n = (w.material as THREE.MeshStandardMaterial).normalMap!;
        n.offset.x = time * 0.0045;
        n.offset.y = time * 0.0065;
      }
      grassTick?.(time);
    },
  };
}

// ---------- helpers ----------

/** 5-column road ribbon with subtle road crown and darkened tire-rubber racing groove. */
function roadRibbon(track: Track, from: number, to: number, lift: number, vScale: number, paved: boolean): THREE.BufferGeometry {
  const bands = [-1, -0.68, -0.35, 0, 0.35, 0.68, 1];
  const B = bands.length;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  let row = 0;
  for (let j = from; j <= to; j++) {
    const N = track.n, i = ((j % N) + N) % N;
    const p = track.points[i], r = track.rights[i];
    const w = track.width[i];
    const dist = track.dist[i] + (j >= N ? track.length : j < 0 ? -track.length : 0);
    const v = dist / vScale;
    const curv = Math.min(1, Math.abs(track.curvature[i]) * 85);
    const apexShift = THREE.MathUtils.clamp(-track.curvature[i] * 40, -0.5, 0.5);

    for (let b = 0; b < B; b++) {
      const f = bands[b];
      const lat = f * w;
      const crown = (1 - f * f) * 0.035;
      pos.push(p.x + r.x * lat, p.y + lift + crown, p.z + r.z * lat);
      uv.push((f + 1) * 0.5, v);

      // Tire rubber groove darkening near racing line + lighter dusty outer edge
      let shade = 1.0;
      if (paved) {
        const grooveDist = Math.abs(f - apexShift);
        const rubber = Math.exp(-grooveDist * grooveDist * 4.5) * (0.14 + curv * 0.08);
        const edgeDust = Math.abs(f) > 0.85 ? 0.05 : 0;
        shade = 1.0 - rubber + edgeDust;
      }
      col.push(shade, shade, shade);
    }
    if (j < to) {
      const base = row * B;
      for (let b = 0; b < B - 1; b++) {
        const a = base + b, c = base + B + b;
        idx.push(a, a + 1, c, a + 1, c + 1, c);
      }
    }
    row++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function ribbon(
  track: Track,
  from: number,
  to: number,
  left: (i: number) => number,
  right: (i: number) => number,
  lift: number,
  vScale: number,
  colorAt?: (i: number) => THREE.Color,
): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  let n = 0;
  for (let j = from; j <= to; j++) {
    const N = track.n, i = ((j % N) + N) % N;
    const p = track.points[i], r = track.rights[i];
    const dist = track.dist[i] + (j >= N ? track.length : j < 0 ? -track.length : 0);
    const v = dist / vScale;
    const l = left(i), rr = right(i);
    pos.push(p.x + r.x * l, p.y + lift, p.z + r.z * l, p.x + r.x * rr, p.y + lift, p.z + r.z * rr);
    uv.push(0, v, 1, v);
    if (colorAt) {
      const c = colorAt(i);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    if (j < to) {
      const a = n * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    n++;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (colorAt) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 3D bevelled rumble kerb swept along both track edges. */
function curbGeometry(track: Track, side: number, ca: THREE.Color, cb: THREE.Color): THREE.BufferGeometry {
  // Profile from inner road edge (0) out to shoulder (CURB)
  const profile: [number, number][] = [
    [0, 0.03],
    [0.28, 0.11],
    [CURB - 0.18, 0.12],
    [CURB, 0.02],
  ];
  const P = profile.length;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const N = track.n;
  for (let j = 0; j < (track.closed ? N : N - 1); j++) {
    const i0 = j % N, i1 = (j + 1) % N;
    const c = Math.floor(track.dist[i0] / 2.6) % 2 ? ca : cb;
    const baseIdx = pos.length / 3;
    for (const ii of [i0, i1]) {
      const p = track.points[ii], r = track.rights[ii], w = track.width[ii];
      for (let k = 0; k < P; k++) {
        const [dx, dy] = profile[k];
        const lat = side * (w + dx);
        pos.push(p.x + r.x * lat, p.y + dy, p.z + r.z * lat);
        const shade = k === 0 ? 0.88 : k === P - 1 ? 0.82 : 1.0;
        col.push(c.r * shade, c.g * shade, c.b * shade);
      }
    }
    for (let k = 0; k < P - 1; k++) {
      const a = baseIdx + k, b = a + P;
      if (side > 0) idx.push(a, a + 1, b, a + 1, b + 1, b);
      else idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Swept contoured motorsport barrier (0.76 m) with crisp bevelled top rail. */
function barrierGeometry(track: Track, side: number): THREE.BufferGeometry {
  const profile: [number, number][] = [
    [0, 0],
    [0.14, 0.36],
    [0.11, 0.62],
    [-0.1, 0.76],
    [-0.48, 0.76],
    [-0.6, 0.62],
    [-0.6, 0],
  ];
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const P = profile.length;
  const N = track.n, last = END(track);
  for (let j = 0; j <= last; j++) {
    const i = j % N;
    const p = track.points[i], r = track.rights[i];
    const base = side * track.wallAt(i);
    const u = (j === N ? track.length : track.dist[i]) / 5.5;
    profile.forEach(([dx, dy], k) => {
      const lat = base + side * -dx;
      pos.push(p.x + r.x * lat, p.y + dy, p.z + r.z * lat);
      uv.push(u, k / (P - 1));
    });
    if (j < last) {
      for (let k = 0; k < P - 1; k++) {
        const a = j * P + k, b = a + P;
        if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
        else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Instanced steel barrier posts + glowing corner apex chevron boards along tight turns. */
function buildBarrierPostsAndChevrons(track: Track, night: boolean): THREE.Group {
  const g = new THREE.Group();
  const postMats: THREE.Matrix4[] = [];
  const chevMats: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let s = 0; s < track.length; s += 8) {
    const i = track.indexAt(s);
    const t = track.tangents[i];
    const yaw = Math.atan2(t.x, t.z);
    const wall = track.wallAt(i);
    for (const side of [-1, 1]) {
      const p = track.sample(s, side * (wall + 0.34));
      postMats.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(p.x, p.y + 0.45, p.z),
          new THREE.Quaternion().setFromAxisAngle(up, yaw),
          new THREE.Vector3(1, 1, 1),
        ),
      );
    }
  }

  for (let s = 0; s < track.length; s += 16) {
    const i = track.indexAt(s);
    const curv = track.curvature[i];
    if (Math.abs(curv) < 0.0085) continue;
    // Place chevron board on the outside of the corner
    const outside = curv > 0 ? -1 : 1;
    const wall = track.wallAt(i);
    const p = track.sample(s, outside * (wall + 0.55));
    const t = track.tangents[i];
    const yaw = Math.atan2(t.x, t.z) + Math.PI + outside * 0.32;
    chevMats.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(p.x, p.y + 1.35, p.z),
        new THREE.Quaternion().setFromAxisAngle(up, yaw),
        new THREE.Vector3(outside < 0 ? -1 : 1, 1, 1),
      ),
    );
  }

  if (postMats.length) {
    const postGeo = new THREE.BoxGeometry(0.14, 0.9, 0.14);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x262a34, metalness: 0.78, roughness: 0.32 });
    const im = new THREE.InstancedMesh(postGeo, postMat, postMats.length);
    postMats.forEach((m, i) => im.setMatrixAt(i, m));
    im.receiveShadow = true;
    g.add(im);
  }

  if (chevMats.length) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0f1218';
    ctx.fillRect(0, 0, 256, 128);
    ctx.fillStyle = '#38bdf8';
    for (let x = -32; x < 260; x += 84) {
      ctx.beginPath();
      ctx.moveTo(x, 10);
      ctx.lineTo(x + 42, 10);
      ctx.lineTo(x + 76, 64);
      ctx.lineTo(x + 42, 118);
      ctx.lineTo(x, 118);
      ctx.lineTo(x + 34, 64);
      ctx.closePath();
      ctx.fill();
    }
    const cTex = new THREE.CanvasTexture(c);
    cTex.colorSpace = THREE.SRGBColorSpace;
    const boardGeo = new THREE.BoxGeometry(2.4, 1.05, 0.12);
    const boardMat = new THREE.MeshStandardMaterial({
      map: cTex,
      roughness: 0.35,
      metalness: 0.2,
      emissive: 0xffffff,
      emissiveMap: cTex,
      emissiveIntensity: night ? 0.65 : 0.15,
    });
    const im = new THREE.InstancedMesh(boardGeo, boardMat, chevMats.length);
    chevMats.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = true;
    g.add(im);
  }

  // 150 m / 100 m / 50 m braking Distance Boards + Glowing Apex Bollards on major corners
  const cornerPeaks: { idx: number; s: number; sign: number }[] = [];
  for (let i = 40; i < track.n - 40; i += 10) {
    const c = track.curvature[i];
    if (Math.abs(c) < 0.015) continue;
    let isPeak = true;
    for (let d = -28; d <= 28; d += 4) {
      if (Math.abs(track.curvature[track.ix(i + d)]) > Math.abs(c)) {
        isPeak = false;
        break;
      }
    }
    if (isPeak && (!cornerPeaks.length || track.dist[i] - cornerPeaks[cornerPeaks.length - 1].s > 140)) {
      cornerPeaks.push({ idx: i, s: track.dist[i], sign: Math.sign(c) });
    }
  }

  if (cornerPeaks.length > 0) {
    const brakeBoardGeo = new THREE.BoxGeometry(1.15, 0.72, 0.08);
    brakeBoardGeo.translate(0, 1.35, 0);
    const makeBrakeBoardMat = (label: string, accent: string) => {
      const cv = document.createElement('canvas');
      cv.width = 128;
      cv.height = 80;
      const cx = cv.getContext('2d')!;
      cx.fillStyle = '#090d16';
      cx.fillRect(0, 0, 128, 80);
      cx.strokeStyle = accent;
      cx.lineWidth = 6;
      cx.strokeRect(3, 3, 122, 74);
      cx.fillStyle = '#ffffff';
      cx.font = '900 42px "Barlow Semi Condensed", sans-serif';
      cx.textAlign = 'center';
      cx.textBaseline = 'middle';
      cx.fillText(label, 64, 42);
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.35,
        metalness: 0.2,
        emissive: 0xffffff,
        emissiveMap: tex,
        emissiveIntensity: night ? 0.65 : 0.2,
      });
    };

    const mat150 = makeBrakeBoardMat('150M', '#38bdf8');
    const mat100 = makeBrakeBoardMat('100M', '#06b6d4');
    const mat50 = makeBrakeBoardMat('50M', '#f43f5e');
    const bollardGeo = new THREE.CylinderGeometry(0.16, 0.22, 1.05, 10);
    bollardGeo.translate(0, 0.52, 0);
    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xf43f5e,
      emissiveIntensity: night ? 0.95 : 0.45,
      roughness: 0.3,
    });

    const dummy = new THREE.Object3D();
    for (const cp of cornerPeaks) {
      // Apex bollard on inside curb edge
      const insideSide = cp.sign > 0 ? 1 : -1;
      const apexLat = insideSide * (track.halfWidthAt(cp.idx) + 0.55);
      const apexPos = track.sample(cp.s, apexLat);
      const bollard = new THREE.Mesh(bollardGeo, bollardMat);
      bollard.position.copy(apexPos);
      g.add(bollard);

      // 150m, 100m, 50m boards on the outside braking approach
      const outsideSide = -insideSide;
      for (const [distBack, mat] of [[90, mat150], [60, mat100], [30, mat50]] as [number, THREE.Material][]) {
        const bs = track.wrapS(cp.s - distBack);
        const bi = track.indexAt(bs);
        const bLat = outsideSide * (track.wallAt(bi) - 0.12);
        const bPos = track.sample(bs, bLat);
        const bt = track.tangents[bi];
        dummy.position.copy(bPos);
        dummy.rotation.set(0, Math.atan2(bt.x, bt.z), 0);
        dummy.updateMatrix();
        const mesh = new THREE.Mesh(brakeBoardGeo, mat);
        mesh.applyMatrix4(dummy.matrix);
        g.add(mesh);
      }
    }
  }

  return g;
}

interface Terrain {
  mesh: THREE.Mesh;
  heightAt: (x: number, z: number) => number;
  center: THREE.Vector3;
  waterLevel: number;
}

async function buildTerrain(track: Track): Promise<Terrain> {
  const pal = track.def.palette;
  const box = new THREE.Box3().setFromPoints(track.points);
  const center = box.getCenter(new THREE.Vector3());
  const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + 900;
  const N = 220;
  const rough: Record<Scenery, number> = {
    palms: 8, pines: 22, jungle: 18, desert: 10, steppe: 8, city: 3, neon: 2,
    mediterranean: 16, canyon: 34, snowy: 30, savanna: 9, highland: 40,
  };
  const amp = rough[track.def.scenery];
  const radius = size / 2 - 120;
  const waterLevel = track.def.water ? Math.min(...track.points.map((p) => p.y)) - 4 : -999;
  const natural = (x: number, z: number) =>
    amp * (0.6 * Math.sin(x * 0.006 + 1.3) * Math.cos(z * 0.005 - 0.4) + 0.3 * Math.sin(x * 0.017 + z * 0.011) + 0.15 * Math.sin(x * 0.041 - z * 0.037));
  const coarse = track.points.filter((_, i) => i % 12 === 0);
  const nearestCoarse = (x: number, z: number) => {
    let best = Infinity, by = 0;
    for (const q of coarse) {
      const d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d < best) { best = d; by = q.y; }
    }
    return { d: Math.sqrt(best), y: by };
  };
  const heightAt = (x: number, z: number) => {
    const c = nearestCoarse(x, z);
    let d: number, roadY: number;
    if (c.d > 140) {
      d = c.d - 16;
      roadY = c.y - 0.25;
    } else {
      const h = track.query(x, z);
      d = Math.abs(h.lateral) - track.wallAt(h.index);
      roadY = track.heightAt(h.s) - 0.25;
    }
    if (d < 2) return roadY;
    const blend = THREE.MathUtils.smoothstep(d, 2, 70);
    let y = roadY + (natural(x, z) + Math.max(0, d - 30) * (amp / 120)) * blend;
    if (track.def.water) {
      const rr = Math.hypot(x - center.x, z - center.z);
      y -= THREE.MathUtils.smoothstep(rr, radius - 140, radius) * (y - waterLevel + 10);
    }
    return y;
  };
  const geo = new THREE.PlaneGeometry(size, size, N, N);
  geo.rotateX(-Math.PI / 2);
  const p = geo.getAttribute('position') as THREE.BufferAttribute;
  const colors: number[] = [];
  const lift = (c: number, k: number) => new THREE.Color(0xffffff).lerp(new THREE.Color(c), k);
  const g1 = lift(pal.ground, 0.35), g2 = lift(pal.ground2, 0.45), sh = lift(pal.shoulder, 0.4), sand = new THREE.Color(0xf4e8cc);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + center.x, z = p.getZ(i) + center.z;
    const y = heightAt(x, z);
    p.setXYZ(i, x, y, z);
    const nc = nearestCoarse(x, z);
    const near = nc.d > 140 ? null : track.query(x, z);
    const d = near ? Math.abs(near.lateral) - track.wallAt(near.index) : nc.d;
    const mix = 0.5 + 0.5 * Math.sin(x * 0.02 + Math.cos(z * 0.015) * 3);
    const c = g1.clone().lerp(g2, mix * 0.7);
    if (d < 10) c.lerp(sh, THREE.MathUtils.clamp(1 - d / 10, 0, 1) * 0.6);
    if (track.def.water && y < waterLevel + 3) c.lerp(sand, 0.85);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const TERRAIN: Record<Scenery, SetKey> = {
    palms: 'grass', pines: 'grass', jungle: 'grass', desert: 'desert', steppe: 'grassland', city: 'grass',
    neon: 'grass', mediterranean: 'grassland', canyon: 'canyon', snowy: 'snowfield', savanna: 'canyon', highland: 'grassland',
  };
  const key = TERRAIN[track.def.scenery];
  const rep = size / (key === 'grass' ? 7 : 14);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ ...(await pbrSet(key, rep, rep)), vertexColors: true, roughness: 0.96 }));
  mesh.receiveShadow = true;
  return { mesh, heightAt, center, waterLevel };
}

/** Architectural Space-Frame Motorsport Start/Finish Gantry with 5-Pod F1 Race Lights & Digital Fascia. */
/** Start/finish gantry at lap distance `at` (a loop's line is at 0; a stage has one at its start and one at its finish). */
function buildGantry(track: Track, at = track.startS, grid = true): THREE.Group {
  const g = new THREE.Group();
  const i0 = track.indexAt(at);
  const p = track.sample(at), t = track.tangents[i0];
  g.position.copy(p);
  g.rotation.y = Math.atan2(t.x, t.z);
  const W = track.width[i0];

  // Crisp checkered finish line
  const checker = document.createElement('canvas');
  checker.width = 512;
  checker.height = 64;
  const cg = checker.getContext('2d')!;
  for (let x = 0; x < 32; x++) {
    for (let y = 0; y < 4; y++) {
      cg.fillStyle = (x + y) % 2 ? '#0e1015' : '#f8fafc';
      cg.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const ct = new THREE.CanvasTexture(checker);
  ct.colorSpace = THREE.SRGBColorSpace;
  ct.anisotropy = 8;
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 2, 2.2),
    new THREE.MeshStandardMaterial({ map: ct, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -3 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.055;
  line.receiveShadow = true;
  g.add(line);

  // F1-style U-bracket starting grid boxes
  const gridMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9 });
  for (let i = 0; i < (grid ? 8 : 0); i++) {
    const row = Math.floor(i / 2), col = i % 2;
    const gx = col ? -3.8 : 3.8;
    const gz = -10 - row * 8 - col * 3 + 2;
    const front = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 0.22), gridMat);
    front.rotation.x = -Math.PI / 2;
    front.position.set(gx, 0.052, gz);
    g.add(front);
    for (const sx of [-1.34, 1.34]) {
      const leg = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 1.6), gridMat);
      leg.rotation.x = -Math.PI / 2;
      leg.position.set(gx + sx, 0.052, gz - 0.8);
      g.add(leg);
    }
  }

  // Space-frame twin steel truss pylons
  const spanX = W + 2.8;
  const steelMat = new THREE.MeshPhysicalMaterial({ color: 0x1c2028, roughness: 0.28, metalness: 0.82, clearcoat: 0.5 });
  const accentMat = new THREE.MeshPhysicalMaterial({ color: track.def.palette.wall, roughness: 0.25, metalness: 0.55, clearcoat: 0.8 });
  for (const s of [-1, 1]) {
    const px = s * spanX;
    for (const dz of [-0.65, 0.65]) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 10.6, 12), steelMat);
      col.position.set(px, 5.3, dz);
      col.castShadow = true;
      g.add(col);
    }
    // Cross-bracing & plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 2.0), accentMat);
    plinth.position.set(px, 0.7, 0);
    plinth.castShadow = true;
    g.add(plinth);
    for (let y = 2.2; y < 9.5; y += 2.0) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 1.35), steelMat);
      brace.position.set(px, y, 0);
      g.add(brace);
    }
  }

  // Overhead space-frame bridge + illuminated LED race banner
  const totalSpan = spanX * 2 + 1.2;
  const banner = textTexture('RASERZ WORLD GP', '#090b10', '#ffffff', 1024, 180, `${track.def.name.toUpperCase()}  ·  ${track.def.country.toUpperCase()}`);
  const faceMat = new THREE.MeshStandardMaterial({
    map: banner,
    emissive: 0xffffff,
    emissiveMap: banner,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const beamMats = [steelMat, steelMat, steelMat, steelMat, faceMat, faceMat];
  const beam = new THREE.Mesh(new THREE.BoxGeometry(totalSpan, 2.15, 1.35), beamMats);
  beam.position.set(0, 9.5, 0);
  beam.castShadow = true;
  g.add(beam);

  // 5-Pod F1 Race Control Signal Lights suspended beneath gantry
  const podHousingMat = new THREE.MeshStandardMaterial({ color: 0x0f1218, roughness: 0.4, metalness: 0.7 });
  const redLed = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff1e32).multiplyScalar(2.2), toneMapped: false });
  const greenLed = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x10b981).multiplyScalar(1.8), toneMapped: false });
  for (let i = -2; i <= 2; i++) {
    const pod = new THREE.Group();
    pod.position.set(i * 1.35, 7.9, 0.45);
    pod.add(new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.05, 0.32), podHousingMat));
    const l1 = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), redLed);
    l1.position.set(0, 0.22, 0.17);
    const l2 = new THREE.Mesh(new THREE.CircleGeometry(0.16, 16), greenLed);
    l2.position.set(0, -0.22, 0.17);
    const lBack = l1.clone();
    lBack.position.set(0, 0.22, -0.17);
    lBack.rotation.y = Math.PI;
    pod.add(l1, l2, lBack);
    g.add(pod);
  }

  return g;
}

function rampMarks(track: Track, js: number): THREE.Group {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#06b6d4';
  x.fillRect(0, 0, 256, 128);
  x.fillStyle = '#0f131c';
  for (let i = -1; i < 6; i++) {
    x.beginPath();
    x.moveTo(i * 56, 128);
    x.lineTo(i * 56 + 28, 128);
    x.lineTo(i * 56 + 84, 0);
    x.lineTo(i * 56 + 56, 0);
    x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const s = js + 14.5;
  const i = track.indexAt(s);
  const p = track.sample(s, 0);
  const t = track.tangents[i];
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(track.width[i] * 2, 1.35),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, emissive: 0x06b6d4, emissiveIntensity: 0.22 }),
  );
  strip.rotation.order = 'YXZ';
  strip.rotation.set(-Math.PI / 2, Math.atan2(t.x, t.z), 0);
  strip.position.copy(p).add(new THREE.Vector3(0, 0.075, 0));
  g.add(strip);
  return g;
}

function scatter(track: Track, rand: () => number, count: number, minOff: number, maxOff: number): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (let tries = 0; tries < count * 6 && out.length < count; tries++) {
    const s = rand() * track.length;
    const i = track.indexAt(s);
    const side = rand() < 0.5 ? -1 : 1;
    const off = track.wallAt(i) + minOff + Math.pow(rand(), 1.6) * (maxOff - minOff);
    const p = track.sample(s, side * off);
    const h = track.query(p.x, p.z);
    if (Math.abs(h.lateral) < track.wallAt(h.index) + minOff - 1) continue;
    out.push(p);
  }
  return out;
}

function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Pick = { model: string; scale: [number, number] };
const P = (model: string, a: number, b: number): Pick => ({ model: `props/${model}.glb`, scale: [a, b] });
const SCENERY_SETS: Record<Scenery, Pick[]> = {
  palms: [P('tree_palmTall', 5, 7), P('tree_palm', 5, 7), P('tree_palmBend', 5, 7), P('tree_palmDetailedTall', 5, 7), P('plant_bushLarge', 4, 6), P('flower_redA', 4, 6), P('rock_largeA', 3, 5)],
  pines: [P('tree_pineTallA', 5, 8), P('tree_pineDefaultA', 5, 8), P('tree_cone', 5, 7), P('tree_default', 5, 7), P('rock_largeC', 3, 5), P('plant_bush', 4, 6)],
  jungle: [P('tree_detailed', 6, 9), P('tree_fat', 6, 9), P('tree_palmDetailedTall', 6, 8), P('plant_bushLarge', 5, 7), P('plant_bushDetailed', 5, 7), P('mushroom_redTall', 4, 6), P('flower_purpleA', 5, 7)],
  desert: [P('cactus_tall', 5, 7), P('cactus_short', 5, 7), P('rock_tallA', 4, 7), P('rock_largeA', 4, 7), P('tree_palmBend', 5, 7), P('stone_tallA', 4, 6)],
  steppe: [P('grass_large', 5, 8), P('rock_largeA', 3, 5), P('tree_default', 4, 6), P('plant_bush', 4, 6), P('flower_redA', 5, 7)],
  city: [P('tree_default', 4, 6), P('tree_cone', 4, 6), P('plant_bushLarge', 4, 6), P('lightPostLarge', 4, 5)],
  neon: [P('tree_cone', 4, 6), P('lightPostModern', 5, 6), P('plant_bush', 4, 5)],
  mediterranean: [P('tree_cone', 5, 7), P('tree_palmTall', 5, 7), P('tree_oak', 5, 7), P('plant_bushLarge', 4, 6), P('flower_redA', 5, 7), P('rock_largeC', 3, 5)],
  canyon: [P('rock_tallD', 6, 10), P('stone_tallD', 6, 10), P('rock_largeA', 5, 8), P('cactus_tall', 5, 7), P('cactus_short', 5, 7)],
  snowy: [P('tree_pineTallA', 6, 9), P('tree_pineDefaultA', 6, 9), P('tree_cone_dark', 5, 8), P('rock_largeC', 4, 6), P('stone_largeA', 4, 6)],
  savanna: [P('tree_fat', 5, 8), P('rock_largeA', 5, 8), P('rock_tallA', 5, 8), P('grass_large', 5, 7), P('plant_bush', 4, 6)],
  highland: [P('tree_cone', 5, 7), P('rock_tallA', 6, 10), P('stone_tallA', 6, 9), P('grass_large', 5, 7), P('tree_default_fall', 5, 7)],
};
