// Real-world city around a real-map circuit (public/maps/<id>.json, baked from OpenStreetMap/Overture
// and AWS Terrain Tiles by tools/maps/bake.py): real terrain and sea, real buildings at real heights,
// real streets, parks, trees and landmarks — plus Grand Prix dressing along the barriers.
import * as THREE from 'three';
import type { Track } from '../game/track';
import { chunkByCell, instanceProp, loadGLB } from './assets';
import { waterNormal } from './textures';
import { makeFacadeMaterial, pickFacadeStyle, facadeStoreys } from './facade';
import { impostorTrees, type TreeSpot } from './impostor';
import { cityLandmark, portCranes } from './landmarks';
import { FILL, fillRoadside } from './roadside';
import type { Atmosphere } from '../data/atmosphere';

type XZ = [number, number];
export interface CityMap {
  id: string;
  center: [number, number];
  base: number;
  attribution: string;
  terrain: { extent: number; n: number; warp: number; h: number[] };
  buildings: [ring: XZ[], h: number, minH: number, kind: number][];
  roads: [w: number, pts: XZ[]][];
  areas: [kind: string, ring: XZ[]][];
  trees: XZ[];
  walls: XZ[][];
  landmarks: [name: string, x: number, z: number, y: number][];
}

const BASE = import.meta.env.BASE_URL ?? './';
export async function loadCityMap(id: string): Promise<CityMap | null> {
  try {
    const r = await fetch(`${BASE}maps/${id}.json`);
    return r.ok ? ((await r.json()) as CityMap) : null;
  } catch {
    return null;
  }
}

// ---------- per-city look ----------

interface Style {
  /** Banner text city name. */
  gp: string;
  /** Banner colours (flag). */
  flag: string[];
  facades: number[];
  roofs: number[];
  /** Street-level ground (pavements, plazas) and far hillside tint. */
  ground: string;
  land: number;
  sea: number;
  shutters?: string;
  dome?: number;
  /** Night only: this many hamlets of warm window lights scattered up the hillsides behind the town. */
  hillLights?: number;
  trees: 'palm' | 'broad' | 'pine' | 'tropical' | 'cypress' | 'acacia' | 'none';
  /** Distant city boxes beyond the real buildings (0 for small towns). */
  sprawl: number;
  sprawlH: [number, number];
}

const S = (s: Style) => s;
const STYLES: Record<string, Style> = {
  algiers: S({ gp: 'ALGIERS', flag: ['#1f8a4c', '#ffffff', '#d21f2b'], facades: [0xfbfaf6, 0xf4f1ea, 0xeeeae0, 0xf8f6f0, 0xe8ecf0, 0xf2eee4], roofs: [0xe6e2da, 0xd6d0c4, 0xc8c2b6],
    ground: '#cbc2b0', land: 0x8c9a5c, sea: 0x1f6f9a, shutters: '#2f6bd9', dome: 0xf6f4ee, trees: 'palm', sprawl: 5200, sprawlH: [8, 26] }),
  tokyo: S({ gp: 'TOKYO', flag: ['#ffffff', '#bc002d'], facades: [0xdcdcd8, 0xc4c9ce, 0xe9e6de, 0xa8b0b8, 0xf2f0ea, 0xd8d2c8], roofs: [0x8a9098, 0x6e747c], ground: '#a8a8a4',
    land: 0x6f8a5a, sea: 0x2a5f80, trees: 'broad', sprawl: 6000, sprawlH: [12, 60] }),
  rocky: S({ gp: 'BANFF', flag: ['#d52b1e', '#ffffff'], facades: [0x8a5a3c, 0xa8774a, 0xcab89c, 0x6e4b33, 0xe2d6c0], roofs: [0x3d4a3a, 0x5a3a2a, 0x44484e], ground: '#b8b2a6',
    land: 0x55703f, sea: 0x3a7fa0, trees: 'pine', sprawl: 400, sprawlH: [5, 10] }),
  london: S({ gp: 'LONDON', flag: ['#012169', '#ffffff', '#c8102e'], facades: [0xb5523b, 0x9c4632, 0xe5dcc8, 0xd8ccb2, 0xc9c1b0, 0xa8604a], roofs: [0x50555c, 0x5e5a56], ground: '#b4b0a8',
    land: 0x6f8f55, sea: 0x4a6a70, trees: 'broad', sprawl: 6000, sprawlH: [12, 40] }),
  marrakech: S({ gp: 'MARRAKECH', flag: ['#c1272d', '#006233'], facades: [0xd9805a, 0xc96f4a, 0xe39a6e, 0xcf7c55, 0xdb8c62], roofs: [0xc9784f, 0xb86a44], ground: '#d6a27a',
    land: 0xb0805a, sea: 0x3a7fa0, dome: 0x2f8a5a, shutters: '#2f8a5a', trees: 'palm', sprawl: 4500, sprawlH: [6, 14] }),
  autobahn: S({ gp: 'MUNICH', flag: ['#0f172a', '#dd0000', '#38bdf8'], facades: [0xf0ebe0, 0xe0dcd2, 0xc8ccd0, 0xf6f0dc], roofs: [0xa8483a, 0x8a3a30, 0x707880], ground: '#b8b6ae',
    land: 0x6f9a50, sea: 0x3a7fa0, trees: 'broad', sprawl: 3500, sprawlH: [10, 26] }),
  jungle: S({ gp: 'LA FORTUNA', flag: ['#002b7f', '#ffffff', '#ce1126'], facades: [0x6fbf8f, 0x38bdf8, 0xe86a5a, 0x5aa9e6, 0xf5f0e1], roofs: [0xb0453a, 0x8a9096], ground: '#9a9a8a',
    land: 0x3f7a32, sea: 0x3a7fa0, trees: 'tropical', sprawl: 300, sprawlH: [4, 8] }),
  outback: S({ gp: 'BROOME', flag: ['#012169', '#ffffff', '#e4002b'], facades: [0xe8d8c0, 0xc9b190, 0x9fb7a8, 0xf0e6d2], roofs: [0xb0b5b8, 0x8e3a2a], ground: '#c98a5a',
    land: 0xb4683a, sea: 0x1fa3c9, trees: 'acacia', sprawl: 300, sprawlH: [4, 7] }),
  cape: S({ gp: 'CAPE TOWN', flag: ['#007a4d', '#38bdf8', '#de3831', '#002395'], facades: [0xf5f2ea, 0xe8e0d0, 0xa8c8e0, 0xf2d0a0, 0xd8e8d0], roofs: [0x8a9096, 0xb05a3a], ground: '#bdb6a8',
    land: 0x7a8a50, sea: 0x1f6a90, trees: 'palm', sprawl: 3500, sprawlH: [8, 30] }),
  steppe: S({ gp: 'ULAANBAATAR', flag: ['#c4272f', '#015197', '#38bdf8'], facades: [0xe8d0b0, 0xd8c8a8, 0xb8c8d0, 0xe0b8a0, 0xf0ece0], roofs: [0x5a7a8a, 0x6a8a5a, 0x8a3a30], ground: '#b0aa9c',
    land: 0x9aa05a, sea: 0x3a7fa0, trees: 'broad', sprawl: 3000, sprawlH: [8, 30] }),
  riyadh: S({ gp: 'RIYADH', flag: ['#006c35', '#ffffff'], facades: [0xd8c4a0, 0xe4d4b4, 0xc8b08a, 0xeee2c8], roofs: [0xd0bc98, 0xc0aa86], ground: '#d4bc94',
    land: 0xcaa874, sea: 0x3a7fa0, trees: 'palm', sprawl: 4500, sprawlH: [8, 24] }),
  simien: S({ gp: 'GONDAR', flag: ['#078930', '#38bdf8', '#da121a'], facades: [0xb0a090, 0xc8b8a0, 0xe0d8c8, 0x9ab0c0], roofs: [0x9a9ea2, 0x7a5a40], ground: '#a89a86',
    land: 0x7a8a48, sea: 0x3a7fa0, trees: 'broad', sprawl: 1500, sprawlH: [4, 10] }),
  fiesta: S({ gp: 'OAXACA', flag: ['#006847', '#ffffff', '#ce1126'], facades: [0xe85d75, 0x5bc0be, 0x38bdf8, 0x9b5de5, 0x06b6d4, 0x77c66e, 0xf4efe6], roofs: [0xc0603a, 0xb05a3a], ground: '#c4b49c',
    land: 0x8a9a52, sea: 0x3a7fa0, trees: 'broad', sprawl: 2500, sprawlH: [4, 9] }),
  rio: S({ gp: 'RIO', flag: ['#009c3b', '#38bdf8', '#002776'], facades: [0xf5f0e6, 0xf7d6a8, 0xa8d8e8, 0xf0b8a8, 0xe8e8e0], roofs: [0x9aa0a6, 0xb05a3a], ground: '#c8c0b0',
    land: 0x3f7a3a, sea: 0x1f80a8, trees: 'palm', sprawl: 4500, sprawlH: [10, 40] }),
  shanghai: S({ gp: 'SHANGHAI', flag: ['#de2910', '#ffffff'], facades: [0x8a96a4, 0x9aa4b0, 0xb8c0c8, 0x6e7a88, 0xc8ccd0], roofs: [0x6a7078, 0x5a6068], ground: '#9a9ea4',
    land: 0x4a6a4a, sea: 0x2a4a5a, trees: 'broad', sprawl: 3500, sprawlH: [40, 160] }),
  riviera: S({ gp: 'PARIS', flag: ['#002395', '#ffffff', '#ed2939'], facades: [0xeee3cf, 0xe6d8bf, 0xf2e9d8, 0xe0d4bc], roofs: [0x7d8a96, 0x6a7682], ground: '#c4bcac',
    land: 0x6f8f55, sea: 0x4a6a70, trees: 'broad', sprawl: 6000, sprawlH: [16, 26] }),
  dubai: S({ gp: 'DUBAI', flag: ['#00732f', '#ffffff', '#000000', '#ff0000'], facades: [0xdce8f0, 0xb8cede, 0xf0ece4, 0x9fb8cc, 0xe8dcc8], roofs: [0xc8ccd0, 0xb8bcc0], ground: '#d8c8a8',
    land: 0xd8b880, sea: 0x1f9ab8, trees: 'palm', sprawl: 4000, sprawlH: [20, 120] }),
  colosseum: S({ gp: 'ROMA', flag: ['#009246', '#ffffff', '#ce2b37'], facades: [0xe0a060, 0xd88850, 0xe8c090, 0xc87048, 0xf0d8b0, 0xe8b880], roofs: [0xb05a3a, 0xa04a30], ground: '#c8b49a',
    land: 0x7a8a50, sea: 0x3a7fa0, dome: 0x9aa0a0, trees: 'cypress', sprawl: 5000, sprawlH: [12, 24] }),
  santorini: S({ gp: 'SANTORINI', flag: ['#0d5eaf', '#ffffff'], facades: [0xffffff, 0xf8f8f4, 0xf4f0e8], roofs: [0xffffff, 0xf2f2ee], ground: '#e8e2d6',
    land: 0x9a7a62, sea: 0x0f62a8, shutters: '#1f5fd9', dome: 0x1f5fd9, trees: 'none', sprawl: 1200, sprawlH: [4, 8] }),
  'costa-brava': S({ gp: 'LLORET', flag: ['#aa151b', '#38bdf8'], facades: [0xf8f4ec, 0xf0e4d0, 0xe8c8a0, 0xfaf6ee], roofs: [0xb85a3a, 0xa84a30], ground: '#cfc6b4',
    land: 0x6a8a48, sea: 0x1f7aa8, shutters: '#3a7a4a', trees: 'palm', sprawl: 2500, sprawlH: [8, 22] }),
  pharaohs: S({ gp: 'GIZA', flag: ['#ce1126', '#ffffff', '#000000'], facades: [0xc8a878, 0xb89868, 0xd8c098, 0x9c7c58, 0xb06a48], roofs: [0xb8a080, 0xa08868], ground: '#c8ae84',
    land: 0xd2b480, sea: 0x3a7fa0, dome: 0xe8dcc8, trees: 'palm', sprawl: 5000, sprawlH: [6, 20] }),
  // Colonial old town gone grey with sea salt and rain; the mountain villages above it light the dark.
  // Sunset Bejaia: French-era cream and ochre fronts with blue shutters, terracotta roofs, olive hills over a blue gulf.
  bejaia: S({ gp: 'BEJAIA', flag: ['#1f8a4c', '#ffffff', '#d21f2b'], facades: [0xeadfc8, 0xdccbab, 0xf2e9d6, 0xcfb894, 0xe4d4b8, 0xf6f1e6], roofs: [0xa8553a, 0x9a4a32, 0xb4613f, 0x8c4632],
    ground: '#9c907c', land: 0x6f8a4a, sea: 0x1f6f9a, shutters: '#2f6b8a', dome: 0xf2eee4, trees: 'broad', sprawl: 3500, sprawlH: [8, 20], hillLights: 18 }),
  'new-york': S({ gp: 'NYC', flag: ['#b22234', '#ffffff', '#3c3b6e'], facades: [0x9a5a44, 0x8a4e3c, 0xc8c0b0, 0xb8b4ac, 0xa8a49c, 0xd8d0c0], roofs: [0x5a5e64, 0x6a6e74],
    ground: '#8a8a88', land: 0x5a7a48, sea: 0x2a4a60, trees: 'broad', sprawl: 8000, sprawlH: [30, 160] }),
  monaco: S({ gp: 'MONACO', flag: ['#ce1126', '#ffffff'], facades: [0xf2dcc0, 0xf0d0b8, 0xe8c8a0, 0xf6e8d4, 0xeed8c8], roofs: [0xc0603e, 0xb05a3a],
    ground: '#c8c0b0', land: 0x6a8a50, sea: 0x1f6a98, shutters: '#3a6a4a', trees: 'palm', sprawl: 2500, sprawlH: [15, 50] }),
  bergen: S({ gp: 'BERGEN', flag: ['#ba0c2f', '#ffffff', '#00205b'], facades: [0xb83a2a, 0xe8c058, 0xf4f0e6, 0xd8a050, 0x8a2a22], roofs: [0x3a3e44, 0x4a4e54],
    ground: '#9a9a96', land: 0x4f7a45, sea: 0x2a4a5a, trees: 'pine', sprawl: 1500, sprawlH: [6, 14] }),
  istanbul: S({ gp: 'ISTANBUL', flag: ['#e30a17', '#ffffff'], facades: [0xeedcc0, 0xe4c8a0, 0xd8c0a0, 0xf2e8d8, 0xc8a888], roofs: [0xb8603e, 0xa85436],
    ground: '#c0b4a0', land: 0x6a8a50, sea: 0x1f5a80, dome: 0x8a9096, trees: 'cypress', sprawl: 6000, sprawlH: [12, 30] }),
  mumbai: S({ gp: 'MUMBAI', flag: ['#ff9933', '#ffffff', '#138808'], facades: [0xe8dcc0, 0xd8c8a8, 0xf0e8d4, 0xc8b8a0, 0xe0c8a8], roofs: [0x8a8e94, 0x9a9488],
    ground: '#b8b0a0', land: 0x5a8a48, sea: 0x3a6a80, trees: 'palm', sprawl: 6000, sprawlH: [16, 60] }),
  seoul: S({ gp: 'SEOUL', flag: ['#ffffff', '#cd2e3a', '#0047a0'], facades: [0xd8dade, 0xc8ccd0, 0xe4e2dc, 0xb8bec6, 0xd0ccc4], roofs: [0x6a6e74, 0x7a7e84],
    ground: '#9a9a98', land: 0x5a7a48, sea: 0x3a6070, trees: 'broad', sprawl: 7000, sprawlH: [20, 100] }),
  singapore: S({ gp: 'SINGAPORE', flag: ['#ef3340', '#ffffff'], facades: [0xf6f4ee, 0xe8f0f0, 0xf2d8c8, 0xd8e8e0, 0xf0e8c8], roofs: [0xc8ccd0, 0xb05a3a],
    ground: '#a8a8a4', land: 0x3f7a3a, sea: 0x1f6a80, trees: 'tropical', sprawl: 6000, sprawlH: [20, 120] }),
  'buenos-aires': S({ gp: 'BUENOS AIRES', flag: ['#74acdf', '#ffffff', '#74acdf'], facades: [0xe8e0d0, 0xdcd4c4, 0xf0e8dc, 0xd0c8b8, 0xe4d8c4], roofs: [0x5a6068, 0x6a7078],
    ground: '#b4aca0', land: 0x6a8a50, sea: 0x6a6a50, trees: 'broad', sprawl: 6000, sprawlH: [18, 40] }),
  queenstown: S({ gp: 'QUEENSTOWN', flag: ['#00247d', '#cc142b', '#ffffff'], facades: [0xa8b0b4, 0xc8b8a0, 0x8a7a6a, 0xd8d4cc, 0x7a8a8a], roofs: [0x3a3e44, 0x5a5e64],
    ground: '#9a9890', land: 0x5a7a45, sea: 0x2a6a80, trees: 'pine', sprawl: 600, sprawlH: [4, 10] }),
};

// Blender-built trees at real size (path, min scale, max scale).
const TREE_MODELS: Record<Style['trees'], [string, number, number][]> = {
  palm: [['hero/palm.glb', 0.85, 1.15], ['hero/palm_b.glb', 0.85, 1.15]],
  broad: [['hero/tree_broad.glb', 0.8, 1.2], ['hero/tree_broad_b.glb', 0.85, 1.25]],
  pine: [['hero/tree_pine.glb', 0.75, 1.25]],
  tropical: [['hero/tree_tropical.glb', 0.8, 1.2], ['hero/palm.glb', 0.85, 1.1], ['hero/tree_broad_b.glb', 0.9, 1.2]],
  cypress: [['hero/tree_cypress.glb', 0.8, 1.3], ['hero/tree_cypress.glb', 0.9, 1.4], ['hero/tree_broad_b.glb', 0.8, 1.1], ['hero/palm_b.glb', 0.9, 1.1]],
  acacia: [['hero/tree_acacia.glb', 0.8, 1.3], ['hero/palm_b.glb', 0.85, 1.1]],
  none: [['hero/tree_broad_b.glb', 0.5, 0.7]],
};

// Realistic baked trees (impostors, src/gfx/impostor.ts) where a city's trees are broad-leaved: name, height range (m).
const IMPOSTOR_TREES: Partial<Record<Style['trees'], [string, number, number][]>> = {
  broad: [['jacaranda', 9, 13], ['jacaranda', 8, 11], ['small', 5.5, 7.5]],
  tropical: [['island', 6, 9], ['jacaranda', 8, 11]],
  none: [['small', 4, 6]],
};

// ---------- helpers ----------

function seeded(seed: number): () => number {
  let a = seed;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

function tex(c: HTMLCanvasElement, srgb = true, repeat = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Real elevation (m above the map base) from the warped terrain grid. */
function demSampler(m: CityMap): (x: number, z: number) => number {
  const { extent: E, n: N, warp, h } = m.terrain;
  const g = (v: number) => {
    const a = Math.min(Math.abs(v) / (E / 2), 1);
    return ((Math.sign(v) * Math.pow(a, 1 / warp) + 1) / 2) * (N - 1);
  };
  return (x, z) => {
    const fi = g(x), fj = g(z);
    const i = Math.min(Math.floor(fi), N - 2), j = Math.min(Math.floor(fj), N - 2);
    const tx = fi - i, tz = fj - j;
    const a = h[j * N + i], b = h[j * N + i + 1], c = h[(j + 1) * N + i], d = h[(j + 1) * N + i + 1];
    return ((a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz) / 10;
  };
}

/** High-detail 1024×1024 PBR architectural facade texture set (diffuse, night emissive, bump relief, specular glass roughness). */
function facadeTextures(style: Style, rand: () => number): {
  map: THREE.CanvasTexture;
  lit: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  rough: THREE.CanvasTexture;
} {
  const S = 1024, cell = 128;
  const [c, g] = canvas(S, S);
  const [e, ge] = canvas(S, S);
  const [b, gb] = canvas(S, S);
  const [r, gr] = canvas(S, S);

  // Base warm architectural stone / plaster / concrete
  g.fillStyle = '#e8e4dc';
  g.fillRect(0, 0, S, S);
  ge.fillStyle = '#000000';
  ge.fillRect(0, 0, S, S);
  gb.fillStyle = '#808080';
  gb.fillRect(0, 0, S, S);
  gr.fillStyle = '#dcdcdc'; // high roughness (0.86) on masonry
  gr.fillRect(0, 0, S, S);

  // Ashlar stone courses & subtle architectural weathering
  for (let row = 0; row < 64; row++) {
    const y = row * 16;
    g.fillStyle = row % 2 === 0 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.03)';
    g.fillRect(0, y, S, 15);
    g.fillStyle = 'rgba(0,0,0,0.08)';
    g.fillRect(0, y + 15, S, 1);
    gb.fillStyle = '#686868';
    gb.fillRect(0, y + 15, S, 1);
  }
  for (let i = 0; i < 4000; i++) {
    const x = rand() * S, y = rand() * S, w = 2 + rand() * 8, h = 2 + rand() * 6;
    g.fillStyle = `rgba(0,0,0,${0.015 + rand() * 0.03})`;
    g.fillRect(x, y, w, h);
  }

  for (let by = 0; by < 8; by++) {
    const y0 = by * cell;
    const isGroundFloor = by === 7;
    // Horizontal floor cornice ledge & shadow band
    g.fillStyle = isGroundFloor ? '#3a3f47' : '#cfc9be';
    g.fillRect(0, y0, S, 8);
    g.fillStyle = 'rgba(0,0,0,0.24)';
    g.fillRect(0, y0 + 8, S, 5);
    gb.fillStyle = '#ffffff';
    gb.fillRect(0, y0, S, 8);
    gb.fillStyle = '#383838';
    gb.fillRect(0, y0 + cell - 6, S, 6);

    if (isGroundFloor) {
      // Dark granite / slate commercial plinth on ground storey
      g.fillStyle = '#4a4e54';
      g.fillRect(0, y0 + 10, S, cell - 10);
      gr.fillStyle = '#888888';
      gr.fillRect(0, y0 + 10, S, cell - 10);
    }

    for (let bx = 0; bx < 8; bx++) {
      const x0 = bx * cell;
      // Vertical pilaster column relief between bays
      g.fillStyle = isGroundFloor ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.12)';
      g.fillRect(x0, y0, 7, cell);
      g.fillStyle = 'rgba(0,0,0,0.10)';
      g.fillRect(x0 + 7, y0, 3, cell);
      gb.fillStyle = '#b8b8b8';
      gb.fillRect(x0, y0, 7, cell);

      const wx = x0 + 26, wy = y0 + (isGroundFloor ? 20 : 22);
      const ww = 76, wh = isGroundFloor ? 94 : 78;

      // Deep recessed window reveal / stone frame
      g.fillStyle = isGroundFloor ? '#1e242b' : '#aba498';
      g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
      g.fillStyle = 'rgba(0,0,0,0.45)';
      g.fillRect(wx - 2, wy - 2, ww + 4, 5);
      g.fillRect(wx - 2, wy - 2, 5, wh + 4);
      gb.fillStyle = '#242424';
      gb.fillRect(wx, wy, ww, wh);

      // Specular low-roughness glass pane
      gr.fillStyle = '#1c1c1c';
      gr.fillRect(wx, wy, ww, wh);

      // Dark architectural tinted glass with subtle sky reflection gradient
      const glassGrad = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
      glassGrad.addColorStop(0, '#0f172a');
      glassGrad.addColorStop(0.45, '#1e293b');
      glassGrad.addColorStop(0.75, '#334155');
      glassGrad.addColorStop(1, '#0f172a');
      g.fillStyle = glassGrad;
      g.fillRect(wx, wy, ww, wh);

      // Subtle interior blind / curtain variation
      if (rand() < 0.45) {
        const blindH = Math.round((0.25 + rand() * 0.45) * wh);
        g.fillStyle = 'rgba(215, 208, 195, 0.16)';
        g.fillRect(wx + 3, wy + 3, ww - 6, blindH);
      }

      // Crisp dark metallic window mullions & transom bars
      g.fillStyle = '#090d14';
      g.fillRect(wx + Math.floor(ww / 2) - 2, wy, 4, wh);
      g.fillRect(wx, wy + Math.floor(wh * 0.36), ww, 3);
      gr.fillStyle = '#707070';
      g.fillRect(wx + Math.floor(ww / 2) - 2, wy, 4, wh);

      // Architectural stone lintel header & projecting sill
      if (!isGroundFloor) {
        g.fillStyle = '#dcd6ca';
        g.fillRect(wx - 7, wy - 9, ww + 14, 6);
        g.fillStyle = '#c8c1b4';
        g.fillRect(wx - 6, wy + wh + 2, ww + 12, 6);
        gb.fillStyle = '#e8e8e8';
        gb.fillRect(wx - 7, wy - 9, ww + 14, 6);
        gb.fillRect(wx - 6, wy + wh + 2, ww + 12, 6);

        if (style.shutters && (bx + by) % 3 === 0) {
          g.fillStyle = '#273240';
          g.fillRect(wx - 11, wy, 7, wh);
          g.fillRect(wx + ww + 4, wy, 7, wh);
        }

        // Wrought-iron Juliet balcony balustrade on upper floors
        if (by >= 1 && by <= 5 && (bx + by) % 2 === 0) {
          const balY = wy + wh - 20;
          g.fillStyle = '#181b20';
          g.fillRect(wx - 4, balY, ww + 8, 3);
          g.fillRect(wx - 4, wy + wh + 1, ww + 8, 3);
          for (let rx = wx - 2; rx <= wx + ww + 2; rx += 7) {
            g.fillRect(rx, balY, 2, 22);
          }
          gb.fillStyle = '#d0d0d0';
          gb.fillRect(wx - 4, balY, ww + 8, 22);
        }
      }

      // Warm interior night/dusk illumination
      if (rand() < (isGroundFloor ? 0.52 : 0.34)) {
        const warm = 30 + rand() * 16, l = 52 + rand() * 20;
        ge.fillStyle = `hsl(${warm},85%,${l}%)`;
        ge.fillRect(wx + 3, wy + 3, ww - 6, wh - 6);
        ge.fillStyle = '#090d14';
        ge.fillRect(wx + Math.floor(ww / 2) - 2, wy, 4, wh);
        ge.fillRect(wx, wy + Math.floor(wh * 0.36), ww, 3);
      }
    }
  }
  return {
    map: tex(c, true, true),
    lit: tex(e, true, true),
    bump: tex(b, false, true),
    rough: tex(r, false, true),
  };
}


/** A strip following the barrier line at lateral offset `lat`(i), between heights y0..y1 (UV u = metres / uLen). */
function wallStrip(track: Track, lat: (i: number) => number, y0: number, y1: number, uLen: number, flip: boolean, flipU = flip, keep?: (i: number) => boolean): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const N = track.n, last = track.closed ? N : N - 1;
  for (let j = 0; j <= last; j++) {
    const i = j % N;
    const p = track.points[i], r = track.rights[i];
    const l = lat(i);
    const u = (j === N ? track.length : track.dist[i]) / uLen;
    pos.push(p.x + r.x * l, p.y + y0, p.z + r.z * l, p.x + r.x * l, p.y + y1, p.z + r.z * l);
    uv.push(flipU ? -u : u, 0, flipU ? -u : u, 1);
    if (j < last && (!keep || keep(i))) { const a = j * 2; if (flip) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function pointInPoly(x: number, z: number, ring: XZ[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** One InstancedMesh per primitive of a GLB sharing per-instance transforms; colours go to one material (or all). */
async function glbInstances(path: string, count: number, colorMat?: string, cell = 0) {
  const g = await loadGLB(path);
  const group = new THREE.Group();
  g.scene.updateMatrixWorld(true);
  const src: { mesh: THREE.Mesh; local: THREE.Matrix4 }[] = [];
  g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && count > 0) src.push({ mesh: m, local: m.matrixWorld.clone() }); });
  const tmp = new THREE.Matrix4();
  const mats: THREE.Matrix4[] = Array.from({ length: count }, () => new THREE.Matrix4());
  const cols: (THREE.Color | null)[] = Array(count).fill(null);
  const meshes: THREE.InstancedMesh[] = [];
  // Static scatters (cell > 0) are built on commit, one instanced mesh per map cell for frustum culling;
  // animated sets (cell = 0) write straight into a single instanced mesh.
  const live = cell ? [] : src.map((s) => { const inst = new THREE.InstancedMesh(s.mesh.geometry, s.mesh.material, count); meshes.push(inst); group.add(inst); return inst; });
  for (const m of meshes) { m.castShadow = true; m.receiveShadow = true; }
  return {
    group,
    meshes,
    set(i: number, mat: THREE.Matrix4) {
      if (cell) { mats[i].copy(mat); return; }
      src.forEach((s, k) => live[k].setMatrixAt(i, tmp.multiplyMatrices(mat, s.local)));
    },
    color(i: number, c: THREE.Color) {
      if (cell) { cols[i] = c.clone(); return; }
      src.forEach((s, k) => { if (!colorMat || (s.mesh.material as THREE.Material).name === colorMat) live[k].setColorAt(i, c); });
    },
    commit() {
      if (cell) {
        const idx = mats.map((m, i) => Object.assign(m.clone(), { i }));
        for (const part of chunkByCell(idx, cell)) {
          src.forEach((s) => {
            const inst = new THREE.InstancedMesh(s.mesh.geometry, s.mesh.material, part.length);
            const tint = !colorMat || (s.mesh.material as THREE.Material).name === colorMat;
            part.forEach((m, j) => { inst.setMatrixAt(j, tmp.multiplyMatrices(m, s.local)); const c = cols[m.i]; if (c && tint) inst.setColorAt(j, c); });
            inst.castShadow = true;
            inst.receiveShadow = true;
            inst.computeBoundingSphere();
            meshes.push(inst);
            group.add(inst);
          });
        }
        return;
      }
      for (const m of live) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.computeBoundingSphere();
      }
    },
  };
}

const M4 = (p: THREE.Vector3, yaw: number, s = 1) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(s, s, s));

export interface CityView {
  group: THREE.Group;
  heightAt: (x: number, z: number) => number;
  /** `cam`: the camera position, for culling the city cells it cannot see. */
  update(dt: number, time: number, cam?: THREE.Vector3): void;
}

export async function buildCity(track: Track, map: CityMap, atmo: Atmosphere, quality: 'low' | 'medium' | 'high' | 'ultra'): Promise<CityView> {
  const group = new THREE.Group();
  group.name = 'city';
  const style = STYLES[track.def.id] ?? STYLES.algiers;
  const rand = seeded(track.def.id.length * 7919 + 17);
  const dem = demSampler(map);
  const seaY = -map.base;
  const hasSea = map.terrain.h.filter((v) => v / 10 <= seaY + 0.3).length / map.terrain.h.length > 0.01;
  const lit = atmo.time === 'night' || atmo.time === 'dusk' ? 1.2 : atmo.time === 'sunset' ? 0.75 : 0;
  const tick: ((dt: number, time: number) => void)[] = [];
  const q = quality === 'ultra' || quality === 'high' ? 1 : quality === 'medium' ? 0.7 : 0.4;

  // ---------- ground height: real terrain, flattened into the circuit ----------
  const coarse = track.points.filter((_, i) => i % 12 === 0);
  const heightAt = (x: number, z: number): number => {
    const d0 = dem(x, z);
    let best = Infinity;
    for (const p of coarse) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) best = d; }
    if (best > 170 * 170) return d0;
    const h = track.query(x, z);
    const d = Math.abs(h.lateral) - track.wallAt(h.index);
    const roadY = track.heightAt(h.s) - 0.65;
    if (d < 4.5) return roadY;
    return roadY + (d0 - roadY) * THREE.MathUtils.smoothstep(d, 4.5, 52);
  };
  const box = new THREE.Box3().setFromPoints(track.points);
  const ext = Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z));
  let bmax = 0;
  for (const b of map.buildings) for (const [x, z] of b[0]) bmax = Math.max(bmax, Math.abs(x), Math.abs(z));
  const R = Math.min(Math.max(ext + 650, bmax + 60), 2400);

  // ---------- which buildings stay: off the barriers, the start grid and landmark plots ----------
  const marks = map.landmarks.map(([name, x, z]) => ({ name, x, z, lm: cityLandmark(name, rand) }));
  // Always use procedural high-detail PBR architectural footprints with strict track clearance
  const blender = null as Awaited<ReturnType<typeof loadGLB>> | null;
  const keep: boolean[] = map.buildings.map(([ring]) => {
    let cx = 0, cz = 0;
    for (const [x, z] of ring) { cx += x; cz += z; }
    cx /= ring.length; cz /= ring.length;
    for (const m of marks) if (m.lm && m.lm.clear > 0 && Math.hypot(cx - m.x, cz - m.z) < m.lm.clear) return false;
    for (const [x, z] of ring) {
      const h = track.query(x, z);
      const lat = Math.abs(h.lateral), wall = track.wallAt(h.index);
      if (lat < wall + 2.2) return false;
      const ds = Math.abs(track.deltaS(0, h.s));
      if (ds < 90 && lat < wall + 24) return false;
    }
    return true;
  });

  // ---------- ground texture: real streets, parks, sand, plazas, building contact shadows ----------
  const GS = quality === 'low' ? 1024 : 2048;
  const [gc, gg] = canvas(GS, GS);
  const px = (v: number) => ((v + R) / (2 * R)) * GS;
  const mpp = GS / (2 * R);
  gg.fillStyle = style.ground; gg.fillRect(0, 0, GS, GS);
  for (let i = 0; i < GS * 6; i++) { gg.fillStyle = `rgba(${rand() < 0.5 ? '0,0,0' : '255,255,255'},${0.03 + rand() * 0.05})`; gg.fillRect(rand() * GS, rand() * GS, 1 + rand() * 3, 1 + rand() * 3); }
  const AREA_COL: Record<string, string> = { forest: '#4d7a38', park: '#79a94a', sand: '#ead7a4', rock: '#9a8f80', paved: '#c2bdb2', pier: '#b3afa6', water: '#2f6f9e' };
  const ORDER = ['forest', 'park', 'sand', 'rock', 'paved', 'pier', 'water'];
  const poly = (ring: XZ[]) => { gg.beginPath(); ring.forEach(([x, z], k) => (k ? gg.lineTo(px(x), px(z)) : gg.moveTo(px(x), px(z)))); gg.closePath(); };
  for (const kind of ORDER) {
    gg.fillStyle = AREA_COL[kind];
    for (const [k, ring] of map.areas) if (k === kind && ring.length > 2) { poly(ring); gg.fill(); }
  }
  // Grass texture speckle inside green areas.
  gg.lineCap = 'round'; gg.lineJoin = 'round';
  for (const [w, pts] of map.roads) {
    gg.strokeStyle = '#d4cec2'; gg.lineWidth = (w + 3.5) * mpp;
    gg.beginPath(); pts.forEach(([x, z], k) => (k ? gg.lineTo(px(x), px(z)) : gg.moveTo(px(x), px(z)))); gg.stroke();
  }
  for (const [w, pts] of map.roads) {
    gg.strokeStyle = '#4a4f59'; gg.lineWidth = w * mpp;
    gg.beginPath(); pts.forEach(([x, z], k) => (k ? gg.lineTo(px(x), px(z)) : gg.moveTo(px(x), px(z)))); gg.stroke();
  }
  gg.save();
  gg.shadowColor = 'rgba(0,0,0,0.55)'; gg.shadowBlur = Math.max(3, 4 * mpp);
  gg.fillStyle = 'rgba(40,36,30,0.85)';
  map.buildings.forEach(([ring], k) => { if (keep[k]) { poly(ring); gg.fill(); } });
  gg.restore();
  const groundTex = tex(gc, true, false);

  // Occupancy (buildings) for placing trees, crowds and palms.
  const OS = 1024;
  const [, og] = canvas(OS, OS);
  og.fillStyle = '#000'; og.fillRect(0, 0, OS, OS);
  og.fillStyle = '#fff';
  const opx = (v: number) => ((v + R) / (2 * R)) * OS;
  map.buildings.forEach(([ring], k) => {
    if (!keep[k]) return;
    og.beginPath(); ring.forEach(([x, z], j) => (j ? og.lineTo(opx(x), opx(z)) : og.moveTo(opx(x), opx(z)))); og.closePath(); og.fill();
  });
  const occ = og.getImageData(0, 0, OS, OS).data;
  // Parks/forest (red) and quays (blue): kept open by the roadside fill.
  const [, mg] = canvas(OS, OS);
  mg.fillStyle = '#000'; mg.fillRect(0, 0, OS, OS);
  for (const [kind, ring] of map.areas) {
    if (ring.length < 3 || !['park', 'forest', 'pier'].includes(kind)) continue;
    mg.fillStyle = kind === 'pier' ? '#0000ff' : '#ff0000';
    mg.beginPath(); ring.forEach(([x, z], j) => (j ? mg.lineTo(opx(x), opx(z)) : mg.moveTo(opx(x), opx(z)))); mg.closePath(); mg.fill();
  }
  const mask = mg.getImageData(0, 0, OS, OS).data;
  const maskAt = (x: number, z: number, ch: number) => {
    const i = Math.floor(opx(x)), j = Math.floor(opx(z));
    return i >= 0 && j >= 0 && i < OS && j < OS && mask[(j * OS + i) * 4 + ch] > 100;
  };
  const blocked = (x: number, z: number, pad = 1) => {
    const i0 = Math.floor(opx(x)), j0 = Math.floor(opx(z));
    for (let dj = -pad; dj <= pad; dj++) for (let di = -pad; di <= pad; di++) {
      const i = i0 + di, j = j0 + dj;
      if (i < 0 || j < 0 || i >= OS || j >= OS) return true;
      if (occ[(j * OS + i) * 4] > 100) return true;
    }
    return false;
  };
  const waterRings = map.areas.filter(([k]) => k === 'water').map(([, r]) => r);
  const waterBox = waterRings.map((r) => { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [x, z] of r) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); } return [a, b, c, d]; });
  const inRiver = (x: number, z: number) => waterRings.some((r, k) => { const bb = waterBox[k]; return x >= bb[0] && x <= bb[1] && z >= bb[2] && z <= bb[3] && pointInPoly(x, z, r); });
  const inWater = (x: number, z: number) => (hasSea && dem(x, z) <= seaY + 0.2) || inRiver(x, z);
  // Parks and woods, indexed on a 100 m grid (a stage's city fill keeps out of them; its ground and trees show them).
  const greenRings = map.areas.filter(([k]) => k === 'park' || k === 'forest').map(([, r]) => r);
  const greenGrid = new Map<string, number[]>();
  greenRings.forEach((r, k) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of r) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    if ((x1 - x0) * (z1 - z0) > 4e7) return;
    for (let gx = Math.floor(x0 / 100); gx <= Math.floor(x1 / 100); gx++) for (let gz = Math.floor(z0 / 100); gz <= Math.floor(z1 / 100); gz++) {
      const key = `${gx},${gz}`;
      if (!greenGrid.has(key)) greenGrid.set(key, []);
      greenGrid.get(key)!.push(k);
    }
  });
  const inGreen = (x: number, z: number) => (greenGrid.get(`${Math.floor(x / 100)},${Math.floor(z / 100)}`) ?? []).some((k) => pointInPoly(x, z, greenRings[k]));

  // ---------- inner terrain (street level) ----------
  const N = quality === 'high' ? 300 : quality === 'medium' ? 240 : 160;
  const tg = new THREE.PlaneGeometry(2 * R, 2 * R, N, N);
  tg.rotateX(-Math.PI / 2);
  const tp = tg.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) {
    const x = tp.getX(i), z = tp.getZ(i);
    let y = heightAt(x, z);
    if (waterRings.length && inRiver(x, z)) y -= 3;
    tp.setY(i, y);
  }
  tg.computeVertexNormals();
  // Steep banks between street levels read as greenery (or bare rock in desert cities), not paving.
  {
    const nrm = tg.getAttribute('normal') as THREE.BufferAttribute;
    const desert = ['riyadh', 'dubai', 'pharaohs', 'outback', 'marrakech'].includes(track.def.id);
    const bank = new THREE.Color(desert ? 0xb58a62 : 0x6f9a4a), white = new THREE.Color(1, 1, 1), c = new THREE.Color();
    const col = new Float32Array(nrm.count * 3);
    for (let i = 0; i < nrm.count; i++) {
      // (three's smoothstep needs min < max: steepness is 1 - smoothstep(normal.y, 0.75, 0.93).)
      c.copy(white).lerp(bank, (1 - THREE.MathUtils.smoothstep(nrm.getY(i), 0.75, 0.93)) * 0.9);
      col.set([c.r, c.g, c.b], i * 3);
    }
    tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const ground = new THREE.Mesh(tg, new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.93, vertexColors: true }));
  ground.receiveShadow = true;
  group.add(ground);

  // ---------- along a stage: the route corridor (the textured ground square only covers its middle) ----------
  // Cells of 100 m within 220 m of the route, holding the lowest road height nearby: the far terrain sinks under them
  // and a ground strip following the road (built below) covers them, so no coarse hillside pokes up through a cutting.
  // Two grids: 100 m cells within 220 m of the route sink a few metres (the coarse terrain then stays under the
  // strip), and 20 m cells within 60 m of the road sink below the road itself (where the ground blends into it).
  const RGC = 100, FGC = 20;
  const routeCells = new Set<string>();
  const roadCells = new Map<string, number>();
  if (!track.closed) {
    for (let i = 0; i < track.n; i += 4) {
      const p = track.points[i];
      for (let dx = -220; dx <= 220; dx += RGC) for (let dz = -220; dz <= 220; dz += RGC) routeCells.add(`${Math.floor((p.x + dx) / RGC)},${Math.floor((p.z + dz) / RGC)}`);
    }
    for (let i = 0; i < track.n; i += 2) {
      const p = track.points[i], r = track.wallAt(i) + 60;
      for (let dx = -r; dx <= r; dx += FGC) for (let dz = -r; dz <= r; dz += FGC) {
        const k = `${Math.floor((p.x + dx) / FGC)},${Math.floor((p.z + dz) / FGC)}`;
        roadCells.set(k, Math.min(roadCells.get(k) ?? Infinity, p.y));
      }
    }
  }
  const detail = detailTexture();

  // ---------- far terrain (real hills and mountains to the horizon) ----------
  {
    const { extent: E, n: NN, warp, h } = map.terrain;
    const uvs: number[] = [];
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    const land = new THREE.Color(style.land), city = new THREE.Color(style.ground), sand = new THREE.Color(0xe6d4a8), snow = new THREE.Color(0xf4f8ff), rock = new THREE.Color(0x8a8278), deep = new THREE.Color(0x24506a);
    for (let j = 0; j < NN; j++) {
      const v = (j / (NN - 1)) * 2 - 1;
      const z = Math.sign(v) * Math.pow(Math.abs(v), warp) * E / 2;
      for (let i = 0; i < NN; i++) {
        const u = (i / (NN - 1)) * 2 - 1;
        const x = Math.sign(u) * Math.pow(Math.abs(u), warp) * E / 2;
        let y = h[j * NN + i] / 10;
        if (Math.max(Math.abs(x), Math.abs(z)) < R - 4) y -= 14;
        else if (routeCells.has(`${Math.floor(x / RGC)},${Math.floor(z / RGC)}`)) {
          const low = roadCells.get(`${Math.floor(x / FGC)},${Math.floor(z / FGC)}`);
          y = low !== undefined ? Math.min(y - 4, low - 2) : y - 4;
        }
        pos.push(x, y, z);
        uvs.push(x / 14, z / 14);
        const abs = y + map.base;
        const r = Math.hypot(x, z);
        const c = land.clone().lerp(city, style.sprawl > 1000 ? THREE.MathUtils.clamp(1 - (r - R) / 3500, 0, 0.7) : 0);
        if (abs > 2400) c.lerp(snow, THREE.MathUtils.clamp((abs - 2400) / 400, 0, 1));
        else if (abs > 1600) c.lerp(rock, 0.5);
        if (hasSea && abs < 2) c.lerp(abs < -1 ? deep : sand, abs < -1 ? 0.9 : 0.7);
        col.push(c.r, c.g, c.b);
        if (i < NN - 1 && j < NN - 1) { const a = j * NN + i; idx.push(a, a + NN, a + 1, a + 1, a + NN, a + NN + 1); }
      }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    fg.setIndex(idx);
    fg.computeVertexNormals();
    scrubSlopes(fg, style.land);
    const far = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: detail }));
    far.receiveShadow = true;
    group.add(far);
  }

  // The stage's ground strip: from the pavement's outer edge out to 420 m each side, on the real (blended) terrain.
  if (!track.closed) {
    const OFF = [2.2, 6, 14, 26, 42, 62, 90, 130, 180, 240, 320, 420];
    const cityC = new THREE.Color(style.ground), landC = new THREE.Color(style.land), sandC = new THREE.Color(0xe6d4a8), parkC = new THREE.Color(0x5f8a3e);
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [];
    const step = 5;
    let rows = 0;
    const W = OFF.length;
    for (let i = 0; i < track.n; i += step) {
      const p = track.points[i], r = track.rights[i], wall = track.wallAt(i);
      // Inside the textured square the detailed ground is already there.
      const inner = Math.max(Math.abs(p.x), Math.abs(p.z)) < R - 440;
      for (const side of [-1, 1]) {
        for (let k = 0; k < W; k++) {
          const o = side * (wall + OFF[k]);
          const x = p.x + r.x * o, z = p.z + r.z * o;
          let y = heightAt(x, z) - (inner ? 30 : 0.05);
          // Over the sea the ground stops at the waterline (no slab sloping down to the sea floor).
          if (hasSea && y < seaY - 0.8) y = seaY - 0.8;
          pos.push(x, y, z);
          uv.push(x / 14, z / 14);
          const abs = y + map.base;
          const c = cityC.clone().lerp(landC, THREE.MathUtils.smoothstep(OFF[k], 60, 420) * 0.55);
          if (hasSea && abs < 2.5) c.lerp(sandC, 0.6);
          else if (inGreen(x, z)) c.lerp(parkC, 0.75);
          col.push(c.r, c.g, c.b);
        }
      }
      if (rows > 0) {
        const a = (rows - 1) * W * 2, b = rows * W * 2;
        for (let sd = 0; sd < 2; sd++) for (let k = 0; k + 1 < W; k++) {
          const a0 = a + sd * W + k, b0 = b + sd * W + k;
          // Quads entirely under the sea are left out.
          const wet = (v: number) => pos[v * 3 + 1] <= seaY - 0.79;
          if (hasSea && wet(a0) && wet(a0 + 1) && wet(b0) && wet(b0 + 1)) continue;
          // Winding up on both sides (rights point to +lateral).
          if (sd === 1) idx.push(a0, b0, a0 + 1, a0 + 1, b0, b0 + 1); else idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
        }
      }
      rows++;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    sg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    sg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    sg.setIndex(idx);
    sg.computeVertexNormals();
    scrubSlopes(sg, style.land);
    const strip = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, map: detail, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
    strip.receiveShadow = true;
    group.add(strip);
  }

  // ---------- sea, rivers and lakes ----------
  const waterMats: THREE.MeshStandardMaterial[] = [];
  const waterMat = () => {
    const m = new THREE.MeshPhysicalMaterial({ color: style.sea, roughness: 0.05, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08, normalMap: waterNormal(), transparent: true, opacity: 0.93, envMapIntensity: 1.3 });
    m.normalMap!.repeat.set(220, 220);
    waterMats.push(m);
    return m;
  };
  if (hasSea) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), waterMat());
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = seaY + 0.15;
    sea.receiveShadow = true;
    group.add(sea);
  }
  if (waterRings.length) {
    const wm = waterMat();
    wm.normalMap!.repeat.set(0.05, 0.05);
    for (const ring of waterRings) {
      if (ring.length < 4) continue;
      let low = Infinity;
      for (let k = 0; k < ring.length; k += Math.max(1, Math.floor(ring.length / 24))) low = Math.min(low, dem(ring[k][0], ring[k][1]));
      const shape = new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)));
      const g = new THREE.ShapeGeometry(shape);
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, wm);
      m.position.y = low - 0.8;
      group.add(m);
    }
  }

  // ---------- real buildings ----------
  // Distant sprawl boxes keep a cheap painted facade texture; real and street-front buildings use the facade shader.
  const sprawlTex = facadeTextures(style, rand);
  const warm = new THREE.Color(0xffc27a);
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.06 });
  type Buf = { pos: number[]; uv: number[]; col: number[] };
  type FacBuf = { pos: number[]; col: number[]; fuv: number[]; fac: number[]; top: number[] };
  // Facades: one shader draws every architectural style (src/gfx/facade.ts); the city's buildings each get theirs.
  const facMat = makeFacadeMaterial({ night: lit > 0 ? Math.min(1, lit) : 0, litShare: atmo.storm ? 0.3 : 1 });
  // Buildings are merged per map cell, not into one mesh for the whole city: a 24 km stage then only draws (and
  // shadows) the cells in view and inside the fog, instead of every building along the route each frame.
  const CELL = 400;
  const cells = new Map<string, { x: number; z: number; roofs: Buf; fac: FacBuf }>();
  const cellOf = (x: number, z: number) => {
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL), key = `${ix},${iz}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { x: (ix + 0.5) * CELL, z: (iz + 0.5) * CELL, roofs: { pos: [], uv: [], col: [] }, fac: { pos: [], col: [], fuv: [], fac: [], top: [] } }));
    return c;
  };
  const domes: THREE.Matrix4[] = [], domeCol: THREE.Color[] = [], minarets: THREE.Matrix4[] = [];
  const tmp = new THREE.Color();
  map.buildings.forEach(([ring0, h, minH, kind], k) => {
    if (blender || !keep[k] || ring0.length < 3) return;
    // Walls face outward for clockwise outlines (x east, z south).
    let area2 = 0;
    for (let i = 0; i < ring0.length; i++) { const [ax, az] = ring0[i], [bx, bz] = ring0[(i + 1) % ring0.length]; area2 += ax * bz - bx * az; }
    const ring = area2 > 0 ? [...ring0].reverse() : ring0;
    let g0 = Infinity, cx = 0, cz = 0;
    for (const [x, z] of ring) { g0 = Math.min(g0, heightAt(x, z)); cx += x; cz += z; }
    cx /= ring.length; cz /= ring.length;
    const { fac, roofs } = cellOf(cx, cz);
    const tall = h > 52 || (kind === 4 && h > 26);
    const top = g0 + h, bottom = minH > 0 ? g0 + minH : g0 - 0.8;
    const hash = (k * 2654435761) >>> 0;
    const seed = ((hash >>> 3) % 10007) / 10007;
    const fStyle = pickFacadeStyle(track.def.id, seed, tall);
    const [storeyH, groundH] = facadeStoreys(fStyle, seed);
    const wallH = top - bottom;
    tmp.setHex(tall ? [0xc8d8e8, 0xa8bcd0, 0xd8e2ec, 0x98afc4][hash % 4] : kind === 6 ? 0xabaeb2 : style.facades[hash % style.facades.length]);
    // Slightly deepen overly bright white tints so masonry texture relief and sunlit vs shadow walls have rich contrast
    const hsl = { h: 0, s: 0, l: 0 };
    tmp.getHSL(hsl);
    tmp.setHSL(hsl.h, Math.min(1, hsl.s * 1.15), Math.min(0.84, hsl.l * 0.90) + (((hash >>> 8) % 100) / 100 * 0.06 - 0.03));
    let perim = 0;
    const rc = new THREE.Color(tall ? 0x525a64 : style.roofs[(hash >>> 4) % style.roofs.length]).multiplyScalar(0.88);
    // Low houses and apartment blocks in pitched-roof towns get a real hipped roof instead of a flat terrace.
    const pitched = !tall && h <= 18 && ring.length <= 10 && ((hash >>> 12) % 1000) / 1000 < (PITCH[track.def.id] ?? 0) && nearlyConvex(ring);
    const parapetH = tall ? 0.95 : 0.62;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const dx = bx - ax, dz = bz - az;
      const len = Math.hypot(dx, dz) || 1;
      // Real lighting and shadows shade the walls now; the tint only keeps a little street-level occlusion.
      const wallShade = 1;
      const bR = tmp.r * 0.78, bG = tmp.g * 0.78, bB = tmp.b * 0.78;
      const tR = tmp.r, tG = tmp.g, tB = tmp.b;
      // Facade coordinates in metres (along the wall, up from the base); the street sits at the ground floor.
      const u0 = perim, u1 = perim + len, vb = minH > 0 ? minH : -0.8, vt = vb + wallH;
      perim += len;
      fac.pos.push(ax, bottom, az, bx, bottom, bz, bx, top, bz, ax, bottom, az, bx, top, bz, ax, top, az);
      fac.fuv.push(u0, vb, u1, vb, u1, vt, u0, vb, u1, vt, u0, vt);
      fac.col.push(bR, bG, bB, bR, bG, bB, tR, tG, tB, bR, bG, bB, tR, tG, tB, tR, tG, tB);
      for (let n = 0; n < 6; n++) { fac.fac.push(seed, fStyle, storeyH, groundH); fac.top.push(h); }

      // 3D Roof parapet coping wall around perimeter
      const pShade = wallShade * 0.82;
      if (!pitched) roofs.pos.push(
        ax, top, az, bx, top, bz, bx, top + parapetH, bz,
        ax, top, az, bx, top + parapetH, bz, ax, top + parapetH, az,
      );
      if (!pitched) for (let n = 0; n < 6; n++) roofs.col.push(rc.r * pShade, rc.g * pShade, rc.b * pShade);
    }
    if (pitched) hipRoof(ring, top, 0.55, rc, roofs);
    // Flat roof terrace slab
    const contour = ring.map(([x, z]) => new THREE.Vector2(x, z));
    const tris = pitched ? [] : THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [a, b, c] of tris) {
      const A = ring[a], B = ring[b], C = ring[c];
      const ny = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      const order = ny > 0 ? [A, B, C] : [A, C, B];
      for (const [x, z] of order) { roofs.pos.push(x, top + 0.05, z); roofs.col.push(rc.r, rc.g, rc.b); }
    }
    // Domes and minarets on mosques, churches and temples.
    if ((kind === 1 || kind === 2 || kind === 3) && h < 45 && style.dome !== undefined) {
      const r = Math.min(Math.sqrt(Math.abs(area2) / 2) * 0.32, 14);
      if (r > 2) {
        domes.push(new THREE.Matrix4().compose(new THREE.Vector3(cx, top, cz), new THREE.Quaternion(), new THREE.Vector3(r, r * 0.9, r)));
        domeCol.push(new THREE.Color(style.dome));
        if (kind === 2) {
          const [mx, mz] = ring[0];
          minarets.push(new THREE.Matrix4().compose(new THREE.Vector3(mx * 0.85 + cx * 0.15, g0, mz * 0.85 + cz * 0.15), new THREE.Quaternion(), new THREE.Vector3(1, h * 1.7 + 12, 1)));
        }
      }
    }
  });
  const culled: { o: THREE.Object3D; x: number; z: number }[] = [];
  const mk = (b: Buf, m: THREE.Material, shadow: boolean, x: number, z: number) => {
    if (!b.pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    if (b.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, m);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    group.add(mesh);
    culled.push({ o: mesh, x, z });
  };
  for (const { fac, roofs, x, z } of cells.values()) {
    if (fac.pos.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(fac.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(fac.col, 3));
      g.setAttribute('aFacUv', new THREE.Float32BufferAttribute(fac.fuv, 2));
      g.setAttribute('aFac', new THREE.Float32BufferAttribute(fac.fac, 4));
      g.setAttribute('aTop', new THREE.Float32BufferAttribute(fac.top, 1));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, facMat);
      // Buildings throw real shadows across the streets on high and ultra.
      mesh.castShadow = quality === 'ultra' || quality === 'high';
      mesh.receiveShadow = true;
      group.add(mesh);
      culled.push({ o: mesh, x, z });
    }
    mk(roofs, roofMat, quality === 'ultra' || quality === 'high', x, z);
  }
  // Cells past the fog line are fog-coloured already: stop drawing them (re-checked a few times a second).
  const cullFar = (atmo.fogFar ?? 1450) + CELL * 0.75;
  let cullT = 0;
  const cullCells = (cam?: THREE.Vector3) => {
    if (!cam) return;
    for (const c of culled) c.o.visible = Math.hypot(c.x - cam.x, c.z - cam.z) < cullFar;
  };
  if (domes.length) {
    const dm = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 }), domes.length);
    domes.forEach((m, i) => { dm.setMatrixAt(i, m); dm.setColorAt(i, domeCol[i]); });
    dm.castShadow = false;
    group.add(dm);
  }
  if (minarets.length) {
    const g = new THREE.BoxGeometry(3, 1, 3);
    g.translate(0, 0.5, 0);
    const mm = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: style.facades[0], roughness: 0.85 }), minarets.length);
    minarets.forEach((m, i) => mm.setMatrixAt(i, m));
    mm.castShadow = false;
    group.add(mm);
  }

  // Use procedural high-detail PBR facadeMat for roadside blocks as well (disable cartoon kit webp override)
  const fmap = null as THREE.Texture | null, flit = null as THREE.Texture | null, frough = null as THREE.Texture | null;
  const rows = 4;
  const TW = (1 / 8).toFixed(6), TH = (1 / rows).toFixed(6);
  const kitMaterial = (repeat: boolean) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: fmap, emissiveMap: flit, emissive: flit ? 0xffffff : 0, emissiveIntensity: lit * 1.4, roughnessMap: frough, roughness: frough ? 1 : 0.8, metalness: 0.05 });
    m.onBeforeCompile = (sh) => {
      const tex = (name: string, uv: string) => (repeat ? `atlasTex( ${name}, ${uv} )` : `texture2D( ${name}, ${uv} )`);
      const sub = (chunk: string, name: string, uv: string) => (THREE.ShaderChunk as Record<string, string>)[chunk].replace(`texture2D( ${name}, ${uv} )`, tex(name, uv));
      if (repeat) {
        // three.js only declares uv1 when a texture samples channel 1, so the tile origin rides in `uvTile`.
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uvTile;\nvarying vec2 vTile;')
          .replace('#include <uv_vertex>', '#include <uv_vertex>\n  vTile = uvTile;');
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vTile;
vec4 atlasTex( sampler2D t, vec2 uv ) {
  vec2 f = fract( uv );
  vec2 a = vec2( vTile.x + f.x * ${TW}, vTile.y - ( 1.0 - f.y ) * ${TH} );
  vec2 g = vec2( ${TW}, ${TH} );
  return textureGrad( t, a, dFdx( uv ) * g, dFdy( uv ) * g );
}`);
      }
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_fragment>', sub('map_fragment', 'map', 'vMapUv'))
        .replace('#include <emissivemap_fragment>', sub('emissivemap_fragment', 'emissiveMap', 'vEmissiveMapUv'))
        .replace('#include <roughnessmap_fragment>', sub('roughnessmap_fragment', 'roughnessMap', 'vRoughnessMapUv'))
        .replace('#include <color_fragment>', `
#if defined( USE_COLOR ) && defined( USE_ROUGHNESSMAP )
  diffuseColor.rgb *= mix( vec3( 1.0 ), vColor, ${tex('roughnessMap', 'vRoughnessMapUv')}.r );
#elif defined( USE_COLOR )
  diffuseColor.rgb *= vColor;
#endif`);
    };
    m.customProgramCacheKey = () => (repeat ? 'facade-kit-rep' : 'facade-kit');
    return m;
  };
  const kitMat = kitMaterial(false), repMat = kitMaterial(true);
  if (blender) {
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
    const city = blender.scene.clone(true);
    city.traverse((o) => {
      const me = o as THREE.Mesh;
      if (!me.isMesh) return;
      const nm = (me.material as THREE.Material).name;
      if (nm === 'facade_rep' && me.geometry.getAttribute('uv1')) me.geometry.setAttribute('uvTile', me.geometry.getAttribute('uv1'));
      me.material = nm === 'facade' ? kitMat : nm === 'facade_rep' ? repMat : plain;
      me.castShadow = false; // Ground texture already has baked soft building shadows
      me.receiveShadow = true;
    });
    group.add(city);
  }

  // ---------- the rest of the city to the horizon (white city on the hills) ----------
  const sprawlN = Math.round(style.sprawl * q);
  if (sprawlN > 0 && !track.closed) {
    // A stage crosses the whole city: the real buildings cover a corridor along the route, so the town around it (and
    // any stretch the map data leaves empty) fills in with blocks along the streets, thinning out up the hills.
    const OCC = 26;
    const occ = new Set<string>();
    for (const [ring] of map.buildings) {
      let cx = 0, cz = 0;
      for (const [x, z] of ring) { cx += x; cz += z; }
      occ.add(`${Math.floor(cx / ring.length / OCC)},${Math.floor(cz / ring.length / OCC)}`);
    }
    const taken = (x: number, z: number) => {
      const ix = Math.floor(x / OCC), iz = Math.floor(z / OCC);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (occ.has(`${ix + dx},${iz + dz}`)) return true;
      return false;
    };
    // Cells within 30 m of the race road anywhere along it (another stretch of the route may pass nearby).
    const RC = 20;
    const nearRoad = new Set<string>();
    for (let i = 0; i < track.n; i += 2) {
      const p = track.points[i], r = track.wallAt(i) + 30;
      for (let dx = -r; dx <= r; dx += RC) for (let dz = -r; dz <= r; dz += RC) nearRoad.add(`${Math.floor((p.x + dx) / RC)},${Math.floor((p.z + dz) / RC)}`);
    }
    // Scaled by the length of the stage (a 25 km run crosses most of a city).
    const want = Math.round(sprawlN * Math.min(6, track.length / 4000));
    const mats: (THREE.Matrix4 & { i: number })[] = [], cols: THREE.Color[] = [];
    const roofMats: (THREE.Matrix4 & { i: number })[] = [], roofCols: THREE.Color[] = [];
    for (let t = 0; t < want * 10 && mats.length < want; t++) {
      const s = rand() * track.length, side = rand() < 0.5 ? -1 : 1;
      // Half of it packed along the route (what the driver sees), the rest a long tail up to 2.6 km for the skyline.
      const near = rand() < 0.55;
      const off = near ? 34 + rand() * 220 : Math.min(2600, 250 + -Math.log(1 - rand() * 0.999) * 520);
      const si = track.indexAt(s);
      const p = track.sample(s, side * (track.wallAt(si) + off));
      if (nearRoad.has(`${Math.floor(p.x / RC)},${Math.floor(p.z / RC)}`)) continue;
      const y = dem(p.x, p.z);
      // Low coastal flats (a seafront district a metre or two up) are built on too; only the water itself is not.
      if (y + map.base < 0.4 || inWater(p.x, p.z) || taken(p.x, p.z) || inGreen(p.x, p.z)) continue;
      if (Math.abs(dem(p.x + 12, p.z) - dem(p.x - 12, p.z)) > 16 || Math.abs(dem(p.x, p.z + 12) - dem(p.x, p.z - 12)) > 16) continue;
      occ.add(`${Math.floor(p.x / OCC)},${Math.floor(p.z / OCC)}`);
      // Stand on the ground as drawn (blended into the road near it), not the raw terrain.
      const gy = Math.min(y, heightAt(p.x, p.z));
      const tg = track.tangents[si];
      const yaw = Math.atan2(tg.x, tg.z) + (rand() < 0.5 ? 0 : Math.PI / 2) + (rand() - 0.5) * 0.25;
      const w = near ? 14 + rand() * 20 : 10 + rand() * 14, d = near ? 14 + rand() * 20 : 10 + rand() * 14;
      const hh = style.sprawlH[0] + Math.pow(rand(), near ? 1.4 : 2) * (style.sprawlH[1] - style.sprawlH[0]);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, gy - 1.5, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(w, hh + 1.5 + (y - gy), d));
      mats.push(Object.assign(m, { i: mats.length }));
      cols.push(new THREE.Color(style.facades[Math.floor(rand() * style.facades.length)]));
      // Tiled and slate towns: a hipped roof on the low blocks too.
      if (hh < 18 && rand() < (PITCH[track.def.id] ?? 0)) {
        const rise = Math.min(6, Math.min(w, d) * 0.28);
        const rm = new THREE.Matrix4().compose(new THREE.Vector3(p.x, y + hh, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(w * 1.04, rise, d * 1.04));
        roofMats.push(Object.assign(rm, { i: roofMats.length }));
        roofCols.push(new THREE.Color(style.roofs[Math.floor(rand() * style.roofs.length)]).multiplyScalar(0.85));
      }
    }
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.45, uv.getY(i) * 0.45);
    const sm = blockMaterial(sprawlTex, warm, lit * 0.45, style.roofs[0]);
    for (const part of chunkByCell(mats, 400)) {
      const inst = new THREE.InstancedMesh(g, sm, part.length);
      part.forEach((m, j) => { inst.setMatrixAt(j, m); inst.setColorAt(j, cols[m.i]); });
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      group.add(inst);
      const c = inst.boundingSphere!.center;
      culled.push({ o: inst, x: c.x, z: c.z });
    }
    if (roofMats.length) {
      const rg = hipRoofUnit(), rmat = new THREE.MeshStandardMaterial({ roughness: 0.82 });
      for (const part of chunkByCell(roofMats, 400)) {
        const inst = new THREE.InstancedMesh(rg, rmat, part.length);
        part.forEach((m, j) => { inst.setMatrixAt(j, m); inst.setColorAt(j, roofCols[m.i]); });
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        group.add(inst);
        const c = inst.boundingSphere!.center;
        culled.push({ o: inst, x: c.x, z: c.z });
      }
    }
  } else if (sprawlN > 0) {
    const mats: THREE.Matrix4[] = [], cols: THREE.Color[] = [];
    const maxR = Math.min(map.terrain.extent / 2 - 200, 4200);
    for (let t = 0; t < sprawlN * 8 && mats.length < sprawlN; t++) {
      const x = (rand() * 2 - 1) * maxR, z = (rand() * 2 - 1) * maxR;
      if (Math.max(Math.abs(x), Math.abs(z)) < bmax + 20) continue;
      const r = Math.hypot(x, z);
      if (rand() > 1 / (1 + Math.max(0, r - bmax) / 900)) continue;
      const y = dem(x, z);
      if (y + map.base < 1.5 || inWater(x, z)) continue;
      if (Math.abs(dem(x + 12, z) - dem(x - 12, z)) > 14 || Math.abs(dem(x, z + 12) - dem(x, z - 12)) > 14) continue;
      const w = 8 + rand() * 16, d = 8 + rand() * 16, hh = style.sprawlH[0] + Math.pow(rand(), 2) * (style.sprawlH[1] - style.sprawlH[0]);
      mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 1.5, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI), new THREE.Vector3(w, hh + 1.5, d)));
      cols.push(new THREE.Color(style.facades[Math.floor(rand() * style.facades.length)]));
    }
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.translate(0, 0.5, 0);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.45, uv.getY(i) * 0.45);
    const sm = blockMaterial(sprawlTex, warm, lit, style.roofs[0]);
    const inst = new THREE.InstancedMesh(g, sm, mats.length);
    mats.forEach((m, i) => { inst.setMatrixAt(i, m); inst.setColorAt(i, cols[i]); });
    inst.receiveShadow = true;
    group.add(inst);
  }

  // ---------- side streets on a stage: real asphalt with pale pavements, over the whole route ----------
  // (On a circuit they are painted into the ground texture; a stage's city is far too big for one texture.)
  if (!track.closed && quality !== 'low') {
    const RC = 20;
    const nearRoad = new Set<string>();
    for (let i = 0; i < track.n; i += 2) {
      const p = track.points[i], r = track.wallAt(i) + 8;
      for (let dx = -r; dx <= r; dx += RC) for (let dz = -r; dz <= r; dz += RC) nearRoad.add(`${Math.floor((p.x + dx) / RC)},${Math.floor((p.z + dz) / RC)}`);
    }
    const offRace = (x: number, z: number) => {
      if (!nearRoad.has(`${Math.floor(x / RC)},${Math.floor(z / RC)}`)) return true;
      const h = track.query(x, z);
      return Math.abs(h.lateral) > track.wallAt(h.index) + 2.5;
    };
    const full = quality !== 'medium';
    const asphalt = new THREE.Color(0x3b3f46), walk = new THREE.Color(style.ground).multiplyScalar(0.92);
    const sc = new Map<string, { x: number; z: number; pos: number[]; col: number[] }>();
    const push = (b: { pos: number[]; col: number[] }, c: THREE.Color, ...v: number[]) => { for (let i = 0; i < v.length; i += 3) { b.pos.push(v[i], v[i + 1], v[i + 2]); b.col.push(c.r, c.g, c.b); } };
    for (const [w, pts] of map.roads) {
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, az] = pts[k], [bx, bz] = pts[k + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.5) continue;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        const steps = Math.max(1, Math.ceil(len / 25));
        for (let j = 0; j < steps; j++) {
          const f0 = j / steps, f1 = (j + 1) / steps;
          const x0 = ax + (bx - ax) * f0, z0 = az + (bz - az) * f0, x1 = ax + (bx - ax) * f1, z1 = az + (bz - az) * f1;
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
          if (!offRace(mx, mz) || inWater(mx, mz)) continue;
          // Close to the race road the ground is exact; further out the coarser ground mesh can bulge over a street,
          // so it rides a little higher there (invisible at that distance).
          const lift = nearRoad.has(`${Math.floor(mx / RC)},${Math.floor(mz / RC)}`) ? 0.12 : 0.7;
          const y0 = heightAt(x0, z0) + lift, y1 = heightAt(x1, z1) + lift;
          const key = `${Math.floor(mx / 400)},${Math.floor(mz / 400)}`;
          let b = sc.get(key);
          if (!b) sc.set(key, (b = { x: (Math.floor(mx / 400) + 0.5) * 400, z: (Math.floor(mz / 400) + 0.5) * 400, pos: [], col: [] }));
          const band = (a: number, c: number, col: THREE.Color, dy = 0) => push(b!, col,
            x0 + nx * a, y0 + dy, z0 + nz * a, x1 + nx * a, y1 + dy, z1 + nz * a, x1 + nx * c, y1 + dy, z1 + nz * c,
            x0 + nx * a, y0 + dy, z0 + nz * a, x1 + nx * c, y1 + dy, z1 + nz * c, x0 + nx * c, y0 + dy, z0 + nz * c);
          const hw = w / 2;
          if (full) { band(-hw - 1.6, -hw, walk); band(hw, hw + 1.6, walk); }
          band(-hw, hw, asphalt, 0.02);
        }
      }
    }
    const stMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (const b of sc.values()) {
      if (!b.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, stMat);
      m.receiveShadow = true;
      group.add(m);
      culled.push({ o: m, x: b.x, z: b.z });
    }
  }

  // ---------- historic walls (medina ramparts, old city walls) on the real terrain ----------
  if (map.walls.length) {
    const brick = track.def.id === 'marrakech' ? 0xc9784f : 0xb8ad98;
    const wallMat = new THREE.MeshStandardMaterial({ color: brick, roughness: 0.95 });
    const H = 6, W = 2.4;
    const body: THREE.Matrix4[] = [], merlons: THREE.Matrix4[] = [], towers: THREE.Matrix4[] = [];
    for (const line of map.walls) {
      let run = 0;
      for (let i = 0; i + 1 < line.length; i++) {
        const [ax, az] = line[i], [bx, bz] = line[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 0.5) continue;
        const yaw = Math.atan2(bx - ax, bz - az);
        const steps = Math.max(1, Math.ceil(len / 6));
        for (let k = 0; k < steps; k++) {
          const t0 = k / steps, t1 = (k + 1) / steps;
          const x = ax + (bx - ax) * (t0 + t1) / 2, z = az + (bz - az) * (t0 + t1) / 2;
          const hq = track.query(x, z);
          if (Math.abs(hq.lateral) < track.wallAt(hq.index) + 2) continue; // gate gaps where the circuit passes
          const y = dem(x, z);
          const seg = len / steps;
          body.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(W, H + 2, seg + 0.05)));
          for (const side of [-1, 1]) for (let m = 0; m < Math.max(1, Math.round(seg / 2.2)); m++) {
            const f = (m + 0.5) / Math.max(1, Math.round(seg / 2.2)) - 0.5;
            const ox = Math.sin(yaw) * f * seg + Math.cos(yaw) * side * (W / 2 - 0.3), oz = Math.cos(yaw) * f * seg - Math.sin(yaw) * side * (W / 2 - 0.3);
            merlons.push(new THREE.Matrix4().compose(new THREE.Vector3(x + ox, y + H, z + oz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(0.6, 1.2, 1.1)));
          }
          run += seg;
          if (run > 140) {
            run = 0;
            towers.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y - 2, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(W * 1.9, H + 6, W * 1.9)));
          }
        }
      }
    }
    const unit = new THREE.BoxGeometry(1, 1, 1);
    unit.translate(0, 0.5, 0);
    for (const [ms, mat] of [[body, wallMat], [merlons, wallMat], [towers, wallMat]] as const) {
      if (!ms.length) continue;
      const im = new THREE.InstancedMesh(unit, mat, ms.length);
      ms.forEach((m, i) => im.setMatrixAt(i, m));
      im.castShadow = true;
      im.receiveShadow = true;
      group.add(im);
    }
  }

  // ---------- landmarks at their real places ----------
  const HERO: Record<string, string> = {
    'maqam-echahid': 'hero/maqam_echahid.glb', 'eiffel-tower': 'hero/lm_eiffel.glb', 'tokyo-tower': 'hero/lm_tokyo_tower.glb', 'big-ben': 'hero/lm_big_ben.glb',
    colosseum: 'hero/lm_colosseum.glb', siegestor: 'hero/lm_siegestor.glb', 'kingdom-centre': 'hero/lm_kingdom_centre.glb',
  };
  for (const m of marks) {
    if (!m.lm) continue;
    const hero = HERO[m.name] ? await loadGLB(HERO[m.name]).then((g) => g.scene.clone(true)).catch(() => null) : null;
    const o = hero ?? m.lm.obj;
    // Summit landmarks (a fort on a peak) sit on the true top of the hill near their mapped point.
    if (m.name === 'yemma-gouraya') {
      let bx = m.x, bz = m.z, bh = dem(m.x, m.z);
      for (let dx = -1500; dx <= 1500; dx += 60) for (let dz = -1500; dz <= 1500; dz += 60) {
        const h = dem(m.x + dx, m.z + dz);
        if (h > bh) { bh = h; bx = m.x + dx; bz = m.z + dz; }
      }
      m.x = bx; m.z = bz;
    }
    o.position.set(m.x, dem(m.x, m.z) - 0.5, m.z);
    // Line the model up with the real footprint it replaces (principal axis of the largest building on the plot).
    if (m.lm.clear > 0) {
      let best: XZ[] | null = null, bestA = 0;
      for (const [ring] of map.buildings) {
        let cx = 0, cz = 0;
        for (const [x, z] of ring) { cx += x; cz += z; }
        if (Math.hypot(cx / ring.length - m.x, cz / ring.length - m.z) > m.lm.clear) continue;
        let a = 0;
        for (let i = 0; i < ring.length; i++) { const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length]; a += ax * bz - bx * az; }
        if (Math.abs(a) > bestA) { bestA = Math.abs(a); best = ring; }
      }
      if (best) {
        let mx = 0, mz = 0;
        for (const [x, z] of best) { mx += x; mz += z; }
        mx /= best.length; mz /= best.length;
        let sxx = 0, szz = 0, sxz = 0;
        for (const [x, z] of best) { sxx += (x - mx) ** 2; szz += (z - mz) ** 2; sxz += (x - mx) * (z - mz); }
        const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
        o.rotation.y = Math.atan2(-Math.sin(ang), Math.cos(ang));
      }
    }
    o.traverse((c) => {
      const me = c as THREE.Mesh;
      if (!me.isMesh) return;
      me.castShadow = true;
      const far = Math.hypot(m.x, m.z) > 1500;
      // Floodlit monuments at dusk; distant ones stay crisp through the haze, like a skyline icon.
      if (lit > 0 || far) {
        const mm = (me.material as THREE.MeshStandardMaterial).clone();
        // Only lit materials take a glow (a basic-material light beam has no emissive uniform: setting one crashes the renderer).
        if (lit > 0 && 'emissiveIntensity' in mm && !mm.transparent && !me.userData.ownGlow) { mm.emissive = mm.color.clone().multiplyScalar(0.35); mm.emissiveIntensity = lit; }
        if (far) mm.fog = false;
        // A lit-from-inside shell (the cushion arena) glows on its own map at dusk.
        if (lit > 0 && me.userData.ownGlow && 'emissiveIntensity' in mm) mm.emissiveIntensity = 0.25 + lit * 0.9;
        me.material = mm;
      }
    });
    group.add(o);
    const spin: THREE.Object3D[] = [], spinY: THREE.Object3D[] = [];
    const blink: THREE.Object3D[] = [];
    o.traverse((c) => { if (c.userData.spin) spin.push(c); if (c.userData.spinY) spinY.push(c); if (c.userData.blink) blink.push(c); });
    if (spin.length) tick.push((_, t) => { for (const s of spin) s.rotation.z = t * s.userData.spin; });
    if (spinY.length) tick.push((_, t) => { for (const s of spinY) s.rotation.y = t * s.userData.spinY; });
    // Aviation beacons: on for the first third of each period.
    if (blink.length) tick.push((_, t) => { for (const b of blink) b.visible = (t % b.userData.blink) < b.userData.blink * 0.34; });
  }
  const port = marks.find((m) => m.name === 'port-cranes');
  if (port) {
    // Cranes face the water along the quay; containers stack on the quay behind them.
    let sea = 0;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      if (inWater(port.x + Math.cos(ang) * 120, port.z + Math.sin(ang) * 120)) { sea = ang; break; }
    }
    const cranes = await glbInstances('hero/port_crane.glb', 5).catch(() => null);
    if (cranes) {
      const along = new THREE.Vector3(-Math.sin(sea), 0, Math.cos(sea));
      for (let k = 0; k < 5; k++) {
        const x = port.x + along.x * (k - 2) * 42, z = port.z + along.z * (k - 2) * 42;
        cranes.set(k, M4(new THREE.Vector3(x, dem(x, z), z), -sea));
      }
      cranes.commit();
      group.add(cranes.group);
    } else {
      const c = portCranes(5);
      c.position.set(port.x, dem(port.x, port.z), port.z);
      c.rotation.y = -sea - Math.PI / 2;
      group.add(c);
    }
    const cont: THREE.Matrix4[] = [], ccol: THREE.Color[] = [];
    const palette = [0xd23b2b, 0x1f6bd9, 0x2fa84f, 0x06b6d4, 0x8a3fd9, 0xe8e8e8, 0x1f9a9a, 0xe0602a];
    const quay = map.areas.filter(([k]) => k === 'pier' || k === 'paved').map(([, r]) => r);
    for (let t = 0; t < 4000 && cont.length < 420 * q + 60; t++) {
      const x = port.x + (rand() * 2 - 1) * 420, z = port.z + (rand() * 2 - 1) * 420;
      if (inWater(x, z) || blocked(x, z, 2) || !quay.some((r) => pointInPoly(x, z, r))) continue;
      const hq = track.query(x, z);
      if (Math.abs(hq.lateral) < track.wallAt(hq.index) + 6) continue;
      const yaw = -sea + (rand() < 0.5 ? 0 : Math.PI / 2);
      const stack = 1 + Math.floor(rand() * 4), y0 = dem(x, z);
      for (let s = 0; s < stack; s++) {
        cont.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y0 + 1.3 + s * 2.6, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1)));
        ccol.push(new THREE.Color(palette[Math.floor(rand() * palette.length)]));
      }
    }
    if (cont.length) {
      // The Blender container is 12 m along its local x; game stacks were laid out along z.
      const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, -1.3, 0);
      const cm = await glbInstances('hero/container.glb', cont.length, 'paint', 160);
      cont.forEach((m, i) => { cm.set(i, m.clone().multiply(turn)); cm.color(i, ccol[i]); });
      cm.commit();
      group.add(cm.group);
    }
  }

  // ---------- harbour boats ----------
  if (hasSea) {
    const boats: THREE.Matrix4[] = [], bcol: THREE.Color[] = [], base: { p: THREE.Vector3; yaw: number; ph: number }[] = [];
    // Moorings near the shore, the ones closest to the circuit first (so racers see the harbour).
    const spots: { x: number; z: number; d: number }[] = [];
    for (let t = 0; t < 9000 && spots.length < 400; t++) {
      const x = (rand() * 2 - 1) * (R + 300), z = (rand() * 2 - 1) * (R + 300);
      if (dem(x, z) > seaY - 0.8) continue;
      let shore = false;
      for (let a = 0; a < 8 && !shore; a++) for (const d of [30, 70, 140]) if (dem(x + Math.cos(a * 0.785) * d, z + Math.sin(a * 0.785) * d) > seaY + 0.5) { shore = true; break; }
      if (!shore) continue;
      const hq = track.query(x, z);
      spots.push({ x, z, d: Math.abs(hq.lateral) - track.wallAt(hq.index) });
    }
    spots.sort((a, b) => a.d - b.d);
    const want = Math.round(70 * q + 10);
    const chosen = [...spots.slice(0, Math.round(want * 0.65)), ...spots.slice(Math.round(want * 0.65)).filter(() => rand() < 0.15)].slice(0, want);
    for (const sp of chosen) {
      base.push({ p: new THREE.Vector3(sp.x, seaY + 0.2, sp.z), yaw: rand() * Math.PI * 2, ph: rand() * 10 });
      boats.push(new THREE.Matrix4());
      bcol.push(new THREE.Color([0xffffff, 0x2f6bd9, 0x1f9a6a, 0xd23b2b, 0x38bdf8][Math.floor(rand() * 5)]));
    }
    if (base.length) {
      // Fishing boats (four liveries) and a few rowboats, modelled in Blender; they bob on the swell.
      const kinds = ['fishing_boat_blue', 'fishing_boat_green', 'fishing_boat_red', 'fishing_boat_white', 'rowboat'];
      const pick = base.map(() => (rand() < 0.15 ? 4 : Math.floor(rand() * 4)));
      const sets = await Promise.all(kinds.map((k, ki) => glbInstances(`hero/${k}.glb`, pick.filter((p) => p === ki).length)));
      const slot = pick.map((p, i) => pick.slice(0, i).filter((q) => q === p).length);
      const q4 = new THREE.Quaternion(), e = new THREE.Euler(), m4 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), pp = new THREE.Vector3();
      const place = (time: number) => {
        base.forEach((b, i) => {
          e.set(Math.sin(time * 1.1 + b.ph) * 0.05, b.yaw, Math.cos(time * 0.9 + b.ph) * 0.04);
          q4.setFromEuler(e);
          pp.copy(b.p); pp.y += Math.sin(time * 1.3 + b.ph) * 0.15;
          m4.compose(pp, q4, one);
          sets[pick[i]].set(slot[i], m4);
        });
        for (const st of sets) for (const me of st.meshes) me.instanceMatrix.needsUpdate = true;
      };
      place(0);
      for (const st of sets) { st.commit(); group.add(st.group); }
      // Ferries moored out in the harbour.
      const ferry = await glbInstances('hero/ferry.glb', 2).catch(() => null);
      if (ferry) {
        let n = 0;
        for (let t = 0; t < 3000 && n < 2; t++) {
          const x = (rand() * 2 - 1) * (R + 600), z = (rand() * 2 - 1) * (R + 600);
          if (dem(x, z) > seaY - 4) continue;
          let clear = true;
          for (let a = 0; a < 8 && clear; a++) for (const d of [60, 120]) if (dem(x + Math.cos(a * 0.785) * d, z + Math.sin(a * 0.785) * d) > seaY - 1) clear = false;
          if (!clear) continue;
          ferry.set(n++, M4(new THREE.Vector3(x, seaY - 1.5, z), rand() * Math.PI * 2));
        }
        for (let k = n; k < 2; k++) ferry.set(k, new THREE.Matrix4().makeScale(0, 0, 0));
        ferry.commit();
        group.add(ferry.group);
      }
    }
  }

  // ---------- trees: real street trees and parks, palms along the circuit ----------
  const models = TREE_MODELS[style.trees];
  const byModel = new Map<string, THREE.Matrix4[]>();
  // Beyond 32 m from the barrier trees use low-detail versions; beyond 90 m they cast no shadows either.
  const LOD: Record<string, string> = {
    'hero/palm.glb': 'hero/palm_lo.glb', 'hero/palm_b.glb': 'hero/palm_lo.glb', 'hero/tree_broad.glb': 'hero/tree_broad_lo.glb',
    'hero/tree_broad_b.glb': 'hero/tree_broad_lo.glb', 'hero/tree_tropical.glb': 'hero/tree_broad_lo.glb', 'hero/tree_cypress.glb': 'hero/tree_cypress_lo.glb',
    'hero/tree_acacia.glb': 'hero/tree_acacia_lo.glb',
  };
  const impostorSet = IMPOSTOR_TREES[style.trees];
  const impostorSpots = new Map<string, TreeSpot[]>();
  const plant = (x: number, z: number, scale = 1) => {
    if (impostorSet) {
      const [name, h0, h1] = impostorSet[Math.floor(rand() * impostorSet.length)];
      if (!impostorSpots.has(name)) impostorSpots.set(name, []);
      impostorSpots.get(name)!.push({ x, y: heightAt(x, z) - 0.1, z, yaw: rand() * Math.PI * 2, height: (h0 + rand() * (h1 - h0)) * scale });
      return;
    }
    const [hi, a, b] = models[Math.floor(rand() * models.length)];
    const hq = track.query(x, z);
    const d = Math.abs(hq.lateral) - track.wallAt(hq.index);
    const key = d > 90 ? `${LOD[hi] ?? hi}|far` : d > 32 ? (LOD[hi] ?? hi) : hi;
    const m = M4(new THREE.Vector3(x, heightAt(x, z) - 0.1, z), rand() * Math.PI * 2, (a + rand() * (b - a)) * scale);
    if (!byModel.has(key)) byModel.set(key, []);
    byModel.get(key)!.push(m);
  };
  const clearOfTrack = (x: number, z: number, pad: number) => {
    const h = track.query(x, z);
    return Math.abs(h.lateral) > track.wallAt(h.index) + pad;
  };
  // Roadside fill: line every stretch the real map leaves bare (street-front blocks or the country's nature).
  const fillHit = fillRoadside({
    track, rand, group, quality: q, facades: style.facades, roofs: style.roofs, shutters: !!style.shutters,
    wallMat: facMat,
    ground: heightAt,
    plant,
    green: (x, z) => maskAt(x, z, 0),
    free: (x, z) => {
      if (Math.max(Math.abs(x), Math.abs(z)) > R - 10 || blocked(x, z, 0) || inWater(x, z) || maskAt(x, z, 2)) return false;
      for (const m of marks) if (m.lm && Math.hypot(x - m.x, z - m.z) < Math.max(m.lm.clear, 30) + 25) return false;
      if (port && Math.hypot(x - port.x, z - port.z) < 260) return false;
      return clearOfTrack(x, z, 3.5);
    },
  }, FILL[track.def.id] ?? { biome: 'city', h: [10, 22], rows: 2 });
  const treeCap = Math.round(1400 * q);
  let trees = 0;
  if (style.trees !== 'none') {
    for (const [x, z] of map.trees) {
      if (trees >= treeCap * 0.6) break;
      if (Math.max(Math.abs(x), Math.abs(z)) > R - 10 || blocked(x, z, 0) || inWater(x, z) || !clearOfTrack(x, z, 2) || fillHit(x, z)) continue;
      plant(x, z); trees++;
    }
    const green = map.areas.filter(([k]) => k === 'park' || k === 'forest').map(([, r]) => r);
    for (let t = 0; t < treeCap * 6 && trees < treeCap && green.length; t++) {
      const ring = green[Math.floor(rand() * green.length)];
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const x = x0 + rand() * (x1 - x0), z = z0 + rand() * (z1 - z0);
      if (Math.max(Math.abs(x), Math.abs(z)) > R - 10 || !pointInPoly(x, z, ring) || blocked(x, z, 0) || !clearOfTrack(x, z, 2) || fillHit(x, z)) continue;
      plant(x, z); trees++;
    }
    // A stage: parks and woods along the rest of the route get their trees too (within sight of the road).
    if (!track.closed && greenRings.length) {
      const cap = Math.round(1600 * q);
      let n = 0;
      for (let t = 0; t < cap * 8 && n < cap; t++) {
        const s0 = rand() * track.length, side = rand() < 0.5 ? -1 : 1;
        const si = track.indexAt(s0);
        const p = track.sample(s0, side * (track.wallAt(si) + 8 + rand() * 160));
        if (Math.max(Math.abs(p.x), Math.abs(p.z)) < R - 10 || !inGreen(p.x, p.z) || inWater(p.x, p.z) || !clearOfTrack(p.x, p.z, 4)) continue;
        plant(p.x, p.z); n++;
      }
    }
  }
  // Promenade: natural boulevard tree spacing well clear of the circuit barriers.
  if (style.trees !== 'none') {
    for (let s = 0; s < track.length; s += 42) {
      for (const side of [-1, 1]) {
        const i = track.indexAt(s);
        const p = track.sample(s, side * (track.wallAt(i) + 6.2));
        if (blocked(p.x, p.z, 1) || inWater(p.x, p.z) || !clearOfTrack(p.x, p.z, 4.5) || fillHit(p.x, p.z)) continue;
        plant(p.x, p.z);
      }
    }
  }
  for (const [name, spots] of impostorSpots) group.add(impostorTrees(name, spots));
  await Promise.all([...byModel].map(async ([key, ms]) => {
    const [model, far] = key.split('|');
    const g = await instanceProp(model, ms, 140);
    if (far) g.traverse((o) => { o.castShadow = false; });
    group.add(g);
  }));

  // ---------- ornate street lamps along both sides of the circuit ----------
  {
    const spots: THREE.Matrix4[] = [];
    // In a storm half the posts are gone dark (a sparser row, dimmer heads): pools of light with black between them.
    const stormy = !!atmo.storm;
    for (let s = 0; s < track.length; s += stormy ? 41 : 23) {
      for (const side of [-1, 1]) {
        const i = track.indexAt(s);
        const p = track.sample(s, side * (track.wallAt(i) + 1.3));
        if (blocked(p.x, p.z, 0) || inWater(p.x, p.z) || !clearOfTrack(p.x, p.z, 0.9)) continue;
        const t = track.tangents[i];
        spots.push(M4(new THREE.Vector3(p.x, heightAt(p.x, p.z), p.z), Math.atan2(t.x, t.z)));
      }
    }
    const lamps = await glbInstances('hero/lamp_ornate.glb', spots.length, undefined, 160).catch(() => null);
    if (lamps) {
      spots.forEach((m, i) => lamps.set(i, m));
      lamps.commit();
      for (const me of lamps.meshes) {
        const mm = me.material as THREE.MeshStandardMaterial;
        if (mm.emissive && mm.emissive.getHex() !== 0) { const c = mm.clone(); c.emissiveIntensity = lit > 0 ? (stormy ? 1.25 : 2.2) : 0.2; me.material = c; }
      }
      group.add(lamps.group);
    }
  }

  // ---------- Grand Prix dressing: sponsor boards on the low barriers (no fences: the city stays in view), crowds ----------
  {
    // Black boards, white lettering: "<PLACE> GP" alternating with RASERZ, the country's colours as a thin stripe.
    const [bc, bg] = canvas(2048, 128);
    const seg = 2048 / 2;
    const fl = style.flag;
    bg.fillStyle = '#0b0b0d'; bg.fillRect(0, 0, 2048, 128);
    fl.forEach((c, i) => { bg.fillStyle = c; bg.fillRect((i * 2048) / fl.length, 112, 2048 / fl.length + 1, 16); });
    bg.fillStyle = '#ffffff'; bg.fillRect(seg - 3, 14, 6, 86);
    bg.font = '800 74px "Barlow Semi Condensed", system-ui, sans-serif';
    bg.textAlign = 'center'; bg.textBaseline = 'middle';
    bg.fillText(`${style.gp} GP`, seg / 2, 60);
    bg.font = '800 70px "Barlow Semi Condensed", system-ui, sans-serif';
    bg.fillText('R A S E R Z', seg * 1.5, 60);
    const banner = tex(bc);
    const bm = new THREE.MeshStandardMaterial({ map: banner, roughness: 0.55, emissive: 0xffffff, emissiveMap: banner, emissiveIntensity: lit > 0 ? 0.35 : 0.05, polygonOffset: true, polygonOffsetFactor: -1 });
    // Sponsor boards only around the start and the finish: the rest of the route is an open street.
    const nearLine = (i: number) => {
      const d = track.dist[i];
      return track.closed ? Math.min(d, track.length - d) < 220 : (d > track.startS - 40 && d < track.startS + 220) || (d > track.finishS - 220 && d < track.finishS + 40);
    };
    for (const side of [-1, 1]) group.add(new THREE.Mesh(wallStrip(track, (i) => side * (track.wallAt(i) - 0.15), 0.25, 0.73, 13, side < 0, side > 0, nearLine), bm));
  }

  if (style.hillLights && lit > 0) group.add(hillVillages(style.hillLights, dem, seaY, track.def.id));

  return {
    group,
    heightAt,
    update(dt, time, cam) {
      for (const m of waterMats) { m.normalMap!.offset.x = time * 0.004; m.normalMap!.offset.y = time * 0.006; }
      for (const f of tick) f(dt, time);
      cullT -= dt;
      if (cullT <= 0) { cullT = 0.25; cullCells(cam); }
    },
  };
}

/**
 * Hamlets clinging to the hillsides: clusters of warm window lights on the real slopes (60-520 m up), drawn as one
 * cloud of points that stays bright through the rain haze.
 */
function hillVillages(count: number, dem: (x: number, z: number) => number, seaY: number, id: string): THREE.Points {
  let seed = 11;
  for (const ch of id) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const pos: number[] = [], col: number[] = [];
  const warm = [new THREE.Color(0xffb35c), new THREE.Color(0xffd08a), new THREE.Color(0xe8f0ff)];
  let made = 0;
  for (let tries = 0; tries < 4000 && made < count; tries++) {
    const a = rnd() * Math.PI * 2, r = 700 + rnd() * 4200;
    // dem() is the world height; seaY the world height of the sea surface.
    const cx = Math.sin(a) * r, cz = Math.cos(a) * r, ch = dem(cx, cz) - seaY;
    if (ch < 60 || ch > 520) continue;
    made++;
    const n = 18 + Math.floor(rnd() * 40);
    for (let i = 0; i < n; i++) {
      const x = cx + (rnd() - 0.5) * 260, z = cz + (rnd() - 0.5) * 260;
      const y = dem(x, z);
      if (y - seaY < 40) continue;
      pos.push(x, y + 3 + rnd() * 6, z);
      const c = warm[rnd() < 0.82 ? (rnd() < 0.6 ? 0 : 1) : 2].clone().multiplyScalar(0.55 + rnd() * 0.6);
      col.push(c.r, c.g, c.b);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const dot = document.createElement('canvas');
  dot.width = dot.height = 32;
  const g = dot.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  const mat = new THREE.PointsMaterial({
    size: 7, sizeAttenuation: true, vertexColors: true, map: new THREE.CanvasTexture(dot), transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  return pts;
}

/** A tiling ground detail (14 m): soil, worn grass and grit, multiplied by the vertex colours of the land. */
function detailTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  g.fillStyle = '#d9d9d9';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    const x = rnd() * 256, y = rnd() * 256, r = 10 + rnd() * 34, v = 190 + Math.floor(rnd() * 60);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${v},${v},${v},0.55)`);
    grd.addColorStop(1, `rgba(${v},${v},${v},0)`);
    g.fillStyle = grd;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { g.save(); g.translate(ox, oy); g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); }
  }
  for (let i = 0; i < 9000; i++) { const v = rnd() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${0.04 + rnd() * 0.08})`; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Steep ground is not bare city soil: slopes turn to the place's scrub and maquis (its land colour), darker on cliffs. */
function scrubSlopes(g: THREE.BufferGeometry, land: number): void {
  const nrm = g.getAttribute('normal') as THREE.BufferAttribute, col = g.getAttribute('color') as THREE.BufferAttribute;
  const scrub = new THREE.Color(land).multiplyScalar(0.82), c = new THREE.Color();
  for (let i = 0; i < nrm.count; i++) {
    const steep = 1 - THREE.MathUtils.smoothstep(nrm.getY(i), 0.72, 0.93);
    if (steep <= 0) continue;
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).lerp(scrub, steep * 0.85);
    col.setXYZ(i, c.r, c.g, c.b);
  }
  col.needsUpdate = true;
}

/** City-fill blocks: the facade texture mapped in world metres (one bay per 3.2 m, whatever the block's size), so a
 *  large block gets more windows rather than bigger ones, and flat roofs in the city's roof colour (not windows). */
function blockMaterial(tex: { map: THREE.Texture; lit: THREE.Texture }, warm: THREE.Color, lit: number, roof: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: tex.map, emissiveMap: tex.lit, emissive: warm, emissiveIntensity: lit, roughness: 0.85 });
  const roofCol = new THREE.Color(roof);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uRoof = { value: roofCol };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBlockN;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 wn = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vBlockN = wn;
          vec2 t = normalize(vec2(wn.z, -wn.x) + vec2(1e-5));
          vec2 wuv = abs(wn.y) > 0.5 ? wp.xz / 25.6 : vec2(dot(wp.xz, t), wp.y) / 25.6;
          #ifdef USE_MAP
            vMapUv = wuv;
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = wuv;
          #endif
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBlockN;\nuniform vec3 uRoof;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        if (vBlockN.y > 0.5) diffuseColor.rgb = uRoof;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vBlockN.y > 0.5) totalEmissiveRadiance = vec3(0.0);`);
  };
  m.customProgramCacheKey = () => 'city-block';
  return m;
}

/** Share of low-rise buildings with pitched roofs, by place (tiled and slate towns; flat-roofed cities none). */
const PITCH: Record<string, number> = {
  autobahn: 0.85, london: 0.6, bergen: 0.95, colosseum: 0.75, 'costa-brava': 0.6, istanbul: 0.55, rocky: 0.95, queenstown: 0.9,
  riviera: 0.25, cape: 0.35, 'buenos-aires': 0.15, bejaia: 0.5, algiers: 0.08, tokyo: 0.35, seoul: 0.3, shanghai: 0.15,
  simien: 0.4, steppe: 0.2, fiesta: 0.2, rio: 0.25, monaco: 0.4, mumbai: 0.15, singapore: 0.1, 'new-york': 0.05, jungle: 0.5, outback: 0.6,
};

/** True when a footprint is close to convex (its area is most of its hull's): simple hip roofs fit it. */
function nearlyConvex(ring: XZ[]): boolean {
  const area = (r: XZ[]) => { let a = 0; for (let i = 0; i < r.length; i++) { const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length]; a += ax * bz - bx * az; } return Math.abs(a) / 2; };
  const pts = [...ring].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: XZ, a: XZ, b: XZ) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: XZ[] = [], hi: XZ[] = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of [...pts].reverse()) { while (hi.length >= 2 && cross(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  const hull = lo.slice(0, -1).concat(hi.slice(0, -1));
  const ha = area(hull);
  return ha > 1 && area(ring) / ha > 0.86;
}

/** A hipped roof over a footprint: a ridge along its long axis (a point for a square plan), every eave edge sloping up
 *  to it at `pitch` (rise over run). Triangles go into the roof buffer, facing up. */
function hipRoof(ring: XZ[], top: number, pitch: number, col: THREE.Color, out: { pos: number[]; col: number[] }): void {
  let cx = 0, cz = 0;
  for (const [x, z] of ring) { cx += x; cz += z; }
  cx /= ring.length; cz /= ring.length;
  let sxx = 0, szz = 0, sxz = 0;
  for (const [x, z] of ring) { sxx += (x - cx) ** 2; szz += (z - cz) ** 2; sxz += (x - cx) * (z - cz); }
  const ang = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const [x, z] of ring) {
    const u = (x - cx) * ux + (z - cz) * uz, v = (x - cx) * vx + (z - cz) * vz;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const hw = (v1 - v0) / 2, vc = (v0 + v1) / 2;
  const r0 = Math.min(u0 + hw, (u0 + u1) / 2), r1 = Math.max(u1 - hw, (u0 + u1) / 2);
  const rise = Math.min(6, hw * pitch), ry = top + rise;
  const ridge = (x: number, z: number): [number, number] => {
    const u = THREE.MathUtils.clamp((x - cx) * ux + (z - cz) * uz, r0, r1);
    return [cx + ux * u + vx * vc, cz + uz * u + vz * vc];
  };
  const tri = (a: number[], b: number[], c: number[], k: number) => {
    // Face up: flip if the normal points down.
    const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
    const order = ny > 0 ? [a, b, c] : [a, c, b];
    for (const p of order) { out.pos.push(p[0], p[1], p[2]); out.col.push(col.r * k, col.g * k, col.b * k); }
  };
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    const [rax, raz] = ridge(ax, az), [rbx, rbz] = ridge(bx, bz);
    // A little eave overhang and a slightly varied tile shade per slope.
    const k = 0.92 + ((i * 37) % 7) * 0.02;
    const A = [ax, top, az], B = [bx, top, bz], RA = [rax, ry, raz], RB = [rbx, ry, rbz];
    tri(A, B, RB, k);
    if (Math.hypot(rax - rbx, raz - rbz) > 0.05) tri(A, RB, RA, k);
  }
}

/** A unit hipped roof over the square [-0.5, 0.5]² from y 0 to 1: a short ridge along x, four slopes. */
function hipRoofUnit(): THREE.BufferGeometry {
  const r = 0.18;
  const v = [
    [-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [-r, 1, 0], [r, 1, 0],
  ];
  const f = [[0, 5, 1], [0, 4, 5], [1, 5, 2], [2, 5, 4], [2, 4, 3], [3, 4, 0]];
  const pos: number[] = [];
  for (const [a, b, c] of f) for (const k of [a, b, c]) pos.push(...v[k]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
