import * as THREE from 'three';

interface Particle {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  color: THREE.Color;
}

/** One instanced mesh per particle look; particles shrink out instead of fading. */
class Pool {
  readonly mesh: THREE.InstancedMesh;
  private parts: Particle[] = [];
  private cursor = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private sc = new THREE.Vector3();

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, count: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < count; i++) {
      this.parts.push({ alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), life: 0, maxLife: 1, size: 1, gravity: 0, color: new THREE.Color() });
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
      this.mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    }
  }

  spawn(pos: THREE.Vector3, vel: THREE.Vector3, life: number, size: number, color: number, gravity = 0): void {
    const p = this.parts[this.cursor];
    this.cursor = (this.cursor + 1) % this.parts.length;
    p.alive = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.life = p.maxLife = life;
    p.size = size;
    p.gravity = gravity;
    p.color.setHex(color);
  }

  update(dt: number): void {
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      if (p.pos.y < 0.05) { p.pos.y = 0.05; p.vel.y *= -0.3; }
      const f = p.life / p.maxLife;
      const s = p.size * (0.3 + 0.7 * f);
      this.sc.set(s, s, s);
      this.m.compose(p.pos, this.q, this.sc);
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, p.color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class Effects {
  readonly group = new THREE.Group();
  private puffs: Pool;
  private sparks: Pool;
  private rings: { mesh: THREE.Mesh; life: number; max: number; size: number }[] = [];
  private tmpV = new THREE.Vector3();
  private tmpP = new THREE.Vector3();

  constructor() {
    this.puffs = new Pool(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshLambertMaterial({ flatShading: true }), 420);
    this.sparks = new Pool(new THREE.OctahedronGeometry(0.18, 0), new THREE.MeshBasicMaterial(), 420);
    this.group.add(this.puffs.mesh, this.sparks.mesh);
  }

  dust(pos: THREE.Vector3, color = 0xf3e6c8, amount = 1): void {
    for (let i = 0; i < amount; i++) {
      this.tmpV.set((Math.random() - 0.5) * 2, 0.8 + Math.random() * 1.2, (Math.random() - 0.5) * 2);
      this.tmpP.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.2, (Math.random() - 0.5) * 0.6));
      this.puffs.spawn(this.tmpP, this.tmpV, 0.5 + Math.random() * 0.4, 0.5 + Math.random() * 0.5, color);
    }
  }

  spark(pos: THREE.Vector3, color: number, spread = 3, amount = 1): void {
    for (let i = 0; i < amount; i++) {
      this.tmpV.set((Math.random() - 0.5) * spread, 2 + Math.random() * 3, (Math.random() - 0.5) * spread);
      this.sparks.spawn(pos, this.tmpV, 0.3 + Math.random() * 0.3, 0.9 + Math.random() * 0.8, color, 14);
    }
  }

  burst(pos: THREE.Vector3, color: number, amount = 24): void {
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 4 + Math.random() * 8;
      this.tmpV.set(Math.cos(a) * sp, 3 + Math.random() * 6, Math.sin(a) * sp);
      this.sparks.spawn(pos, this.tmpV, 0.5 + Math.random() * 0.5, 1.4 + Math.random(), color, 16);
    }
    this.dust(pos, 0xffffff, 8);
  }

  /** Expanding ground ring (frost wave, pickups). */
  ring(pos: THREE.Vector3, color: number, size: number, life = 0.6): void {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.8, 1, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, 0.3, pos.z);
    this.group.add(mesh);
    this.rings.push({ mesh, life, max: life, size });
  }

  update(dt: number): void {
    this.puffs.update(dt);
    this.sparks.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const f = 1 - r.life / r.max;
      r.mesh.scale.setScalar(1 + f * r.size);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - f);
      if (r.life <= 0) {
        this.group.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      }
    }
  }
}
