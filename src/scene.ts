import * as THREE from 'three';
import type { TrackPalette } from './tracks';
import { toon } from './materials';

const isMobile = matchMedia('(pointer: coarse)').matches;

/** Renderer, sky, lights and the chase camera. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.5, 2500);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.4);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x6ccf5a, 1.5);
  private readonly sky: THREE.Mesh;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly clouds = new THREE.Group();
  private readonly sunDir = new THREE.Vector3(0.45, 0.8, 0.35).normalize();
  private content: THREE.Object3D | null = null;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camYaw = 0;
  private fovKick = 0;
  private shake = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile || devicePixelRatio < 2, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, isMobile ? 1.5 : 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.sun.castShadow = true;
    const size = isMobile ? 1024 : 2048;
    this.sun.shadow.mapSize.set(size, size);
    const sc = this.sun.shadow.camera;
    sc.left = -55; sc.right = 55; sc.top = 55; sc.bottom = -55; sc.near = 1; sc.far = 260;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        sunColor: { value: new THREE.Color() },
        sunDir: { value: this.sunDir },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunColor; uniform vec3 sunDir; varying vec3 vDir;
        void main(){
          float h = clamp(vDir.y, 0.0, 1.0);
          vec3 c = mix(horizon, top, pow(h, 0.55));
          float s = max(dot(normalize(vDir), sunDir), 0.0);
          c += sunColor * (smoothstep(0.9975, 0.999, s) * 1.2 + pow(s, 24.0) * 0.35);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), this.skyMat);
    this.scene.add(this.sky, this.clouds);
    this.buildClouds();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private buildClouds(): void {
    const mat = toon(0xffffff, { emissive: 0x444455 });
    for (let i = 0; i < 18; i++) {
      const cloud = new THREE.Group();
      const n = 3 + Math.floor(Math.random() * 4);
      for (let j = 0; j < n; j++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(14 + Math.random() * 14, 12, 8), mat);
        puff.position.set(j * 18 - n * 9, Math.random() * 6, Math.random() * 10);
        puff.scale.y = 0.6;
        cloud.add(puff);
      }
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
      const r = 650 + Math.random() * 350;
      cloud.position.set(Math.cos(a) * r, 120 + Math.random() * 120, Math.sin(a) * r);
      cloud.lookAt(0, cloud.position.y, 0);
      this.clouds.add(cloud);
    }
  }

  setPalette(p: TrackPalette): void {
    this.skyMat.uniforms.top.value.setHex(p.skyTop);
    this.skyMat.uniforms.horizon.value.setHex(p.skyHorizon);
    this.skyMat.uniforms.sunColor.value.setHex(p.sun);
    this.scene.fog = new THREE.Fog(p.fog, 140, 900);
    this.scene.background = new THREE.Color(p.skyHorizon);
    this.sun.color.setHex(p.sun);
    this.hemi.color.setHex(p.skyHorizon);
    this.hemi.groundColor.setHex(p.ground);
  }

  setContent(obj: THREE.Object3D | null): void {
    if (this.content) this.scene.remove(this.content);
    this.content = obj;
    if (obj) this.scene.add(obj);
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep a wide enough horizontal view on narrow/tall screens.
    this.camera.fov = w / h < 1.3 ? 82 : 70;
    this.camera.updateProjectionMatrix();
  }

  addShake(amount: number): void {
    this.shake = Math.max(this.shake, amount);
  }

  /** Chase camera behind a kart. introT 1→0 sweeps from a front view to behind during the countdown. */
  follow(dt: number, pos: THREE.Vector3, heading: number, speed: number, boosting: boolean, introT = 0, snap = false): void {
    let dy = heading - this.camYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.camYaw += dy * (snap ? 1 : 1 - Math.exp(-5 * dt));
    const yaw = this.camYaw + introT * Math.PI * 0.85;
    const dist = 7.2 + Math.min(speed, 40) * 0.035 + introT * 2;
    const height = 3.1 + introT * 0.6;
    const target = new THREE.Vector3(pos.x - Math.sin(yaw) * dist, height, pos.z - Math.cos(yaw) * dist);
    const look = new THREE.Vector3(pos.x + Math.sin(this.camYaw) * 5, 1.2, pos.z + Math.cos(this.camYaw) * 5);
    if (snap) { this.camPos.copy(target); this.camLook.copy(look); }
    this.camPos.lerp(target, snap ? 1 : 1 - Math.exp(-9 * dt));
    this.camLook.lerp(look, snap ? 1 : 1 - Math.exp(-12 * dt));
    this.camera.position.copy(this.camPos);
    if (this.shake > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake = Math.max(0, this.shake - dt * 2);
    }
    this.camera.lookAt(this.camLook);
    this.fovKick += ((boosting ? 1 : 0) - this.fovKick) * (1 - Math.exp(-4 * dt));
    const base = window.innerWidth / window.innerHeight < 1.3 ? 82 : 70;
    this.camera.fov = base + this.fovKick * 10;
    this.camera.updateProjectionMatrix();
    this.placeSun(pos);
  }

  /** Slow orbit for menus. */
  orbit(time: number, center: THREE.Vector3, radius = 9, height = 3.2): void {
    const a = time * 0.25;
    this.camera.position.set(center.x + Math.sin(a) * radius, height, center.z + Math.cos(a) * radius);
    this.camera.lookAt(center.x, 1.2, center.z);
    this.placeSun(center);
  }

  private placeSun(at: THREE.Vector3): void {
    this.sun.position.copy(at).addScaledVector(this.sunDir, 120);
    this.sun.target.position.copy(at);
    this.sky.position.copy(this.camera.position);
    this.clouds.position.set(this.camera.position.x * 0.9, 0, this.camera.position.z * 0.9);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }
}
