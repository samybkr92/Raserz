// Standing water on wet tracks: dark mirror pools with soft ragged edges, rain rings when it pours.
// The same puddles slow and unsettle the karts (Track.puddleAt, Kart aquaplaning).
import * as THREE from 'three';
import type { Track } from '../game/track';

export interface PuddleView {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  update(time: number): void;
}

const ALONG = 12, ACROSS = 7;

export function buildPuddles(track: Track, rain: boolean): PuddleView | null {
  if (!track.puddles.length) return null;
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const v = new THREE.Vector3();
  track.puddles.forEach((p, n) => {
    const base = pos.length / 3;
    const ph = n * 2.399;
    for (let a = 0; a < ALONG; a++) {
      for (let b = 0; b < ACROSS; b++) {
        const u = (a / (ALONG - 1)) * 2 - 1, w = (b / (ACROSS - 1)) * 2 - 1;
        track.sample(p.s + (u * p.len) / 2, p.lat + (w * p.w) / 2, v);
        pos.push(v.x, v.y + 0.035, v.z);
        // Ragged outline: the edge wobbles so no two pools are clean ellipses.
        const edge = 1 + 0.2 * Math.sin(u * 4.1 + ph) * Math.cos(w * 3.3 + ph * 1.7);
        const q = (u * u + w * w) / edge;
        const alpha = THREE.MathUtils.smoothstep(1, 0.45, q) * (0.55 + 0.45 * p.deep);
        col.push(1, 1, 1, alpha);
      }
    }
    for (let a = 0; a < ALONG - 1; a++) {
      for (let b = 0; b < ACROSS - 1; b++) {
        const i = base + a * ACROSS + b;
        idx.push(i, i + 1, i + ACROSS, i + 1, i + ACROSS + 1, i + ACROSS);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Normals straight up: the sample grid may wind either way along the track.
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);

  const uTime = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({
    color: 0x101317,
    roughness: 0.04,
    metalness: 0,
    envMapIntensity: 1.7,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
    side: THREE.DoubleSide,
  });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uRain = { value: rain ? 1 : 0.15 };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPudW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPudW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPudW;
        uniform float uTime, uRain;
        // Rain rings: one drop per 40 cm cell, each ring spreading and fading on its own clock.
        vec2 pudRipples(vec2 p, float t) {
          vec2 g = vec2(0.0);
          vec2 cell = floor(p);
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 c = cell + vec2(float(x), float(y));
            float h = fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453);
            vec2 o = vec2(h, fract(h * 17.31));
            float ph = fract(t * 0.85 + h * 7.0);
            vec2 d = p - (c + o);
            float r = length(d);
            float ring = exp(-pow((r - ph * 0.9) * 14.0, 2.0)) * (1.0 - ph);
            g += d / max(r, 1e-3) * ring;
          }
          return g;
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          vec2 rg = pudRipples(vPudW.xz * 2.5, uTime) * uRain;
          normal = normalize(normal + (viewMatrix * vec4(rg.x, 0.0, rg.y, 0.0)).xyz * 0.55);
        }`);
  };
  mat.customProgramCacheKey = () => 'raserz-puddle';
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return { mesh, mat, update: (time) => { uTime.value = time; } };
}
