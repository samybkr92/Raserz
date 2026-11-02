import * as THREE from 'three';

/** Local turn radius at i from the circle through points i-k, i, i+k. */
function radiusAt(p: THREE.Vector3[], i: number, k: number): number {
  const n = p.length;
  const a = p[(i - k + n) % n], b = p[i], c = p[(i + k) % n];
  const ab = a.distanceTo(b), bc = b.distanceTo(c), ca = c.distanceTo(a);
  const area = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)) / 2;
  return area < 1e-9 ? Infinity : (ab * bc * ca) / (4 * area);
}

/**
 * Sample a closed loop of control points evenly, then locally smooth any corner whose
 * radius is below minRadius so the inner barrier never folds over itself.
 */
export function buildLoop(control: [number, number][], samples: number, minRadius: number): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(control.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal');
  let pts = curve.getSpacedPoints(samples).slice(0, samples);
  // Locally relax only genuinely folded corners while keeping chicanes, 90-degree city intersections, and hairpins crisp.
  for (let pass = 0; pass < 3; pass++) {
    pts = relax(pts, minRadius);
    const relaxed = new THREE.CatmullRomCurve3(pts.filter((_, i) => i % 2 === 0), true, 'centripetal');
    pts = relaxed.getSpacedPoints(samples).slice(0, samples);
    if (minLoopRadius(pts) >= minRadius * 0.96) break;
  }
  return pts;
}

function relax(input: THREE.Vector3[], minRadius: number): THREE.Vector3[] {
  let pts = input;
  const n = pts.length;
  const k = 4;
  for (let iter = 0; iter < 48; iter++) {
    const tight: number[] = [];
    for (let i = 0; i < n; i++) if (radiusAt(pts, i, k) < minRadius) tight.push(i);
    if (tight.length === 0) break;
    const mark = new Uint8Array(n);
    for (const i of tight) for (let d = -k; d <= k; d++) mark[(i + d + n) % n] = 1;
    const next = pts.map((p) => p.clone());
    for (let i = 0; i < n; i++) {
      if (!mark[i]) continue;
      const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
      next[i].lerp(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), 0.36);
    }
    pts = next;
  }
  return pts;
}

export function minLoopRadius(pts: THREE.Vector3[], k = 4): number {
  let r = Infinity;
  for (let i = 0; i < pts.length; i++) r = Math.min(r, radiusAt(pts, i, k));
  return r;
}
