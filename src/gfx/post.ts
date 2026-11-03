// Post-processing stack (pmndrs postprocessing + N8AO): ambient occlusion, HDR bloom, AgX filmic tone mapping,
// the Raserz colour grade, speed blur and anti-aliasing. Effects are merged into as few full-screen passes as the
// library allows, so the whole chain costs about as much as two or three plain passes.
import * as THREE from 'three';
import {
  BlendFunction, BloomEffect, Effect, EffectAttribute, EffectComposer, EffectPass, RenderPass, SMAAEffect, SMAAPreset,
  ToneMappingEffect, ToneMappingMode,
} from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

export interface PostOptions {
  ao: false | 'low' | 'medium' | 'high';
  bloom: boolean;
  /** Hardware multisampling of the scene target (0 = off, SMAA then smooths the edges). */
  msaa: number;
}

export interface GradeParams { sat: number; contrast: number; warmth: number; vignette: number; split: number; haze: number }

/** Display-referred colour grade: vibrance, filmic contrast, split toning, white balance, vignette and heat shimmer. */
class GradeEffect extends Effect {
  constructor() {
    super('RaserzGrade', /* glsl */ `
      uniform float sat, contrast, warmth, vignette, split, haze, time;
      uniform vec3 shadowTint, highTint;
      void mainUv(inout vec2 uv) {
        if (haze > 0.0) {
          float m = smoothstep(0.5, 0.1, uv.y) * haze;
          uv.x += sin(uv.y * 90.0 + time * 7.0) * 0.0016 * m;
          uv.y += cos(uv.x * 70.0 + time * 5.0) * 0.0011 * m;
        }
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        // Grade in display space (the look was authored there), then hand linear colour back to the chain.
        vec3 c = pow(max(inputColor.rgb, 0.0), vec3(1.0 / 2.2));
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        float s = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
        c = mix(vec3(l), c, 1.0 + (sat - 1.0) * (1.0 - s * 0.85));
        vec3 sc = c * c * (3.0 - 2.0 * c);
        c = mix(c, sc, clamp(contrast - 1.0, 0.0, 1.0) * 2.0);
        float sh = 1.0 - smoothstep(0.0, 0.45, l), hi = smoothstep(0.5, 1.0, l);
        c += shadowTint * sh * split * 0.08;
        c *= mix(vec3(1.0), highTint, hi * split * 0.3);
        c *= vec3(1.0 + warmth * 0.12, 1.0 + warmth * 0.03, 1.0 - warmth * 0.14);
        float d = distance(uv, vec2(0.5));
        c *= 1.0 - vignette * smoothstep(0.32, 0.9, d);
        outputColor = vec4(pow(clamp(c, 0.0, 1.0), vec3(2.2)), inputColor.a);
      }`, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, THREE.Uniform>([
        ['sat', new THREE.Uniform(1)], ['contrast', new THREE.Uniform(1)], ['warmth', new THREE.Uniform(0)],
        ['vignette', new THREE.Uniform(0)], ['split', new THREE.Uniform(0.5)], ['haze', new THREE.Uniform(0)],
        ['time', new THREE.Uniform(0)],
        ['shadowTint', new THREE.Uniform(new THREE.Color(0.32, 0.26, 0.78))],
        ['highTint', new THREE.Uniform(new THREE.Color(1.0, 0.92, 0.78))],
      ]),
    });
  }
}

/** Radial speed streaks towards the screen edges at high speed and on boost; the centre stays sharp. */
class SpeedBlurEffect extends Effect {
  constructor() {
    super('RaserzSpeedBlur', /* glsl */ `
      uniform float amount;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        if (amount < 0.002) { outputColor = inputColor; return; }
        vec2 dir = uv - vec2(0.5, 0.45);
        float k = amount * 0.07 * smoothstep(0.14, 0.62, length(dir));
        vec3 acc = inputColor.rgb;
        for (int i = 1; i < 8; i++) acc += texture2D(inputBuffer, uv - dir * k * float(i) / 7.0).rgb;
        outputColor = vec4(acc / 8.0, inputColor.a);
      }`, {
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, THREE.Uniform>([['amount', new THREE.Uniform(0)]]),
    });
  }
}

export class PostStack {
  readonly composer: EffectComposer;
  private readonly bloom: BloomEffect | null;
  private readonly grade = new GradeEffect();
  private readonly blur = new SpeedBlurEffect();
  private readonly blurPass: EffectPass;
  private readonly ao: N8AOPostPass | null;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, o: PostOptions) {
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: o.msaa });
    this.composer.addPass(new RenderPass(scene, camera));
    if (o.ao) {
      const ao = new N8AOPostPass(scene, camera, 1, 1);
      ao.configuration.aoRadius = 2.4;
      ao.configuration.distanceFalloff = 1.2;
      ao.configuration.intensity = 2.2;
      ao.configuration.color = new THREE.Color(0x000000);
      ao.configuration.halfRes = o.ao !== 'high';
      ao.configuration.depthAwareUpsampling = true;
      // Tone mapping and sRGB output come later in the chain.
      ao.configuration.gammaCorrection = false;
      ao.setQualityMode(o.ao === 'high' ? 'High' : o.ao === 'medium' ? 'Medium' : 'Low');
      this.composer.addPass(ao);
      this.ao = ao;
    } else this.ao = null;
    // Speed blur works on the HDR image (streaked highlights stay bright) and is skipped when standing still;
    // it sits mid-chain so switching it off never leaves the screen without a final pass.
    this.blurPass = new EffectPass(camera, this.blur);
    this.composer.addPass(this.blurPass);
    this.bloom = o.bloom ? new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.9, luminanceSmoothing: 0.25, intensity: 0.7, radius: 0.72 }) : null;
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    this.composer.addPass(new EffectPass(camera, ...(this.bloom ? [this.bloom] : []), tone, this.grade));
    if (!o.msaa) this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH })));
  }

  setSize(w: number, h: number): void { this.composer.setSize(w, h); }

  setGrade(g: GradeParams): void {
    const u = this.grade.uniforms;
    for (const k of ['sat', 'contrast', 'warmth', 'vignette', 'split', 'haze'] as const) u.get(k)!.value = g[k];
  }

  setBloom(strength: number): void { if (this.bloom) this.bloom.intensity = strength; }

  /** Ambient occlusion on or off (the performance governor drops it on a struggling GPU). */
  setAO(on: boolean): void {
    if (this.ao) this.ao.enabled = on;
  }

  setBlur(v: number): void {
    this.blur.uniforms.get('amount')!.value = v;
    // No speed: skip the blur pass entirely.
    this.blurPass.enabled = v > 0.002;
  }

  tick(dt: number): void { this.grade.uniforms.get('time')!.value += dt; }

  render(dt: number): void { this.composer.render(dt); }

  dispose(): void {
    this.composer.dispose();
    this.ao?.dispose?.();
  }
}
