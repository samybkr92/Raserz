// Visual for one car: automotive clearcoat paint, metallic flake, smoked glass, brake rotors/calipers,
// all-weather DRL/headlights + dynamic brake lights, aero splitters, driver, cosmetics & VFX.
import * as THREE from 'three';
import { loadGLB, cloneScene, recolorBody, racerPath, paintRacer } from './assets';
import { cosmeticById } from '../data/economy';
import { mergeInto } from './mergeParts';

/** Shared dark trim (tyres, grilles, carbon, chrome at a distance) for the low-detail rival stand-ins. */
const TRIM = new THREE.MeshStandardMaterial({ color: 0x1b1d22, metalness: 0.45, roughness: 0.5 });
import { outfitColours } from './outfit';
import type { Kart } from '../game/kart';

const shadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(128, 128, 18, 128, 128, 122);
  gr.addColorStop(0, 'rgba(0,0,0,0.78)');
  gr.addColorStop(0.55, 'rgba(0,0,0,0.45)');
  gr.addColorStop(0.82, 'rgba(0,0,0,0.14)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
})();


/** Subtle Fresnel sheen along grazing car edges (replaces plastic cartoon rim). */
function addFresnelSheen(mat: THREE.MeshPhysicalMaterial, color: THREE.Color, strength: number): void {
  const before = mat.onBeforeCompile;
  const key = mat.userData.paintMode ? `paint-${mat.userData.paintMode}|` : '';
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.uniforms.rimColor = { value: color };
    shader.uniforms.rimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor; uniform float rimStrength;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.2);
        totalEmissiveRadiance += rimColor * rimF * rimStrength;`);
  };
  mat.customProgramCacheKey = () => `${key}auto-fresnel`;
}

function tintPaint(mat: THREE.MeshPhysicalMaterial, mode: string, ref: number[]): void {
  mat.userData.paintMode = mode;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.paintRef = { value: new THREE.Vector3().fromArray(ref) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 paintRef;')
      .replace('#include <map_fragment>', `#ifdef USE_MAP
        vec4 texel = texture2D(map, vMapUv);
        const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
        float lumT = dot(texel.rgb, LUM), lumR = max(dot(paintRef, LUM), 0.42);
        vec3 tinted = diffuse * clamp(pow(lumT / lumR, 0.82), 0.20, 1.06);
        ${mode === 'key' ? `float w = 1.0 - smoothstep(0.35, 0.8, distance(texel.rgb / max(lumT, 1e-3), paintRef / lumR));
        w *= smoothstep(0.08, 0.35, lumT / lumR);
        diffuseColor.rgb = mix(texel.rgb, tinted, w);` : 'diffuseColor.rgb = tinted;'}
        diffuseColor.a *= texel.a;
      #endif`);
  };
}

/** Multi-layer clear-coated automotive paint keeping all imported PBR maps. */
function kitPaint(src: THREE.MeshStandardMaterial, color: number): THREE.MeshPhysicalMaterial {
  if (src.map) src.map.anisotropy = 8;
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    map: src.map,
    normalMap: src.normalMap,
    normalScale: src.normalScale,
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    aoMap: src.aoMap,
    aoMapIntensity: src.aoMapIntensity,
    emissiveMap: src.emissiveMap,
    emissive: src.emissive,
    emissiveIntensity: src.emissiveIntensity,
    roughness: Math.min(src.roughness, 0.20),
    metalness: 0.24,
    side: src.side,
    vertexColors: src.vertexColors,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    envMapIntensity: 1.15,
  });
  mat.name = src.name;
  if (src.map) tintPaint(mat, String(src.userData.wbr_paint), src.userData.wbr_ref as number[]);
  return mat;
}

/** Upgrade non-paint trim materials (glass, tires, alloy wheels, carbon, chrome, grilles). */
function upgradeTrimMaterial(src: THREE.MeshStandardMaterial, meshName: string): THREE.Material {
  const tag = `${src.name || ''} ${meshName}`.toLowerCase();
  if (/glass|window|windshield|windscreen|visor|canopy/.test(tag)) {
    return new THREE.MeshPhysicalMaterial({
      color: 0x0b111c,
      roughness: 0.04,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 1.85,
      transparent: src.transparent,
      opacity: src.transparent ? Math.max(src.opacity, 0.78) : 1,
      side: src.side,
    });
  }
  if (/tire|tyre|rubber/.test(tag)) {
    return new THREE.MeshStandardMaterial({
      color: src.map ? 0xffffff : 0x181a1e,
      map: src.map,
      normalMap: src.normalMap,
      roughness: 0.82,
      metalness: 0.05,
      envMapIntensity: 0.6,
      vertexColors: src.vertexColors,
    });
  }
  if (/rim|alloy|spoke|hub|chrome|metal|exhaust/.test(tag)) {
    return new THREE.MeshPhysicalMaterial({
      color: src.color.clone(),
      map: src.map,
      normalMap: src.normalMap,
      roughness: 0.22,
      metalness: 0.78,
      clearcoat: 0.65,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.3,
      vertexColors: src.vertexColors,
    });
  }
  if (/carbon|splitter|diffuser|grille|vent/.test(tag)) {
    return new THREE.MeshPhysicalMaterial({
      color: src.map ? src.color.clone() : new THREE.Color(0x16181d),
      map: src.map,
      normalMap: src.normalMap,
      roughness: 0.34,
      metalness: 0.3,
      clearcoat: 0.65,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.1,
      vertexColors: src.vertexColors,
    });
  }
  src.envMapIntensity = 1.15;
  return src;
}

const TRAIL = 24;

export class KartView {
  readonly kart: Kart;
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly trickNode = new THREE.Group();
  private wheels: { node: THREE.Object3D; spinNode: THREE.Object3D; front: boolean }[] = [];
  private driverSeat: THREE.Object3D | null = null;
  private flyer: THREE.Object3D | null = null;
  private mixers: THREE.AnimationMixer[] = [];
  private flyerActions: { drive?: THREE.AnimationAction; fall?: THREE.AnimationAction } = {};
  private bodyMats: THREE.MeshPhysicalMaterial[] = [];
  private brakeMat: THREE.MeshBasicMaterial | null = null;
  private rotorMat: THREE.MeshStandardMaterial | null = null;
  private brakeHeat = 0;
  /** A rival's own copies of every material, dissolved (hashed alpha) as it passes right in front of the camera. */
  private fadeMats: { mat: THREE.Material; base: number }[] = [];
  private fade = 1;
  private trail: { mesh: THREE.Mesh; pts: THREE.Vector3[]; tail: THREE.Vector3 } | null = null;
  private readonly extras: Record<string, THREE.Object3D> = {};
  private flame!: THREE.Group;
  private flameOuter!: THREE.MeshBasicMaterial;
  private flameColor = 0x38bdf8;
  private backfire = 0;
  private lastThrottle = 0;
  private dynPitch = 0;
  private glow: THREE.Mesh | null = null;
  private glowMode = 'none';
  private glowColor = new THREE.Color();
  private loaded = false;
  private time = 0;

  constructor(kart: Kart, private readonly world: THREE.Group, private readonly night = false) {
    this.kart = kart;
    this.root.add(this.tilt);
    // Air tricks turn the car about its middle, not its wheels: a pivot 0.8 m up between the tilt and the body.
    this.trickNode.position.y = 0.8;
    this.body.position.y = -0.8;
    this.tilt.add(this.trickNode);
    this.trickNode.add(this.body);
    const blob = new THREE.Mesh(
      new THREE.PlaneGeometry(4.3, 5.4),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.04;
    blob.renderOrder = 1;
    this.root.add(blob);
    this.extras.blob = blob;
  }

  async load(): Promise<void> {
    const k = this.kart;
    const { car, driver, cosmetics } = k.setup;
    const gltf = await loadGLB(`cars/${car.body}.glb`);
    const model = cloneScene(gltf);
    const finish = cosmetics.finish ? cosmeticById(cosmetics.finish) : null;
    const customPaintRaw = (cosmetics as Record<string, string | undefined>).paintColor;
    const customPaint = customPaintRaw !== undefined && customPaintRaw !== '' && Number(customPaintRaw) >= 0 ? Number(customPaintRaw) : undefined;
    const paint = customPaint !== undefined
      ? customPaint
      : finish?.look.paint !== undefined
        ? Number(finish.look.paint)
        : car.paint ?? driver.colors.paint;

    let named = false;
    model.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && (m.material as THREE.Material).name === 'paint') named = true;
    });
    if (!named) recolorBody(model, paint, car.body);

    const box = new THREE.Box3().setFromObject(model);
    const len = Math.max(0.5, box.max.z - box.min.z);
    const isKart = car.body.startsWith('kart');
    const scale = (isKart ? 3.3 : 4.25) / len;
    model.scale.setScalar(scale);
    model.position.y = -box.min.y * scale;
    this.body.add(model);

    const kitMats = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
    const trimMats = new Map<THREE.Material, THREE.Material>();

    model.traverse((o) => {
      if (/^wheel/.test(o.name)) {
        o.rotation.order = 'YXZ';
        this.wheels.push({ node: o, spinNode: o, front: /front/.test(o.name) });
      }
      if (o.name === 'character') {
        this.driverSeat = o;
        o.visible = false;
      }
      const m = o as THREE.Mesh;
      if (named && m.isMesh) {
        const src = m.material as THREE.MeshStandardMaterial;
        if (['suit', 'helmet', 'visor', 'skin', 'glove'].includes(src.name)) m.userData.driver = true;
        const toneMap: Record<string, number> = { paint, accent: driver.colors.accent, helmet: driver.colors.accent };
        if (src.userData.wbr_paint) {
          let mat = kitMats.get(src);
          if (!mat) {
            const factory = src.userData.wbr_factory as number | undefined;
            const pTone =
              customPaint !== undefined || finish?.look.paint !== undefined || car.paint !== undefined || factory === undefined || !k.setup.isPlayer
                ? paint
                : factory;
            mat = kitPaint(src, pTone);
            if (car.finish && (!finish || finish.id === 'finish-gloss')) {
              mat.roughness = car.finish.roughness;
              mat.metalness = car.finish.metalness;
              mat.clearcoat = car.finish.clearcoat;
              mat.clearcoatRoughness = 0.38;
            } else if (finish) {
              mat.roughness = Number(finish.look.roughness ?? mat.roughness);
              mat.metalness = Number(finish.look.metalness ?? mat.metalness);
              if (mat.roughness > 0.6) {
                mat.clearcoat = 0.12;
                mat.clearcoatRoughness = 0.55;
              } else if (finish.look.sheen) {
                mat.clearcoat = 1.0;
                mat.clearcoatRoughness = 0.04;
                mat.iridescence = 0.65;
                mat.iridescenceIOR = 1.4;
              } else if (finish.look.carbon) {
                mat.clearcoat = 0.92;
                mat.clearcoatRoughness = 0.12;
              }
              if (finish.look.emissive) {
                mat.emissive = new THREE.Color(customPaint ?? driver.colors.glow);
                mat.emissiveIntensity = Number(finish.look.emissive) * 0.45;
                mat.userData.keepEmissive = true;
              }
            }
            addFresnelSheen(mat, new THREE.Color(0xffffff), 0.035);
            kitMats.set(src, mat);
            this.bodyMats.push(mat);
          }
          m.material = mat;
        } else if (src.name in toneMap) {
          const mat = new THREE.MeshPhysicalMaterial({
            color: toneMap[src.name],
            normalMap: src.normalMap,
            normalScale: src.normalScale,
            roughness: 0.22,
            metalness: 0.32,
            clearcoat: 1.0,
            clearcoatRoughness: 0.035,
            envMapIntensity: 1.25,
            vertexColors: src.vertexColors,
          });
          if (finish && src.name === 'paint') {
            mat.roughness = Number(finish.look.roughness ?? mat.roughness);
            mat.metalness = Number(finish.look.metalness ?? mat.metalness);
            if (mat.roughness > 0.6) {
              mat.clearcoat = 0.12;
              mat.clearcoatRoughness = 0.55;
            } else if (finish.look.sheen) {
              mat.clearcoat = 1.0;
              mat.clearcoatRoughness = 0.04;
              mat.iridescence = 0.65;
              mat.iridescenceIOR = 1.4;
            } else if (finish.look.carbon) {
              mat.clearcoat = 0.92;
              mat.clearcoatRoughness = 0.12;
              if (customPaint === undefined) mat.color.setHex(0x181b22);
            }
            if (finish.look.emissive) {
              mat.emissive = new THREE.Color(customPaint ?? driver.colors.glow);
              mat.emissiveIntensity = Number(finish.look.emissive) * 0.45;
              mat.userData.keepEmissive = true;
            }
          }
          addFresnelSheen(mat, new THREE.Color(driver.colors.accent).lerp(new THREE.Color(0xffffff), 0.65), 0.045);
          m.material = mat;
          this.bodyMats.push(mat);
        } else if (src.name === 'suit') {
          m.material = new THREE.MeshPhysicalMaterial({
            color: paint,
            roughness: 0.62,
            sheen: 0.65,
            sheenRoughness: 0.45,
            vertexColors: src.vertexColors,
          });
        } else {
          let tr = trimMats.get(src);
          if (!tr) {
            tr = upgradeTrimMaterial(src, m.name);
            trimMats.set(src, tr);
          }
          m.material = tr;
        }
        return;
      }
      if (m.isMesh && !/wheel/.test(m.name + (m.parent?.name ?? ''))) {
        const src = m.material as THREE.MeshStandardMaterial;
        const mat = new THREE.MeshPhysicalMaterial({
          map: src.map,
          color: src.color.clone(),
          vertexColors: src.vertexColors,
          normalMap: src.normalMap,
          normalScale: src.normalScale,
          roughness: 0.24,
          metalness: 0.28,
          clearcoat: 1.0,
          clearcoatRoughness: 0.035,
          envMapIntensity: 1.25,
        });
        if (finish) {
          mat.roughness = Number(finish.look.roughness ?? mat.roughness);
          mat.metalness = Number(finish.look.metalness ?? mat.metalness);
          if (mat.roughness > 0.6) {
            mat.clearcoat = 0.15;
            mat.clearcoatRoughness = 0.5;
          }
          if (finish.look.emissive) {
            mat.emissive = new THREE.Color(driver.colors.glow);
            mat.emissiveIntensity = Number(finish.look.emissive) * 0.45;
            mat.userData.keepEmissive = true;
          }
        }
        addFresnelSheen(mat, new THREE.Color(0xffffff), 0.04);
        m.material = mat;
        this.bodyMats.push(mat);
      } else if (m.isMesh && /wheel/.test(m.name + (m.parent?.name ?? ''))) {
        const src = m.material as THREE.MeshStandardMaterial;
        let tr = trimMats.get(src);
        if (!tr) {
          tr = upgradeTrimMaterial(src, m.name);
          trimMats.set(src, tr);
        }
        m.material = tr;
      }
    });

    // Seated & flyer character models
    const charG = await loadGLB(racerPath(driver.model, true));
    const seated = cloneScene(charG);
    const outfit = outfitColours(k.setup.skin ?? 0, driver.colors.paint);
    paintRacer(seated, outfit ? outfit[0] : driver.colors.paint, driver.colors.accent);
    if (this.driverSeat) {
      seated.scale.setScalar(scale * 1.05);
      seated.position.copy(this.driverSeat.position).multiplyScalar(scale).add(model.position);
      this.body.add(seated);
      const mixer = new THREE.AnimationMixer(seated);
      const clip = charG.animations.find((a) => a.name === 'drive') ?? charG.animations.find((a) => a.name === 'sit');
      if (clip) mixer.clipAction(clip).play();
      this.mixers.push(mixer);
      this.extras.seated = seated;
    }

    const flyer = named ? cloneScene(await loadGLB(racerPath(driver.model, true))) : cloneScene(charG);
    paintRacer(flyer, outfit ? outfit[0] : driver.colors.paint, driver.colors.accent);
    flyer.scale.setScalar(named ? 1.1 : 2.4);
    flyer.visible = false;
    this.world.add(flyer);
    this.flyer = flyer;
    const fm = new THREE.AnimationMixer(flyer);
    const fall = charG.animations.find((a) => a.name === 'fall');
    if (fall) this.flyerActions.fall = fm.clipAction(fall);
    this.mixers.push(fm);

    this.buildBrakeHardware(scale, isKart, driver.colors.accent);
    const before = new Set(this.body.children);
    this.buildCosmetics(scale, isKart);
    // Aero kit, decals and exhausts are close-up detail: dropped for distant cars (setLod).
    for (const c of this.body.children) if (!before.has(c)) this.lodDetail.push(c);
    if (this.extras.seated) this.lodDetail.push(this.extras.seated);
    // Imported real cars carry their own modelled lamps; the add-on light bars are for the Blender buggies only.
    this.buildCarLighting(isKart);
    this.buildStatusVisuals();
    if (!this.kart.isPlayer) this.makeFadeable();
    // Shadows come from the body and wheels only: small parts add shadow draw calls nobody sees.
    this.body.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = false; });
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh && !this.lodDetail.includes(o)) o.castShadow = true; });
    this.shadowMeshes = [];
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.castShadow) this.shadowMeshes.push(o); });
    this.modelRoot = model;
    if (!this.kart.isPlayer) this.buildProxy(model);
    this.loaded = true;
  }

  private modelRoot: THREE.Object3D | null = null;
  /** Rivals seen from more than ~20 m: the whole model as four merged meshes (paint, glass, lamps, trim). */
  private proxy: THREE.Group | null = null;

  private buildProxy(model: THREE.Object3D): void {
    const sets: Record<'paint' | 'glass' | 'lamp' | 'trim', { meshes: THREE.Mesh[]; mat: THREE.Material | null }> = {
      paint: { meshes: [], mat: null }, glass: { meshes: [], mat: null }, lamp: { meshes: [], mat: null }, trim: { meshes: [], mat: TRIM },
    };
    const skip = new Set(this.lodDetail);
    const walk = (o: THREE.Object3D) => {
      if (!o.visible || skip.has(o) || o === this.driverSeat) return;
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material)) {
        const mat = m.material as THREE.MeshStandardMaterial;
        const kind = this.bodyMats.includes(mat as THREE.MeshPhysicalMaterial) ? 'paint'
          : mat.transparent ? 'glass'
          : mat.emissive && mat.emissive.getHex() !== 0 && (mat.emissiveIntensity ?? 0) > 0 ? 'lamp' : 'trim';
        sets[kind].meshes.push(m);
        sets[kind].mat ??= mat;
      }
      for (const c of o.children) walk(c);
    };
    walk(model);
    const g = new THREE.Group();
    for (const set of Object.values(sets)) {
      const geo = set.mat ? mergeInto(this.body, set.meshes) : null;
      if (!geo || !set.mat) continue;
      const mesh = new THREE.Mesh(geo, set.mat);
      mesh.castShadow = set.mat === TRIM || set.mat === sets.paint.mat;
      g.add(mesh);
    }
    g.visible = false;
    this.body.add(g);
    this.proxy = g;
  }

  /** Close-up detail hidden on distant cars, and the meshes that cast this car's shadow. */
  private lodDetail: THREE.Object3D[] = [];
  private shadowMeshes: THREE.Object3D[] = [];
  private lod = 0;

  /** Level of detail by distance: 0 everything, 1 no small parts or driver, 2 also no shadow. */
  setLod(level: 0 | 1 | 2): void {
    if (level === this.lod || !this.loaded) return;
    for (const o of this.lodDetail) o.visible = level === 0 && (o !== this.extras.seated || !this.parked);
    for (const o of this.shadowMeshes) o.castShadow = level < 2;
    if (this.proxy && this.modelRoot) {
      this.proxy.visible = level > 0;
      this.modelRoot.visible = level === 0;
      for (const m of this.proxy.children) m.castShadow = level < 2 && (m as THREE.Mesh).material === TRIM;
    }
    this.lod = level;
  }


  /** Ventilated steel brake rotors and painted calipers tucked inside each wheel hub. */
  private buildBrakeHardware(scale: number, isKart: boolean, accent: number): void {
    const r = (0.19 / scale) * (isKart ? 0.72 : 1);
    const rotorGeo = new THREE.CylinderGeometry(r, r, 0.022 / scale, 20);
    rotorGeo.rotateZ(Math.PI / 2);
    const rotorMat = new THREE.MeshStandardMaterial({
      color: 0x7a828e,
      metalness: 0.88,
      roughness: 0.26,
      emissive: 0xff2808,
      emissiveIntensity: 0,
    });
    this.rotorMat = rotorMat;
    const caliperGeo = new THREE.BoxGeometry(0.045 / scale, r * 0.58, r * 0.38);
    const caliperMat = new THREE.MeshPhysicalMaterial({
      color: accent,
      metalness: 0.45,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    });
    for (const w of this.wheels) {
      const side = Math.sign(w.node.position.x) || 1;
      const rotor = new THREE.Mesh(rotorGeo, rotorMat);
      this.lodDetail.push(rotor);
      rotor.position.x = -side * (0.075 / scale);
      w.node.add(rotor);
      const cal = new THREE.Mesh(caliperGeo, caliperMat);
      cal.position.set(-side * (0.065 / scale), r * 0.35, -r * 0.45);
      cal.userData.caliper = true;
      this.lodDetail.push(cal);
      w.node.add(cal);
    }
  }

  /** Reflect a live environment (the ultra reflection probe) in every surface of this car: its own copies of shared
   * materials, so other cars of the same model keep the sky reflection. */
  useEnvMap(tex: THREE.Texture): void {
    const own = new Map<THREE.Material, THREE.Material>();
    const live = new Set<THREE.Material | null>([this.rotorMat, this.brakeMat, this.flameOuter ?? null]);
    const swap = (mat: THREE.Material): THREE.Material => {
      const m = mat as THREE.MeshStandardMaterial;
      if (!m.isMeshStandardMaterial) return mat;
      let c = own.get(mat) as THREE.MeshStandardMaterial | undefined;
      if (!c) {
        c = this.bodyMats.includes(m as THREE.MeshPhysicalMaterial) || live.has(m) ? m : m.clone();
        if (c !== m) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; }
        c.envMap = tex;
        c.needsUpdate = true;
        own.set(mat, c);
      }
      return c;
    };
    this.body.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
  }

  /** Fading only the paint would show the cabin through the body: the whole car dissolves together instead. */
  private makeFadeable(): void {
    const own = new Map<THREE.Material, THREE.Material>();
    // Glass, flames and glows (transparent) and the brake materials animated through their fields stay shared.
    const live = new Set<THREE.Material | null>([this.rotorMat, this.brakeMat, this.flameOuter ?? null]);
    const copy = (mat: THREE.Material) => {
      if (this.bodyMats.includes(mat as THREE.MeshPhysicalMaterial)) { mat.alphaHash = true; return mat; }
      if (mat.transparent || live.has(mat)) return mat;
      let c = own.get(mat);
      if (!c) {
        c = mat.clone();
        c.alphaHash = true;
        own.set(mat, c);
        this.fadeMats.push({ mat: c, base: c.opacity });
      }
      return c;
    };
    this.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = Array.isArray(m.material) ? m.material.map(copy) : copy(m.material);
    });
  }

  private buildCosmetics(scale: number, isKart: boolean): void {
    const { cosmetics, driver, car } = this.kart.setup;
    const accent = driver.colors.accent;
    const livery = cosmetics.livery ? cosmeticById(cosmetics.livery) : null;
    const length = isKart ? 3.3 : 4.25;
    const bb = new THREE.Box3().setFromObject(this.body);
    const topY = bb.max.y;
    const carW = bb.max.x - bb.min.x;
    const carH = bb.max.y - bb.min.y;
    const isTruck = /gclass|lifted|conquer|king/.test(car.body);

    // Carbon-fiber & accent trim materials for GT Works Aero Kit
    const carbonMat = new THREE.MeshPhysicalMaterial({
      color: 0x11141c,
      roughness: 0.26,
      metalness: 0.42,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
    });
    const accentTrimMat = new THREE.MeshPhysicalMaterial({
      color: accent,
      emissive: new THREE.Color(accent),
      emissiveIntensity: 0.25,
      roughness: 0.2,
      metalness: 0.5,
      clearcoat: 1.0,
    });

    // 1. Front Aero Splitter + Lip Accent Blade + Dive-Plane Canards (tucked flush under front chin)
    const splitterY = Math.max(0.11, bb.min.y + 0.11);
    const splitterZ = bb.max.z - 0.24;
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(carW * 0.80, 0.036, 0.28), carbonMat);
    splitter.position.set(0, splitterY, splitterZ);
    this.body.add(splitter);

    const lipBlade = new THREE.Mesh(new THREE.BoxGeometry(carW * 0.81, 0.015, 0.045), accentTrimMat);
    lipBlade.position.set(0, splitterY + 0.018, splitterZ + 0.12);
    this.body.add(lipBlade);

    for (const sx of [-1, 1]) {
      const canard = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.085, 0.22), carbonMat);
      canard.position.set(sx * carW * 0.41, splitterY + 0.075, splitterZ - 0.04);
      canard.rotation.z = -sx * 0.26;
      canard.rotation.x = 0.16;
      this.body.add(canard);
    }

    // 2. Sculpted Side Skirts + Rocker Accent Blades (tucked flush into lower door sill between wheel arches)
    const skirtLen = (bb.max.z - bb.min.z) * 0.44;
    for (const sx of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, skirtLen), carbonMat);
      skirt.position.set(sx * (carW * 0.435), splitterY + 0.02, -0.04);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, skirtLen * 0.96), accentTrimMat);
      blade.position.set(sx * (carW * 0.455), splitterY + 0.015, -0.04);
      this.body.add(skirt, blade);
    }

    // 3. Multi-fin Rear Diffuser (tucked cleanly under rear valence)
    const diffuser = new THREE.Group();
    diffuser.position.set(0, Math.max(0.12, bb.min.y + 0.13), bb.min.z + 0.24);
    diffuser.add(new THREE.Mesh(new THREE.BoxGeometry(carW * 0.72, 0.035, 0.24), carbonMat));
    for (const fx of [-0.28, -0.14, 0, 0.14, 0.28]) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.26), carbonMat);
      fin.position.set(fx * carW, 0.03, 0);
      diffuser.add(fin);
    }
    this.body.add(diffuser);

    // 4. Swan-Neck GT Rear Wing (for Coupes/Sedans/Hypers) or Roof Rally Light-Bar Rack (for Trucks/4x4s)
    if (!isTruck) {
      const wingGroup = new THREE.Group();
      const deckY = bb.min.y + carH * 0.60;
      const wingY = deckY + 0.23;
      const wingZ = bb.min.z + 0.28;
      const wingW = carW * 0.88;

      // Main airfoil element + upper Gurney accent flap
      const mainPlane = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.032, 0.24), carbonMat);
      mainPlane.position.set(0, wingY, wingZ);
      mainPlane.rotation.x = 0.14;
      const gurneyFlap = new THREE.Mesh(new THREE.BoxGeometry(wingW * 0.98, 0.02, 0.045), accentTrimMat);
      gurneyFlap.position.set(0, wingY + 0.024, wingZ - 0.10);
      gurneyFlap.rotation.x = 0.32;
      wingGroup.add(mainPlane, gurneyFlap);

      // Twin swan-neck forged pylons
      for (const sx of [-1, 1]) {
        const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.25, 0.16), carbonMat);
        pylon.position.set(sx * carW * 0.20, deckY + 0.11, wingZ + 0.04);
        pylon.rotation.x = -0.22;
        wingGroup.add(pylon);

        // Endplates with accent trim
        const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.20, 0.32), carbonMat);
        endplate.position.set(sx * (wingW * 0.5), wingY - 0.02, wingZ);
        endplate.rotation.x = 0.08;
        const epTrim = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.024, 0.30), accentTrimMat);
        epTrim.position.set(sx * (wingW * 0.5), wingY + 0.068, wingZ);
        epTrim.rotation.x = 0.08;
        wingGroup.add(endplate, epTrim);
      }

      this.body.add(wingGroup);
    } else {
      // Rally 4x4 Roof Light Bar & Roll Rack
      const rack = new THREE.Group();
      const bar = new THREE.Mesh(new THREE.BoxGeometry(carW * 0.72, 0.05, 0.11), carbonMat);
      bar.position.set(0, topY + 0.03, 0.12);
      const ledStrip = new THREE.Mesh(
        new THREE.BoxGeometry(carW * 0.66, 0.028, 0.028),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, toneMapped: false }),
      );
      ledStrip.position.set(0, topY + 0.03, 0.18);
      rack.add(bar, ledStrip);
      this.body.add(rack);
    }

    if (livery && livery.look.pattern !== 'none') {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 512;
      const g = c.getContext('2d')!;
      const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
      if (livery.look.pattern === 'stripes') {
        g.fillStyle = hex(accent);
        g.fillRect(72, 0, 40, 512);
        g.fillRect(144, 0, 40, 512);
      }
      if (livery.look.pattern === 'cyber') {
        g.strokeStyle = hex(driver.colors.glow);
        g.lineWidth = 10;
        for (let y = 0; y < 512; y += 72) {
          g.beginPath();
          g.moveTo(20, y);
          g.lineTo(128, y + 38);
          g.lineTo(236, y);
          g.stroke();
        }
      }
      if (livery.look.pattern === 'tribal') {
        g.fillStyle = hex(accent);
        for (let i = 0; i < 6; i++) {
          g.beginPath();
          g.ellipse(128, 60 + i * 78, 96 - i * 11, 18, 0, 0, Math.PI * 2);
          g.fill();
        }
      }
      if (livery.look.pattern === 'checker') {
        g.fillStyle = hex(accent);
        for (let y = 0; y < 512; y += 32) {
          for (let x = ((y / 32) % 2) * 32; x < 256; x += 64) g.fillRect(x, y, 32, 32);
        }
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const decal = new THREE.Mesh(
        new THREE.PlaneGeometry(1.3, length * 0.7),
        new THREE.MeshPhysicalMaterial({
          map: tex,
          transparent: true,
          roughness: 0.2,
          clearcoat: 1.0,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        }),
      );
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(0, topY + 0.015, 0);
      this.body.add(decal);
    }

    const rims = cosmetics.rims ? cosmeticById(cosmetics.rims) : null;
    const rimColor = Number(rims?.look.color ?? 0);
    if (rims && rims.look.style !== 'stock') {
      for (const w of this.wheels) {
        const r = (0.52 / scale) * (isKart ? 0.8 : 1);
        const cap = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.56, r * 0.56, 0.055 / scale, 24),
          new THREE.MeshPhysicalMaterial({
            color: rimColor || 0xd8dfe8,
            metalness: 0.92,
            roughness: 0.14,
            clearcoat: 0.8,
            emissive: rims?.look.style === 'neon' ? rimColor : 0,
            emissiveIntensity: 1.6,
          }),
        );
        cap.rotation.z = Math.PI / 2;
        cap.position.x = (Math.sign(w.node.position.x) * 0.12) / scale;
        w.node.add(cap);
        if (rims?.look.style === 'spikes') {
          for (let a = 0; a < 6; a++) {
            const sp = new THREE.Mesh(new THREE.ConeGeometry(0.055 / scale, 0.28 / scale, 8), cap.material);
            sp.position.set((Math.sign(w.node.position.x) * 0.15) / scale, Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
            sp.rotation.z = (-Math.sign(w.node.position.x) * Math.PI) / 2;
            w.node.add(sp);
          }
        }
      }
    }

    // Soft feathered underglow
    const glowC = cosmetics.underglow ? cosmeticById(cosmetics.underglow) : null;
    if (glowC && glowC.look.mode !== 'none') {
      this.glowMode = String(glowC.look.mode);
      this.glowColor.setHex(Number(glowC.look.color ?? driver.colors.glow));
      const gc = document.createElement('canvas');
      gc.width = gc.height = 128;
      const gg = gc.getContext('2d')!;
      const gr = gg.createRadialGradient(64, 64, 8, 64, 64, 62);
      gr.addColorStop(0, 'rgba(255,255,255,0.95)');
      gr.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      gg.fillStyle = gr;
      gg.fillRect(0, 0, 128, 128);
      const gTex = new THREE.CanvasTexture(gc);
      this.glow = new THREE.Mesh(
        new THREE.PlaneGeometry(2.7, length * 1.05),
        new THREE.MeshBasicMaterial({
          map: gTex,
          color: this.glowColor,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      this.glow.rotation.x = -Math.PI / 2;
      this.glow.position.y = 0.06;
      this.root.add(this.glow);
    }

    // Titanium quad exhaust tips + multi-cone supersonic shock-diamond boost flames
    const ex = cosmetics.exhaust ? cosmeticById(cosmetics.exhaust) : null;
    const flameColor = Number(ex?.look.color ?? 0x38bdf8);
    this.flameColor = flameColor;
    const pipeY = bb.min.y + (bb.max.y - bb.min.y) * 0.21;
    const pipeZ = bb.min.z + 0.02;
    const pipeX = carW * 0.24;

    const tipMat = new THREE.MeshPhysicalMaterial({ color: 0xcbd5e1, metalness: 0.95, roughness: 0.14, clearcoat: 0.8 });
    const tipGeo = new THREE.CylinderGeometry(0.072, 0.082, 0.24, 16, 1, true);
    tipGeo.rotateX(Math.PI / 2);
    for (const sx of [-1, 1]) {
      for (const dx of [-0.085, 0.085]) {
        const tip = new THREE.Mesh(tipGeo, tipMat);
        tip.position.set(sx * pipeX + dx, pipeY, pipeZ + 0.05);
        this.body.add(tip);
      }
    }

    this.flame = new THREE.Group();
    this.flameOuter = new THREE.MeshBasicMaterial({
      color: flameColor,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const core = new THREE.MeshBasicMaterial({
      color: 0xeaf6ff,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const outerG = new THREE.ConeGeometry(0.15, 1.25, 12).translate(0, -0.625, 0);
    const coreG = new THREE.ConeGeometry(0.075, 0.62, 10).translate(0, -0.31, 0);
    for (const sx of [-1, 1]) {
      const pipe = new THREE.Group();
      pipe.position.set(sx * pipeX, pipeY, pipeZ - 0.04);
      pipe.rotation.x = Math.PI / 2;
      pipe.add(new THREE.Mesh(outerG, this.flameOuter), new THREE.Mesh(coreG, core));
      this.flame.add(pipe);
    }
    this.flame.visible = false;
    this.tilt.add(this.flame);
    this.extras.pipes = this.flame;
  }

  /** All-weather LED DRLs, projector headlights, dynamic crimson brake light bar, and night road beams. */
  private buildCarLighting(bars: boolean): void {
    const box = new THREE.Box3().setFromObject(this.body);
    const front = box.max.z - 0.04;
    const rear = box.min.z + 0.04;
    const h = box.max.y - box.min.y;
    const yFront = box.min.y + h * 0.37;
    const yRear = box.min.y + h * 0.42;
    const halfW = (box.max.x - box.min.x) * 0.33;
    const oneEyed = !!this.kart.setup.car.boss;

    if (bars) {
      const drlMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xf4f8ff).multiplyScalar(this.night ? 2.4 : 1.45),
        toneMapped: false,
      });
      const sides = oneEyed ? [halfW] : [-halfW, halfW];
      for (const x of sides) {
        // Sleek angular LED DRL strip + projector core
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.045, 0.04), drlMat);
        strip.position.set(x, yFront, front);
        strip.rotation.z = x > 0 ? -0.14 : 0.14;
        const core = new THREE.Mesh(new THREE.CircleGeometry(0.085, 14), drlMat);
        core.position.set(x * 0.92, yFront + 0.02, front + 0.025);
        this.body.add(strip, core);
      }

      // Dynamic rear LED tail / brake light bars + central F1 rain light
      this.brakeMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(0xff182c).multiplyScalar(this.night ? 2.0 : 1.15),
        toneMapped: false,
      });
      for (const x of [-halfW, halfW]) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.055, 0.045), this.brakeMat);
        tail.position.set(x, yRear, rear);
        this.body.add(tail);
      }
      const f1Rain = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.075, 0.04), this.brakeMat);
      f1Rain.position.set(0, box.min.y + h * 0.22, rear);
      this.body.add(f1Rain);
    }

    if (this.night) {
      if (this.kart.isPlayer) {
        const spot = new THREE.SpotLight(0xfff4e2, oneEyed ? 26 : 36, 52, 0.52, 0.65, 1.8);
        const sx = oneEyed ? halfW : 0;
        spot.position.set(sx, yFront + 0.35, front);
        spot.target.position.set(sx * 0.5, -1.8, front + 28);
        this.body.add(spot, spot.target);
      }
      // Tail-light streak ribbon in world space
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
      const col = new Float32Array(TRAIL * 2 * 3);
      for (let i = 0; i < TRAIL; i++) {
        const f = Math.pow(1 - i / TRAIL, 1.5) * 0.62;
        col.set([f, f * 0.06, f * 0.1, f, f * 0.06, f * 0.1], i * 6);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const idx: number[] = [];
      for (let i = 0; i < TRAIL - 1; i++) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          vertexColors: true,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          toneMapped: false,
        }),
      );
      mesh.frustumCulled = false;
      this.world.add(mesh);
      this.trail = { mesh, pts: [], tail: new THREE.Vector3(0, yRear, rear) };
    }
  }

  private buildStatusVisuals(): void {
    const add = (name: string, o: THREE.Object3D, parent: THREE.Object3D = this.root) => {
      o.visible = false;
      parent.add(o);
      this.extras[name] = o;
    };
    const dome = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(2.6, 1);
    dome.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.18,
          emissive: 0x0284c7,
          emissiveIntensity: 0.35,
          roughness: 0.15,
          metalness: 0.6,
          depthWrite: false,
          flatShading: true,
        }),
      ),
    );
    dome.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        new THREE.LineBasicMaterial({ color: new THREE.Color(0x7dd3fc).multiplyScalar(1.4), transparent: true, opacity: 0.8, toneMapped: false }),
      ),
    );
    add('shield', dome);
    this.extras.shield.position.y = 1.1;

    add(
      'zerog',
      new THREE.Mesh(
        new THREE.SphereGeometry(2.8, 24, 16),
        new THREE.MeshStandardMaterial({ color: 0xc8b4ff, transparent: true, opacity: 0.18, emissive: 0x9b5cff, emissiveIntensity: 0.8, depthWrite: false }),
      ),
    );
    this.extras.zerog.position.y = 1.1;

    const wings = new THREE.Group();
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 1.35), new THREE.MeshPhysicalMaterial({ color: 0xf4f7fc, roughness: 0.18, metalness: 0.55, clearcoat: 1 }));
      w.position.set(s * 2.4, 1.3, -0.2);
      w.rotation.z = s * 0.12;
      wings.add(w);
    }
    add('wings', wings, this.tilt);

    const chute = new THREE.Group();
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, side: THREE.DoubleSide, roughness: 0.8 }),
    );
    canopy.rotation.x = -Math.PI / 2;
    canopy.position.set(0, 2.2, -5.5);
    chute.add(canopy);
    add('chute', chute, this.tilt);

    const drones = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.45),
        new THREE.MeshStandardMaterial({ color: 0xd0d6e0, emissive: 0x7fb4ff, emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.2 }),
      );
      d.position.set(i ? 2 : -2, 2.6, 0);
      drones.add(d);
    }
    add('drones', drones);

    add(
      'windup',
      new THREE.Mesh(
        new THREE.SphereGeometry(3, 24, 16),
        new THREE.MeshBasicMaterial({ color: 0x9b5cff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }),
      ),
    );
    this.extras.windup.position.y = 1.1;

    const lights = new THREE.Group();
    for (const s of [-0.6, 0.6]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0x3ff2ff }));
      l.position.set(s, 0.8, 2.1);
      lights.add(l);
    }
    add('headlights', lights, this.tilt);

    const tunnel = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(
        new THREE.TorusGeometry(2.6, 0.08, 6, 36),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4f8bff).multiplyScalar(1.6), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      );
      r.position.set(0, 1.2, 4 + i * 3);
      tunnel.add(r);
    }
    add('tunnel', tunnel, this.tilt);

    const vortex = new THREE.Mesh(
      new THREE.CylinderGeometry(2.9, 2.2, 3.2, 24, 4, true),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, wireframe: true }),
    );
    vortex.position.y = 1.4;
    add('vortex', vortex);

    add('aura', new THREE.Mesh(new THREE.RingGeometry(3, 25, 48), new THREE.MeshBasicMaterial({ color: 0x8a1f1f, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false })));
    this.extras.aura.rotation.x = -Math.PI / 2;
    this.extras.aura.position.y = 0.2;

    add('burn', new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.4, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.extras.burn.position.y = 1.4;

    add('ram', new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 12), new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.extras.ram.position.y = 1.1;
  }

  update(dt: number, groundY: number, camFade = 1): void {
    if (!this.loaded) return;
    this.time += dt;
    const k = this.kart;
    for (const m of this.mixers) m.update(dt);

    this.root.visible = !k.eliminated;
    this.root.position.copy(k.pos);
    this.root.rotation.y = k.heading;

    // Suspension weight transfer: drift slip angle, cornering body roll, brake dive, and boost squat
    const targetYaw = k.drifting ? -k.driftDir * 0.38 : 0;
    const roll = k.drifting ? k.driftDir * 0.085 : k.steerVis * 0.055 * Math.min(Math.abs(k.speed) / 18, 1);
    const accelPitch =
      k.boostTime > 0 ? -0.055 : k.throttleIn < -0.1 && k.speed > 4 ? 0.042 : k.throttleIn > 0.3 && k.speed < k.topSpeed * 0.7 ? -0.024 : 0;
    this.dynPitch += (accelPitch - this.dynPitch) * (1 - Math.exp(-9 * dt));

    const f = 1 - Math.exp(-11 * dt);
    this.tilt.rotation.y += (targetYaw - this.tilt.rotation.y) * f;
    this.tilt.rotation.z += (roll - this.tilt.rotation.z) * f;
    this.tilt.rotation.x = k.pitch + this.dynPitch + (k.airborne ? Math.min(k.airTime * 0.28, 0.24) : 0);
    // Barrel roll about the car's length, flat spin about its height (eased in and out).
    if (k.trick) {
      const f = Math.min(1, k.trick.t / k.trick.dur);
      const a = (f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2) * Math.PI * 2 * k.trick.dir;
      this.trickNode.rotation.set(0, k.trick.kind === 'spin' ? a : 0, k.trick.kind === 'roll' ? a : 0);
    } else if (this.trickNode.rotation.y !== 0 || this.trickNode.rotation.z !== 0) {
      this.trickNode.rotation.set(0, 0, 0);
    }

    const squash = 1 - k.landImpact * 0.14;
    this.body.scale.set(1, squash, 1);

    if (k.busted) {
      this.body.rotation.y += dt * 14;
      const t = 1 - k.bustTime / Math.max(k.bustTotal, 0.01);
      if (this.flyer) {
        this.flyer.visible = true;
        const h = Math.sin(Math.min(t, 1) * Math.PI) * 6;
        this.flyer.position.copy(k.pos).add(new THREE.Vector3(0, 1.5 + h, 0)).addScaledVector(k.forward, t * 4);
        this.flyer.rotation.set(t * 9, k.heading, t * 5);
        if (this.flyerActions.fall && !this.flyerActions.fall.isRunning()) this.flyerActions.fall.reset().play();
      }
      if (this.extras.seated) this.extras.seated.visible = false;
    } else {
      this.body.rotation.y *= Math.exp(-12 * dt);
      if (this.flyer) this.flyer.visible = false;
      if (this.extras.seated) this.extras.seated.visible = !this.parked && this.lod === 0;
    }

    const shrink = k.has('shrink') ? 0.5 : 1;
    this.tilt.scale.lerp(new THREE.Vector3(shrink, shrink, shrink), 1 - Math.exp(-8 * dt));

    for (const w of this.wheels) {
      const spinDelta = (k.speed / 0.44) * dt;
      w.node.rotation.x += spinDelta;
      if (w.front) w.node.rotation.y = -k.steerVis * 0.45;
      for (const ch of w.node.children) {
        if (ch.userData.caliper) ch.rotation.x = -w.node.rotation.x;
      }
    }

    // Dynamic brake light flare & glowing carbon-ceramic brake rotors when braking at speed
    if (!this.parked) {
      const braking = k.throttleIn < -0.05;
      const mult = braking ? 5.2 : this.night ? 2.1 : 1.1;
      this.brakeMat?.color.setHex(0xff1428).multiplyScalar(mult);
      if (this.rotorMat) {
        const targetHeat = braking && Math.abs(k.speed) > 8 ? Math.min(1, Math.abs(k.speed) / 32) : 0;
        this.brakeHeat += (targetHeat - this.brakeHeat) * (1 - Math.exp(-(targetHeat > this.brakeHeat ? 9 : 3.5) * dt));
        this.rotorMat.emissiveIntensity = this.brakeHeat * 2.4;
      }
    }

    const boosting = k.boostTime > 0;
    const throttle = k.throttleIn;
    if (!boosting && this.lastThrottle > 0.5 && throttle < 0.2 && k.speed > 20 && Math.random() < 0.65) {
      this.backfire = 0.14 + Math.random() * 0.1;
    }
    this.lastThrottle = throttle;
    this.backfire = Math.max(0, this.backfire - dt);
    this.flame.visible = boosting || this.backfire > 0;
    this.flameOuter.color.setHex(boosting && k.boostMul >= 1.1 ? 0x38b6ff : this.flameColor);
    if (this.flame.visible) {
      const len = boosting ? (k.boostMul > 1.2 ? 1.85 : 1.3) : 0.65;
      for (const pipe of this.flame.children) {
        const s = 0.85 + Math.random() * 0.35;
        pipe.scale.set(s, len * (0.82 + Math.random() * 0.38), s);
      }
    }

    const vis = (name: string, on: boolean) => {
      if (this.extras[name]) this.extras[name].visible = on;
    };
    vis('shield', k.has('reflect'));
    vis('zerog', k.has('zerog'));
    vis('wings', k.has('glide'));
    vis('chute', k.has('chute'));
    vis('drones', k.has('drones'));
    vis('aura', k.has('aura'));
    vis('burn', k.has('burn'));
    vis('ram', k.has('ram'));
    vis('tunnel', k.driver.ultimate === 'hyper-draft' && k.ultTime > 0);
    vis('vortex', k.driver.ultimate === 'sandstorm-shield' && k.ultTime > 0);
    if (this.extras.tunnel.visible) {
      this.extras.tunnel.children.forEach((r, i) => {
        r.position.z = 4 + (((i * 3 - this.time * 30) % 18) + 18) % 18;
      });
    }
    if (this.extras.vortex.visible) this.extras.vortex.rotation.y += dt * 9;
    vis('windup', k.ultWindup > 0 || (k.driver.ultimate === 'time-stop' && k.ultTime > 0));
    vis('headlights', k.ultWindup > 0 ? Math.sin(this.time * 40) > 0 : k.driver.ultimate === 'time-stop' && k.ultTime > 0);
    if (this.extras.drones.visible) this.extras.drones.rotation.y += dt * 3;
    if (this.extras.windup.visible) this.extras.windup.scale.setScalar(1 + Math.sin(this.time * 18) * 0.12);
    if (this.extras.blob) {
      this.extras.blob.position.y = groundY - k.pos.y + 0.04;
      this.extras.blob.scale.setScalar(Math.max(0.4, 1 - (k.pos.y - groundY) * 0.12));
    }

    const ghost = k.has('ghost') || k.has('cloak');
    const frozen = k.has('timestop') || k.fxv('grip', 1) < 0.2;
    if (Math.abs(camFade - this.fade) > 0.01 || (camFade === 1 && this.fade !== 1)) {
      this.fade = camFade;
      for (const f of this.fadeMats) f.mat.opacity = f.base * camFade;
    }
    // Right on top of the camera the car is gone altogether (its lamps and glass with it).
    this.body.visible = this.fade > 0.02;
    for (const m of this.bodyMats) {
      const op = ghost ? (k.isPlayer ? 0.5 : 0.25) : 1;
      m.transparent = op < 1;
      m.opacity = op * (m.alphaHash ? this.fade : 1);
      m.depthWrite = op > 0.6;
      if (frozen) {
        m.emissive.setHex(k.has('timestop') ? 0x2a7a8a : 0x5fc8ff);
        m.emissiveIntensity = 0.6;
      } else if (k.ultTime > 0 && k.driver.ultimate !== 'time-stop') {
        m.emissive.setHex(k.driver.colors.glow);
        m.emissiveIntensity = 0.32 + Math.sin(this.time * 10) * 0.14;
      } else if (!m.userData.keepEmissive) {
        m.emissive.setHex(0x000000);
      }
    }
    this.updateTrail();
    if (this.glow) {
      const mat = this.glow.material as THREE.MeshBasicMaterial;
      if (this.glowMode === 'pulse') mat.opacity = 0.5 + Math.sin(this.time * 4) * 0.35;
      if (this.glowMode === 'rgb') mat.color.setHSL((this.time * 0.25) % 1, 1, 0.55);
    }
  }

  private updateTrail(): void {
    const tr = this.trail;
    if (!tr) return;
    const k = this.kart;
    const p = this.body.localToWorld(tr.tail.clone());
    if (k.eliminated || Math.abs(k.speed) < 4) tr.pts.length = Math.max(0, tr.pts.length - 2);
    else {
      tr.pts.unshift(p);
      if (tr.pts.length > TRAIL) tr.pts.length = TRAIL;
    }
    const pos = tr.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const side = new THREE.Vector3();
    for (let i = 0; i < TRAIL; i++) {
      const a = tr.pts[Math.min(i, tr.pts.length - 1)] ?? p;
      const b = tr.pts[Math.min(i + 1, tr.pts.length - 1)] ?? a;
      side.subVectors(a, b).cross(new THREE.Vector3(0, 1, 0));
      if (side.lengthSq() < 1e-6) side.set(Math.cos(k.heading), 0, -Math.sin(k.heading));
      side.normalize().multiplyScalar(0.32 * (1 - i / TRAIL));
      pos.setXYZ(i * 2, a.x + side.x, a.y, a.z + side.z);
      pos.setXYZ(i * 2 + 1, a.x - side.x, a.y, a.z - side.z);
    }
    pos.needsUpdate = true;
  }

  private parked = false;

  park(): void {
    this.parked = true;
    if (this.extras.seated) this.extras.seated.visible = false;
    if (this.brakeMat) this.brakeMat.color.setHex(0xff182c).multiplyScalar(0.85);
    this.body.traverse((o) => {
      if (o.userData.driver) o.visible = false;
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.emissive && m.emissiveIntensity > 1 && !m.userData.keepEmissive) {
        const c = m.clone();
        c.emissiveIntensity *= 0.25;
        (o as THREE.Mesh).material = c;
      }
    });
  }

  dispose(): void {
    if (this.flyer) this.world.remove(this.flyer);
    if (this.trail) this.world.remove(this.trail.mesh);
  }
}
