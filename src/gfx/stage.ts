// Renderer, post-processing, volumetric sky/environment lighting, weather and dynamic motorsport camera.
import * as THREE from 'three';
import { PostStack, type PostOptions } from './post';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Palette, SkyKey } from '../data/tracks';
import { TIME, PAINT, type Atmosphere } from '../data/atmosphere';
import { loadSky, sunDirection, horizonColor } from './pbr';
import { WeatherFx } from './weather';
import type { WetMirror } from './wetMirror';
import type { CarProbe } from './carProbe';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export type CamMode = 'chase' | 'close' | 'hood';
export type GaragePreset = 'auto' | 'front' | 'side' | 'rear' | 'driver';

export const isTouchDevice = (): boolean => matchMedia('(pointer: coarse)').matches;

/**
 * Pick a starting quality from the graphics chip: software rendering gets Low, phones/tablets and integrated laptop
 * chips Medium, Apple M-series and gaming cards High. Ultra (live reflections, 4K shadows) is opt-in in Settings.
 */
export function autoQuality(): Quality {
  let name = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    name = String((ext && gl?.getParameter(ext.UNMASKED_RENDERER_WEBGL)) ?? gl?.getParameter(gl.RENDERER) ?? '');
  } catch {
    name = '';
  }
  if (/SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(name)) return 'low';
  if (isTouchDevice()) return /Apple|Adreno \(TM\) (7|8)\d\d|Mali-G7\d/i.test(name) ? 'medium' : 'low';
  if (/Apple M\d|GeForce|RTX|GTX|Radeon RX|Radeon Pro|Arc A\d/i.test(name)) return 'high';
  return 'medium';
}

interface Preset {
  pr: number; shadow: number; shadowSpan: number; post: PostOptions | null; density: number; exposureMul: number; envMul: number;
  /** Live reflections of the world in the player's paint (cube camera) and the planar wet-road mirror. */
  reflections: boolean;
}

const PRESETS: Record<Quality, Preset> = {
  low: { pr: 1.0, shadow: 1024, shadowSpan: 34, post: null, density: 0.5, exposureMul: 1.0, envMul: 0.9, reflections: false },
  medium: { pr: 1.35, shadow: 2048, shadowSpan: 42, post: { ao: false, bloom: true, msaa: 0 }, density: 0.8, exposureMul: 1.0, envMul: 1.0, reflections: false },
  high: { pr: 1.6, shadow: 2048, shadowSpan: 48, post: { ao: 'medium', bloom: true, msaa: 4 }, density: 1.0, exposureMul: 1.0, envMul: 1.05, reflections: false },
  ultra: { pr: 1.75, shadow: 4096, shadowSpan: 60, post: { ao: 'high', bloom: true, msaa: 4 }, density: 1.15, exposureMul: 1.0, envMul: 1.1, reflections: true },
};

/** `?gpu=1` treats a software rasteriser like a real GPU (full effects): used to capture review frames. */
const FORCE_GPU = typeof location !== 'undefined' && new URLSearchParams(location.search).has('gpu');
/** `?pr=<n>` pins the pixel ratio (review captures on a software rasteriser). */
const FORCE_PR = typeof location !== 'undefined' ? Number(new URLSearchParams(location.search).get('pr')) || 0 : 0;

// Pre-allocated scratch vectors for zero-GC per-frame camera updates
const _camTarget = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _camEye = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _flareProj = new THREE.Vector3();
const _flareDir = new THREE.Vector3();
const _shadowAt = new THREE.Vector3();
const _lightX = new THREE.Vector3();
const _lightY = new THREE.Vector3();
const _lightZ = new THREE.Vector3();

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly isSoftwareGl: boolean;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(64, 1, 0.3, 2800);
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.1);
  readonly rimLight = new THREE.DirectionalLight(0xa8c8ff, 0.55);
  quality: Quality;
  camMode: CamMode = 'chase';
  garagePreset: GaragePreset = 'auto';

  private post: PostStack | null = null;
  private baseExposure = 1.08;
  private readonly skyMat: THREE.ShaderMaterial;
  private readonly sky: THREE.Mesh;
  private readonly sunDir = new THREE.Vector3(0.5, 0.75, 0.3).normalize();
  private pmrem: THREE.PMREMGenerator;
  private roomEnvRT: THREE.WebGLRenderTarget;
  private envRT: THREE.WebGLRenderTarget | null = null;
  readonly weather = new WeatherFx();
  private readonly gradeU = { sat: 1.06, contrast: 1.06, warmth: 0, vignette: 0.18, haze: 0, bloom: 0.3, split: 0.5 };
  private flareEl: HTMLDivElement;
  private flareOn = false;
  private content: THREE.Object3D | null = null;

  // Chase camera state.
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camYaw = 0;
  private camRoll = 0;
  private driftLookOffset = 0;
  private fovKick = 0;
  private shakeAmt = 0;

  // Interactive user orbit offsets for Garage / Hub.
  private userAzimuth = 0;
  private userElev = 0;
  private userZoom = 0;
  private presetAz = 0;
  private presetEl = 0;
  private presetZm = 0;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    const probe = document.createElement('canvas').getContext('webgl2') ?? document.createElement('canvas').getContext('webgl');
    const dbg = probe?.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = dbg && probe ? String(probe.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
    this.isSoftwareGl = !FORCE_GPU && /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(rendererInfo);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    this.roomEnvRT = this.pmrem.fromScene(roomEnv, 0.035);
    roomEnv.dispose();
    this.scene.environment = this.roomEnvRT.texture;

    this.sun.castShadow = !this.isSoftwareGl;
    const sc = this.sun.shadow.camera;
    // Tight 36m frustum around chase target = razor-sharp vehicle & barrier shadows
    sc.left = -36; sc.right = 36; sc.top = 36; sc.bottom = -36; sc.near = 2; sc.far = 260;
    this.sun.shadow.bias = -0.00025;
    this.sun.shadow.normalBias = 0.025;
    this.sun.shadow.radius = 1.8;

    this.rimLight.position.set(-40, 35, -50);
    this.scene.add(this.sun, this.sun.target, this.hemi, this.rimLight, this.rimLight.target, this.flashLight, this.flashLight.target);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x020305) },
        horizon: { value: new THREE.Color(0x05070b) },
        sunColor: { value: new THREE.Color(0xffffff) },
        sunDir: { value: this.sunDir },
        night: { value: 0 },
        time: { value: 0 },
        cloudsOn: { value: 0 },
        storm: { value: 0 },
        painted: { value: 0 },
        mid: { value: new THREE.Color() },
        cloudLit: { value: new THREE.Color(0xfff4ea) },
        cloudShade: { value: new THREE.Color(0x7c8aa6) },
        flash: { value: 0 },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 top, horizon, sunColor, sunDir, mid, cloudLit, cloudShade;
        uniform float night, time, cloudsOn, painted, flash, storm;
        varying vec3 vDir;

        float hash(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 45.164))) * 43758.5453); }
        float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n2(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p){
          float a = 0.54, s = 0.0;
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          for (int i = 0; i < 3; i++) {
            s += a * n2(p);
            p = rot * p * 2.04;
            a *= 0.49;
          }
          return s;
        }

        void main(){
          vec3 d = normalize(vDir);
          float h = clamp(d.y, -0.25, 1.0);
          float sunDot = max(dot(d, sunDir), 0.0);
          float azGlow = pow(max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(sunDir.x, 0.0, sunDir.z))), 0.0), 2.2);

          // Rayleigh + Mie atmospheric gradient
          vec3 hz = mix(horizon * 0.94, horizon * 1.18, azGlow * 0.72);
          vec3 c = mix(hz, top, pow(max(h, 0.0), 0.50));

          if (painted > 0.5) {
            c = mix(hz, mid, smoothstep(0.0, 0.14, h));
            c = mix(c, top, smoothstep(0.08, 0.52, h));
          }

          float cmask = 0.0;
          // Thunderstorm: one low, heavy deck over the whole sky, its base glowing with the town's lights at the horizon.
          if (storm > 0.5 && d.y > -0.02) {
            vec2 sdrift = vec2(time * 0.012, time * 0.006);
            vec2 suv = d.xz / (d.y + 0.08) * 0.9 + sdrift;
            float sb = fbm(suv * vec2(0.8, 1.3) + 3.1);
            float sd = n2(suv * 2.7 - sdrift * 2.0 + 9.3);
            float body = smoothstep(0.18, 0.62, sb * 0.8 + sd * 0.3);
            cmask = mix(0.82, 1.0, body);
            vec3 belly = mix(vec3(0.016, 0.019, 0.026), vec3(0.055, 0.062, 0.078), body);
            float townGlow = (1.0 - smoothstep(0.0, 0.22, d.y)) * (0.6 + 0.4 * sb);
            belly += vec3(0.16, 0.085, 0.04) * townGlow * 0.55;
            c = mix(c, belly, cmask);
          }
          // Smooth volumetric FBM cloud decks
          if (storm < 0.5 && cloudsOn > 0.5 && d.y > 0.02) {
            vec2 drift = vec2(time * 0.0035, time * 0.0018);
            vec2 uv = d.xz / (d.y + 0.14) * 1.35 + drift;
            float base = fbm(uv * vec2(0.95, 1.85) + vec2(2.4, 1.1));
            float detail = n2(uv * 3.1 - drift * 1.6 + 5.7);
            float density = smoothstep(0.47, 0.74, base * 0.82 + detail * 0.24);
            float horizonFade = smoothstep(0.02, 0.12, d.y) * (1.0 - smoothstep(0.62, 0.95, d.y));
            float mask = density * horizonFade;

            float silver = pow(sunDot, 12.0) * 0.68;
            float lighting = clamp(0.36 + 0.64 * base + azGlow * 0.35 + silver, 0.0, 1.38);
            vec3 cLit = painted > 0.5 ? cloudLit : mix(vec3(0.98, 0.98, 1.0), sunColor, 0.35);
            vec3 cShade = painted > 0.5 ? cloudShade : mix(top * 0.72, horizon * 0.82, 0.5);
            if (night > 0.5) {
              cLit = horizon * 1.25;
              cShade = top * 0.55;
              mask *= 0.45;
            }
            vec3 cloudCol = mix(cShade, cLit, lighting);
            c = mix(c, cloudCol, mask * 0.88);
          }

          c = mix(c, horizon * 0.76, smoothstep(0.0, -0.22, h));

          // Solar disc & atmospheric Mie aureole
          if (night < 0.5) {
            c += sunColor * (smoothstep(0.9988, 0.9996, sunDot) * 2.9 + pow(sunDot, 48.0) * 0.45 + pow(sunDot, 5.0) * 0.10);
            if (painted > 0.5) {
              c += vec3(0.92, 0.96, 1.0) * smoothstep(0.9970, 0.9990, sunDot) * 2.4 + sunColor * pow(sunDot, 96.0) * 0.95;
            }
            float low = 1.0 - smoothstep(0.05, 0.38, sunDir.y);
            c += sunColor * low * pow(sunDot, 6.0) * 0.52 * (1.0 - smoothstep(0.0, 0.45, max(d.y, 0.0)));
          } else {
            // Crisp dual-scale starfield + faint galactic band
            vec3 cell1 = floor(d * 260.0);
            vec3 cell2 = floor(d * 420.0);
            float st1 = step(0.9972, hash(cell1));
            float st2 = step(0.9984, hash(cell2)) * 0.55;
            float twinkle = 0.75 + 0.25 * sin(time * 2.4 + hash(cell1) * 40.0);
            float skyVis = smoothstep(0.06, 0.35, d.y) * (1.0 - storm);
            c += vec3(0.92, 0.96, 1.0) * (st1 * twinkle + st2) * skyVis * 1.15;
          }

          // Lightning: the storm deck lit from inside.
          c += vec3(0.55, 0.62, 0.82) * flash * smoothstep(-0.05, 0.35, d.y) * (0.45 + 0.55 * n2(d.xz / (d.y + 0.2) * 2.0 + time * 0.01)) * (1.0 + cmask * 1.6);
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 40, 24), this.skyMat);
    this.sky.visible = false;
    this.scene.background = new THREE.Color(0x040508);
    this.scene.add(this.sky, this.weather.group);
    this.flareEl = buildFlare();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.applyQuality();
  }

  get density(): number {
    return this.isSoftwareGl ? 0.45 : PRESETS[this.quality].density;
  }

  cycleCamMode(): CamMode {
    const order: CamMode[] = ['chase', 'close', 'hood'];
    this.camMode = order[(order.indexOf(this.camMode) + 1) % order.length];
    return this.camMode;
  }

  setGaragePreset(preset: GaragePreset): void {
    this.garagePreset = preset;
    this.userAzimuth = 0;
    this.userElev = 0;
    this.userZoom = 0;
  }

  dragOrbit(dx: number, dy: number): void {
    this.userAzimuth -= dx * 0.0075;
    this.userElev = THREE.MathUtils.clamp(this.userElev + dy * 0.005, -0.22, 0.55);
  }

  zoomOrbit(delta: number): void {
    this.userZoom = THREE.MathUtils.clamp(this.userZoom + delta * 0.003, -2.6, 3.2);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.resetGovernor();
    this.applyQuality();
  }

  /** Pacing helper for software WebGL loops (SKILL.md §2.3) so frames never queue up. */
  afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync !== 'function') {
      setTimeout(cb, 32);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!sync) { setTimeout(cb, 16); return; }
      const s = gl.clientWaitSync(sync, 0, 0);
      if (s === gl.TIMEOUT_EXPIRED) setTimeout(poll, 8);
      else { gl.deleteSync(sync); setTimeout(cb, 24); }
    };
    setTimeout(poll, 8);
  }

  private applyQuality(): void {
    const pr = PRESETS[this.quality] ?? PRESETS.ultra;
    const dpr = window.devicePixelRatio || 1;
    // Use crisp native supersampling for Ultra/High/Medium and hardware MSAA directly on the WebGL canvas
    const targetPr = this.isSoftwareGl
      ? 1.0
      : this.quality === 'ultra'
        ? Math.min(Math.max(dpr, 1.5), pr.pr)
        : this.quality === 'high'
          ? Math.min(Math.max(dpr, 1.5), pr.pr)
          : this.quality === 'medium'
            ? Math.min(Math.max(dpr, 1.25), pr.pr)
            : 1.0;
    this.renderer.setPixelRatio(FORCE_PR || targetPr);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.sun.castShadow = !this.isSoftwareGl;
    this.sun.shadow.mapSize.set(pr.shadow, pr.shadow);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.renderer.toneMappingExposure = this.baseExposure * pr.exposureMul * (this.storm ? 0.8 : 1);
    this.scene.environmentIntensity = pr.envMul;
    this.basePr = FORCE_PR || targetPr;
    this.dynScale = 1;

    // Medium and up render through the post stack (HDR, AgX tone mapping in the stack); low draws straight to screen.
    this.post?.dispose();
    this.post = null;
    const post = this.isSoftwareGl ? null : pr.post;
    if (post) {
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.post = new PostStack(this.renderer, this.scene, this.camera, post);
    } else this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.resize();
    this.applyGrade();
  }

  /** Live reflections (cube camera in the player's paint, wet-road mirror) are on at this quality. */
  get reflections(): boolean {
    return !this.isSoftwareGl && (PRESETS[this.quality] ?? PRESETS.ultra).reflections;
  }

  // Dynamic resolution: the drawing buffer shrinks (to 60 %) when frames run long and grows back when there is room.
  private basePr = 1;
  private dynScale = 1;
  private frameMs = 16;
  private lastFrame = 0;
  private lastScaleChange = 0;

  // F3: frame rate, frame time and the dynamic resolution scale, top right.
  private perfEl: HTMLDivElement | null = null;
  private perfAt = 0;

  togglePerf(): void {
    if (this.perfEl) { this.perfEl.remove(); this.perfEl = null; return; }
    const el = document.createElement('div');
    el.style.cssText = 'position:fixed;right:12px;top:64px;z-index:60;padding:6px 10px;border-radius:6px;background:rgba(5,5,6,0.85);'
      + 'border:1px solid rgba(255,255,255,0.12);color:#f4f5f7;font:600 12px/1.4 "Plus Jakarta Sans",sans-serif;pointer-events:none;white-space:pre';
    document.body.appendChild(el);
    this.perfEl = el;
  }

  private updatePerf(now: number): void {
    if (!this.perfEl || now - this.perfAt < 400) return;
    this.perfAt = now;
    const info = this.renderer.info.render;
    this.perfEl.textContent = `${Math.round(1000 / Math.max(this.frameMs, 1))} fps · ${this.frameMs.toFixed(1)} ms${this.shed ? ` · saver ${this.shed}` : ''}\n`
      + `${this.quality} · resolution ${Math.round(this.dynScale * 100)}% · ${info.calls} draws · ${(info.triangles / 1e6).toFixed(2)} M tris`;
  }

  private adaptResolution(now: number): void {
    if (this.lastFrame) this.frameMs += (Math.min(now - this.lastFrame, 100) - this.frameMs) * 0.05;
    this.lastFrame = now;
    if (this.isSoftwareGl || FORCE_GPU) return;
    this.govern(now);
    if (now - this.lastScaleChange < 1200) return;
    let next = this.dynScale;
    if (this.frameMs > 19) next = Math.max(0.6, this.dynScale - 0.1);
    else if (this.frameMs < 13.5 && this.dynScale < 1) next = Math.min(1, this.dynScale + 0.05);
    if (next !== this.dynScale) {
      this.dynScale = next;
      this.lastScaleChange = now;
      this.renderer.setPixelRatio(this.basePr * next);
      this.resize();
    }
  }

  /**
   * Performance governor: when the resolution is already at its floor and frames still run long for 3 s, give up
   * the costliest extras one step at a time (it never turns them back on mid-race; a quality change resets it).
   * 1: wet-road mirror every third frame, 2: car reflection probe every fourth frame,
   * 3: ambient occlusion off, 4: shadow map redrawn every other frame.
   */
  private shed = 0;
  private slowSince = 0;
  private frameNo = 0;

  /** How many extras the governor has given up (shown in the F3 overlay). */
  get shedLevel(): number { return this.shed; }

  private govern(now: number): void {
    if (this.dynScale <= 0.6 + 1e-6 && this.frameMs > 21) {
      if (!this.slowSince) this.slowSince = now;
      else if (now - this.slowSince > 3000 && this.shed < 4) {
        this.shed++;
        this.slowSince = now;
        if (this.shed >= 3) this.post?.setAO(false);
        if (this.shed >= 4) this.renderer.shadowMap.autoUpdate = false;
      }
    } else this.slowSince = 0;
  }

  private resetGovernor(): void {
    this.shed = 0;
    this.slowSince = 0;
    this.post?.setAO(true);
    this.renderer.shadowMap.autoUpdate = true;
  }

  private applyGrade(): void {
    this.post?.setGrade({ ...this.gradeU, haze: this.hazeOn ? this.gradeU.haze : 0 });
    this.post?.setBloom(this.bloomStrength());
  }

  private hazeOn = false;

  private bloomStrength(): number {
    return 0.3 + this.gradeU.bloom * 0.8;
  }

  /** Track lighting: sky colours, fog, sun, image-based environment, weather, grade (atmosphere = race track). */
  setEnvironment(p: Palette, a?: Atmosphere): void {
    this.skyToken++;
    const preset = PRESETS[this.quality] ?? PRESETS.ultra;
    this.skyMat.uniforms.top.value.setHex(p.skyTop);
    this.skyMat.uniforms.horizon.value.setHex(p.skyHorizon);
    this.skyMat.uniforms.sunColor.value.setHex(p.sun);
    this.skyMat.uniforms.night.value = p.night ? 1 : 0;
    this.skyMat.uniforms.cloudsOn.value = a ? 1 : 0;
    const painted = !!a?.skyMid;
    this.skyMat.uniforms.painted.value = painted ? 1 : 0;
    if (a?.skyMid) {
      this.skyMat.uniforms.mid.value.setHex(a.skyMid);
      this.skyMat.uniforms.cloudLit.value.setHex(PAINT[a.time].lit);
      this.skyMat.uniforms.cloudShade.value.setHex(PAINT[a.time].shade);
    }
    const far = a?.fogFar ?? (p.rain ? 750 : 1450);
    this.scene.fog = new THREE.Fog(p.fog, far * 0.22, far);
    this.camera.far = far > 2000 ? far * 4 : 3200;
    this.camera.updateProjectionMatrix();
    this.sky.scale.setScalar(far > 2000 ? (far * 3.6) / 2500 : 1);
    this.scene.background = new THREE.Color(p.skyHorizon);
    this.sun.color.setHex(p.sun);
    this.sun.intensity = !a ? Math.min(p.sunIntensity, 3.0) * 1.12 : Math.min(p.sunIntensity, 2.2) * 0.85;
    this.hemi.color.setHex(p.ambient);
    this.hemi.groundColor.setHex(p.night ? 0x1e293b : p.ground);
    this.hemi.intensity = !a ? (p.hemi ?? 1.35) : (p.night ? 1.15 : 0.48) * (a.storm ? 0.45 : 1);
    this.hemiBase = this.hemi.intensity;
    this.storm = !!a?.storm;
    this.skyMat.uniforms.storm.value = this.storm ? 1 : 0;
    // Storm nights sit a stop darker: the lamps and the lightning do the lighting.
    this.renderer.toneMappingExposure = this.baseExposure * preset.exposureMul * (this.storm ? 0.8 : 1);
    this.stormT = 3;
    this.flashes = [];
    this.skyMat.uniforms.flash.value = 0;
    this.flashLight.intensity = 0;
    if (this.bolt) this.bolt.visible = false;
    this.rimLight.color.setHex(p.night ? 0x38bdf8 : 0xe0f2fe);
    this.rimLight.intensity = !a ? 1.25 : (p.night ? 0.85 : 0.52) * (a.storm ? 0.35 : 1);
    this.baseExposure = !a ? (p.exposure ?? 1.08) : p.night ? 1.12 : 0.92;
    this.renderer.toneMappingExposure = this.baseExposure * preset.exposureMul;

    const g = a?.grade;
    Object.assign(
      this.gradeU,
      g
        ? { sat: Math.max(g.sat, 1.1), contrast: Math.max(g.contrast, 1.08), warmth: Math.min(g.warmth, 0.02), vignette: g.vignette, bloom: g.bloom }
        : { sat: 1.12, contrast: 1.08, warmth: 0, vignette: 0.16, bloom: 0.28 },
    );
    this.gradeU.split = !a ? 0.22 : ['sunset', 'golden', 'sunrise', 'dusk'].includes(a.time) ? 0.55 : a.time === 'night' ? 0.65 : 0.4;
    this.gradeU.haze = a?.heatHaze ? 1 : 0;
    this.applyGrade();
    this.setHaze(false);
    this.flareOn = !!a?.flare && !p.night;

    if (a) {
      const el = THREE.MathUtils.degToRad(TIME[a.time].sunElev), az = a.sunAz ?? 0.9;
      this.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).normalize();
    } else {
      this.sunDir.set(0.48, 0.72, 0.5).normalize();
    }

    if (!a || this.isSoftwareGl) {
      // Studio / Indoor workshop or software WebGL gets pre-baked RoomEnvironment reflections immediately
      this.scene.environment = this.roomEnvRT.texture;
      this.scene.environmentIntensity = 1.15 * preset.envMul;
    } else {
      const envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.skyMat));
      const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 32), new THREE.MeshBasicMaterial({ color: p.ground }));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -1;
      envScene.add(ground);
      this.envRT?.dispose();
      this.envRT = this.pmrem.fromScene(envScene, 0.02);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 1.05 * preset.envMul;
      for (const o of envScene.children) {
        const m = o as THREE.Mesh;
        m.geometry.dispose();
        if (m.material !== this.skyMat) (m.material as THREE.Material).dispose();
      }
    }

    const scale = this.quality === 'low' ? 0.35 : this.quality === 'medium' ? 0.7 : 1;
    this.weather.set(a ? a.weather : p.rain ? ['rain'] : p.snow ? ['snow'] : [], scale, a?.neon, !!p.night || a?.time === 'dusk');
    this.sky.visible = !!a;
  }

  /** Real HDRI sky: lights and reflects the scene; optionally also the visible background. */
  async setSky(key: SkyKey, asBackground: boolean, night = false, warm = false, envScale = 1): Promise<void> {
    const token = ++this.skyToken;
    let hdr: THREE.DataTexture;
    try {
      hdr = await loadSky(key);
    } catch {
      return;
    }
    if (token !== this.skyToken) return;
    const preset = PRESETS[this.quality] ?? PRESETS.ultra;
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromEquirectangular(hdr);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = (night ? (key === 'citynight' || key === 'streetnight' ? 0.72 : 1.15) : 0.75) * envScale * preset.envMul;
    if (asBackground) {
      this.scene.background = hdr;
      this.scene.backgroundIntensity = night ? 1.25 : warm ? 0.88 : 0.95;
      this.sky.visible = false;
      this.sunDir.copy(sunDirection(hdr));
      const fog = horizonColor(hdr).multiplyScalar(night ? 1.55 : 1);
      fog.r = fog.r / (1 + fog.r);
      fog.g = fog.g / (1 + fog.g);
      fog.b = fog.b / (1 + fog.b);
      fog.multiplyScalar(1.55);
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
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    const pix = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    void pix;
    this.post?.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  shake(a: number): void {
    this.shakeAmt = Math.max(this.shakeAmt, a);
  }

  /** Dynamic motorsport camera with Chase, Close Chase, and Hood/Bumper modes + corner banking. */
  follow(dt: number, pos: THREE.Vector3, heading: number, speed: number, boost: number, intro = 0, snap = false): void {
    let dy = heading - this.camYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const yawStep = dy * (snap ? 1 : 1 - Math.exp(-7.6 * dt));
    const yawRate = dt > 1e-4 ? dy : 0;
    this.camYaw += yawStep;

    if (this.camMode === 'hood' && intro <= 0.01) {
      const sx = Math.sin(heading), cz = Math.cos(heading);
      _camEye.set(pos.x + sx * 0.42, pos.y + 1.24, pos.z + cz * 0.42);
      _camLook.set(pos.x + sx * 22, pos.y + 1.05, pos.z + cz * 22);
      this.camera.position.copy(_camEye);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(_camLook);
      this.camRoll += (THREE.MathUtils.clamp(-yawRate * 0.075, -0.055, 0.055) - this.camRoll) * (1 - Math.exp(-10 * dt));
      this.camera.rotateZ(this.camRoll);
    } else {
      const close = this.camMode === 'close';
      const yaw = this.camYaw + intro * Math.PI * 0.65;
      const baseDist = close ? 4.55 : 5.55;
      const baseHeight = close ? 1.56 : 1.88;
      const dist = baseDist + Math.min(Math.max(speed, 0), 48) * 0.026 + intro * 2.4 - boost * 0.28;
      _camTarget.set(
        pos.x - Math.sin(yaw) * dist,
        pos.y + baseHeight + intro * 0.85,
        pos.z - Math.cos(yaw) * dist,
      );

      // Apex look-ahead shift during cornering/drifting
      const targetLat = THREE.MathUtils.clamp(-yawRate * 1.45, -1.4, 1.4);
      this.driftLookOffset += (targetLat - this.driftLookOffset) * (1 - Math.exp(-7.5 * dt));
      const rx = Math.cos(this.camYaw), rz = -Math.sin(this.camYaw);
      const lookAhead = close ? 8.2 : 7.4;
      _camLook.set(
        pos.x + Math.sin(this.camYaw) * lookAhead + rx * this.driftLookOffset,
        pos.y + (close ? 0.92 : 1.02),
        pos.z + Math.cos(this.camYaw) * lookAhead + rz * this.driftLookOffset,
      );

      if (snap) {
        this.camPos.copy(_camTarget);
        this.camLook.copy(_camLook);
        this.camRoll = 0;
      }
      this.camPos.lerp(_camTarget, snap ? 1 : 1 - Math.exp(-11.5 * dt));
      this.camPos.y += (_camTarget.y - this.camPos.y) * (1 - Math.exp(-6.5 * dt));
      this.camLook.lerp(_camLook, snap ? 1 : 1 - Math.exp(-15 * dt));

      this.camera.position.copy(this.camPos);
      if (this.shakeAmt > 0) {
        this.camera.position.x += (Math.random() - 0.5) * this.shakeAmt;
        this.camera.position.y += (Math.random() - 0.5) * this.shakeAmt;
        this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.8);
      }
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.camLook);

      // Dynamic motorsport camera horizon roll into corners
      const targetRoll = intro > 0.05 ? 0 : THREE.MathUtils.clamp(-yawRate * 0.06 * Math.min(Math.abs(speed) / 20, 1), -0.05, 0.05);
      this.camRoll += (targetRoll - this.camRoll) * (1 - Math.exp(-8 * dt));
      this.camera.rotateZ(this.camRoll);
    }

    this.fovKick += (boost - this.fovKick) * (1 - Math.exp(-6 * dt));
    const speedFov = THREE.MathUtils.clamp((speed - 16) / 34, 0, 1) * 6.5;
    const base = this.camera.aspect < 1.3 ? 72 : this.camMode === 'hood' ? 66 : 56;
    this.camera.fov = base + speedFov + this.fovKick * 12;
    this.camera.updateProjectionMatrix();
    // A hint of streaking at speed, more on boost; never enough to smear the lights into haze.
    this.setBlur(THREE.MathUtils.clamp((speed - 28) / 26, 0, 1) * 0.16 + this.fovKick * 0.28);
    this.place(pos, dt);
  }

  private setBlur(v: number): void {
    this.post?.setBlur(v);
  }

  orbit(time: number, center: THREE.Vector3, radius = 8, height = 2.6): void {
    this.setBlur(0);
    const a = time * 0.26 + this.userAzimuth;
    const r = Math.max(3.5, radius + this.userZoom);
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(center.x + Math.sin(a) * r, center.y + height + this.userElev * 3, center.z + Math.cos(a) * r);
    this.camera.lookAt(center.x, center.y + 1, center.z);
    this.camera.fov = 50;
    this.camera.updateProjectionMatrix();
    this.place(center, 0.016);
  }

  /** Workshop camera: smooth three-quarter showcase + preset angles & user drag orbit. */
  workshopCam(time: number, c: THREE.Vector3, shift: number, wide = false): void {
    this.setBlur(0);
    const targetPreset = this.resolvePresetOffsets(false);
    this.presetAz += (targetPreset.az - this.presetAz) * 0.1;
    this.presetEl += (targetPreset.el - this.presetEl) * 0.1;
    this.presetZm += (targetPreset.zm - this.presetZm) * 0.1;

    const autoMotion = this.garagePreset === 'auto' && Math.abs(this.userAzimuth) < 0.01 ? 1 : 0.15;
    const a = (wide ? 0.22 : 0.58) + Math.sin(time * 0.14) * (wide ? 0.22 : 0.38) * autoMotion + this.presetAz + this.userAzimuth;
    const r = THREE.MathUtils.clamp((wide ? 7.2 : 5.35) + Math.sin(time * 0.16) * 0.35 * autoMotion + this.presetZm + this.userZoom, 3.4, 10.0);
    const h = THREE.MathUtils.clamp((wide ? 1.75 : 1.32) + (0.5 + 0.5 * Math.sin(time * 0.13 + 1)) * 0.45 * autoMotion + this.presetEl + this.userElev * 3.2, 0.6, 4.2);

    this.camera.up.set(0, 1, 0);
    this.camera.position.set(c.x + Math.sin(a) * r, h, c.z + Math.cos(a) * r);
    _camLook.set(c.x + targetPreset.lx, c.y + targetPreset.ly, c.z + targetPreset.lz);
    if (shift && this.camera.aspect > 1.2) {
      _camRight.subVectors(_camLook, this.camera.position).cross(_upVec).normalize();
      _camLook.addScaledVector(_camRight, -r * shift);
    }
    this.camera.lookAt(_camLook);
    this.camera.fov = 40;
    this.camera.updateProjectionMatrix();
    this.place(c, 0.016);
  }

  /** Paddock camera: frames driver + parked car in the Marina Paddock, with interactive orbit & presets. */
  paddockCam(time: number, c: THREE.Vector3, shift: number): void {
    this.setBlur(0);
    const targetPreset = this.resolvePresetOffsets(true);
    this.presetAz += (targetPreset.az - this.presetAz) * 0.1;
    this.presetEl += (targetPreset.el - this.presetEl) * 0.1;
    this.presetZm += (targetPreset.zm - this.presetZm) * 0.1;

    const autoMotion = this.garagePreset === 'auto' && Math.abs(this.userAzimuth) < 0.01 ? 1 : 0.2;
    const az = this.presetAz + this.userAzimuth + Math.sin(time * 0.18) * 0.06 * autoMotion;
    const dist = THREE.MathUtils.clamp(9.1 + Math.sin(time * 0.16) * 0.3 * autoMotion + this.presetZm + this.userZoom, 4.2, 13.5);
    const height = THREE.MathUtils.clamp(2.25 + Math.sin(time * 0.27 + 1) * 0.12 * autoMotion + this.presetEl + this.userElev * 3.8, 0.85, 5.2);

    _camTarget.set(c.x + targetPreset.lx, c.y + targetPreset.ly, c.z + targetPreset.lz);
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(_camTarget.x + Math.sin(az) * dist, height, _camTarget.z + Math.cos(az) * dist);
    _camLook.copy(_camTarget);
    if (shift && this.camera.aspect > 1.2) {
      _camRight.subVectors(_camLook, this.camera.position).cross(_upVec).normalize();
      _camLook.addScaledVector(_camRight, -7.5 * shift);
    }
    this.camera.lookAt(_camLook);
    this.camera.fov = 41;
    this.camera.updateProjectionMatrix();
    this.place(_camTarget, 0.016);
  }

  private resolvePresetOffsets(isPaddock: boolean): { az: number; el: number; zm: number; lx: number; ly: number; lz: number } {
    switch (this.garagePreset) {
      case 'front':
        return isPaddock
          ? { az: 0.28, el: -0.55, zm: -2.6, lx: 2.3, ly: 0.45, lz: 1.1 }
          : { az: -0.25, el: -0.35, zm: -1.1, lx: 0, ly: 0.1, lz: 0 };
      case 'side':
        return isPaddock
          ? { az: 1.22, el: -0.45, zm: -2.1, lx: 2.5, ly: 0.45, lz: 1.2 }
          : { az: 1.05, el: -0.25, zm: -0.4, lx: 0, ly: 0.1, lz: 0 };
      case 'rear':
        return isPaddock
          ? { az: 2.55, el: -0.35, zm: -2.4, lx: 2.6, ly: 0.5, lz: 1.2 }
          : { az: 2.45, el: -0.15, zm: -0.6, lx: 0, ly: 0.15, lz: 0 };
      case 'driver':
        return isPaddock
          ? { az: -0.15, el: -0.45, zm: -3.6, lx: -1.15, ly: 0.85, lz: 0.6 }
          : { az: 0.32, el: -0.12, zm: -2.3, lx: 1.92, ly: 1.15, lz: -0.58 };
      default:
        return { az: 0, el: 0, zm: 0, lx: 0, ly: 0.35, lz: 0 };
    }
  }

  /** Pre-race flyover: high over the city, down the circuit, then glides into the chase position behind the player. */
  droneCam(track: { length: number; sample(s: number, lateral?: number, out?: THREE.Vector3): THREE.Vector3 }, f: number, grid: THREE.Vector3, heading: number): void {
    this.setBlur(0);
    const e = f * f * (3 - 2 * f);
    const s = -680 + 650 * e;
    const p = track.sample(((s % track.length) + track.length) % track.length, 55 * (1 - e) + 8);
    const h = 7 + 170 * Math.pow(1 - e, 1.7);
    _camEye.set(p.x, p.y + h, p.z);
    const ahead = track.sample((((s + 90 + 320 * (1 - e)) % track.length) + track.length) % track.length, 0);
    _camTarget.set(grid.x, grid.y + 1, grid.z);
    const look = ahead.lerp(_camTarget, THREE.MathUtils.smoothstep(f, 0.7, 1));
    const k = THREE.MathUtils.smoothstep(f, 0.8, 1);
    const sx = Math.sin(heading), cz = Math.cos(heading);
    _camTarget.set(grid.x - sx * 6.25, grid.y + 2.18, grid.z - cz * 6.25);
    _camEye.lerp(_camTarget, k);
    _camTarget.set(grid.x + sx * 6.4, grid.y + 1.16, grid.z + cz * 6.4);
    look.lerp(_camTarget, k);
    this.camYaw = heading;
    this.camPos.copy(_camEye);
    this.camLook.copy(look);
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(_camEye);
    this.camera.lookAt(look);
    this.camera.fov = THREE.MathUtils.lerp(52, this.camera.aspect < 1.3 ? 74 : 59, k);
    this.camera.updateProjectionMatrix();
    this.place(look, 0.016);
  }

  lookFrom(eye: THREE.Vector3, at: THREE.Vector3, fov = 55): void {
    this.setBlur(0);
    this.camera.up.set(0, 1, 0);
    this.camera.position.copy(eye);
    this.camera.lookAt(at);
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
    this.place(at, 0.016);
  }

  private place(at: THREE.Vector3, dt: number): void {
    // The shadow map covers the road ahead of the subject (where the camera looks), snapped to whole shadow texels in
    // the light's frame so edges don't crawl as the car moves.
    const span = (PRESETS[this.quality] ?? PRESETS.ultra).shadowSpan;
    const sc = this.sun.shadow.camera;
    if (sc.right !== span) {
      sc.left = -span; sc.right = span; sc.top = span; sc.bottom = -span; sc.near = 1; sc.far = 420;
      sc.updateProjectionMatrix();
    }
    this.camera.getWorldDirection(_flareDir).setY(0);
    if (_flareDir.lengthSq() > 1e-6) _flareDir.normalize();
    _shadowAt.copy(at).addScaledVector(_flareDir, span * 0.4);
    _lightZ.copy(this.sunDir).negate();
    _lightX.crossVectors(_upVec, _lightZ);
    if (_lightX.lengthSq() < 1e-6) _lightX.set(1, 0, 0);
    _lightX.normalize();
    _lightY.crossVectors(_lightZ, _lightX);
    const texel = (2 * span) / this.sun.shadow.mapSize.x;
    const u = Math.round(_shadowAt.dot(_lightX) / texel) * texel, v = Math.round(_shadowAt.dot(_lightY) / texel) * texel, w = _shadowAt.dot(_lightZ);
    _shadowAt.copy(_lightX).multiplyScalar(u).addScaledVector(_lightY, v).addScaledVector(_lightZ, w);
    this.sun.position.copy(_shadowAt).addScaledVector(this.sunDir, 200);
    this.sun.target.position.copy(_shadowAt);
    this.rimLight.position.set(at.x - this.sunDir.x * 75, at.y + 42, at.z - this.sunDir.z * 75);
    this.rimLight.target.position.copy(at);
    this.sky.position.copy(this.camera.position);
    this.skyMat.uniforms.time.value += dt;
    this.weather.update(dt, this.camera.position);
    this.post?.tick(dt);
    this.updateStorm(dt);
  }

  private updateFlare(): void {
    const el = this.flareEl;
    if (!this.flareOn || !this.sky.parent) {
      el.style.opacity = '0';
      return;
    }
    _flareProj.copy(this.camera.position).addScaledVector(this.sunDir, 1000).project(this.camera);
    const front = this.camera.getWorldDirection(_flareDir).dot(this.sunDir) > 0;
    const edge = Math.max(Math.abs(_flareProj.x), Math.abs(_flareProj.y));
    const vis = front && edge < 1.25 ? THREE.MathUtils.clamp((1.25 - edge) / 0.5, 0, 1) : 0;
    el.style.opacity = vis.toFixed(2);
    if (!vis) return;
    const w = window.innerWidth, h = window.innerHeight;
    const kids = el.children as HTMLCollectionOf<HTMLElement>;
    for (let i = 0; i < kids.length; i++) {
      const t = Number(kids[i].dataset.t);
      const x = (_flareProj.x * (1 - t) * 0.5 + 0.5) * w;
      const y = (-_flareProj.y * (1 - t) * 0.5 + 0.5) * h;
      kids[i].style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    }
  }

  setHaze(on: boolean): void {
    this.hazeOn = on;
    this.applyGrade();
  }

  mirror: WetMirror | null = null;
  /** Objects left out of the reflection passes this frame (the race view fills it with distant cars). */
  reflectionSkip: THREE.Object3D[] = [];
  probe: CarProbe | null = null;

  // ---------- thunderstorm (Bejaia): lightning flashes, a bolt in the sky, thunder after ----------
  private storm = false;
  private stormT = 4;
  private flashes: { at: number; dur: number; amp: number }[] = [];
  private flashClock = 0;
  private hemiBase = 1;
  private readonly flashLight = new THREE.DirectionalLight(0xcfe0ff, 0);
  private bolt: THREE.Mesh | null = null;
  /** Called with (power, delay seconds) when lightning strikes, for the thunder. */
  onThunder: ((power: number, delay: number) => void) | null = null;

  private updateStorm(dt: number): void {
    if (!this.storm) return;
    this.stormT -= dt;
    if (this.stormT <= 0) {
      this.stormT = 3.5 + Math.random() * 6.5;
      this.flashClock = 0;
      const n = 1 + Math.floor(Math.random() * 3);
      this.flashes = [];
      let at = 0;
      for (let i = 0; i < n; i++) { this.flashes.push({ at, dur: 0.05 + Math.random() * 0.08, amp: i === 0 ? 1 : 0.5 + Math.random() * 0.5 }); at += 0.08 + Math.random() * 0.16; }
      const power = 0.6 + Math.random() * 0.4;
      this.onThunder?.(power, 0.5 + Math.random() * 1.6);
      // A bolt somewhere ahead in the sky, and the light coming from it.
      const yaw = this.camYaw + (Math.random() - 0.5) * 1.6, dist = 500 + Math.random() * 500;
      this.boltMesh().position.set(this.camera.position.x + Math.sin(yaw) * dist, 0, this.camera.position.z + Math.cos(yaw) * dist);
      this.bolt!.rotation.y = Math.random() * Math.PI;
      this.flashLight.position.set(Math.sin(yaw) * 200, 300, Math.cos(yaw) * 200).add(this.camera.position);
      this.flashLight.target.position.copy(this.camera.position);
    }
    this.flashClock += dt;
    let f = 0;
    for (const fl of this.flashes) {
      const u = (this.flashClock - fl.at) / fl.dur;
      if (u >= 0 && u <= 1) f = Math.max(f, fl.amp * (1 - u) * (1 - u));
    }
    this.skyMat.uniforms.flash.value = f * 2.2;
    this.hemi.intensity = this.hemiBase + f * 3.2;
    this.flashLight.intensity = f * 7;
    if (this.bolt) this.bolt.visible = f > 0.15;
  }

  /** A forked lightning bolt: a jagged glowing ribbon from the cloud base down towards the hills. */
  private boltMesh(): THREE.Mesh {
    if (this.bolt) { this.scene.remove(this.bolt); this.bolt.geometry.dispose(); }
    const pos: number[] = [];
    const branch = (x: number, y: number, z: number, len: number, w: number, depth: number) => {
      let px = x, py = y, pz = z;
      const steps = 14;
      for (let i = 0; i < steps && py > 0; i++) {
        const nx = px + (Math.random() - 0.5) * len * 0.35, ny = py - len / steps * (0.8 + Math.random() * 0.6), nz = pz + (Math.random() - 0.5) * len * 0.12;
        pos.push(px - w, py, pz, px + w, py, pz, nx + w, ny, nz, px - w, py, pz, nx + w, ny, nz, nx - w, ny, nz);
        if (depth < 2 && Math.random() < 0.22) branch(nx, ny, nz, len * 0.45, w * 0.6, depth + 1);
        px = nx; py = ny; pz = nz;
      }
    };
    branch(0, 520, 0, 480, 2.2, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.bolt = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfe8ff).multiplyScalar(12), side: THREE.DoubleSide, fog: false, toneMapped: true }));
    this.bolt.frustumCulled = false;
    this.bolt.visible = false;
    this.scene.add(this.bolt);
    return this.bolt;
  }

  render(): void {
    const now = performance.now();
    const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, 0.1) : 1 / 60;
    this.adaptResolution(now);
    this.updatePerf(now);
    // Count every pass of the frame (post, probe, mirror) in the F3 overlay, not just the last one.
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.updateFlare();
    const f = ++this.frameNo;
    if (this.shed >= 4 && f % 2 === 0) this.renderer.shadowMap.needsUpdate = true;
    if (this.reflections && (this.probe || this.mirror)) {
      // Distant rivals are left out of the reflection passes (they would barely show, at a full redraw each).
      const hidden: THREE.Object3D[] = [];
      for (const o of this.reflectionSkip) if (o.visible) { o.visible = false; hidden.push(o); }
      if (this.shed < 2 || f % 4 === 0) this.probe?.update(this.renderer, this.scene);
      if (this.shed < 1 || f % 3 === 0) this.mirror?.update(this.renderer, this.scene, this.camera);
      for (const o of hidden) o.visible = true;
    }
    if (this.post) this.post.render(dt);
    else this.renderer.render(this.scene, this.camera);
  }
}

function buildFlare(): HTMLDivElement {
  const existing = document.getElementById('lensflare') as HTMLDivElement | null;
  if (existing) return existing;
  const el = document.createElement('div');
  el.id = 'lensflare';
  const parts: [number, number, string, string][] = [
    [0, 280, 'rgba(224,242,254,0.34)', 'glow'],
    [0, 56, 'rgba(248,250,252,0.82)', 'core'],
    [0.45, 38, 'rgba(56,189,248,0.14)', 'disc'],
    [0.75, 18, 'rgba(160,220,255,0.16)', 'disc'],
    [1.25, 76, 'rgba(14,165,233,0.10)', 'ring'],
    [1.6, 26, 'rgba(140,255,200,0.11)', 'disc'],
    [2.0, 116, 'rgba(120,160,255,0.08)', 'ring'],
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
