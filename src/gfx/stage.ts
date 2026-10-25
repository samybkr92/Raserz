// Renderer, post-processing, sky/environment lighting, weather and the chase camera.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Palette, SkyKey } from '../data/tracks';
import { loadSky, sunDirection, horizonColor } from './pbr';

export type Quality = 'low' | 'medium' | 'high';
export const isTouchDevice = (): boolean => matchMedia('(pointer: coarse)').matches;

export function autoQuality(): Quality {
  return isTouchDevice() ? 'medium' : 'high';
}

const PRESETS: Record<Quality, { pr: number; shadow: number; bloom: boolean; density: number }> = {
  low: { pr: 1, shadow: 1024, bloom: false, density: 0.45 },
  medium: { pr: 1.5, shadow: 1536, bloom: true, density: 0.75 },
  high: { pr: 2, shadow: 2048, bloom: true, density: 1 },
};

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(68, 1, 0.3, 3000);
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.1);
  quality: Quality;
  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly sky: THREE.Mesh;
  private readonly clouds = new THREE.Group();
  private readonly sunDir = new THREE.Vector3(0.5, 0.75, 0.3).normalize();
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private weather: THREE.Points | null = null;
  private weatherKind: 'rain' | 'snow' | null = null;
  private content: THREE.Object3D | null = null;
  // Chase camera state.
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camYaw = 0;
  private fovKick = 0;
  private shakeAmt = 0;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality !== 'low', powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60; sc.near = 1; sc.far = 300;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target, this.hemi);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
        sunDir: { value: this.sunDir }, night: { value: 0 },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunColor; uniform vec3 sunDir; uniform float night; varying vec3 vDir;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.2, 1.0);
          vec3 c = mix(horizon, top, pow(max(h, 0.0), 0.5));
          c = mix(c, horizon * 0.8, smoothstep(0.0, -0.2, h));
          float s = max(dot(d, sunDir), 0.0);
          c += sunColor * (smoothstep(0.9985, 0.9995, s) * 2.0 + pow(s, 32.0) * 0.4 + pow(s, 4.0) * 0.08);
          if (night > 0.5) {
            vec3 cell = floor(d * 220.0);
            float star = step(0.9975, hash(cell)) * smoothstep(0.05, 0.3, d.y);
            c += vec3(star) * 0.9;
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), this.skyMat);
    this.scene.add(this.sky, this.clouds);
    this.buildClouds();
    this.applyQuality();
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  get density(): number { return PRESETS[this.quality].density; }

  setQuality(q: Quality): void {
    this.quality = q;
    this.applyQuality();
  }

  private applyQuality(): void {
    const pr = PRESETS[this.quality];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, pr.pr));
    this.sun.shadow.mapSize.set(pr.shadow, pr.shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.composer?.dispose();
    this.composer = null;
    this.bloom = null;
    if (pr.bloom) {
      const size = this.renderer.getSize(new THREE.Vector2());
      const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: this.quality === 'high' ? 4 : 0 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.45, 0.88);
      this.composer.addPass(this.bloom);
      this.composer.addPass(new OutputPass());
    }
    this.resize();
  }

  private buildClouds(): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0x777788, emissiveIntensity: 0.5, fog: false });
    for (let i = 0; i < 22; i++) {
      const cloud = new THREE.Group();
      const n = 3 + Math.floor(Math.random() * 4);
      for (let j = 0; j < n; j++) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(16 + Math.random() * 16, 2), mat);
        puff.position.set(j * 20 - n * 10, Math.random() * 8, Math.random() * 12);
        puff.scale.y = 0.55;
        cloud.add(puff);
      }
      const a = (i / 22) * Math.PI * 2 + Math.random() * 0.2;
      const r = 900 + Math.random() * 500;
      cloud.position.set(Math.cos(a) * r, 160 + Math.random() * 160, Math.sin(a) * r);
      cloud.lookAt(0, cloud.position.y, 0);
      this.clouds.add(cloud);
    }
  }

  /** Track lighting: sky colours, fog, sun, image-based environment, weather. */
  setEnvironment(p: Palette): void {
    this.skyToken++;
    this.skyMat.uniforms.top.value.setHex(p.skyTop);
    this.skyMat.uniforms.horizon.value.setHex(p.skyHorizon);
    this.skyMat.uniforms.sunColor.value.setHex(p.sun);
    this.skyMat.uniforms.night.value = p.night ? 1 : 0;
    this.scene.fog = new THREE.Fog(p.fog, p.rain ? 120 : 220, p.rain ? 700 : 1300);
    this.scene.background = new THREE.Color(p.skyHorizon);
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.night ? 2.2 : p.sunIntensity;
    this.hemi.color.setHex(p.ambient);
    this.hemi.groundColor.setHex(p.night ? 0x4a3a8a : p.ground);
    this.hemi.intensity = p.night ? 2.6 : 1.1;
    this.renderer.toneMappingExposure = p.night ? 1.45 : 1.0;
    this.clouds.visible = !p.night;
    // Environment map from the sky so paint and chrome reflect the right colours.
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.skyMat));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: p.ground }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -1;
    envScene.add(ground);
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0.02);
    this.scene.environment = this.envRT.texture;
    this.setWeather(p.rain ? 'rain' : p.snow ? 'snow' : null);
    this.sky.visible = true;
  }

  /** Real HDRI sky: lights and reflects the scene; optionally also the visible background. */
  async setSky(key: SkyKey, asBackground: boolean, night = false): Promise<void> {
    const token = ++this.skyToken;
    let hdr: THREE.DataTexture;
    try { hdr = await loadSky(key); } catch { return; } // keep the procedural sky
    if (token !== this.skyToken) return;
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromEquirectangular(hdr);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = night ? 1.6 : 1.0;
    if (asBackground) {
      this.scene.background = hdr;
      this.scene.backgroundIntensity = night ? 1.6 : 1.0;
      this.sky.visible = false;
      this.clouds.visible = false;
      this.sunDir.copy(sunDirection(hdr));
      const fog = horizonColor(hdr).multiplyScalar(night ? 1.6 : 1);
      // Tone-map-ish compression so fog matches the displayed horizon.
      fog.r = fog.r / (1 + fog.r); fog.g = fog.g / (1 + fog.g); fog.b = fog.b / (1 + fog.b);
      fog.multiplyScalar(1.6);
      if (this.scene.fog) (this.scene.fog as THREE.Fog).color.copy(fog);
    }
  }
  private skyToken = 0;

  private setWeather(kind: 'rain' | 'snow' | null): void {
    if (this.weather) { this.scene.remove(this.weather); this.weather.geometry.dispose(); this.weather = null; }
    this.weatherKind = kind;
    if (!kind) return;
    const n = this.quality === 'low' ? 800 : 2400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 120; pos[i * 3 + 1] = Math.random() * 60; pos[i * 3 + 2] = (Math.random() - 0.5) * 120; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    // Soft round sprite (rain streak / snowflake) instead of square points.
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g2 = c.getContext('2d')!;
    if (kind === 'rain') { const gr = g2.createLinearGradient(16, 0, 16, 32); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(220,235,255,0.9)'); g2.fillStyle = gr; g2.fillRect(14, 0, 3, 32); }
    else { const gr = g2.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g2.fillStyle = gr; g2.fillRect(0, 0, 32, 32); }
    const m = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(c), size: kind === 'rain' ? 0.5 : 0.22, transparent: true, opacity: kind === 'rain' ? 0.55 : 0.85, depthWrite: false, sizeAttenuation: true,
    });
    this.weather = new THREE.Points(g, m);
    this.weather.frustumCulled = false;
    this.scene.add(this.weather);
  }

  setContent(obj: THREE.Object3D | null): void {
    if (this.content) this.scene.remove(this.content);
    this.content = obj;
    if (obj) this.scene.add(obj);
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h);
    this.bloom?.resolution.set(w / 2, h / 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  shake(a: number): void { this.shakeAmt = Math.max(this.shakeAmt, a); }

  /** Chase camera; intro 1→0 sweeps from a front view to behind during the countdown. */
  follow(dt: number, pos: THREE.Vector3, heading: number, speed: number, boosting: boolean, intro = 0, snap = false): void {
    let dy = heading - this.camYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.camYaw += dy * (snap ? 1 : 1 - Math.exp(-4.5 * dt));
    const yaw = this.camYaw + intro * Math.PI * 0.85;
    const dist = 7.6 + Math.min(Math.max(speed, 0), 46) * 0.04 + intro * 3;
    const target = new THREE.Vector3(pos.x - Math.sin(yaw) * dist, pos.y + 3.1 + intro, pos.z - Math.cos(yaw) * dist);
    const look = new THREE.Vector3(pos.x + Math.sin(this.camYaw) * 5, pos.y + 1.3, pos.z + Math.cos(this.camYaw) * 5);
    if (snap) { this.camPos.copy(target); this.camLook.copy(look); }
    this.camPos.lerp(target, snap ? 1 : 1 - Math.exp(-8 * dt));
    this.camPos.y += (target.y - this.camPos.y) * (1 - Math.exp(-4 * dt));
    this.camLook.lerp(look, snap ? 1 : 1 - Math.exp(-12 * dt));
    this.camera.position.copy(this.camPos);
    if (this.shakeAmt > 0) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmt;
      this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2);
    }
    this.camera.lookAt(this.camLook);
    this.fovKick += ((boosting ? 1 : 0) - this.fovKick) * (1 - Math.exp(-4 * dt));
    const base = this.camera.aspect < 1.3 ? 80 : 68;
    this.camera.fov = base + this.fovKick * 11;
    this.camera.updateProjectionMatrix();
    this.place(pos, dt);
  }

  orbit(time: number, center: THREE.Vector3, radius = 8, height = 2.6): void {
    const a = time * 0.3;
    this.camera.position.set(center.x + Math.sin(a) * radius, center.y + height, center.z + Math.cos(a) * radius);
    this.camera.lookAt(center.x, center.y + 1, center.z);
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.place(center, 0.016);
  }

  lookFrom(eye: THREE.Vector3, at: THREE.Vector3, fov = 55): void {
    this.camera.position.copy(eye);
    this.camera.lookAt(at);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.place(at, 0.016);
  }

  private place(at: THREE.Vector3, dt: number): void {
    this.sun.position.copy(at).addScaledVector(this.sunDir, 150);
    this.sun.target.position.copy(at);
    this.sky.position.copy(this.camera.position);
    this.clouds.position.set(this.camera.position.x * 0.92, 0, this.camera.position.z * 0.92);
    if (this.weather) {
      this.weather.position.set(this.camera.position.x, this.camera.position.y - 20, this.camera.position.z);
      const p = this.weather.geometry.getAttribute('position') as THREE.BufferAttribute;
      const fall = (this.weatherKind === 'rain' ? 38 : 4) * dt;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - fall;
        if (y < 0) y += 60;
        p.setY(i, y);
        if (this.weatherKind === 'snow') p.setX(i, p.getX(i) + Math.sin(y * 0.3 + i) * 0.02);
      }
      p.needsUpdate = true;
    }
  }

  render(): void {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}
