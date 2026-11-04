// GLB loading, caching, PBR material upgrading, palette recolouring and instancing helpers.
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const base = import.meta.env.BASE_URL ?? './';
const loader = new GLTFLoader();
loader.setDRACOLoader(new DRACOLoader().setDecoderPath(base + 'draco/'));
const cache = new Map<string, Promise<GLTF>>();

function upgradeCharacterMaterial(src: THREE.MeshStandardMaterial): THREE.Material {
  const nm = (src.name || '').toLowerCase();
  if (/visor|glasses|sunglass/.test(nm)) {
    const m = new THREE.MeshPhysicalMaterial({
      color: 0x101826,
      map: src.map,
      roughness: 0.04,
      metalness: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.1,
      vertexColors: src.vertexColors,
    });
    m.name = src.name;
    return m;
  }
  if (/helmet/.test(nm)) {
    const m = new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      map: src.map,
      normalMap: src.normalMap,
      roughness: 0.16,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.45,
      vertexColors: src.vertexColors,
    });
    m.name = src.name;
    return m;
  }
  if (/skin|face|body/.test(nm) && !/suit/.test(nm)) {
    const m = new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      map: src.map,
      normalMap: src.normalMap,
      roughness: 0.48,
      metalness: 0.0,
      clearcoat: 0.07,
      clearcoatRoughness: 0.65,
      sheen: 0.25,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xffbfa8),
      envMapIntensity: 0.85,
      vertexColors: src.vertexColors,
    });
    m.name = src.name;
    return m;
  }
  if (/eyes|cornea/.test(nm)) {
    const m = new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      map: src.map,
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.6,
      vertexColors: src.vertexColors,
    });
    m.name = src.name;
    return m;
  }
  if (/hair|eyebrow|beard/.test(nm)) {
    const m = new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      map: src.map,
      normalMap: src.normalMap,
      alphaMap: src.alphaMap,
      transparent: src.transparent,
      alphaTest: src.alphaTest,
      side: src.side,
      roughness: 0.54,
      metalness: 0.05,
      anisotropy: 0.55,
      sheen: 0.35,
      sheenRoughness: 0.45,
      envMapIntensity: 0.9,
      vertexColors: src.vertexColors,
    });
    m.name = src.name;
    return m;
  }
  if (/shoe|boot|glove|leather/.test(nm)) {
    const m = new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      map: src.map,
      normalMap: src.normalMap,
      roughness: 0.36,
      metalness: 0.08,
      clearcoat: 0.28,
      clearcoatRoughness: 0.38,
      envMapIntensity: 1.05,
      vertexColors: src.vertexColors,
    });
    m.name = src.name;
    return m;
  }
  // Fabric / racing suit / streetwear
  const m = new THREE.MeshPhysicalMaterial({
    color: src.color.clone(),
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    roughness: 0.62,
    metalness: 0.04,
    sheen: 0.68,
    sheenRoughness: 0.46,
    sheenColor: new THREE.Color(0xffffff),
    envMapIntensity: 0.95,
    side: src.side,
    vertexColors: src.vertexColors,
  });
  m.name = src.name;
  return m;
}

export function loadGLB(path: string): Promise<GLTF> {
  let p = cache.get(path);
  if (!p) {
    const isChar = /^(chars|paddock)\//.test(path) || /spectator/.test(path);
    const upgradedMats = new Map<THREE.Material, THREE.Material>();
    p = loader.loadAsync(base + 'models/' + path).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.castShadow = true;
          m.receiveShadow = true;
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          const next = mats.map((mat) => {
            const sm = mat as THREE.MeshStandardMaterial;
            // Refracting glass (KHR_materials_transmission) makes three.js redraw the whole scene into a transmission
            // buffer every frame: plain see-through glass looks the same at race speed for a fraction of the cost.
            const pm = mat as THREE.MeshPhysicalMaterial;
            if (pm.isMeshPhysicalMaterial && pm.transmission > 0) {
              pm.transmission = 0;
              pm.transparent = true;
              pm.opacity = Math.min(pm.opacity, 0.42);
              pm.depthWrite = false;
            }
            if (sm.map) {
              sm.map.colorSpace = THREE.SRGBColorSpace;
              sm.map.anisotropy = 8;
            }
            if (sm.normalMap) sm.normalMap.anisotropy = 8;
            if (sm.roughnessMap) sm.roughnessMap.anisotropy = 8;
            if (isChar && sm.isMeshStandardMaterial) {
              let up = upgradedMats.get(sm);
              if (!up) {
                up = upgradeCharacterMaterial(sm);
                upgradedMats.set(sm, up);
              }
              return up;
            }
            if ('roughness' in sm) {
              sm.roughness = Math.min(sm.roughness, 0.78);
              sm.envMapIntensity = 1.05;
            }
            return sm;
          });
          m.material = Array.isArray(m.material) ? next : next[0];
        }
      });
      return g;
    });
    cache.set(path, p);
  }
  return p;
}

/** Deep clone that keeps skinned meshes working. */
export function cloneScene(g: GLTF): THREE.Object3D {
  return SkeletonUtils.clone(g.scene);
}

export const CHARACTERS = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((x) => [
  `racer-male-${x}`,
  `racer-female-${x}`,
  `racer-male-${x}-helmet`,
  `racer-female-${x}-helmet`,
]);

/** Blender racer for a roster look ("character-male-b" -> chars/racer-male-b.glb), helmet on or under the arm. */
export const racerPath = (model: string, helmet: boolean): string =>
  `chars/racer-${model.replace(/^character-/, '')}${helmet ? '-helmet' : ''}.glb`;

/** Team colours on a racer: suit = paint, stripes and helmet = accent, visor = iridium mirror. */
export function paintRacer(root: THREE.Object3D, paint: number, accent: number): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshPhysicalMaterial;
    if (src.name === 'visor') {
      const mat = src.clone();
      mat.color.setHex(0x0c1322);
      mat.roughness = 0.03;
      mat.metalness = 0.92;
      mat.clearcoat = 1.0;
      m.material = mat;
      return;
    }
    const tone = src.name === 'suit' ? paint : src.name === 'stripe' || src.name === 'helmet' ? accent : null;
    if (tone === null) return;
    const mat = src.clone();
    mat.color.setHex(tone);
    if (src.name === 'suit' && 'sheen' in mat) {
      mat.sheen = 0.7;
      mat.sheenRoughness = 0.42;
      mat.sheenColor = new THREE.Color(tone).lerp(new THREE.Color(0xffffff), 0.45);
    }
    if (src.name === 'helmet' && 'clearcoat' in mat) {
      mat.clearcoat = 1.0;
      mat.clearcoatRoughness = 0.03;
      mat.roughness = 0.16;
      mat.metalness = 0.4;
    }
    m.material = mat;
  });
}

/** Racers and the cars the player has in the garage; rivals' cars load with each race. */
export async function preloadCore(bodies: string[], onProgress?: (f: number) => void): Promise<void> {
  const list = [...bodies.map((b) => `cars/${b}.glb`), ...CHARACTERS.map((c) => `chars/${c}.glb`)];
  let done = 0;
  await Promise.all(list.map((p) => loadGLB(p).then(() => onProgress?.(++done / list.length))));
}

// ---------- palette recolour ----------

const paletteCache = new Map<string, THREE.Texture>();

/**
 * Repaint the primary body swatch with smooth linear filtering and high anisotropy.
 */
export function recolorBody(root: THREE.Object3D, paint: number, key: string): void {
  const body = findBody(root);
  if (!body) return;
  const mat = body.material as THREE.MeshStandardMaterial;
  const src = mat.map?.image as HTMLImageElement | ImageBitmap | undefined;
  if (!src) return;
  const uv = body.geometry.getAttribute('uv');
  const counts = new Map<number, number>();
  const idx = body.geometry.index;
  const tri = idx ? idx.count / 3 : uv.count / 3;
  const area = (a: number, b: number, c: number) => {
    const p = body.geometry.getAttribute('position');
    const va = new THREE.Vector3().fromBufferAttribute(p, a),
      vb = new THREE.Vector3().fromBufferAttribute(p, b),
      vc = new THREE.Vector3().fromBufferAttribute(p, c);
    return vb.sub(va).cross(vc.sub(va)).length();
  };
  for (let t = 0; t < tri; t++) {
    const a = idx ? idx.getX(t * 3) : t * 3,
      b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1,
      c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const u = (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3,
      v = (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3;
    const cell = Math.floor(THREE.MathUtils.clamp(u, 0, 0.999) * 16) + 16 * Math.floor(THREE.MathUtils.clamp(v, 0, 0.999) * 4);
    counts.set(cell, (counts.get(cell) ?? 0) + area(a, b, c));
  }
  const w = src.width, h = src.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  g.drawImage(src as CanvasImageSource, 0, 0);
  const img = g.getImageData(0, 0, w, h);
  const cw = w / 16, ch = h / 4;
  const bright = (cell: number) => {
    const x = (cell % 16) * cw + cw / 2, y = Math.floor(cell / 16) * ch + ch / 2;
    const o = (Math.floor(y) * w + Math.floor(x)) * 4;
    return Math.max(img.data[o], img.data[o + 1], img.data[o + 2]);
  };
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const pick = ranked.find(([cell]) => bright(cell) > 150)?.[0] ?? ranked[0][0];
  const cacheKey = `${key}:${pick}:${paint}`;
  let tex = paletteCache.get(cacheKey);
  if (!tex) {
    const col = new THREE.Color(paint);
    const pairStart = pick - (pick % 2);
    for (const cell of [pairStart, pairStart + 1]) {
      const x0 = Math.round((cell % 16) * cw), y0 = Math.round(Math.floor(cell / 16) * ch);
      for (let y = y0; y < y0 + ch; y++) {
        for (let x = x0; x < x0 + cw; x++) {
          const o = (y * w + x) * 4;
          const lum = (img.data[o] * 0.3 + img.data[o + 1] * 0.59 + img.data[o + 2] * 0.11) / 255;
          const k = 0.52 + lum * 0.65;
          img.data[o] = Math.min(255, col.r * 255 * k);
          img.data[o + 1] = Math.min(255, col.g * 255 * k);
          img.data[o + 2] = Math.min(255, col.b * 255 * k);
        }
      }
    }
    g.putImageData(img, 0, 0);
    tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    paletteCache.set(cacheKey, tex);
  }
  const m2 = mat.clone();
  m2.map = tex;
  body.material = m2;
}

function findBody(root: THREE.Object3D): THREE.Mesh | null {
  let best: THREE.Mesh | null = null, bestN = -1;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || /wheel|character/i.test(m.name + (m.parent?.name ?? ''))) return;
    const n = m.geometry.getAttribute('position').count;
    if (n > bestN) { bestN = n; best = m; }
  });
  return best;
}

// ---------- instanced props ----------

export async function instanceProp(path: string, transforms: THREE.Matrix4[], cell = 0): Promise<THREE.Group> {
  const g = await loadGLB(path);
  const group = new THREE.Group();
  if (transforms.length === 0) return group;
  g.scene.updateMatrixWorld(true);
  for (const part of chunkByCell(transforms, cell)) {
    g.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const inst = new THREE.InstancedMesh(m.geometry, m.material, part.length);
      const local = m.matrixWorld;
      const tmp = new THREE.Matrix4();
      part.forEach((t, i) => inst.setMatrixAt(i, tmp.multiplyMatrices(t, local)));
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.computeBoundingSphere();
      group.add(inst);
    });
  }
  return group;
}

export function chunkByCell<T extends THREE.Matrix4>(transforms: T[], cell: number): T[][] {
  if (!cell) return [transforms];
  const cells = new Map<string, T[]>();
  for (const t of transforms) {
    const k = `${Math.floor(t.elements[12] / cell)},${Math.floor(t.elements[14] / cell)}`;
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(t);
  }
  return [...cells.values()];
}
