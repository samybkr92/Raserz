// Procedural surface textures (colour, normal, stripe & signage) generated on high-DPI canvas.
import * as THREE from 'three';
import type { Surface } from '../data/tracks';

const cache = new Map<string, { map: THREE.CanvasTexture; bump: THREE.CanvasTexture }>();

function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
  t.anisotropy = 16;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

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
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const off = (y % 2) * (S / cols / 2);
          const w = S / cols, h = S / rows;
          const shade = 0.8 + r() * 0.35;
          g.fillStyle = bump
            ? `rgb(${170 + r() * 40},${170 + r() * 40},${170 + r() * 40})`
            : `#${baseCol.clone().multiplyScalar(shade).getHexString()}`;
          roundRect(g, x * w + off + 3, y * h + 3, w - 6, h - 6, 8);
          g.fill();
        }
      }
    } else {
      const n = surface === 'asphalt' || surface === 'wet' ? 11000 : 6000;
      for (let i = 0; i < n; i++) {
        const v = r();
        g.fillStyle = bump
          ? `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.08 + r() * 0.12})`
          : `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${v > 0.5 ? 255 : 0},${0.03 + r() * 0.05})`;
        const s = 1 + r() * (surface === 'asphalt' ? 2 : 4);
        g.fillRect(r() * S, r() * S, s, s);
      }
      for (let i = 0; i < 28; i++) {
        g.fillStyle = bump ? 'rgba(0,0,0,0.05)' : `rgba(0,0,0,${0.03 + r() * 0.04})`;
        g.beginPath();
        g.ellipse(r() * S, r() * S, 20 + r() * 60, 10 + r() * 40, r() * 3, 0, Math.PI * 2);
        g.fill();
      }
      if (surface === 'dirt' || surface === 'sand' || surface === 'snow') {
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

export function groundDetail(kind: 'grass' | 'sand' | 'snow' | 'rock'): THREE.CanvasTexture {
  const key = 'ground:' + kind;
  const hit = cache.get(key);
  if (hit) return hit.map;
  const c = canvas(256, (g, r) => {
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      const v = 200 + r() * 55;
      g.fillStyle = `rgb(${v},${v},${v})`;
      if (kind === 'grass') g.fillRect(r() * 256, r() * 256, 1.5, 3 + r() * 4);
      else g.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2 + r() * 2);
    }
    if (kind === 'sand') {
      g.strokeStyle = 'rgba(0,0,0,0.08)';
      for (let y = 0; y < 256; y += 14) {
        g.beginPath();
        for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x * 0.05 + y) * 4);
        g.stroke();
      }
    }
  }, kind.length);
  const t = tex(c, true);
  cache.set(key, { map: t, bump: t });
  return t;
}

/** Motorsport TecPro / Armco barrier texture with panel seams, bolts, top rail, and subtle tire scuffs. */
export function stripeTexture(a: number, b: number): THREE.CanvasTexture {
  const c = canvas(256, (g, r) => {
    g.fillStyle = hex(a);
    g.fillRect(0, 0, 128, 256);
    g.fillStyle = hex(b);
    g.fillRect(128, 0, 128, 256);
    // Top metallic rail cap & bottom dark base plinth
    g.fillStyle = '#20242c';
    g.fillRect(0, 0, 256, 26);
    g.fillRect(0, 224, 256, 32);
    g.fillStyle = 'rgba(255,255,255,0.28)';
    g.fillRect(0, 26, 256, 6);
    // Horizontal Armco corrugation shading
    const rib = g.createLinearGradient(0, 60, 0, 190);
    rib.addColorStop(0, 'rgba(255,255,255,0.16)');
    rib.addColorStop(0.35, 'rgba(0,0,0,0.18)');
    rib.addColorStop(0.55, 'rgba(255,255,255,0.14)');
    rib.addColorStop(1, 'rgba(0,0,0,0.22)');
    g.fillStyle = rib;
    g.fillRect(0, 60, 256, 130);
    // Vertical panel seam & rivets
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(0, 0, 3, 256);
    g.fillRect(127, 0, 3, 256);
    // Subtle black rubber scuff marks along car impact height
    for (let i = 0; i < 18; i++) {
      g.fillStyle = `rgba(18,18,22,${0.08 + r() * 0.14})`;
      g.fillRect(r() * 220, 120 + r() * 68, 24 + r() * 50, 3 + r() * 5);
    }
  }, a ^ b);
  return tex(c, true);
}

export function waterNormal(): THREE.CanvasTexture {
  const hit = cache.get('water');
  if (hit) return hit.map;
  const S = 512;
  const c = canvas(S, (g) => {
    const img = g.createImageData(S, S);
    const tau = Math.PI * 2;
    const h = (u: number, v: number) => {
      const uu = (u / S) * tau, vv = (v / S) * tau;
      return (
        Math.sin(uu * 6 + Math.sin(vv * 3) * 1.4) * 0.9 +
        Math.sin(vv * 5 + uu * 2) * 0.65 +
        Math.sin((uu + vv) * 9) * 0.35 +
        Math.cos((uu * 13 - vv * 11)) * 0.2
      );
    };
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = h(x + 1, y) - h(x - 1, y);
        const dy = h(x, y + 1) - h(x, y - 1);
        const o = (y * S + x) * 4;
        img.data[o] = Math.max(0, Math.min(255, 128 + dx * 64));
        img.data[o + 1] = Math.max(0, Math.min(255, 128 + dy * 64));
        img.data[o + 2] = 255;
        img.data[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  });
  const t = tex(c, false);
  cache.set('water', { map: t, bump: t });
  return t;
}

export function textTexture(text: string, bg: string, fg: string, w = 1024, h = 160, subtext?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  // Subtle diagonal carbon-weave lines & racing accent bar
  g.strokeStyle = 'rgba(255,255,255,0.04)';
  g.lineWidth = 2;
  for (let x = -h; x < w + h; x += 18) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + h, h);
    g.stroke();
  }
  g.fillStyle = '#06b6d4';
  g.fillRect(0, 0, w, 6);
  g.fillStyle = '#f43f5e';
  g.fillRect(0, h - 6, w, 6);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (subtext) {
    g.font = `800 ${Math.round(h * 0.44)}px "Chakra Petch", "Barlow Semi Condensed", system-ui, sans-serif`;
    g.fillStyle = fg;
    g.fillText(text, w / 2, h * 0.40);
    g.font = `700 ${Math.round(h * 0.19)}px "Chakra Petch", system-ui, sans-serif`;
    g.fillStyle = '#38bdf8';
    g.fillText(subtext, w / 2, h * 0.76);
  } else {
    g.font = `800 ${Math.round(h * 0.52)}px "Chakra Petch", "Barlow Semi Condensed", system-ui, sans-serif`;
    g.fillStyle = fg;
    g.fillText(text, w / 2, h * 0.52);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
