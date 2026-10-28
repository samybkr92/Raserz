// Builds the 3D world for a track: road, curbs, barriers, terrain, water, scenery, landmarks.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { SAMPLES } from '../game/track';
import type { Scenery, Surface } from '../data/tracks';
import { stripeTexture, waterNormal, textTexture } from './textures';
import { pbrSet, SURFACE_SET, type SetKey } from './pbr';
import { instanceProp } from './assets';
import { buildLandmarks } from './landmarks';
import { buildGrass } from './grass';
import { buildTrackLights } from './trackLights';
import { atmosphereFor } from '../data/atmosphere';
import { buildCity, loadCityMap, type CityView } from './cityView';

const CURB = 1.3;

export interface TrackView {
  group: THREE.Group;
  /** Wet road materials and how wet (for the wet-road mirror), and the ground-level meshes it leaves out. */
  wet: { mats: { mat: THREE.MeshStandardMaterial; wet: number }[]; flat: THREE.Object3D[] };
  update(dt: number, time: number, cam: THREE.Vector3): void;
}

export async function buildTrackView(track: Track, density: number, quality: 'low' | 'medium' | 'high' = 'medium'): Promise<TrackView> {
  const group = new THREE.Group();
  const pal = track.def.palette;
  const atmo = atmosphereFor(track.def.id);
  const water: THREE.Mesh[] = [];
  const wetMats: { mat: THREE.MeshStandardMaterial; wet: number }[] = [];
  const flat: THREE.Object3D[] = [];

  // ---------- road (one mesh per surface run) ----------
  const runs: { surface: Surface; from: number; to: number }[] = [];
  for (let i = 0; i < SAMPLES; i++) {
    const s = track.surfaces[i];
    if (runs.length && runs[runs.length - 1].surface === s) runs[runs.length - 1].to = i;
    else runs.push({ surface: s, from: i, to: i });
  }
  if (runs.length > 1 && runs[0].surface === runs[runs.length - 1].surface) {
    runs[0].from = runs[runs.length - 1].from - SAMPLES;
    runs.pop();
  }
  const redDirt = ['outback', 'marrakech', 'cape'].includes(track.def.id);
  const tint = (c: number, k: number) => new THREE.Color(0xffffff).lerp(new THREE.Color(c), k);
  for (const run of runs) {
    const key: SetKey = run.surface === 'dirt' && redDirt ? 'dirt' : SURFACE_SET[run.surface];
    const tex = await pbrSet(key, run.surface === 'cobble' ? 4 : 3, run.surface === 'cobble' ? 4 : 2.6);
    const geo = ribbon(track, run.from, run.to + 1, (i) => -track.width[i], (i) => track.width[i], 0.03, 16);
    // High-gloss wet look: darker, smoother base with a clear-coat that mirrors the sky and neon.
    const wet = Math.max(atmo.wet, run.surface === 'wet' ? 0.7 : 0) * (['dirt', 'sand', 'snow'].includes(run.surface) ? 0.4 : 1);
    const mat = new THREE.MeshPhysicalMaterial({
      ...tex, color: tint(pal.road, pal.night ? 0.55 : 0.18).multiplyScalar(1 - wet * 0.32), normalScale: new THREE.Vector2(1.2, 1.2),
      // At night the reflections come from the lamp/neon streak decals; the city HDRI would wash the road white.
      // A soft clear-coat: wide gentle glints, not a blinding sun/lamp hotspot near the camera.
      roughness: 1 - wet * 0.6, metalness: 0, clearcoat: wet * (pal.night ? 0.45 : 0.8), clearcoatRoughness: 0.12 + (1 - wet) * 0.25,
      envMapIntensity: pal.night ? 0.25 : 1 + wet * 1.1,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    flat.push(mesh);
    if (wet >= 0.45) wetMats.push({ mat, wet });
  }
  // Painted markings as decals over the photo surface (asphalt/cobble/wet only).
  const lineMat = new THREE.MeshStandardMaterial({ color: pal.line, roughness: 0.6, emissive: pal.night ? pal.line : 0x000000, emissiveIntensity: pal.night ? 0.8 : 0, polygonOffset: true, polygonOffsetFactor: -2 });
  const painted = (i: number) => ['asphalt', 'wet', 'cobble'].includes(track.surfaces[i]);
  for (const side of [-1, 1]) {
    const edge = ribbon(track, 0, SAMPLES, (i) => side * (track.width[i] - 0.45) - (painted(i) ? 0.14 : 0), (i) => side * (track.width[i] - 0.45) + (painted(i) ? 0.14 : 0), 0.045, 16);
    const m = new THREE.Mesh(edge, lineMat);
    group.add(m);
    flat.push(m);
  }
  const dash = document.createElement('canvas');
  dash.width = 4; dash.height = 64;
  const dg = dash.getContext('2d')!;
  dg.fillStyle = '#fff'; dg.fillRect(0, 0, 4, 32);
  const dashTex = new THREE.CanvasTexture(dash);
  dashTex.wrapT = THREE.RepeatWrapping;
  const center = ribbon(track, 0, SAMPLES, (i) => (painted(i) ? -0.12 : 0), (i) => (painted(i) ? 0.12 : 0), 0.045, 8);
  const centerLine = new THREE.Mesh(center, new THREE.MeshStandardMaterial({ color: pal.line, alphaMap: dashTex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, emissive: pal.night ? pal.line : 0, emissiveIntensity: pal.night ? 0.8 : 0 }));
  group.add(centerLine);
  flat.push(centerLine);

  // ---------- curbs + shoulders ----------
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const shoulderKey: SetKey = track.real ? 'cobble' : pal.snow ? 'snow' : track.def.scenery === 'desert' ? 'sand' : track.def.water && track.def.scenery === 'palms' ? 'sand' : 'gravel';
  const shoulderMat = new THREE.MeshStandardMaterial({ ...(await pbrSet(shoulderKey, 1.2, 2)), color: track.real ? new THREE.Color(0xd8d0c2) : tint(pal.shoulder, 0.35), roughness: 1 });
  const ca = new THREE.Color(pal.curbA), cb = new THREE.Color(pal.curbB);
  for (const side of [-1, 1]) {
    const inner = (i: number) => side * track.width[i];
    const outer = (i: number) => side * (track.width[i] + CURB);
    const curbGeo = ribbon(track, 0, SAMPLES, side < 0 ? outer : inner, side < 0 ? inner : outer, 0.06, 6,
      (i) => (Math.floor(track.dist[i] / 3) % 2 ? ca : cb));
    const curb = new THREE.Mesh(curbGeo, curbMat);
    curb.receiveShadow = true;
    group.add(curb);
    flat.push(curb);
    const sh = ribbon(track, 0, SAMPLES, side < 0 ? (i) => -(track.wallAt(i) + 2) : outer, side < 0 ? outer : (i) => track.wallAt(i) + 2, 0.02, 12);
    const shoulder = new THREE.Mesh(sh, shoulderMat);
    shoulder.receiveShadow = true;
    group.add(shoulder);
    flat.push(shoulder);
  }

  // ---------- barriers: bevelled swept profile with stripes ----------
  const stripe = stripeTexture(pal.wall, 0xffffff);
  const wallMat = new THREE.MeshStandardMaterial({ map: stripe, roughness: 0.5, metalness: 0.05 });
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(barrierGeometry(track, side), wallMat);
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);
  }

  // ---------- the real city (real-map circuits) or a generated landscape ----------
  const cityMap = track.real ? await loadCityMap(track.def.id) : null;
  let city: CityView | null = null;
  if (cityMap) {
    city = await buildCity(track, cityMap, atmo, quality);
    group.add(city.group);
  }
  const terrain = city ? null : await buildTerrain(track);
  if (terrain) group.add(terrain.mesh);
  if (terrain && track.def.water) {
    const wmat = new THREE.MeshStandardMaterial({ color: pal.water, roughness: 0.08, metalness: 0.35, normalMap: waterNormal(), transparent: true, opacity: 0.92 });
    wmat.normalMap!.repeat.set(60, 60);
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), wmat);
    wm.rotation.x = -Math.PI / 2;
    wm.position.set(terrain.center.x, terrain.waterLevel, terrain.center.z);
    wm.receiveShadow = true;
    group.add(wm);
    water.push(wm);
  }

  // ---------- start/finish gantry + grid ----------
  group.add(buildGantry(track));

  // ---------- jump ramp markings ----------
  for (const js of track.jumpsS) group.add(rampMarks(track, js));

  // ---------- scenery ----------
  const rand = seeded(track.def.id.length * 977 + 13);
  const spots = terrain ? scatter(track, rand, Math.round(420 * density), 6, 110) : [];
  const sets = SCENERY_SETS[track.def.scenery];
  const byModel = new Map<string, THREE.Matrix4[]>();
  for (const p of spots) {
    if (!terrain) break;
    const pick = sets[Math.floor(rand() * sets.length)];
    const s = pick.scale[0] + rand() * (pick.scale[1] - pick.scale[0]);
    const y = terrain.heightAt(p.x, p.z) - 0.05;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI * 2), new THREE.Vector3(s, s, s));
    if (!byModel.has(pick.model)) byModel.set(pick.model, []);
    byModel.get(pick.model)!.push(m);
  }
  // Grandstands, banners and lights near the start.
  const near = (s: number, lat: number, rotY: number, scale: number) => {
    const p = track.sample(s, lat);
    const t = track.tangents[track.indexAt(s)];
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(t.x, t.z) + rotY);
    return new THREE.Matrix4().compose(p, q, new THREE.Vector3(scale, scale, scale));
  };
  const side = (k: string, m: THREE.Matrix4) => { if (!byModel.has(k)) byModel.set(k, []); byModel.get(k)!.push(m); };
  if (!city) {
    for (const d of [-40, -14, 12]) side('props/grandStandCovered.glb', near(d, -(track.wallAt(track.indexAt(d)) + 9), Math.PI / 2, 9));
    for (let d = -60; d <= 60; d += 30) side('props/bannerTowerRed.glb', near(d, track.wallAt(track.indexAt(d)) + 3, 0, 5));
  }
  for (let k = 0; k < (city ? 0 : 14); k++) {
    const s = (k / 14) * track.length;
    side(track.def.palette.night ? 'props/lightPostModern.glb' : 'props/flagRed.glb', near(s, (k % 2 ? 1 : -1) * (track.wallAt(track.indexAt(s)) + 1.5), 0, track.def.palette.night ? 6 : 4));
    side('props/billboard.glb', near(s + track.length / 28, (k % 2 ? -1 : 1) * (track.wallAt(track.indexAt(s)) + 6), Math.PI / 2, 5));
  }
  await Promise.all([...byModel].map(async ([model, ms]) => group.add(await instanceProp(model, ms))));

  // ---------- grass & flowers on green tracks ----------
  let grassTick: ((t: number) => void) | null = null;
  const green = ['palms', 'pines', 'jungle', 'steppe', 'city', 'mediterranean', 'highland', 'savanna'].includes(track.def.scenery) && !pal.snow;
  if (green && terrain) {
    const grassTint = track.def.scenery === 'savanna' ? 0xd8c070 : track.def.scenery === 'steppe' ? 0xc8d080 : 0xffffff;
    const gr = buildGrass(track, terrain.heightAt, Math.round(9000 * density), grassTint);
    group.add(gr.mesh);
    grassTick = gr.tick;
  }

  // ---------- landmarks ----------
  if (terrain) group.add(buildLandmarks(track, terrain.heightAt, rand));

  // ---------- atmosphere: lamps, neon, lanterns, glow pools, wet streaks, god rays ----------
  const lights = buildTrackLights(track, atmo, quality, !city);
  group.add(lights.group);

  return {
    group,
    wet: { mats: wetMats, flat },
    update(dt, time, cam) {
      lights.update(dt, time, cam);
      city?.update(dt, time);
      for (const w of water) {
        const n = (w.material as THREE.MeshStandardMaterial).normalMap!;
        n.offset.x = time * 0.004;
        n.offset.y = time * 0.006;
      }
      grassTick?.(time);
    },
  };
}

// ---------- helpers ----------

/** Ribbon along the lap between two lateral offsets (functions of sample index). */
function ribbon(
  track: Track, from: number, to: number, left: (i: number) => number, right: (i: number) => number, lift: number, vScale: number,
  colorAt?: (i: number) => THREE.Color,
): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  let n = 0;
  for (let j = from; j <= to; j++) {
    const i = ((j % SAMPLES) + SAMPLES) % SAMPLES;
    const p = track.points[i], r = track.rights[i];
    const dist = track.dist[i] + (j >= SAMPLES ? track.length : j < 0 ? -track.length : 0);
    const v = dist / vScale;
    const l = left(i), rr = right(i);
    pos.push(p.x + r.x * l, p.y + lift, p.z + r.z * l, p.x + r.x * rr, p.y + lift, p.z + r.z * rr);
    uv.push(0, v, 1, v);
    if (colorAt) { const c = colorAt(i); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
    if (j < to) { const a = n * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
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

/** Low rounded kerb barrier (0.68 m) swept along the wall line, so the scenery stays visible. */
function barrierGeometry(track: Track, side: number): THREE.BufferGeometry {
  const profile: [number, number][] = [[0, 0], [0.12, 0.4], [0.09, 0.6], [-0.12, 0.68], [-0.45, 0.68], [-0.55, 0.56], [-0.55, 0]];
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const P = profile.length;
  for (let j = 0; j <= SAMPLES; j++) {
    const i = j % SAMPLES;
    const p = track.points[i], r = track.rights[i];
    const base = side * track.wallAt(i);
    const u = (j === SAMPLES ? track.length : track.dist[i]) / 6;
    profile.forEach(([dx, dy], k) => {
      const lat = base + side * -dx; // profile x points toward the track
      pos.push(p.x + r.x * lat, p.y + dy, p.z + r.z * lat);
      uv.push(u, k / (P - 1));
    });
    if (j < SAMPLES) for (let k = 0; k < P - 1; k++) {
      const a = j * P + k, b = a + P;
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1);
      else idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

interface Terrain { mesh: THREE.Mesh; heightAt: (x: number, z: number) => number; center: THREE.Vector3; waterLevel: number }

async function buildTerrain(track: Track): Promise<Terrain> {
  const pal = track.def.palette;
  const box = new THREE.Box3().setFromPoints(track.points);
  const center = box.getCenter(new THREE.Vector3());
  const size = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) + 900;
  const N = 220;
  const rough: Record<Scenery, number> = { palms: 8, pines: 22, jungle: 18, desert: 10, steppe: 8, city: 3, neon: 2, mediterranean: 16, canyon: 34, snowy: 30, savanna: 9, highland: 40 };
  const amp = rough[track.def.scenery];
  const radius = size / 2 - 120;
  const waterLevel = track.def.water ? Math.min(...track.points.map((p) => p.y)) - 4 : -999;
  const natural = (x: number, z: number) =>
    amp * (0.6 * Math.sin(x * 0.006 + 1.3) * Math.cos(z * 0.005 - 0.4) + 0.3 * Math.sin(x * 0.017 + z * 0.011) + 0.15 * Math.sin(x * 0.041 - z * 0.037));
  // Coarse nearest-sample pass so far-away vertices skip the exact query.
  const coarse = track.points.filter((_, i) => i % 12 === 0);
  const nearestCoarse = (x: number, z: number) => {
    let best = Infinity, by = 0;
    for (const q of coarse) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < best) { best = d; by = q.y; } }
    return { d: Math.sqrt(best), y: by };
  };
  const heightAt = (x: number, z: number) => {
    const c = nearestCoarse(x, z);
    let d: number, roadY: number;
    if (c.d > 140) { d = c.d - 16; roadY = c.y - 0.25; }
    else {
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
  // Vertex colours only tint the photo texture lightly (keep it bright).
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
    palms: 'grass', pines: 'grass', jungle: 'grass', desert: 'desert', steppe: 'grassland', city: 'grass', neon: 'grass',
    mediterranean: 'grassland', canyon: 'canyon', snowy: 'snowfield', savanna: 'canyon', highland: 'grassland',
  };
  const key = TERRAIN[track.def.scenery];
  const rep = size / (key === 'grass' ? 7 : 14);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ ...(await pbrSet(key, rep, rep)), vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = true;
  return { mesh, heightAt, center, waterLevel };
}

function buildGantry(track: Track): THREE.Group {
  const g = new THREE.Group();
  const p = track.points[0], t = track.tangents[0];
  g.position.copy(p);
  g.rotation.y = Math.atan2(t.x, t.z);
  const W = track.width[0];
  const checker = document.createElement('canvas');
  checker.width = 256; checker.height = 32;
  const cg = checker.getContext('2d')!;
  for (let x = 0; x < 16; x++) for (let y = 0; y < 2; y++) { cg.fillStyle = (x + y) % 2 ? '#111' : '#fff'; cg.fillRect(x * 16, y * 16, 16, 16); }
  const ct = new THREE.CanvasTexture(checker);
  ct.colorSpace = THREE.SRGBColorSpace;
  const line = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 2.4), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.8 }));
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.05;
  line.receiveShadow = true;
  g.add(line);
  // Grid boxes.
  for (let i = 0; i < 8; i++) {
    const row = Math.floor(i / 2), col = i % 2;
    const box = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.25), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    box.rotation.x = -Math.PI / 2;
    box.position.set(col ? -4 : 4, 0.05, -10 - row * 8 - col * 3 + 2);
    g.add(box);
  }
  const pillarMat = new THREE.MeshStandardMaterial({ color: track.def.palette.wall, roughness: 0.4, metalness: 0.3 });
  for (const s of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 10, 1.2), pillarMat);
    pillar.position.set(s * (W + 2.6), 5, 0);
    pillar.castShadow = true;
    g.add(pillar);
  }
  const banner = textTexture('RASERZ', '#0a0a0b', '#ffffff');
  const beamMats = [pillarMat, pillarMat, pillarMat, pillarMat, new THREE.MeshStandardMaterial({ map: banner, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: 0.35 }), new THREE.MeshStandardMaterial({ map: banner, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: 0.35 })];
  const beam = new THREE.Mesh(new THREE.BoxGeometry((W + 2.6) * 2 + 1.2, 2.4, 0.9), beamMats);
  beam.position.set(0, 9.2, 0);
  beam.castShadow = true;
  g.add(beam);
  return g;
}

function rampMarks(track: Track, js: number): THREE.Group {
  const g = new THREE.Group();
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const x = c.getContext('2d')!;
  x.fillStyle = '#ffd23f'; x.fillRect(0, 0, 128, 64);
  x.fillStyle = '#1a1426';
  for (let i = -1; i < 5; i++) { x.beginPath(); x.moveTo(i * 32, 64); x.lineTo(i * 32 + 16, 64); x.lineTo(i * 32 + 48, 0); x.lineTo(i * 32 + 32, 0); x.fill(); }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  // A chevron strip on the lip of the ramp.
  const s = js + 14.5;
  const i = track.indexAt(s);
  const p = track.sample(s, 0);
  const t = track.tangents[i];
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(track.width[i] * 2, 1.2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 }));
  strip.rotation.order = 'YXZ';
  strip.rotation.set(-Math.PI / 2, Math.atan2(t.x, t.z), 0);
  strip.position.copy(p).add(new THREE.Vector3(0, 0.07, 0));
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
    if (Math.abs(h.lateral) < track.wallAt(h.index) + minOff - 1) continue; // too close to another part of the loop
    out.push(p);
  }
  return out;
}

function seeded(seed: number): () => number {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}


type Pick = { model: string; scale: [number, number] };
const P = (model: string, a: number, b: number): Pick => ({ model: `props/${model}.glb`, scale: [a, b] });
const SCENERY_SETS: Record<Scenery, Pick[]> = {
  palms: [P('tree_palmTall', 5, 7), P('tree_palm', 5, 7), P('tree_palmBend', 5, 7), P('tree_palmDetailedTall', 5, 7), P('plant_bushLarge', 4, 6), P('flower_redA', 4, 6), P('rock_largeA', 3, 5)],
  pines: [P('tree_pineTallA', 5, 8), P('tree_pineDefaultA', 5, 8), P('tree_cone', 5, 7), P('tree_default', 5, 7), P('rock_largeC', 3, 5), P('plant_bush', 4, 6)],
  jungle: [P('tree_detailed', 6, 9), P('tree_fat', 6, 9), P('tree_palmDetailedTall', 6, 8), P('plant_bushLarge', 5, 7), P('plant_bushDetailed', 5, 7), P('mushroom_redTall', 4, 6), P('flower_purpleA', 5, 7)],
  desert: [P('cactus_tall', 5, 7), P('cactus_short', 5, 7), P('rock_tallA', 4, 7), P('rock_largeA', 4, 7), P('tree_palmBend', 5, 7), P('stone_tallA', 4, 6)],
  steppe: [P('grass_large', 5, 8), P('rock_largeA', 3, 5), P('tree_default', 4, 6), P('plant_bush', 4, 6), P('flower_yellowA', 5, 7)],
  city: [P('tree_default', 4, 6), P('tree_cone', 4, 6), P('plant_bushLarge', 4, 6), P('lightPostLarge', 4, 5)],
  neon: [P('tree_cone', 4, 6), P('lightPostModern', 5, 6), P('plant_bush', 4, 5)],
  mediterranean: [P('tree_cone', 5, 7), P('tree_palmTall', 5, 7), P('tree_oak', 5, 7), P('plant_bushLarge', 4, 6), P('flower_redA', 5, 7), P('rock_largeC', 3, 5)],
  canyon: [P('rock_tallD', 6, 10), P('stone_tallD', 6, 10), P('rock_largeA', 5, 8), P('cactus_tall', 5, 7), P('cactus_short', 5, 7)],
  snowy: [P('tree_pineTallA', 6, 9), P('tree_pineDefaultA', 6, 9), P('tree_cone_dark', 5, 8), P('rock_largeC', 4, 6), P('stone_largeA', 4, 6)],
  savanna: [P('tree_fat', 5, 8), P('rock_largeA', 5, 8), P('rock_tallA', 5, 8), P('grass_large', 5, 7), P('plant_bush', 4, 6)],
  highland: [P('tree_cone', 5, 7), P('rock_tallA', 6, 10), P('stone_tallA', 6, 9), P('grass_large', 5, 7), P('tree_default_fall', 5, 7)],
};
