import * as THREE from 'three';

/** Local turn radius at i from the circle through points i-k, i, i+k (an open path clamps at its ends). */
function radiusAt(p: THREE.Vector3[], i: number, k: number, open = false): number {
  const n = p.length;
  if (open && (i - k < 0 || i + k >= n)) return Infinity;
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
  // Relax, re-space, and repeat: re-spacing can tighten a corner again.
  // Real street corners can need several rounds (tight S-bends); generated layouts settle in one or two.
  for (let pass = 0; pass < 12; pass++) {
    pts = relax(pts, minRadius * (1 + pass * 0.04));
    const relaxed = new THREE.CatmullRomCurve3(pts.filter((_, i) => i % 3 === 0), true, 'centripetal');
    pts = relaxed.getSpacedPoints(samples).slice(0, samples);
    if (minLoopRadius(pts) >= minRadius) break;
  }
  return pts;
}

/**
 * Sample an open route (a point-to-point stage) evenly and round off corners tighter than minRadius; the two ends
 * stay where they are.
 */
export function buildOpen(control: [number, number][], samples: number, minRadius: number): THREE.Vector3[] {
  const curve = new THREE.CatmullRomCurve3(control.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  let pts = curve.getSpacedPoints(samples - 1);
  for (let pass = 0; pass < 12; pass++) {
    pts = relax(pts, minRadius * (1 + pass * 0.04), true);
    const keep = pts.filter((_, i) => i % 3 === 0 || i === pts.length - 1);
    pts = new THREE.CatmullRomCurve3(keep, false, 'centripetal').getSpacedPoints(samples - 1);
    if (minLoopRadius(pts, 6, true) >= minRadius) break;
  }
  return pts;
}

function relax(input: THREE.Vector3[], minRadius: number, open = false): THREE.Vector3[] {
  let pts = input;
  const n = pts.length;
  const k = 6;
  for (let iter = 0; iter < 400; iter++) {
    const tight: number[] = [];
    for (let i = 0; i < n; i++) if (radiusAt(pts, i, k, open) < minRadius) tight.push(i);
    if (tight.length === 0) break;
    const mark = new Uint8Array(n);
    for (const i of tight) for (let d = -2 * k; d <= 2 * k; d++) { const j = i + d; if (!open || (j > 0 && j < n - 1)) mark[(j + n) % n] = 1; }
    const next = pts.map((p) => p.clone());
    for (let i = 0; i < n; i++) {
      if (!mark[i]) continue;
      const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
      next[i].lerp(new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5), 0.5);
    }
    pts = next;
  }
  return pts;
}

export function minLoopRadius(pts: THREE.Vector3[], k = 6, open = false): number {
  let r = Infinity;
  for (let i = 0; i < pts.length; i++) r = Math.min(r, radiusAt(pts, i, k, open));
  return r;
}
