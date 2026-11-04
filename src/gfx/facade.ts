// Building facades, drawn per pixel instead of from one shared texture: every building gets its own bay width,
// storey height, window style and wall material from its city's architecture (Haussmann stone, London brick,
// Mediterranean stucco with shutters, modern ribbon windows, glass curtain walls), real CC0 wall surfaces
// (Poly Haven), windows that look into lit rooms (interior mapping), shopfronts at street level, and
// glass that takes the sky and city reflections from the environment.
//
// Geometry contract (cityView): walls carry `aFacUv` = (metres along the facade, metres above the building
// base), `aFac` = (seed 0..1, style, storey height, ground-floor height), `aTop` = wall height in metres, and a
// vertex colour tint.
import * as THREE from 'three';

export const FACADE = { MED: 0, HAUSSMANN: 1, BRICK: 2, MODERN: 3, TOWER: 4, TILES: 5 } as const;
export type FacadeStyle = (typeof FACADE)[keyof typeof FACADE];

/** Low-rise styles a city draws its buildings from (weighted); tall buildings are always glass towers. */
const CITY_STYLES: Record<string, [FacadeStyle, number][]> = {
  riviera: [[FACADE.HAUSSMANN, 1]],
  'buenos-aires': [[FACADE.HAUSSMANN, 0.6], [FACADE.MODERN, 0.4]],
  london: [[FACADE.BRICK, 0.55], [FACADE.HAUSSMANN, 0.45]],
  'new-york': [[FACADE.BRICK, 0.5], [FACADE.MODERN, 0.5]],
  autobahn: [[FACADE.HAUSSMANN, 0.5], [FACADE.MED, 0.5]],
  bergen: [[FACADE.MED, 0.7], [FACADE.BRICK, 0.3]],
  tokyo: [[FACADE.TILES, 0.6], [FACADE.MODERN, 0.4]],
  seoul: [[FACADE.TILES, 0.5], [FACADE.MODERN, 0.5]],
  shanghai: [[FACADE.MODERN, 0.6], [FACADE.TILES, 0.4]],
  dubai: [[FACADE.MODERN, 1]],
  singapore: [[FACADE.MODERN, 0.7], [FACADE.MED, 0.3]],
  riyadh: [[FACADE.MODERN, 0.6], [FACADE.MED, 0.4]],
  mumbai: [[FACADE.MED, 0.6], [FACADE.MODERN, 0.4]],
  rio: [[FACADE.MODERN, 0.5], [FACADE.MED, 0.5]],
  cape: [[FACADE.MED, 0.6], [FACADE.MODERN, 0.4]],
  steppe: [[FACADE.MODERN, 0.7], [FACADE.MED, 0.3]],
  colosseum: [[FACADE.MED, 0.7], [FACADE.HAUSSMANN, 0.3]],
  istanbul: [[FACADE.MED, 0.7], [FACADE.HAUSSMANN, 0.3]],
  // French-era Algeria: Haussmann-style stone blocks with wrought-iron balconies among the white stucco.
  bejaia: [[FACADE.HAUSSMANN, 0.5], [FACADE.MED, 0.5]],
  algiers: [[FACADE.HAUSSMANN, 0.5], [FACADE.MED, 0.5]],
};

export function pickFacadeStyle(city: string, seed: number, tall: boolean): FacadeStyle {
  if (tall) return FACADE.TOWER;
  const opts = CITY_STYLES[city] ?? [[FACADE.MED, 1]];
  let acc = 0;
  for (const [s, w] of opts) { acc += w; if (seed * 0.9999 < acc) return s; }
  return opts[opts.length - 1][0];
}

/** Storey and ground-floor heights (m) for a style, varied per building. */
export function facadeStoreys(style: FacadeStyle, seed: number): [number, number] {
  const j = (seed * 7.31) % 1;
  switch (style) {
    case FACADE.HAUSSMANN: return [3.3 + j * 0.3, 4.8];
    case FACADE.BRICK: return [3.0 + j * 0.3, 4.2];
    case FACADE.TOWER: return [3.9 + j * 0.3, 6.0];
    case FACADE.MODERN: return [3.4 + j * 0.3, 4.6];
    case FACADE.TILES: return [3.2 + j * 0.3, 4.2];
    default: return [3.1 + j * 0.3, 4.0];
  }
}

const loader = new THREE.TextureLoader();
let walls: { diff: THREE.Texture; nor: THREE.Texture; rough: THREE.Texture } | null = null;

function wallTextures(): { diff: THREE.Texture; nor: THREE.Texture; rough: THREE.Texture } {
  if (walls) return walls;
  const base = (import.meta.env.BASE_URL ?? './') + 'env/tex/facade_walls_';
  const t = (name: string, srgb: boolean) => {
    const tx = loader.load(base + name + '.webp');
    tx.wrapS = tx.wrapT = THREE.ClampToEdgeWrapping;
    tx.anisotropy = 8;
    if (srgb) tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  };
  walls = { diff: t('diff', true), nor: t('nor', false), rough: t('rough', false) };
  return walls;
}

export interface FacadeOptions {
  /** 0 day … 1 night: how bright lit rooms and shop signs are. */
  night: number;
  /** Share of windows with the light on at night (1 = the city's usual; a shuttered storm town is far lower). */
  litShare?: number;
}

/** One material draws every facade style; per-building variety comes from the vertex attributes. */
export function makeFacadeMaterial(o: FacadeOptions): THREE.MeshStandardMaterial {
  const tex = wallTextures();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tWallDiff = { value: tex.diff };
    shader.uniforms.tWallNor = { value: tex.nor };
    shader.uniforms.tWallRough = { value: tex.rough };
    shader.uniforms.uNight = { value: o.night };
    shader.uniforms.uLitShare = { value: o.litShare ?? 1 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 aFacUv;
        attribute vec4 aFac;
        attribute float aTop;
        varying vec2 vFacUv;
        varying vec4 vFac;
        varying float vTop;
        varying vec3 vFacN;
        varying vec3 vFacPos;`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vFacUv = aFacUv; vFac = aFac; vTop = aTop;
        vFacN = normalize(mat3(modelMatrix) * objectNormal);
        vFacPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tWallDiff, tWallNor, tWallRough;
        uniform float uNight, uLitShare;
        varying vec2 vFacUv;
        varying vec4 vFac;
        varying float vTop;
        varying vec3 vFacN;
        varying vec3 vFacPos;
        float fRough = 0.9, fMetal = 0.0;
        vec3 fEmit = vec3(0.0);
        vec3 fNormalW;

        float fHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        // Anti-aliased box mask: 1 inside [a, b], soft over one pixel.
        float fBox(float x, float a, float b) {
          float w = max(fwidth(x), 1e-4);
          return smoothstep(a - w, a + w, x) - smoothstep(b - w, b + w, x);
        }
        float fRect(vec2 p, vec2 a, vec2 b) { return fBox(p.x, a.x, b.x) * fBox(p.y, a.y, b.y); }

        // Wall surface from the CC0 atlas (3 x 2 materials): tiled in metres, sampled with true derivatives.
        vec4 fWall(int m, vec2 uvm, out vec3 nTs, out float rough) {
          float tile = m == 0 ? 2.6 : m == 1 ? 2.2 : m == 2 ? 2.4 : m == 3 ? 3.2 : m == 4 ? 1.8 : 2.6;
          vec2 q = uvm / tile;
          vec2 cell = vec2(float(m - (m / 3) * 3), float(1 - m / 3));
          vec2 a = (cell + clamp(fract(q), 0.004, 0.996)) / vec2(3.0, 2.0);
          vec2 dx = dFdx(q) / vec2(3.0, 2.0), dy = dFdy(q) / vec2(3.0, 2.0);
          vec4 c = textureGrad(tWallDiff, a, dx, dy);
          nTs = textureGrad(tWallNor, a, dx, dy).xyz * 2.0 - 1.0;
          rough = textureGrad(tWallRough, a, dx, dy).g;
          return c;
        }

        // A room behind the window (interior mapping): the view ray entering the glass at (wx, wy) of a window
        // w x h metres hits the room's floor, ceiling, side or back wall.
        vec3 fRoom(vec2 wp, vec2 wsize, vec3 rd, float seed, out float lightK) {
          float D = 3.6;
          vec3 p0 = vec3(wp, 0.0);
          vec3 r = vec3(rd.x, rd.y, max(rd.z, 0.05));
          float tx = r.x > 0.0 ? (wsize.x * 1.25 - p0.x) / r.x : (-wsize.x * 0.25 - p0.x) / r.x;
          float ty = r.y > 0.0 ? (wsize.y + 0.4 - p0.y) / r.y : (-0.9 - p0.y) / r.y;
          float tz = D / r.z;
          float t = min(tx, min(ty, tz));
          vec3 h = p0 + r * t;
          vec3 wallC = mix(vec3(0.62, 0.58, 0.52), vec3(0.55, 0.6, 0.66), fHash(vec2(seed, 3.1)));
          vec3 col;
          if (t == tz) {
            col = wallC;
            // A desk or sofa line and a picture on the back wall.
            col *= 1.0 - 0.45 * fBox(h.y, -0.9, -0.15);
            col = mix(col, vec3(0.25, 0.22, 0.2), 0.6 * fRect(h.xy, vec2(wsize.x * 0.2, 0.5), vec2(wsize.x * 0.55, 1.1)) * step(0.5, fHash(vec2(seed, 7.7))));
          } else if (t == ty) {
            col = r.y > 0.0 ? vec3(0.82, 0.8, 0.76) : vec3(0.32, 0.26, 0.2);
          } else {
            col = wallC * 0.72;
          }
          // Darker towards the back of the room.
          col *= mix(1.0, 0.55, clamp(t * r.z / D, 0.0, 1.0));
          lightK = r.y > 0.0 && t == ty ? 1.6 : 1.0;
          return col;
        }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float seed = vFac.x;
          int st = int(vFac.y + 0.5);
          float storey = vFac.z, ground = vFac.w;
          vec2 f = vFacUv;
          vec3 N = normalize(vFacN);
          vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N));
          vec3 Bt = vec3(0.0, 1.0, 0.0);
          vec3 V = normalize(cameraPosition - vFacPos);
          vec3 rd = vec3(dot(-V, T), -V.y, dot(-V, -N));

          // Style layout: bay width, window size and placement (fractions of bay and storey).
          int wm = 0; float bay = 3.4, ww = 0.4, wh = 0.62, wy0 = 0.22;
          vec3 frameC = vec3(0.92), trimC = vec3(0.9, 0.88, 0.84);
          bool curtain = false, shutters = false, balconies = false, ribbon = false;
          if (st == 0) { wm = 0; bay = 3.2 + seed * 0.6; ww = 0.36; wh = 0.6; shutters = true; balconies = fHash(vec2(seed, 1.0)) < 0.5; frameC = vec3(0.85); }
          else if (st == 1) { wm = 1; bay = 3.5 + seed * 0.4; ww = 0.4; wh = 0.72; wy0 = 0.12; balconies = true; frameC = vec3(0.16, 0.17, 0.18); trimC = vec3(0.93, 0.9, 0.84); }
          else if (st == 2) { wm = 2; bay = 3.0 + seed * 0.5; ww = 0.38; wh = 0.6; frameC = vec3(0.94); trimC = vec3(0.88, 0.86, 0.8); }
          else if (st == 3) { wm = fHash(vec2(seed, 2.0)) < 0.5 ? 3 : 5; bay = 3.6; ww = 0.92; wh = 0.46; wy0 = 0.34; ribbon = true; frameC = vec3(0.3, 0.32, 0.34); }
          else if (st == 4) { curtain = true; bay = 1.5; ww = 0.94; wh = 0.74; wy0 = 0.2; frameC = vec3(0.55, 0.58, 0.62); }
          else { wm = 4; bay = 3.0; ww = 0.6; wh = 0.55; wy0 = 0.28; frameC = vec3(0.7, 0.72, 0.74); }

          bool gf = f.y < ground;
          float fy = gf ? f.y / ground : (f.y - ground) / storey;
          float floorI = gf ? -1.0 : floor(fy);
          float topFloor = floor((vTop - ground) / storey) - 1.0;
          vec2 cell = vec2(fract(f.x / bay), fract(fy));
          vec2 cellId = vec2(floor(f.x / bay), floorI);
          float cellH = gf ? ground : storey;
          float roomSeed = fHash(cellId + seed * 91.7);

          // Wall surface, tinted per building.
          vec3 nTs; float wr;
          vec4 wall = fWall(wm, f, nTs, wr);
          vec3 col = wall.rgb * vColor.rgb * (st == 2 ? 1.35 : 1.0);
          float rough = wr;
          vec3 nT = nTs;
          float glass = 0.0;
          vec3 inside = vec3(0.0);
          float lightK = 1.0;

          if (curtain) {
            // Glass curtain wall: panes between mullions, a dark spandrel at every floor slab.
            float pane = fRect(cell, vec2(0.03, 0.16), vec2(0.97, 0.97));
            float spandrel = 1.0 - fBox(cell.y, 0.16, 1.0);
            col = mix(frameC * 0.5, vec3(0.04, 0.05, 0.06), spandrel);
            rough = 0.3; nT = vec3(0.0, 0.0, 1.0);
            glass = pane;
            // Panes are never perfectly flat: each one tilts a hair, breaking the reflections up.
            vec2 h2 = vec2(fHash(cellId * 1.3 + 2.0), fHash(cellId * 1.7 + 5.0)) - 0.5;
            nT = normalize(vec3(h2 * 0.035 * pane, 1.0));
          } else if (gf) {
            // Street level: shopfronts with dark frames, a fascia sign, a door every few bays.
            float shop = fRect(cell, vec2(0.08, 0.06), vec2(0.92, 0.72));
            float fascia = fRect(cell, vec2(0.04, 0.78), vec2(0.96, 0.92));
            // Shopfront colours: classic streets keep painted-wood greens, burgundies, navy and black; the modern and
            // Asian streets get brighter signs (which light up at night).
            float sh = fHash(vec2(floor(f.x / (bay * 2.0)), seed * 17.0));
            vec3 classic = sh < 0.25 ? vec3(0.06, 0.16, 0.11) : sh < 0.5 ? vec3(0.26, 0.05, 0.07) : sh < 0.75 ? vec3(0.05, 0.07, 0.16) : vec3(0.04);
            vec3 bright = 0.5 + 0.5 * cos(6.2831 * (sh + vec3(0.0, 0.33, 0.67)));
            bool modernSt = st == 3 || st == 5;
            vec3 signC = modernSt ? bright * 0.6 : classic;
            col = mix(col, signC, fascia);
            fEmit += (modernSt ? bright : vec3(1.0, 0.86, 0.64) * 0.35) * fascia * uNight * 0.9 * step(0.45, fHash(cellId + 9.0));
            col = mix(col, vec3(0.08), fRect(cell, vec2(0.06, 0.04), vec2(0.94, 0.74)) - shop);
            glass = shop;
            if (st == 0) glass *= step(0.25, roomSeed); // closed shutters on some shops
          } else {
            vec2 a = vec2(0.5 - ww * 0.5, wy0), b = vec2(0.5 + ww * 0.5, wy0 + wh);
            if (ribbon) { a.x = 0.0; b.x = 1.0; }
            float win = fRect(cell, a, b);
            float frame = fRect(cell, a - vec2(0.035, 0.03), b + vec2(0.035, 0.03)) - win;
            // Stone lintel and sill (classic styles), a floor band, the zinc-roofed top floor in Paris.
            if (!ribbon) {
              float lintel = fRect(cell, vec2(a.x - 0.06, b.y + 0.03), vec2(b.x + 0.06, b.y + 0.09));
              float sill = fRect(cell, vec2(a.x - 0.05, a.y - 0.07), vec2(b.x + 0.05, a.y - 0.02));
              col = mix(col, trimC * vColor.rgb * 1.05, max(lintel, sill) * (st == 2 ? 1.0 : 0.8));
            }
            col = mix(col, trimC * vColor.rgb, fBox(cell.y, 0.0, 0.045) * (st == 1 || st == 2 ? 1.0 : 0.5));
            col = mix(col, frameC, frame);
            rough = mix(rough, 0.45, frame);
            // Window reveal: a shadow band on the inside of the opening.
            col *= 1.0 - 0.35 * (fRect(cell, a - vec2(0.03), b + vec2(0.03)) - fRect(cell, a + vec2(0.0, 0.0), b));
            glass = win;
            if (st == 1 && floorI >= topFloor && topFloor > 1.0) {
              // Mansard storey: zinc-grey with a dormer per bay.
              col = mix(vec3(0.36, 0.4, 0.44), col, win);
              rough = mix(0.5, rough, win);
            }
            if (shutters) {
              float sw = ww * 0.5;
              float sh = fRect(cell, vec2(a.x - sw - 0.02, a.y), vec2(a.x - 0.02, b.y)) + fRect(cell, vec2(b.x + 0.02, a.y), vec2(b.x + sw + 0.02, b.y));
              vec3 shC = mix(vec3(0.16, 0.36, 0.3), vec3(0.2, 0.32, 0.5), step(0.5, fract(seed * 13.0)));
              shC = mix(shC, vec3(0.42, 0.3, 0.22), step(0.8, fract(seed * 29.0)));
              float slats = 0.75 + 0.25 * step(0.5, fract(cell.y * cellH * 9.0));
              float closed = step(0.72, roomSeed);
              col = mix(col, shC * slats, sh * (1.0 - closed));
              col = mix(col, shC * slats, win * closed);
              glass *= 1.0 - closed;
            }
            if (balconies && (st == 1 ? (floorI == 1.0 || floorI == 4.0) : roomSeed < 0.3)) {
              // Wrought-iron railing across the lower part of the window (and the whole bay in Paris).
              float x0 = st == 1 ? 0.0 : a.x - 0.04, x1 = st == 1 ? 1.0 : b.x + 0.04;
              float rail = fRect(cell, vec2(x0, wy0 - 0.02), vec2(x1, wy0 + 0.3));
              float bars = step(0.6, fract(cell.x * bay * 9.0)) + fBox(cell.y, wy0 + 0.26, wy0 + 0.3) + fBox(cell.y, wy0 - 0.02, wy0 + 0.02);
              float iron = rail * clamp(bars, 0.0, 1.0);
              col = mix(col, vec3(0.05, 0.055, 0.06), iron);
              glass *= 1.0 - iron;
              rough = mix(rough, 0.5, iron);
            }
          }

          if (glass > 0.001) {
            // Glass: dark, glossy, the room seen through it; lit rooms at night (and offices by day).
            vec2 wsize = curtain ? vec2(bay, storey) : gf ? vec2(bay * 0.84, ground * 0.66) : vec2(ribbon ? bay : bay * ww, storey * wh);
            vec2 wp = curtain ? cell * vec2(bay, storey) : gf ? (cell - vec2(0.08, 0.06)) * vec2(bay, ground) : (cell - vec2(ribbon ? 0.0 : 0.5 - ww * 0.5, wy0)) * vec2(bay, storey);
            inside = fRoom(wp, wsize, rd, roomSeed, lightK);
            // Blinds and curtains drawn part-way on some windows.
            float blind = step(0.55, fHash(cellId + 4.0)) * step(1.0 - fHash(cellId + 6.0) * 0.6, wp.y / max(wsize.y, 0.01));
            inside = mix(inside, vec3(0.72, 0.7, 0.66), blind * (curtain ? 0.0 : 1.0));
            float litRoom = step(1.0 - (gf ? 0.85 : curtain ? 0.55 : 0.4) * uLitShare, fHash(cellId + 11.0 + seed));
            vec3 lamp = mix(vec3(1.0, 0.72, 0.42), vec3(0.85, 0.92, 1.0), curtain ? 0.7 : fHash(cellId + 13.0) * 0.4);
            vec3 seen = inside * (0.06 + 0.9 * uNight * litRoom * lightK) * (curtain ? lamp : mix(vec3(1.0), lamp, uNight));
            fEmit += seen * glass;
            col = mix(col, vec3(0.012, 0.014, 0.018), glass);
            rough = mix(rough, curtain ? 0.04 : 0.06, glass);
            fMetal = mix(0.0, curtain ? 0.35 : 0.1, glass);
            nT = normalize(mix(nT, curtain ? nT : vec3(0.0, 0.0, 1.0), glass));
          }

          diffuseColor.rgb = col;
          fRough = rough;
          fNormalW = normalize(T * nT.x + Bt * nT.y + N * nT.z);
        }`)
      // The tint is applied above (to the wall only, not the glass and frames).
      .replace('#include <color_fragment>', '')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = fRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = fMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize((viewMatrix * vec4(fNormalW, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += fEmit;');
  };
  mat.customProgramCacheKey = () => 'raserz-facade-v1';
  return mat;
}
