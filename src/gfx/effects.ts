// Pooled particles (instanced), volumetric tire smoke, sparks, expanding shock rings, beams and rubber skid marks.
import * as THREE from 'three';

interface P {
  alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  max: number;
  size: number;
  grav: number;
  color: THREE.Color;
  grow: number;
  stretch: boolean;
}

class Pool {
  readonly mesh: THREE.InstancedMesh;
  private ps: P[] = [];
  private cur = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, n: number) {
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < n; i++) {
      this.ps.push({
        alive: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        max: 1,
        size: 1,
        grav: 0,
        color: new THREE.Color(),
        grow: 0,
        stretch: false,
      });
      this.mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
  }

  spawn(pos: THREE.Vector3, vel: THREE.Vector3, life: number, size: number, color: number, grav = 0, grow = 0, stretch = false): void {
    const p = this.ps[this.cur];
    this.cur = (this.cur + 1) % this.ps.length;
    p.alive = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.life = p.max = life;
    p.size = size;
    p.grav = grav;
    p.color.setHex(color);
    p.grow = grow;
    p.stretch = stretch;
  }

  update(dt: number): void {
    for (let i = 0; i < this.ps.length; i++) {
      const p = this.ps[i];
      if (!p.alive) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      p.vel.y -= p.grav * dt;
      p.vel.multiplyScalar(Math.exp(-1.55 * dt));
      p.pos.addScaledVector(p.vel, dt);
      const f = p.life / p.max;
      const sz = p.size * (p.grow ? 1 + (1 - f) * p.grow : 0.25 + 0.75 * f);
      if (p.stretch && p.vel.lengthSq() > 0.25) {
        this.dir.copy(p.vel).normalize();
        this.q.setFromUnitVectors(this.up, this.dir);
        const len = Math.min(4.2, 1 + p.vel.length() * 0.14);
        this.s.set(sz * 0.55, sz * len, sz * 0.55);
      } else {
        this.q.identity();
        this.s.set(sz, sz * 0.85, sz);
      }
      this.mesh.setMatrixAt(i, this.m.compose(p.pos, this.q, this.s));
      this.mesh.setColorAt(i, p.color);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export class Effects {
  readonly group = new THREE.Group();
  private smoke: Pool;
  private sparks: Pool;
  private rings: { m: THREE.Mesh; life: number; max: number; size: number }[] = [];
  private beams: { m: THREE.Mesh; life: number }[] = [];
  private skids: THREE.Mesh;
  private skidPos: Float32Array;
  private skidCursor = 0;
  private readonly SKIDS = 1600;
  private tmp = new THREE.Vector3();

  constructor() {
    const smokeMat = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.48, depthWrite: false });
    smokeMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\n  diffuseColor.a *= pow(smoothstep(0.05, 0.92, abs(dot(normal, normalize(vViewPosition)))), 1.35);',
      );
    };
    this.smoke = new Pool(new THREE.IcosahedronGeometry(0.52, 2), smokeMat, 650);
    this.sparks = new Pool(
      new THREE.OctahedronGeometry(0.13),
      new THREE.MeshBasicMaterial({ toneMapped: false, blending: THREE.AdditiveBlending, transparent: true, opacity: 0.95, depthWrite: false }),
      650,
    );

    // Dual-edge feathered tire rubber skid marks
    const sc = document.createElement('canvas');
    sc.width = 64;
    sc.height = 16;
    const sg = sc.getContext('2d')!;
    const gr = sg.createLinearGradient(0, 0, 64, 0);
    gr.addColorStop(0, 'rgba(10,10,12,0)');
    gr.addColorStop(0.18, 'rgba(12,12,15,0.85)');
    gr.addColorStop(0.38, 'rgba(18,18,22,0.45)');
    gr.addColorStop(0.62, 'rgba(18,18,22,0.45)');
    gr.addColorStop(0.82, 'rgba(12,12,15,0.85)');
    gr.addColorStop(1, 'rgba(10,10,12,0)');
    sg.fillStyle = gr;
    sg.fillRect(0, 0, 64, 16);
    const skidTex = new THREE.CanvasTexture(sc);

    this.skidPos = new Float32Array(this.SKIDS * 4 * 3);
    const skidUv = new Float32Array(this.SKIDS * 4 * 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < this.SKIDS; i++) {
      const a = i * 4;
      skidUv.set([0, 0, 1, 0, 0, 1, 1, 1], i * 8);
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(skidUv, 2));
    g.setIndex(idx);
    this.skids = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        map: skidTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
      }),
    );
    this.skids.frustumCulled = false;
    this.group.add(this.smoke.mesh, this.sparks.mesh, this.skids);
  }

  dust(pos: THREE.Vector3, color: number, n = 1, size = 0.7): void {
    for (let i = 0; i < n; i++) {
      this.tmp.set((Math.random() - 0.5) * 2.2, 0.7 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2);
      this.smoke.spawn(
        pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.25, (Math.random() - 0.5) * 0.7)),
        this.tmp,
        0.5 + Math.random() * 0.4,
        size * (0.75 + Math.random() * 0.55),
        color,
        -0.45,
        1.15,
      );
    }
  }

  spark(pos: THREE.Vector3, color: number, spread = 3, n = 1): void {
    for (let i = 0; i < n; i++) {
      this.tmp.set((Math.random() - 0.5) * spread, 1.8 + Math.random() * 3.4, (Math.random() - 0.5) * spread);
      this.sparks.spawn(pos, this.tmp, 0.28 + Math.random() * 0.28, 0.85 + Math.random() * 0.75, color, 15, 0, true);
    }
  }

  burst(pos: THREE.Vector3, color: number, n = 20): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = 4.5 + Math.random() * 9.5;
      this.tmp.set(Math.cos(a) * sp, 3 + Math.random() * 7, Math.sin(a) * sp);
      this.sparks.spawn(pos, this.tmp, 0.48 + Math.random() * 0.48, 1.3 + Math.random(), color, 16, 0, true);
    }
    this.dust(pos, 0xffffff, 7, 1.05);
  }

  ring(pos: THREE.Vector3, color: number, size: number, life = 0.6): void {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(0.84, 1, 64),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos).setY(pos.y + 0.4);
    this.group.add(m);
    this.rings.push({ m, life, max: life, size });
  }

  beam(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const d = to.clone().sub(from);
    const len = d.length();
    const m = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, len, 8, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.92, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    m.position.copy(from).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.group.add(m);
    this.beams.push({ m, life: 0.25 });
  }

  skid(a: THREE.Vector3, b: THREE.Vector3, width = 0.36): void {
    const dir = b.clone().sub(a).setY(0);
    if (dir.lengthSq() < 0.01) return;
    dir.normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(width);
    const i = this.skidCursor;
    this.skidCursor = (this.skidCursor + 1) % this.SKIDS;
    const put = (k: number, v: THREE.Vector3) => {
      this.skidPos[(i * 4 + k) * 3] = v.x;
      this.skidPos[(i * 4 + k) * 3 + 1] = v.y + 0.05;
      this.skidPos[(i * 4 + k) * 3 + 2] = v.z;
    };
    put(0, a.clone().sub(side));
    put(1, a.clone().add(side));
    put(2, b.clone().sub(side));
    put(3, b.clone().add(side));
    (this.skids.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  update(dt: number): void {
    this.smoke.update(dt);
    this.sparks.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const f = 1 - r.life / r.max;
      r.m.scale.setScalar(1 + f * r.size);
      (r.m.material as THREE.MeshBasicMaterial).opacity = 0.88 * (1 - f);
      if (r.life <= 0) {
        this.group.remove(r.m);
        r.m.geometry.dispose();
        (r.m.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
      }
    }
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      (b.m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, b.life * 4);
      if (b.life <= 0) {
        this.group.remove(b.m);
        b.m.geometry.dispose();
        (b.m.material as THREE.Material).dispose();
        this.beams.splice(i, 1);
      }
    }
  }
}
