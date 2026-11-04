// Atmosphere dressing for a circuit: lamps, lanterns, neon, diner signs, tunnel gantries, torches,
// papel-picado garlands, searchlights, glow pools and wet-road light streaks, god rays — plus a few
// real point lights that follow the camera so cars and road pick up the colours.
import * as THREE from 'three';
import type { Track } from '../game/track';
import type { Atmosphere } from '../data/atmosphere';

export interface TrackLights { group: THREE.Group; update(dt: number, time: number, cam: THREE.Vector3): void }

interface Source { pos: THREE.Vector3; color: THREE.Color; power: number; flicker?: boolean }

const UP = new THREE.Vector3(0, 1, 0);

/** Additive glows must fade to black in fog — the stock fog would add the fog colour instead. */
function additiveFog<T extends THREE.Material>(mat: T): T {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `#ifdef USE_FOG
      float glowFog = smoothstep(fogNear, fogFar, vFogDepth);
      gl_FragColor.rgb *= 1.0 - glowFog;
    #endif`);
  };
  mat.customProgramCacheKey = () => 'additive-fog';
  return mat;
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const poolTex = () => canvasTex(64, 64, (g) => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
});

/** Wet-road reflection: bright under the light, fading towards the approaching driver, soft at the sides. */
const streakTex = () => canvasTex(32, 128, (g) => {
  for (let y = 0; y < 128; y++) {
    const along = Math.pow(1 - y / 128, 1.6);
    const gr = g.createLinearGradient(0, 0, 32, 0);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, `rgba(255,255,255,${along})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, y, 32, 1);
  }
});

/** Neon-tube sign: glowing strokes on black (rendered additively). */
function neonSign(lines: string[], color: string, shape: 'text' | 'kana' | 'holo' | 'arrow', seed: number): THREE.CanvasTexture {
  return canvasTex(256, 128, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 128);
    g.strokeStyle = color; g.fillStyle = color; g.lineWidth = 5; g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = color; g.shadowBlur = 18;
    g.strokeRect(10, 10, 236, 108);
    if (shape === 'text' || shape === 'kana') {
      g.font = `900 ${lines.length > 1 ? 42 : 58}px "Arial Black", system-ui, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i) => { g.lineWidth = 3; g.strokeText(l, 128, 64 + (i - (lines.length - 1) / 2) * 44); g.globalAlpha = 0.35; g.fillText(l, 128, 64 + (i - (lines.length - 1) / 2) * 44); g.globalAlpha = 1; });
    } else if (shape === 'holo') {
      for (let i = 0; i < 6; i++) { const y = 24 + i * 16; g.beginPath(); g.moveTo(24 + ((seed * 37 + i * 53) % 60), y); g.lineTo(232 - ((seed * 17 + i * 29) % 80), y); g.stroke(); }
      g.beginPath(); g.arc(200, 64, 28, 0, Math.PI * 2); g.stroke();
    } else {
      g.beginPath(); g.moveTo(40, 64); g.lineTo(200, 64); g.moveTo(160, 30); g.lineTo(206, 64); g.lineTo(160, 98); g.stroke();
    }
  });
}

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Quads lying on the road, merged into one additive mesh. */
class Decals {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  add(center: THREE.Vector3, along: THREE.Vector3, halfW: number, back: number, fwd: number, color: THREE.Color): void {
    const side = new THREE.Vector3().crossVectors(UP, along).normalize();
    const p = (a: number, b: number) => center.clone().addScaledVector(along, a).addScaledVector(side, b);
    const q = [p(fwd, -halfW), p(fwd, halfW), p(-back, halfW), p(-back, -halfW)];
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const k of [0, 1, 2, 0, 2, 3]) { this.pos.push(q[k].x, q[k].y, q[k].z); this.uv.push(uvs[k][0], uvs[k][1]); this.col.push(color.r, color.g, color.b); }
  }
  mesh(map: THREE.Texture): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.Mesh(g, additiveFog(new THREE.MeshBasicMaterial({
      map, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4,
    })));
    m.renderOrder = 2;
    return m;
  }
}

/** Instanced helper: one geometry/material, many transforms. */
function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], colors?: THREE.Color[]): THREE.InstancedMesh | null {
  if (!mats.length) return null;
  const m = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((x, i) => m.setMatrixAt(i, x));
  if (colors) colors.forEach((c, i) => m.setColorAt(i, c));
  m.instanceMatrix.needsUpdate = true;
  return m;
}

const glowMat = () => new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });

export function buildTrackLights(track: Track, a: Atmosphere, quality: 'low' | 'medium' | 'high' | 'ultra', lampPosts = true): TrackLights {
  const group = new THREE.Group();
  group.name = 'atmo-lights';
  const sources: Source[] = [];
  const pools = new Decals();
  const streaks = new Decals();
  const wet = a.wet;
  const night = a.time === 'night' || a.time === 'dusk';
  const neon = a.neon.map((n) => new THREE.Color(n));
  const L = track.length;
  const frame = (s: number) => {
    const i = track.indexAt(s);
    return { i, t: track.tangents[i].clone().setY(0).normalize(), r: track.rights[i].clone().setY(0).normalize(), w: track.width[i], wall: track.wallAt(i) };
  };
  const yawQ = (t: THREE.Vector3, extra = 0) => new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(t.x, t.z) + extra);
  const M = (p: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3) => new THREE.Matrix4().compose(p, q, s);
  const floorAt = (s: number, lat: number) => track.sample(s, lat).add(new THREE.Vector3(0, 0.06, 0));

  /** A light hanging over/next to the road: pool on the road, streak if wet, maybe a real light. */
  const shine = (s: number, lat: number, height: number, color: THREE.Color, strength: number, radius: number) => {
    const { t } = frame(s);
    const base = floorAt(s, lat);
    pools.add(base, t, radius, radius, radius, color.clone().multiplyScalar(0.2 * strength * (night ? 1 : 0.4)));
    if (wet > 0.15) streaks.add(base, t, 0.9 + radius * 0.12, 6 + 22 * wet, 1.5, color.clone().multiplyScalar(0.38 * wet * strength));
    sources.push({ pos: base.clone().add(new THREE.Vector3(0, height, 0)), color, power: strength });
  };

  const dense = quality === 'low' ? 1.6 : 1;

  // ---------- street lamps ----------
  if (a.lights.includes('lamps')) {
    const posts: THREE.Matrix4[] = [], heads: THREE.Matrix4[] = [], headCol: THREE.Color[] = [];
    const color = neon[0];
    const step = 46 * dense;
    // A storm knocks the street lighting about: one lamp in three is dead, one in four stutters.
    const storm = !!a.storm;
    for (let s = 0, k = 0; s < L; s += step, k++) {
      const { t, r, wall } = frame(s);
      const sideSign = k % 2 ? 1 : -1;
      const base = track.sample(s, sideSign * (wall + 1.4));
      const dead = storm && k % 3 === 2;
      posts.push(M(base.clone().add(new THREE.Vector3(0, 4, 0)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
      const arm = base.clone().addScaledVector(r, -sideSign * 2.2).add(new THREE.Vector3(0, 8, 0));
      heads.push(M(arm, yawQ(t), new THREE.Vector3(1, 1, 1)));
      headCol.push(color.clone().multiplyScalar(dead ? 0.04 : 2.2));
      if (dead) continue;
      shine(s, sideSign * (wall - 1.5), 7.6, color, storm ? 0.75 : 1, 6.5);
      if (storm && k % 4 === 1) sources[sources.length - 1].flicker = true;
    }
    // Real cities place their own (ornate) lamp models; the glow pools and reflections stay.
    if (lampPosts) {
      const postMesh = instanced(new THREE.CylinderGeometry(0.16, 0.22, 8, 8), new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.7, roughness: 0.35 }), posts);
      const headMesh = instanced(new THREE.BoxGeometry(0.6, 0.25, 2.6), glowMat(), heads, headCol);
      for (const m of [postMesh, headMesh]) if (m) group.add(m);
    }
  }

  // ---------- overhead tunnel gantries (Autobahn) ----------
  if (a.lights.includes('tunnel')) {
    const legs: THREE.Matrix4[] = [], beams: THREE.Matrix4[] = [], strips: THREE.Matrix4[] = [];
    for (let s = 20; s < L; s += 52 * dense) {
      const { t, wall } = frame(s);
      const mid = track.sample(s, 0);
      for (const side of [-1, 1]) legs.push(M(track.sample(s, side * (wall + 0.6)).add(new THREE.Vector3(0, 4.5, 0)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
      beams.push(M(mid.clone().add(new THREE.Vector3(0, 9, 0)), yawQ(t, Math.PI / 2), new THREE.Vector3(wall * 2 + 1.2, 1, 1)));
      strips.push(M(mid.clone().add(new THREE.Vector3(0, 8.45, 0)), yawQ(t, Math.PI / 2), new THREE.Vector3(wall * 1.6, 1, 1)));
      shine(s, -2.5, 8.4, neon[0], 1.1, 7);
      shine(s, 2.5, 8.4, neon[0], 1.1, 7);
    }
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a4250, metalness: 0.6, roughness: 0.4 });
    const parts = [
      instanced(new THREE.BoxGeometry(0.5, 9, 0.5), steel, legs),
      instanced(new THREE.BoxGeometry(1, 0.8, 1.2), steel, beams),
      instanced(new THREE.BoxGeometry(1, 0.12, 0.6), new THREE.MeshBasicMaterial({ color: neon[0].clone().multiplyScalar(2.5), toneMapped: false }), strips),
    ];
    for (const m of parts) if (m) group.add(m);
  }

  // ---------- lantern strings across the road (Algiers port, Marrakech, Fiesta) ----------
  if (a.lights.includes('lanterns')) {
    const poles: THREE.Matrix4[] = [], bulbs: THREE.Matrix4[] = [], bulbCol: THREE.Color[] = [];
    let k = 0;
    for (let s = 35; s < L; s += 64 * dense) {
      const { wall } = frame(s);
      const A = track.sample(s, -(wall + 0.8)), B = track.sample(s, wall + 0.8);
      for (const p of [A, B]) poles.push(M(p.clone().add(new THREE.Vector3(0, 4.5, 0)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
      const n = 9;
      for (let j = 0; j <= n; j++) {
        const f = j / n;
        const p = A.clone().lerp(B, f).add(new THREE.Vector3(0, 8.6 - Math.sin(f * Math.PI) * 1.8, 0));
        bulbs.push(M(p, new THREE.Quaternion(), new THREE.Vector3(1, 1.25, 1)));
        bulbCol.push(neon[(j + k) % neon.length].clone().multiplyScalar(2));
      }
      shine(s, 0, 7, neon[k % neon.length], 0.9, 7.5);
      k++;
    }
    for (const m of [
      instanced(new THREE.CylinderGeometry(0.14, 0.18, 9, 6), new THREE.MeshStandardMaterial({ color: 0x5a3a24, roughness: 0.8 }), poles),
      instanced(new THREE.SphereGeometry(0.38, 10, 8), glowMat(), bulbs, bulbCol),
    ]) if (m) group.add(m);
  }

  // ---------- papel picado garlands (Fiesta) ----------
  if (a.lights.includes('garlands')) {
    const flags: THREE.Matrix4[] = [], flagCol: THREE.Color[] = [];
    const tri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.45, 0, 0), new THREE.Vector3(0.45, 0, 0), new THREE.Vector3(0, -0.9, 0)]);
    tri.computeVertexNormals();
    const fiesta = [0xff3ad8, 0x38bdf8, 0x06b6d4, 0x3ff2ff, 0x7dff6a, 0x9b5cff].map((c) => new THREE.Color(c));
    for (let s = 12; s < L; s += 30 * dense) {
      const { t, wall } = frame(s);
      const A = track.sample(s, -(wall + 0.5)), B = track.sample(s, wall + 0.5);
      const n = 16;
      for (let j = 1; j < n; j++) {
        const f = j / n;
        const p = A.clone().lerp(B, f).add(new THREE.Vector3(0, 7.8 - Math.sin(f * Math.PI) * 1.4, 0));
        flags.push(M(p, yawQ(t), new THREE.Vector3(1.4, 1.4, 1.4)));
        flagCol.push(fiesta[j % fiesta.length].clone().multiplyScalar(1.4));
      }
    }
    const m = instanced(tri, new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, toneMapped: false }), flags, flagCol);
    if (m) group.add(m);
  }

  // ---------- torches (Pharaohs temple paths) ----------
  const flames: THREE.InstancedMesh[] = [];
  if (a.lights.includes('torches')) {
    const posts: THREE.Matrix4[] = [], fire: THREE.Matrix4[] = [];
    for (let s = 0; s < L; s += 34 * dense) {
      const { wall } = frame(s);
      for (const side of [-1, 1]) {
        const p = track.sample(s + (side > 0 ? 17 : 0), side * (wall + 0.9));
        posts.push(M(p.clone().add(new THREE.Vector3(0, 1.4, 0)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
        fire.push(M(p.clone().add(new THREE.Vector3(0, 3.3, 0)), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
      }
      shine(s, -(wall - 1), 3.5, neon[0], 0.8, 5);
    }
    for (const m of [
      instanced(new THREE.CylinderGeometry(0.12, 0.2, 2.8, 6), new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.9 }), posts),
      instanced(new THREE.ConeGeometry(0.42, 1.3, 8), additiveFog(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff9a2a).multiplyScalar(2.2), toneMapped: false, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })), fire),
    ]) if (m) { group.add(m); if (m.geometry instanceof THREE.ConeGeometry) flames.push(m); }
  }

  // ---------- neon billboards (Tokyo, Riyadh) and roadside diner signs (Grand Canyon) ----------
  const signs: { mesh: THREE.Mesh; base: number; phase: number }[] = [];
  const signStyle = a.lights.includes('neon') ? 'neon' : a.lights.includes('diner') ? 'diner' : null;
  if (signStyle) {
    const words = signStyle === 'diner'
      ? [['DINER'], ['MOTEL'], ['EAT'], ['OPEN', '24H'], ['GAS'], ['BURGERS'], ['COFFEE']]
      : track.def.id === 'tokyo' ? [['ラーメン'], ['ドリフト'], ['夜'], ['カラオケ'], ['NITRO'], ['寿司']] : [['FUTURE'], ['2030'], ['SKY'], ['NOVA']];
    const shapes: ('text' | 'kana' | 'holo' | 'arrow')[] = signStyle === 'diner' ? ['text', 'arrow'] : track.def.id === 'tokyo' ? ['kana', 'text'] : ['holo', 'text'];
    const texes: THREE.Texture[] = [];
    for (let i = 0; i < 6; i++) {
      const shape = shapes[i % shapes.length];
      texes.push(neonSign(words[i % words.length], hex(a.neon[i % a.neon.length]), shape, i));
    }
    const step = (signStyle === 'diner' ? 110 : 58) * dense;
    for (let s = 25, k = 0; s < L; s += step, k++) {
      const { t, wall } = frame(s);
      const side = k % 2 ? 1 : -1;
      const off = wall + 5 + (k % 3) * 3;
      const base = track.sample(s, side * off);
      const tall = signStyle === 'neon' && k % 2 === 0;
      const w = tall ? 5 : 11, h = tall ? 10 : 5;
      const mat = additiveFog(new THREE.MeshBasicMaterial({ map: texes[k % texes.length], color: new THREE.Color(1.8, 1.8, 1.8), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      mesh.position.copy(base).add(new THREE.Vector3(0, (signStyle === 'diner' ? 6 : 8) + h / 2 + (k % 2) * 3, 0));
      mesh.quaternion.copy(yawQ(t, side > 0 ? -Math.PI / 2 + 0.5 : Math.PI / 2 - 0.5));
      if (tall) mesh.rotateZ(Math.PI / 2);
      group.add(mesh);
      signs.push({ mesh, base: 1.8, phase: k * 1.7 });
      // Sign colour reflected on the road edge nearest to it.
      const col = new THREE.Color(a.neon[k % a.neon.length]);
      const edge = floorAt(s, side * (track.width[track.indexAt(s)] - 2));
      pools.add(edge, t, 4, 6, 6, col.clone().multiplyScalar(0.25));
      if (wet > 0.15) streaks.add(edge, t, 1.6, 8 + 20 * wet, 2, col.clone().multiplyScalar(0.6 * wet));
      sources.push({ pos: mesh.position.clone(), color: col, power: 1.3 });
    }
    if (signStyle === 'diner') {
      // Diner buildings under the signs: simple glowing-window boxes.
      const boxes: THREE.Matrix4[] = [], wins: THREE.Matrix4[] = [];
      for (const sg of signs) {
        const p = sg.mesh.position.clone(); p.y -= 6;
        boxes.push(M(p.clone().add(new THREE.Vector3(0, 0.5, 0)), sg.mesh.quaternion.clone(), new THREE.Vector3(12, 5, 7)));
        wins.push(M(p.clone().add(new THREE.Vector3(0, 0.4, 0)), sg.mesh.quaternion.clone(), new THREE.Vector3(12.1, 1.4, 7.1)));
      }
      for (const m of [
        instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xe8e0d0, roughness: 0.6 }), boxes),
        instanced(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x38bdf8).multiplyScalar(1.6), toneMapped: false }), wins),
      ]) if (m) group.add(m);
    }
  }

  // ---------- searchlights (Riviera: Eiffel Tower beam) ----------
  const beams: { mesh: THREE.Mesh; phase: number }[] = [];
  if (a.lights.includes('searchlight')) {
    const beamMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xe0f2fe).multiplyScalar(0.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
    const geo = new THREE.ConeGeometry(14, 420, 24, 1, true);
    geo.translate(0, -210, 0);
    geo.rotateX(Math.PI);
    for (let k = 0; k < 2; k++) {
      const s = L * (0.3 + k * 0.4);
      const { wall } = frame(s);
      const p = track.sample(s, (k ? 1 : -1) * (wall + 90));
      const mesh = new THREE.Mesh(geo, beamMat);
      mesh.position.copy(p).add(new THREE.Vector3(0, 30, 0));
      group.add(mesh);
      beams.push({ mesh, phase: k * 2.1 });
    }
  }

  // ---------- god rays (Simien sunrise, Jungle canopy) ----------
  if (a.godRays) {
    const rayTex = canvasTex(32, 128, (g) => {
      const gr = g.createLinearGradient(0, 0, 0, 128);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 128);
      const sx = g.createLinearGradient(0, 0, 32, 0);
      sx.addColorStop(0, 'rgba(0,0,0,1)'); sx.addColorStop(0.5, 'rgba(0,0,0,0)'); sx.addColorStop(1, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'destination-out'; g.fillStyle = sx; g.fillRect(0, 0, 32, 128);
    });
    const mat = new THREE.MeshBasicMaterial({ map: rayTex, color: new THREE.Color(a.neon[0]).multiplyScalar(0.55), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const pos: number[] = [], uv: number[] = [];
    const tilt = new THREE.Vector3(0.45, 1, 0.25).normalize();
    for (let s = 10; s < L; s += 48 * dense) {
      const { wall } = frame(s);
      for (const side of [-1, 1]) {
        const base = track.sample(s + side * 12, side * (wall * (0.2 + Math.random() * 1.4)));
        const width = 3 + Math.random() * 5;
        for (const ang of [0, Math.PI / 2]) {
          const across = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)).multiplyScalar(width / 2);
          const top = base.clone().addScaledVector(tilt, 46);
          const q = [base.clone().sub(across), base.clone().add(across), top.clone().add(across), top.clone().sub(across)];
          const uvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
          for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(q[k].x, q[k].y, q[k].z); uv.push(uvs[k][0], uvs[k][1]); }
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const rays = new THREE.Mesh(g, mat);
    rays.renderOrder = 3;
    group.add(rays);
  }

  // ---------- merged road decals ----------
  const poolMesh = pools.mesh(poolTex());
  const streakMesh = streaks.mesh(streakTex());
  if (poolMesh) group.add(poolMesh);
  if (streakMesh) group.add(streakMesh);

  // ---------- real point lights that follow the camera (capped at 2 for zero shader lag) ----------
  const nLights = !night || !sources.length ? 0 : quality === 'ultra' || quality === 'high' ? 2 : quality === 'medium' ? 1 : 0;
  const lights: THREE.PointLight[] = [];
  for (let i = 0; i < nLights; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 34, 2);
    lights.push(l);
    group.add(l);
  }

  return {
    group,
    update(_dt, time, cam) {
      if (lights.length && sources.length) {
        let best0 = 0, bestD0 = Infinity, best1 = 0, bestD1 = Infinity;
        for (let i = 0; i < sources.length; i++) {
          const d = sources[i].pos.distanceToSquared(cam);
          if (d < bestD0) {
            bestD1 = bestD0; best1 = best0;
            bestD0 = d; best0 = i;
          } else if (d < bestD1) {
            bestD1 = d; best1 = i;
          }
        }
        // A failing lamp: mostly on, with stutters and short black-outs.
        const flick = (src: Source, i: number) => {
          if (!src.flicker) return 1;
          const n = Math.sin(time * 13.7 + i * 7.1) + Math.sin(time * 29.3 + i * 3.3) + Math.sin(time * 3.1 + i);
          return n > 1.9 ? 0.03 : n > 1.2 ? 0.4 : 1;
        };
        const s0 = sources[best0];
        lights[0].position.copy(s0.pos);
        lights[0].color.copy(s0.color);
        const lp = a.storm ? 0.55 : 1;
        lights[0].intensity = 22 * lp * s0.power * flick(s0, best0);
        if (lights.length > 1) {
          const s1 = sources[best1];
          lights[1].position.copy(s1.pos);
          lights[1].color.copy(s1.color);
          lights[1].intensity = 18 * lp * s1.power * flick(s1, best1);
        }
      }
      if (flames.length) (flames[0].material as THREE.MeshBasicMaterial).opacity = 0.75 + Math.sin(time * 23) * 0.08 + Math.sin(time * 37) * 0.07;
      for (const sg of signs) {
        const flick = Math.sin(time * 2.3 + sg.phase) > 0.97 ? 0.35 : 1;
        (sg.mesh.material as THREE.MeshBasicMaterial).color.setScalar(sg.base * flick);
      }
      for (const b of beams) {
        b.mesh.rotation.set(Math.sin(time * 0.35 + b.phase) * 0.55, 0, Math.cos(time * 0.27 + b.phase) * 0.45 - 0.25);
      }
    },
  };
}
