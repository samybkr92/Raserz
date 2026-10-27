// Procedural surface textures (colour + bump) generated on canvas — no downloads needed.
import * as THREE from 'three';
import type { Surface } from '../data/tracks';

const cache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();

function rng(seed: number): () => number {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function canvas(size: number, draw: (g: CanvasRenderingContext2D, r: () => number) => void, seed = 1): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, rng(seed));
  return c;
}

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

function tex(c: HTMLCanvasElement, srgb: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Road surface with painted edge lines (u across 0..1, v along the lap). */
export function roadTexture(surface: Surface, base: number, line: number): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const key = `${surface}:${base}:${line}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const S = 512;
  const baseCol = new THREE.Color(base);
  const draw = (g: CanvasRenderingContext2D, r: () => number, bump: boolean) => {
    g.fillStyle = bump ? '#808080' : hex(base);
    g.fillRect(0, 0, S, S);
    if (surface === 'cobble') {
      const rows = 16, cols = 12;
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        const off = (y % 2) * (S / cols / 2);
        const w = S / cols, h = S / rows;
        const shade = 0.8 + r() * 0.35;
        g.fillStyle = bump ? `rgb(${170 + r() * 40},${170 + r() * 40},${170 + r() * 40})` : `#${baseCol.clone().multiplyScalar(shade).getHexString()}`;
        roundRect(g, x * w + off + 3, y * h + 3, w - 6, h - 6, 8);
        g.fill();
      }
    } else {
      // Grain: speckles + soft blotches.
      const n = surface === 'asphalt' || surface === 'wet' ? 9000 : 5000;
      for (let i = 0; i < n; i++) {
        const v = r();
        g.fillStyle = bump ? `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.08 + r() * 0.12})`
          : `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.03 + r() * 0.05})`;
        const s = 1 + r() * (surface === 'asphalt' ? 2 : 4);
        g.fillRect(r() * S, r() * S, s, s);
      }
      for (let i = 0; i < 26; i++) {
        const gr = g.createRadialGradient(r() * S, r() * S, 0, 0, 0, 0);
        void gr;
        g.fillStyle = bump ? 'rgba(0,0,0,0.05)' : `rgba(0,0,0,${0.03 + r() * 0.04})`;
        g.beginPath();
        g.ellipse(r() * S, r() * S, 20 + r() * 60, 10 + r() * 40, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      if (surface === 'dirt' || surface === 'sand' || surface === 'snow') {
        // Tyre ruts.
        g.fillStyle = bump ? 'rgba(0,0,0,0.25)' : 'rgba(0,0,0,0.07)';
        for (const x of [0.3, 0.38, 0.62, 0.7]) g.fillRect(x * S, 0, S * 0.04, S);
      }
    }
    if (!bump && surface !== 'dirt' && surface !== 'sand' && surface !== 'snow') {
      g.fillStyle = hex(line);
      g.fillRect(S * 0.03, 0, S * 0.018, S);
      g.fillRect(S * 0.952, 0, S * 0.018, S);
      g.fillRect(S * 0.494, 0, S * 0.012, S * 0.45);
    }
  };
  const out = { map: tex(canvas(S, (g, r) => draw(g, r, false), 7), true), bump: tex(canvas(S, (g, r) => draw(g, r, true), 7), false) };
  cache.set(key, out);
  return out;
}

/** Tileable ground detail (grass blades / sand ripples / snow sparkle) multiplied with vertex colours. */
export function groundDetail(kind: 'grass' | 'sand' | 'snow' | 'rock'): THREE.CanvasTexture {
  const key = 'ground:' + kind;
  const hit = cache.get(key);
  if (hit) return hit.map;
  const c = canvas(256, (g, r) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4000; i++) {
      const v = 200 + r() * 55;
      g.fillStyle = `rgb(${v},${v},${v})`;
      if (kind === 'grass') g.fillRect(r() * 256, r() * 256, 1.5, 3 + r() * 4);
      else g.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2 + r() * 2);
    }
    if (kind === 'sand') {
      g.strokeStyle = 'rgba(0,0,0,0.08)';
      for (let y = 0; y < 256; y += 14) { g.beginPath(); for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 4); g.stroke(); }
    }
  }, kind.length);
  const t = tex(c, true);
  cache.set(key, { map: t, bump: t });
  return t;
}

export function stripeTexture(a: number, b: number): THREE.CanvasTexture {
  const c = canvas(128, (g) => {
    g.fillStyle = hex(a); g.fillRect(0, 0, 128, 128);
    g.fillStyle = hex(b); g.fillRect(64, 0, 64, 128);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 118, 128, 10);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, 0, 128, 8);
  });
  return tex(c, true);
}

export function waterNormal(): THREE.CanvasTexture {
  const hit = cache.get('water');
  if (hit) return hit.map;
  const S = 256;
  const c = canvas(S, (g) => {
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const h = (u: number, v: number) => Math.sin(u * 0.15 + Math.sin(v * 0.07) * 2) + Math.sin(v * 0.11 + u * 0.03) * 0.7 + Math.sin((u + v) * 0.21) * 0.4;
      const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1);
      const o = (y * S + x) * 4;
      img.data[o] = 128 + dx * 60; img.data[o + 1] = 128 + dy * 60; img.data[o + 2] = 255; img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
  const t = tex(c, false);
  cache.set('water', { map: t, bump: t });
  return t;
}

export function textTexture(text: string, bg: string, fg: string, w = 1024, h = 160): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.font = `800 ${Math.round(h * 0.5)}px "Barlow Semi Condensed", system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = h * 0.08; g.strokeStyle = '#1a1426'; g.strokeText(text, w / 2, h * 0.54);
  g.fillStyle = fg; g.fillText(text, w / 2, h * 0.54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
