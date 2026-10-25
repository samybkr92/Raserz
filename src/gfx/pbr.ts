// CC0 PBR surface sets (Poly Haven) and HDRI skies, loaded on demand and cached.
import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';

export type SetKey =
  | 'asphalt' | 'wet' | 'cobble' | 'dirt' | 'trail' | 'sand' | 'snow' | 'grass' | 'grassland' | 'desert' | 'snowfield' | 'canyon' | 'gravel' | 'rock';
export type SkyKey = 'clear' | 'cloudy' | 'sunset' | 'overcast' | 'night';

export interface PbrSet { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }

const base = (import.meta.env.BASE_URL ?? './') + 'env/';
const texLoader = new THREE.TextureLoader();
const sets = new Map<string, Promise<PbrSet>>();
const skies = new Map<SkyKey, Promise<THREE.DataTexture>>();

const blank = (): THREE.Texture => {
  const t = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};

function load(url: string, srgb: boolean): Promise<THREE.Texture> {
  // A missing texture (offline, bad network) must never block a race from starting.
  return texLoader.loadAsync(url).catch(() => blank()).then((t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
}

/** Returns a fresh clone of the set so each mesh can have its own repeat. */
export async function pbrSet(key: SetKey, repeatU: number, repeatV: number): Promise<PbrSet> {
  let p = sets.get(key);
  if (!p) {
    p = Promise.all([
      load(`${base}tex/${key}_diff.webp`, true), load(`${base}tex/${key}_nor.webp`, false), load(`${base}tex/${key}_rough.webp`, false),
    ]).then(([map, normalMap, roughnessMap]) => ({ map, normalMap, roughnessMap }));
    sets.set(key, p);
  }
  const s = await p;
  const c = (t: THREE.Texture) => { const x = t.clone(); x.repeat.set(repeatU, repeatV); x.needsUpdate = true; return x; };
  return { map: c(s.map), normalMap: c(s.normalMap), roughnessMap: c(s.roughnessMap) };
}

export function loadSky(key: SkyKey): Promise<THREE.DataTexture> {
  let p = skies.get(key);
  if (!p) {
    p = new RGBELoader().loadAsync(`${base}hdri/${key}.hdr`).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; return t; });
    p.catch(() => skies.delete(key));
    skies.set(key, p);
  }
  return p;
}

/** Direction of the brightest texel (the sun) in an equirect HDR, in three.js equirect convention. */
export function sunDirection(t: THREE.DataTexture): THREE.Vector3 {
  const { data, width, height } = t.image as { data: ArrayLike<number>; width: number; height: number };
  const half = data instanceof Uint16Array;
  const ch = data.length / (width * height);
  const f = (v: number) => (half ? THREE.DataUtils.fromHalfFloat(v) : v);
  let best = -1, bx = 0, by = 0;
  for (let y = 0; y < height / 2; y++) for (let x = 0; x < width; x += 2) {
    const o = (y * width + x) * ch;
    const l = f(data[o]) + f(data[o + 1]) + f(data[o + 2]);
    if (l > best) { best = l; bx = x; by = y; }
  }
  // Row 0 is the top of the image (flipY), u wraps around atan2(z, x).
  const u = (bx + 0.5) / width, v = 1 - (by + 0.5) / height;
  const az = (u - 0.5) * Math.PI * 2, el = Math.max((v - 0.5) * Math.PI, 0.3);
  return new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
}

export const SURFACE_SET: Record<string, SetKey> = { asphalt: 'asphalt', wet: 'wet', cobble: 'cobble', dirt: 'trail', sand: 'sand', snow: 'snow' };

/** Average horizon colour of an HDR sky (used for distance fog so terrain melts into the sky). */
export function horizonColor(t: THREE.DataTexture): THREE.Color {
  const { data, width, height } = t.image as { data: ArrayLike<number>; width: number; height: number };
  const half = data instanceof Uint16Array;
  const ch = data.length / (width * height);
  const f = (v: number) => (half ? THREE.DataUtils.fromHalfFloat(v) : v);
  const c = new THREE.Color(0, 0, 0);
  let n = 0;
  for (const y of [Math.floor(height * 0.47), Math.floor(height * 0.49)]) for (let x = 0; x < width; x += 4) {
    const o = (y * width + x) * ch;
    c.r += f(data[o]); c.g += f(data[o + 1]); c.b += f(data[o + 2]); n++;
  }
  return c.multiplyScalar(1 / n);
}
