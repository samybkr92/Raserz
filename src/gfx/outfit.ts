// Driver outfits (the garage's four skins): recolour a paddock person's clothes with realistic fabric sheen.
import * as THREE from 'three';

const BODY = /_(skin|hair|eyes|eyebrows|eyelashes|teeth|tongue)$/;
const SHOES = /(shoes|boots|flats|booties)/;
const BOTTOMS = /(trousers|jeans|pants|shorts|skirt)/;

/** Outfit n (1..3) as [top, bottom] colours; outfit 0 is the person's own clothes. */
export function outfitColours(n: number, paint: number): [number, number] | null {
  if (n === 1) return [0x181a20, 0x353a44]; // Street: carbon black tee, slate denim
  if (n === 2) return [0x142048, 0x0c0e1c]; // Midnight: deep navy over obsidian
  if (n === 3) return [0xf4f5f8, paint];    // Signature: crisp white team top over driver livery
  return null;
}

const meanLum = new WeakMap<object, number>();

function lumOf(tex: THREE.Texture): number {
  const img = tex.image as CanvasImageSource & { width: number; height: number };
  const hit = meanLum.get(img);
  if (hit !== undefined) return hit;
  let lum = 0.5;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    lum = Math.max(0.04, sum / 64);
  } catch { /* image not readable: keep default */ }
  meanLum.set(img, lum);
  return lum;
}

function dyed(src: THREE.MeshStandardMaterial, colour: number): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color: colour,
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    roughness: 0.58,
    metalness: 0.04,
    sheen: 0.72,
    sheenRoughness: 0.44,
    sheenColor: new THREE.Color(colour).lerp(new THREE.Color(0xffffff), 0.45),
    envMapIntensity: 0.95,
    side: src.side,
    vertexColors: src.vertexColors,
  });
  mat.name = src.name;
  if (mat.map) {
    const ref = lumOf(mat.map);
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
        vec4 texel = texture2D(map, vMapUv);
        float lumT = dot(texel.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb *= clamp(lumT / ${ref.toFixed(4)}, 0.0, 2.2);
        diffuseColor.a *= texel.a;
      #endif`);
    };
    mat.customProgramCacheKey = () => `outfit-pbr-${ref.toFixed(4)}`;
  }
  return mat;
}

/** Dress the people in `root` (one driver's paddock scene) in outfit n; 0 puts their own clothes back. */
export function dressOutfit(root: THREE.Object3D, n: number, paint: number): void {
  const cols = outfitColours(n, paint);
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const orig = (m.userData.ownMaterial ??= m.material) as THREE.MeshStandardMaterial;
    const name = orig.name ?? '';
    if (!cols || BODY.test(name) || SHOES.test(name)) {
      m.material = orig;
      return;
    }
    m.material = dyed(orig, BOTTOMS.test(name) ? cols[1] : cols[0]);
  });
}
