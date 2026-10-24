import * as THREE from 'three';

let gradient: THREE.DataTexture | null = null;

/** Shared 3-step ramp that gives MeshToonMaterial its cartoon banding. */
function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

export function toon(color: number, extra: THREE.MeshToonMaterialParameters = {}): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(), ...extra });
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1a1426, side: THREE.BackSide });

/** Inverted-hull outline: a slightly inflated back-face copy drawn in dark ink. */
export function addOutline(mesh: THREE.Mesh, thickness = 0.06): THREE.Mesh {
  const hull = new THREE.Mesh(mesh.geometry, outlineMat);
  mesh.geometry.computeBoundingSphere();
  const r = mesh.geometry.boundingSphere?.radius ?? 1;
  hull.scale.setScalar(1 + thickness / Math.max(r, 0.1));
  hull.castShadow = false;
  hull.receiveShadow = false;
  mesh.add(hull);
  return hull;
}

/** Canvas texture helper for procedural decals (stripes, arrows, text). */
export function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  draw(g);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function hex(color: number): string {
  return '#' + color.toString(16).padStart(6, '0');
}
