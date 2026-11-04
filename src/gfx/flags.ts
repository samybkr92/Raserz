// Country flags along the route: waving cloth flags on poles, every few hundred metres, alternating sides.
// Flag artwork: flag-icons (MIT, github.com/lipis/flag-icons); the flag designs themselves are public domain.
// One instanced mesh for all the poles and one for all the flags, so a whole route costs two draw calls.
import * as THREE from 'three';
import type { Track } from '../game/track';

const SVGS = import.meta.glob('/node_modules/flag-icons/flags/4x3/*.svg', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>;

/** The flag of country `cc` (ISO 3166 alpha-2) as a texture, rasterised from its SVG (blank until it loads). */
export function flagTexture(cc: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 384;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const load = SVGS[`/node_modules/flag-icons/flags/4x3/${cc.toLowerCase()}.svg`];
  if (load) {
    void load().then((url) => {
      const img = new Image();
      img.onload = () => { c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height); tex.needsUpdate = true; };
      img.src = url;
    });
  }
  return tex;
}

export interface FlagsView { group: THREE.Group; update(time: number): void }

const W = 3.6, H = 2.7, POLE = 9;

export function buildFlags(track: Track, cc: string, every = 240): FlagsView | null {
  const from = track.closed ? 60 : track.startS + 40, to = track.closed ? track.length - 60 : track.finishS + 60;
  const spots: { p: THREE.Vector3; yaw: number }[] = [];
  let side = 1;
  for (let s = from; s < to; s += every) {
    const i = track.indexAt(s);
    const t = track.tangents[i];
    const p = track.sample(s, side * (track.wallAt(i) + 2.2));
    spots.push({ p, yaw: Math.atan2(t.x, t.z) + (side > 0 ? Math.PI : 0) });
    side = -side;
  }
  // The start and finish get a pair each side.
  for (const at of track.closed ? [track.startS] : [track.startS, track.finishS]) {
    const i = track.indexAt(at + 12);
    for (const sd of [-1, 1]) spots.push({ p: track.sample(at + 12, sd * (track.wallAt(i) + 2.2)), yaw: Math.atan2(track.tangents[i].x, track.tangents[i].z) + (sd > 0 ? Math.PI : 0) });
  }
  if (!spots.length) return null;

  const group = new THREE.Group();
  group.name = 'flags';
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.1, POLE, 6);
  poleGeo.translate(0, POLE / 2, 0);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.8, roughness: 0.35 }), spots.length);
  // The cloth hangs from the pole at x = 0 and flies out to x = W.
  const clothGeo = new THREE.PlaneGeometry(W, H, 18, 8);
  clothGeo.translate(W / 2, POLE - H / 2 - 0.2, 0);
  const phase = new Float32Array(spots.length);
  const uTime = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ map: flagTexture(cc), side: THREE.DoubleSide, roughness: 0.8, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aPhase;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          // Wind ripples run from the pole to the free edge, growing as the cloth gets further from the pole.
          float k = transformed.x / ${W.toFixed(1)};
          float w = sin(transformed.x * 2.1 - uTime * 6.0 + aPhase) * 0.32 + sin(transformed.x * 3.7 - uTime * 9.0 + aPhase * 1.7) * 0.12;
          transformed.z += w * k;
          transformed.y -= k * k * 0.25;
        }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        {
          float k = position.x / ${W.toFixed(1)};
          float d = cos(position.x * 2.1 - uTime * 6.0 + aPhase) * 0.32 * 2.1 + cos(position.x * 3.7 - uTime * 9.0 + aPhase * 1.7) * 0.12 * 3.7;
          objectNormal = normalize(vec3(-d * k, 0.0, 1.0));
        }`);
  };
  mat.customProgramCacheKey = () => 'raserz-flag';
  const cloth = new THREE.InstancedMesh(clothGeo, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  spots.forEach((sp, i) => {
    q.setFromAxisAngle(up, sp.yaw);
    m.compose(sp.p, q, one);
    poles.setMatrixAt(i, m);
    cloth.setMatrixAt(i, m);
    phase[i] = i * 1.37;
  });
  clothGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phase, 1));
  for (const o of [poles, cloth]) { o.frustumCulled = false; o.castShadow = false; o.receiveShadow = true; group.add(o); }
  return { group, update: (time) => { uTime.value = time; } };
}
