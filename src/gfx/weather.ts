// Weather particles that travel with the camera: rain, snow, sand, dust, confetti, petals, mist, spray.
import * as THREE from 'three';
import type { Weather } from '../data/atmosphere';

interface Spec {
  count: number; size: number; opacity: number; color: number | 'accents';
  vel: [number, number, number]; sway: number; height: number; floor: number; additive?: boolean;
  sprite: 'streak' | 'dot' | 'flake' | 'petal' | 'puff';
}

const SPECS: Record<Weather, Spec> = {
  rain: { count: 2600, size: 0.55, opacity: 0.5, color: 0xcfe0ff, vel: [1.5, -40, 0.5], sway: 0, height: 60, floor: -20, sprite: 'streak' },
  snow: { count: 2200, size: 0.24, opacity: 0.9, color: 0xffffff, vel: [0.6, -4, 0.2], sway: 0.7, height: 60, floor: -20, sprite: 'dot' },
  sand: { count: 1600, size: 0.16, opacity: 0.55, color: 0xe8c890, vel: [16, -0.4, 5], sway: 0.4, height: 8, floor: -4, sprite: 'dot' },
  dust: { count: 220, size: 2.6, opacity: 0.08, color: 0xd8b888, vel: [3.5, 0.2, 1.2], sway: 0.6, height: 7, floor: -4, sprite: 'puff' },
  confetti: { count: 1400, size: 0.32, opacity: 0.95, color: 'accents', vel: [0.4, -2.6, 0.2], sway: 1.6, height: 40, floor: -12, sprite: 'flake' },
  petals: { count: 700, size: 0.3, opacity: 0.9, color: 0xffb6d8, vel: [1.6, -1.8, 0.6], sway: 1.2, height: 30, floor: -10, sprite: 'petal' },
  marigold: { count: 600, size: 0.3, opacity: 0.95, color: 0xff9a1f, vel: [0.8, -1.6, 0.4], sway: 1.2, height: 30, floor: -10, sprite: 'petal' },
  mist: { count: 140, size: 26, opacity: 0.1, color: 0xf2f4ff, vel: [1.2, 0, 0.4], sway: 0.2, height: 9, floor: -5, sprite: 'puff' },
  spray: { count: 120, size: 18, opacity: 0.08, color: 0xffffff, vel: [2.4, 0.3, 0.6], sway: 0.3, height: 8, floor: -5, sprite: 'puff' },
};

const CONFETTI = [0xff4f8b, 0xffd23f, 0x3ff2ff, 0x7dff6a, 0x9b5cff, 0xff8a1f, 0xffffff];
const SPAN = 120;

function sprite(kind: Spec['sprite']): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const radial = (stops: [number, string][]) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [o, col] of stops) gr.addColorStop(o, col);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  };
  if (kind === 'streak') {
    const gr = g.createLinearGradient(32, 0, 32, 64);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.95)');
    g.fillStyle = gr; g.fillRect(29, 0, 5, 64);
  } else if (kind === 'flake') {
    g.fillStyle = '#fff'; g.fillRect(16, 22, 32, 20);
  } else if (kind === 'petal') {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(32, 32, 26, 14, 0.6, 0, Math.PI * 2); g.fill();
  } else if (kind === 'puff') radial([[0, 'rgba(255,255,255,0.9)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
  else radial([[0, 'rgba(255,255,255,1)'], [0.6, 'rgba(255,255,255,0.6)'], [1, 'rgba(255,255,255,0)']]);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Layer {
  readonly points: THREE.Points;
  private readonly phase: Float32Array;
  constructor(readonly kind: Weather, readonly spec: Spec, scale: number, accents: number[], night: boolean) {
    const n = Math.max(20, Math.round(spec.count * scale));
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    this.phase = new Float32Array(n);
    const palette = spec.color === 'accents' ? [...CONFETTI, ...accents] : [spec.color];
    // Unlit sprites would glow at night: mist and spray become dark haze, rain only catches a little light.
    const dim = night ? (spec.sprite === 'puff' ? 0.22 : spec.sprite === 'streak' ? 0.6 : 0.8) : 1;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * SPAN;
      pos[i * 3 + 1] = spec.floor + Math.random() * spec.height;
      pos[i * 3 + 2] = (Math.random() - 0.5) * SPAN;
      c.setHex(palette[i % palette.length]).multiplyScalar(dim);
      col.set([c.r, c.g, c.b], i * 3);
      this.phase[i] = Math.random() * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.points = new THREE.Points(g, new THREE.PointsMaterial({
      map: sprite(spec.sprite), size: spec.size, transparent: true, opacity: spec.opacity, depthWrite: false, vertexColors: true,
      sizeAttenuation: true, blending: spec.additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: spec.sprite !== 'puff',
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    {
      // Particles fade out as they reach the lens instead of blotting out the screen (big puffs fade earlier).
      const [n0, n1] = spec.sprite === 'puff' ? [8, 22] : [1.2, 4];
      const mat = this.points.material as THREE.PointsMaterial;
      mat.customProgramCacheKey = () => `weather-near-${n0}`;
      mat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vNear;')
          .replace('#include <fog_vertex>', `#include <fog_vertex>\nvNear = smoothstep(${n0.toFixed(1)}, ${n1.toFixed(1)}, -mvPosition.z);`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vNear;')
          .replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.a *= vNear;\n#include <premultiplied_alpha_fragment>');
      };
    }
  }

  /** World-space particles wrapped into a box around the camera, so speed streams them past. */
  update(dt: number, time: number, cam: THREE.Vector3): void {
    const s = this.spec;
    const p = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const a = p.array as Float32Array;
    const half = SPAN / 2;
    const lo = cam.y + s.floor;
    for (let i = 0; i < p.count; i++) {
      const k = i * 3, ph = this.phase[i];
      let x = a[k] + (s.vel[0] + Math.sin(time * 1.3 + ph) * s.sway) * dt;
      let y = a[k + 1] + s.vel[1] * dt;
      let z = a[k + 2] + (s.vel[2] + Math.cos(time * 1.1 + ph) * s.sway) * dt;
      if (y < lo) y += s.height * Math.ceil((lo - y) / s.height); else if (y > lo + s.height) y -= s.height * Math.ceil((y - lo - s.height) / s.height);
      if (x - cam.x > half) x -= SPAN * Math.ceil((x - cam.x - half) / SPAN); else if (cam.x - x > half) x += SPAN * Math.ceil((cam.x - x - half) / SPAN);
      if (z - cam.z > half) z -= SPAN * Math.ceil((z - cam.z - half) / SPAN); else if (cam.z - z > half) z += SPAN * Math.ceil((cam.z - z - half) / SPAN);
      a[k] = x; a[k + 1] = y; a[k + 2] = z;
    }
    p.needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    const m = this.points.material as THREE.PointsMaterial;
    m.map?.dispose();
    m.dispose();
  }
}

export class WeatherFx {
  readonly group = new THREE.Group();
  private layers: Layer[] = [];
  private time = 0;

  get kinds(): Weather[] { return this.layers.map((l) => l.kind); }

  set(kinds: Weather[], scale: number, accents: number[] = [], night = false): void {
    for (const l of this.layers) { this.group.remove(l.points); l.dispose(); }
    this.layers = kinds.map((k) => new Layer(k, SPECS[k], scale, accents, night));
    for (const l of this.layers) this.group.add(l.points);
  }

  update(dt: number, cam: THREE.Vector3): void {
    this.time += dt;
    for (const l of this.layers) l.update(dt, this.time, cam);
  }
}
