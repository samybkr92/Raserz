// Renderer, post-processing, sky/environment lighting, weather and the chase camera.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import type { Palette, SkyKey } from '../data/tracks';
import { TIME, PAINT, type Atmosphere } from '../data/atmosphere';
import { loadSky, sunDirection, horizonColor } from './pbr';
import { WeatherFx } from './weather';
import type { WetMirror } from './wetMirror';

/** Final colour grade (display space): speed blur, vibrance, filmic contrast, split toning (cool indigo shadows,
 * warm golden highlights), white balance, vignette and heat shimmer. */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, sat: { value: 1 }, contrast: { value: 1 }, warmth: { value: 0 }, vignette: { value: 0 }, haze: { value: 0 }, time: { value: 0 },
    split: { value: 0.6 }, shadowTint: { value: new THREE.Color(0.32, 0.26, 0.78) }, highTint: { value: new THREE.Color(1.0, 0.9, 0.74) }, blur: { value: 0 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float sat, contrast, warmth, vignette, haze, time, split, blur; uniform vec3 shadowTint, highTint; varying vec2 vUv;
    void main(){
      vec2 uv = vUv;
      if (haze > 0.0) {
        float m = smoothstep(0.5, 0.1, uv.y) * haze;
        uv.x += sin(uv.y * 90.0 + time * 7.0) * 0.0018 * m;
        uv.y += cos(uv.x * 70.0 + time * 5.0) * 0.0012 * m;
      }
      vec3 c = texture2D(tDiffuse, uv).rgb;
      // Speed blur: radial streaks towards the edges at high speed and on boost; the centre stays sharp.
      if (blur > 0.002) {
        vec2 dir = uv - vec2(0.5, 0.45);
        float k = blur * 0.075 * smoothstep(0.12, 0.6, length(dir));
        vec3 acc = c;
        for (int i = 1; i < 8; i++) acc += texture2D(tDiffuse, uv - dir * k * float(i) / 7.0).rgb;
        c = acc / 8.0;
      }
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      // Vibrance: lift muted colours more than ones already saturated (keeps sunsets from going blood red).
      float s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
      c = mix(vec3(l), c, 1.0 + (sat - 1.0) * (1.0 - s * 0.85));
      // Filmic S-curve contrast.
      vec3 sc = c * c * (3.0 - 2.0 * c);
      c = mix(c, sc, clamp(contrast - 1.0, 0.0, 1.0) * 2.0);
      // Split toning.
      float sh = 1.0 - smoothstep(0.0, 0.45, l), hi = smoothstep(0.5, 1.0, l);
      c += shadowTint * sh * split * 0.1;
      c *= mix(vec3(1.0), highTint, hi * split * 0.35);
      // White balance: warm shifts red/gold up and blue down.
      c *= vec3(1.0 + warmth * 0.12, 1.0 + warmth * 0.03, 1.0 - warmth * 0.14);
      float d = distance(vUv, vec2(0.5));
      c *= 1.0 - vignette * smoothstep(0.3, 0.85, d);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};

export type Quality = 'low' | 'medium' | 'high';
export const isTouchDevice = (): boolean => matchMedia('(pointer: coarse)').matches;

export function autoQuality(): Quality {
  return isTouchDevice() ? 'medium' : 'high';
}

const PRESETS: Record<Quality, { pr: number; shadow: number; bloom: boolean; ao: boolean; density: number }> = {
  low: { pr: 1, shadow: 1024, bloom: false, ao: false, density: 0.45 },
  medium: { pr: 1.5, shadow: 1536, bloom: true, ao: false, density: 0.75 },
  high: { pr: 2, shadow: 2048, bloom: true, ao: true, density: 1 },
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
  readonly weather = new WeatherFx();
  private grade: ShaderPass | null = null;
  private ao: GTAOPass | null = null;
  private readonly gradeU = { sat: 1, contrast: 1, warmth: 0, vignette: 0, haze: 0, bloom: 0.32, split: 0.6 };
  private flareEl: HTMLDivElement;
  private flareOn = false;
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
        // Painted sunset (real-city vistas): a mid band, painterly clouds lit by the low sun.
        painted: { value: 0 }, mid: { value: new THREE.Color() }, cloudLit: { value: new THREE.Color(0xffb27a) }, cloudShade: { value: new THREE.Color(0x6a4a8a) },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunColor; uniform vec3 sunDir; uniform float night; varying vec3 vDir;
        uniform float painted; uniform vec3 mid; uniform vec3 cloudLit; uniform vec3 cloudShade;
        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898,78.233,45.164))) * 43758.5453); }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * n2(p); p *= 2.03; a *= 0.5; } return s; }
        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.2, 1.0);
          vec3 c = mix(horizon, top, pow(max(h, 0.0), 0.5));
          if (painted > 0.5) {
            // Horizon orange -> pink band -> deep indigo zenith, warmer towards the sun.
            float sw = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0), 2.0);
            vec3 hz = mix(horizon * 0.9, horizon * 1.15, sw);
            c = mix(hz, mid, smoothstep(0.0, 0.22, h));
            c = mix(c, top, smoothstep(0.18, 0.75, h));
            // Painted cloud bands on a flat sky plane, lit pink-orange from the sun side.
            if (d.y > 0.0) {
              vec2 uv = d.xz / (d.y + 0.12) * 1.6;
              float cl = fbm(uv * vec2(0.9, 2.4) + vec2(3.1, 1.7));
              float m = smoothstep(0.52, 0.72, cl) * smoothstep(0.0, 0.08, d.y) * (1.0 - smoothstep(0.55, 0.9, d.y));
              float lit = clamp(0.35 + 0.65 * fbm(uv * 2.2 + 7.0) + sw * 0.5, 0.0, 1.3);
              vec3 cc = mix(cloudShade, cloudLit, lit);
              c = mix(c, cc, m * 0.92);
            }
          }
          c = mix(c, horizon * 0.8, smoothstep(0.0, -0.2, h));
          float s = max(dot(d, sunDir), 0.0);
          c += sunColor * (smoothstep(0.9985, 0.9995, s) * 2.0 + pow(s, 32.0) * 0.4 + pow(s, 4.0) * 0.08);
          if (painted > 0.5) c += vec3(1.0, 0.85, 0.55) * smoothstep(0.9965, 0.9985, s) * 3.0 + sunColor * pow(s, 90.0) * 1.2;
          // Low sun: a wide warm glow hugging the horizon (sunsets, golden hour, dusk).
          float low = 1.0 - smoothstep(0.05, 0.35, sunDir.y);
          c += sunColor * low * pow(s, 6.0) * 0.55 * (1.0 - smoothstep(0.0, 0.45, max(d.y, 0.0)));
          if (night > 0.5) {
            vec3 cell = floor(d * 220.0);
            float star = step(0.9975, hash(cell)) * smoothstep(0.05, 0.3, d.y);
            c += vec3(star) * 0.9;
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 16), this.skyMat);
    this.scene.add(this.sky, this.clouds, this.weather.group);
    this.flareEl = buildFlare();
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
    this.ao = null;
    // Every quality gets the colour grade; bloom from medium up, ambient occlusion on high.
    const size = this.renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: this.quality === 'high' ? 4 : 0 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (pr.ao) {
      this.ao = new GTAOPass(this.scene, this.camera, size.x, size.y);
      this.ao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.4, thickness: 1.2, scale: 1.2, samples: 12 });
      this.ao.blendIntensity = 0.9;
      this.composer.addPass(this.ao);
    }
    if (pr.bloom) {
      // Linear-HDR threshold just under 1: the sun, glowing sky near it, lamps, neon and glints bloom.
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), this.bloomStrength(), 0.55, 0.9);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.applyGrade();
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

  private applyGrade(): void {
    const g = this.grade?.uniforms;
    if (g) for (const k of ['sat', 'contrast', 'warmth', 'vignette', 'split'] as const) g[k].value = this.gradeU[k];
    if (this.bloom) this.bloom.strength = this.bloomStrength();
  }

  /** Atmosphere bloom (0..1) mapped to a safe pass strength. */
  private bloomStrength(): number { return 0.25 + this.gradeU.bloom * 0.6; }

  /** Track lighting: sky colours, fog, sun, image-based environment, weather, grade (atmosphere = race track). */
  setEnvironment(p: Palette, a?: Atmosphere): void {
    this.skyToken++;
    this.skyMat.uniforms.top.value.setHex(p.skyTop);
    this.skyMat.uniforms.horizon.value.setHex(p.skyHorizon);
    this.skyMat.uniforms.sunColor.value.setHex(p.sun);
    this.skyMat.uniforms.night.value = p.night ? 1 : 0;
    const painted = !!a?.skyMid;
    this.skyMat.uniforms.painted.value = painted ? 1 : 0;
    if (a?.skyMid) {
      this.skyMat.uniforms.mid.value.setHex(a.skyMid);
      this.skyMat.uniforms.cloudLit.value.setHex(PAINT[a.time].lit);
      this.skyMat.uniforms.cloudShade.value.setHex(PAINT[a.time].shade);
    }
    const far = a?.fogFar ?? (p.rain ? 700 : 1300);
    this.scene.fog = new THREE.Fog(p.fog, far * 0.16, far);
    // Real cities are seen to the horizon.
    this.camera.far = far > 2000 ? far * 4 : 3000;
    this.camera.updateProjectionMatrix();
    this.sky.scale.setScalar(far > 2000 ? (far * 3.6) / 2400 : 1);
    this.scene.background = new THREE.Color(p.skyHorizon);
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.hemi.color.setHex(p.ambient);
    this.hemi.groundColor.setHex(p.night ? 0x4a3a8a : p.ground);
    this.hemi.intensity = p.hemi ?? (p.night ? 2.6 : 1.1);
    this.renderer.toneMappingExposure = p.exposure ?? (p.night ? 1.45 : 1.0);
    this.clouds.visible = !p.night && !!a && !painted; // studio scenes (no atmosphere) are indoors; painted skies have their own
    const g = a?.grade;
    Object.assign(this.gradeU, g ? { sat: g.sat, contrast: g.contrast, warmth: g.warmth, vignette: g.vignette, bloom: g.bloom } : { sat: 1.08, contrast: 1.04, warmth: 0, vignette: 0.22, bloom: 0.32 });
    // Warm low-sun scenes split-tone hardest (indigo shadows, golden highlights); studios stay neutral.
    this.gradeU.split = !a ? 0.15 : ['sunset', 'golden', 'sunrise', 'dusk'].includes(a.time) ? 1 : a.time === 'night' ? 0.7 : 0.5;
    this.gradeU.haze = a?.heatHaze ? 1 : 0;
    this.applyGrade();
    this.setHaze(false);
    this.flareOn = !!a?.flare && !p.night;
    // Painted skies place the sun by time of day (HDRI skies take it from the image in setSky).
    if (a) {
      const el = THREE.MathUtils.degToRad(TIME[a.time].sunElev), az = a.sunAz ?? 0.9;
      this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    }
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
    // The capture scene is throwaway (the sky material is shared and stays).
    for (const o of envScene.children) { const m = o as THREE.Mesh; m.geometry.dispose(); if (m.material !== this.skyMat) (m.material as THREE.Material).dispose(); }
    const scale = this.quality === 'low' ? 0.35 : this.quality === 'medium' ? 0.7 : 1;
    this.weather.set(a ? a.weather : p.rain ? ['rain'] : p.snow ? ['snow'] : [], scale, a?.neon, !!p.night || a?.time === 'dusk');
    this.sky.visible = true;
  }

  /** Real HDRI sky: lights and reflects the scene; optionally also the visible background. */
  async setSky(key: SkyKey, asBackground: boolean, night = false, warm = false, envScale = 1): Promise<void> {
    const token = ++this.skyToken;
    let hdr: THREE.DataTexture;
    try { hdr = await loadSky(key); } catch { return; } // keep the procedural sky
    if (token !== this.skyToken) return;
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromEquirectangular(hdr);
    this.scene.environment = this.envRT.texture;
    // City-night skies are bright HDRs (street lights): use them for reflections, not fill light.
    this.scene.environmentIntensity = (night ? (key === 'citynight' || key === 'streetnight' ? 0.7 : 1.6) : 1.0) * envScale;
    if (asBackground) {
      this.scene.background = hdr;
      // Low-sun skies are bright around the sun: dim them a touch so the sky keeps its colour.
      this.scene.backgroundIntensity = night ? 1.6 : warm ? 0.8 : 1.0;
      this.sky.visible = false;
      this.clouds.visible = false;
      this.sunDir.copy(sunDirection(hdr));
      const fog = horizonColor(hdr).multiplyScalar(night ? 1.6 : 1);
      // Tone-map-ish compression so fog matches the displayed horizon.
      fog.r = fog.r / (1 + fog.r); fog.g = fog.g / (1 + fog.g); fog.b = fog.b / (1 + fog.b);
      fog.multiplyScalar(1.6);
      // Warm skies: lean the fog towards the palette's sunset tint instead of the pale horizon.
      if (this.scene.fog) (this.scene.fog as THREE.Fog).color.lerp(fog, warm ? 0.45 : 1);
    }
  }
  private skyToken = 0;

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
  /** `boost`: 0 none, ~0.6 ordinary boost, 1 Plasma Nitro (FOV 60° → 75°). */
  follow(dt: number, pos: THREE.Vector3, heading: number, speed: number, boost: number, intro = 0, snap = false): void {
    let dy = heading - this.camYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.camYaw += dy * (snap ? 1 : 1 - Math.exp(-4.5 * dt));
    const yaw = this.camYaw + intro * Math.PI * 0.85;
    // Low and close behind the car (the buggy fills the frame like a broadcast chase shot).
    const dist = 6.4 + Math.min(Math.max(speed, 0), 46) * 0.035 + intro * 3;
    const target = new THREE.Vector3(pos.x - Math.sin(yaw) * dist, pos.y + 2.25 + intro, pos.z - Math.cos(yaw) * dist);
    const look = new THREE.Vector3(pos.x + Math.sin(this.camYaw) * 6, pos.y + 1.15, pos.z + Math.cos(this.camYaw) * 6);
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
    this.fovKick += (boost - this.fovKick) * (1 - Math.exp(-4 * dt));
    const base = this.camera.aspect < 1.3 ? 76 : 60;
    this.camera.fov = base + this.fovKick * 15;
    this.camera.updateProjectionMatrix();
    this.setBlur(THREE.MathUtils.clamp((speed - 26) / 22, 0, 1) * 0.35 + this.fovKick * 0.65);
    this.place(pos, dt);
  }

  private setBlur(v: number): void { if (this.grade) this.grade.uniforms.blur.value = v; }

  orbit(time: number, center: THREE.Vector3, radius = 8, height = 2.6): void {
    this.setBlur(0);
    const a = time * 0.3;
    this.camera.position.set(center.x + Math.sin(a) * radius, center.y + height, center.z + Math.cos(a) * radius);
    this.camera.lookAt(center.x, center.y + 1, center.z);
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.place(center, 0.016);
  }

  /** Workshop camera: slow drifts across the front three-quarter view, kept inside the room; `shift` moves the car right of centre. */
  workshopCam(time: number, c: THREE.Vector3, shift: number, wide = false): void {
    this.setBlur(0);
    const a = wide ? 0.2 + Math.sin(time * 0.09) * 0.25 : 0.62 + Math.sin(time * 0.09) * 0.42;
    const r = (wide ? 7.8 : 6.4) + Math.sin(time * 0.13) * 0.7;
    const h = (wide ? 1.9 : 1.2) + (0.5 + 0.5 * Math.sin(time * 0.11 + 1)) * 1.1;
    this.camera.position.set(c.x + Math.sin(a) * r, h, c.z + Math.cos(a) * r);
    const look = new THREE.Vector3(c.x, c.y, c.z);
    if (shift && this.camera.aspect > 1.2) {
      const right = new THREE.Vector3().subVectors(look, this.camera.position).cross(new THREE.Vector3(0, 1, 0)).normalize();
      look.addScaledVector(right, -r * shift);
    }
    this.camera.lookAt(look);
    this.camera.fov = 46;
    this.camera.updateProjectionMatrix();
    this.place(c, 0.016);
  }

  /** Paddock camera: a gentle handheld drift in front of the framed plot (driver left, car right). */
  paddockCam(time: number, c: THREE.Vector3, shift: number): void {
    this.setBlur(0);
    const sway = Math.sin(time * 0.23), bob = Math.sin(time * 0.31 + 1);
    this.camera.position.set(c.x + sway * 0.7, 2.5 + bob * 0.15, c.z + 9.6 + Math.sin(time * 0.17) * 0.4);
    const look = new THREE.Vector3(c.x, c.y, c.z);
    if (shift && this.camera.aspect > 1.2) {
      const right = new THREE.Vector3().subVectors(look, this.camera.position).cross(new THREE.Vector3(0, 1, 0)).normalize();
      look.addScaledVector(right, -8 * shift);
    }
    this.camera.lookAt(look);
    this.camera.fov = 42;
    this.camera.updateProjectionMatrix();
    this.place(c, 0.016);
  }

  /** Pre-race drone shot (f 0 -> 1): high over the city, flying the last stretch of the lap down onto the grid. */
  /** Pre-race flyover: high over the city, down the circuit, then glides into the chase position behind the player. */
  droneCam(track: { length: number; sample(s: number, lateral?: number, out?: THREE.Vector3): THREE.Vector3 }, f: number, grid: THREE.Vector3, heading: number): void {
    this.setBlur(0);
    const e = f * f * (3 - 2 * f);
    const s = -680 + 650 * e;
    const p = track.sample(((s % track.length) + track.length) % track.length, 55 * (1 - e) + 8);
    const h = 7 + 170 * Math.pow(1 - e, 1.7);
    const eye = new THREE.Vector3(p.x, p.y + h, p.z);
    const ahead = track.sample((((s + 90 + 320 * (1 - e)) % track.length) + track.length) % track.length, 0);
    const look = ahead.lerp(new THREE.Vector3(grid.x, grid.y + 1, grid.z), THREE.MathUtils.smoothstep(f, 0.7, 1));
    // Last stretch: settle exactly where follow() puts the chase camera, so the hand-over has no cut.
    const k = THREE.MathUtils.smoothstep(f, 0.8, 1);
    const sx = Math.sin(heading), cz = Math.cos(heading);
    eye.lerp(new THREE.Vector3(grid.x - sx * 6.4, grid.y + 2.25, grid.z - cz * 6.4), k);
    look.lerp(new THREE.Vector3(grid.x + sx * 6, grid.y + 1.15, grid.z + cz * 6), k);
    this.camYaw = heading;
    this.camPos.copy(eye); this.camLook.copy(look);
    this.camera.position.copy(eye);
    this.camera.lookAt(look);
    this.camera.fov = THREE.MathUtils.lerp(52, this.camera.aspect < 1.3 ? 76 : 60, k);
    this.camera.updateProjectionMatrix();
    this.place(look, 0.016);
  }

  lookFrom(eye: THREE.Vector3, at: THREE.Vector3, fov = 55): void {
    this.setBlur(0);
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
    this.weather.update(dt, this.camera.position);
    if (this.grade) this.grade.uniforms.time.value += dt;
  }

  /** Screen-space sun flare: ghosts along the line from the sun through the screen centre. */
  private updateFlare(): void {
    const el = this.flareEl;
    if (!this.flareOn || !this.sky.parent) { el.style.opacity = '0'; return; }
    const p = this.camera.position.clone().addScaledVector(this.sunDir, 1000).project(this.camera);
    const front = this.camera.getWorldDirection(new THREE.Vector3()).dot(this.sunDir) > 0;
    const edge = Math.max(Math.abs(p.x), Math.abs(p.y));
    const vis = front && edge < 1.25 ? THREE.MathUtils.clamp((1.25 - edge) / 0.5, 0, 1) : 0;
    el.style.opacity = vis.toFixed(2);
    if (!vis) return;
    const w = window.innerWidth, h = window.innerHeight;
    const kids = el.children as HTMLCollectionOf<HTMLElement>;
    for (let i = 0; i < kids.length; i++) {
      const t = Number(kids[i].dataset.t);
      // t = 0 at the sun, 1 at the centre, >1 mirrored past it.
      const x = (p.x * (1 - t) * 0.5 + 0.5) * w, y = (-p.y * (1 - t) * 0.5 + 0.5) * h;
      kids[i].style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    }
  }

  /** Heat haze only while racing (not in menus). */
  setHaze(on: boolean): void {
    if (this.grade) this.grade.uniforms.haze.value = on ? this.gradeU.haze : 0;
  }

  /** Wet-road reflection of the current race (rendered before the frame). */
  mirror: WetMirror | null = null;

  render(): void {
    this.updateFlare();
    this.mirror?.update(this.renderer, this.scene, this.camera);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

function buildFlare(): HTMLDivElement {
  const el = document.createElement('div');
  el.id = 'lensflare';
  // [position along sun→centre axis, size px, colour, kind]
  const parts: [number, number, string, string][] = [
    [0, 280, 'rgba(255,240,210,0.4)', 'glow'], [0, 60, 'rgba(255,255,245,0.85)', 'core'], [0.45, 40, 'rgba(255,190,120,0.14)', 'disc'],
    [0.75, 18, 'rgba(160,220,255,0.18)', 'disc'], [1.25, 80, 'rgba(255,170,90,0.1)', 'ring'], [1.6, 28, 'rgba(140,255,200,0.12)', 'disc'], [2.0, 120, 'rgba(120,160,255,0.07)', 'ring'],
  ];
  for (const [t, size, color, kind] of parts) {
    const d = document.createElement('i');
    d.dataset.t = String(t);
    d.className = kind;
    d.style.width = d.style.height = size + 'px';
    d.style.setProperty('--c', color);
    el.appendChild(d);
  }
  document.body.appendChild(el);
  return el;
}
