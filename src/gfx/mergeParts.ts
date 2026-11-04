// Geometry merging for low-detail stand-ins: many parts (any materials) baked into one mesh in a common space.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();

/** Plain float position/normal/uv copy of a geometry transformed by `matrix` (quantized/interleaved data is fine). */
export function bakeGeometry(src: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const pos = src.getAttribute('position');
  const n = pos.count;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const nor = src.getAttribute('normal');
  if (nor) {
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = nor.getX(i); a[i * 3 + 1] = nor.getY(i); a[i * 3 + 2] = nor.getZ(i); }
    g.setAttribute('normal', new THREE.BufferAttribute(a, 3));
  }
  const uv = src.getAttribute('uv');
  const u = new Float32Array(n * 2);
  if (uv && uv.itemSize >= 2) for (let i = 0; i < n; i++) { u[i * 2] = uv.getX(i); u[i * 2 + 1] = uv.getY(i); }
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  g.setIndex(src.index ? Array.from(src.index.array as ArrayLike<number>) : Array.from({ length: n }, (_, i) => i));
  if (!nor) g.computeVertexNormals();
  g.applyMatrix4(matrix);
  // A mirrored part (negative scale) would render inside out once its transform is baked in.
  if (matrix.determinant() < 0) {
    const idx = g.index!.array as Uint32Array;
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  return g;
}

/** Merge `meshes` (all under `space`) into one geometry in `space`'s local coordinates, or null if there are none. */
export function mergeInto(space: THREE.Object3D, meshes: THREE.Mesh[]): THREE.BufferGeometry | null {
  if (!meshes.length) return null;
  space.updateWorldMatrix(true, true);
  const inv = space.matrixWorld.clone().invert();
  const geos = meshes.map((m) => { m.updateWorldMatrix(true, false); return bakeGeometry(m.geometry, _m.multiplyMatrices(inv, m.matrixWorld)); });
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  merged?.computeBoundingSphere();
  return merged;
}
