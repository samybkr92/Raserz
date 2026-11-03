// Braking-line assist: chevrons painted along the racing line ahead of the player, white where the car can carry
// its speed, red where it has to lift or brake to make the next bend. 'braking' shows only the zones that need it.
import * as THREE from 'three';
import type { Track } from '../game/track';
import type { Kart } from '../game/kart';

export type AssistLine = 'off' | 'braking' | 'full';

const COUNT = 40, SPACING = 3.4, START = 7;
const WHITE = new THREE.Color(0xe9edf2), LIFT = new THREE.Color(0xff6a5c), BRAKE = new THREE.Color(0xff1e2d);

function chevron(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // A flat V pointing down the road (+Y here, laid on the ground below).
  s.moveTo(-0.62, -0.18); s.lineTo(0, 0.3); s.lineTo(0.62, -0.18);
  s.lineTo(0.62, -0.46); s.lineTo(0, 0.02); s.lineTo(-0.62, -0.46);
  s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  g.scale(1, 1, -1);
  return g;
}

export class BrakingLine {
  readonly mesh: THREE.InstancedMesh;
  mode: AssistLine = 'braking';
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly sc = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(private readonly track: Track) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    this.mesh = new THREE.InstancedMesh(chevron(), mat, COUNT);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    for (let i = 0; i < COUNT; i++) this.mesh.setColorAt(i, WHITE);
  }

  update(k: Kart, racing: boolean): void {
    const show = this.mode !== 'off' && racing && !k.finished && !k.eliminated;
    this.mesh.visible = show;
    if (!show) return;
    const t = this.track;
    const v = Math.max(k.speed, 0);
    for (let i = 0; i < COUNT; i++) {
      const d = START + i * SPACING;
      const s = k.hit.s + d;
      const idx = t.indexAt(s);
      // Deceleration needed from here to make this point at its corner speed.
      const vc = t.cornerSpeed[idx] * 1.08;
      const need = (v * v - vc * vc) / (2 * d);
      const heat = THREE.MathUtils.clamp((need - 4) / 14, 0, 1);
      const fade = THREE.MathUtils.smoothstep(d, START, START + 6) * (1 - THREE.MathUtils.smoothstep(d, 90, START + COUNT * SPACING));
      let a = fade * (this.mode === 'braking' ? THREE.MathUtils.smoothstep(heat, 0.05, 0.3) : 1);
      if (heat > 0) this.c.copy(LIFT).lerp(BRAKE, heat); else this.c.copy(WHITE);
      if (heat <= 0 && this.mode === 'full') a *= 0.45;
      this.mesh.setColorAt(i, this.c.multiplyScalar(a));
      t.sample(s, t.line[idx], this.p);
      this.p.y += 0.05;
      const tg = t.tangents[idx];
      this.q.setFromAxisAngle(this.up, Math.atan2(tg.x, tg.z));
      const size = a > 0.01 ? 1 : 0;
      this.m.compose(this.p, this.q, this.sc.set(size, size, size));
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
