// Visual for one kart: model, paint, wheels, driver, cosmetics, status effects, bust animation.
import * as THREE from 'three';
import { loadGLB, cloneScene, recolorBody, racerPath, paintRacer } from './assets';
import { cosmeticById } from '../data/economy';
import { outfitColours } from './outfit';
import type { Kart } from '../game/kart';

const shadowTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 10, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.55)');
  gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();

/** Soft toon rim light in the driver's accent colour — makes the gloss paint pop against any sky. */
function addRim(mat: THREE.MeshPhysicalMaterial, color: THREE.Color, strength: number): void {
  const before = mat.onBeforeCompile;
  const key = mat.userData.paintMode ? `paint-${mat.userData.paintMode}|` : '';
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(mat, shader, renderer);
    shader.uniforms.rimColor = { value: color };
    shader.uniforms.rimStrength = { value: strength };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor; uniform float rimStrength;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += rimColor * rimF * rimStrength;`);
  };
  mat.customProgramCacheKey = () => `${key}toon-rim`;
}

/**
 * Imported cars (tools/blender/import_car.py) keep their paint texture and take the driver's colour (mat.color) on
 * top: 'all' tints every texel by its brightness, 'key' only texels close to the paint's own colour, so decals,
 * lights and trim keep theirs. ref is the paint texels' average linear colour.
 */
function tintPaint(mat: THREE.MeshPhysicalMaterial, mode: string, ref: number[]): void {
  mat.userData.paintMode = mode;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.paintRef = { value: new THREE.Vector3().fromArray(ref) };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 paintRef;')
      .replace('#include <map_fragment>', `#ifdef USE_MAP
        vec4 texel = texture2D(map, vMapUv);
        const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
        float lumT = dot(texel.rgb, LUM), lumR = max(dot(paintRef, LUM), 1e-3);
        vec3 tinted = diffuse * min(lumT / lumR, 2.5);
        ${mode === 'key' ? `float w = 1.0 - smoothstep(0.35, 0.8, distance(texel.rgb / max(lumT, 1e-3), paintRef / lumR));
        w *= smoothstep(0.08, 0.35, lumT / lumR);
        diffuseColor.rgb = mix(texel.rgb, tinted, w);` : 'diffuseColor.rgb = tinted;'}
        diffuseColor.a *= texel.a;
      #endif`);
  };
}

/** A clear-coated copy of an imported car's paint material that keeps all its texture maps. */
function kitPaint(src: THREE.MeshStandardMaterial, color: number): THREE.MeshPhysicalMaterial {
  const mat = new THREE.MeshPhysicalMaterial({
    color, map: src.map, normalMap: src.normalMap, normalScale: src.normalScale, roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap, aoMap: src.aoMap, aoMapIntensity: src.aoMapIntensity, emissiveMap: src.emissiveMap,
    emissive: src.emissive, emissiveIntensity: src.emissiveIntensity, roughness: Math.min(src.roughness, 0.35),
    metalness: Math.max(src.metalness, 0.45), side: src.side, vertexColors: src.vertexColors, clearcoat: 1, clearcoatRoughness: 0.06,
    envMapIntensity: 1.0,
  });
  mat.name = src.name;
  if (src.map) tintPaint(mat, String(src.userData.wbr_paint), src.userData.wbr_ref as number[]);
  return mat;
}

const TRAIL = 22;

export class KartView {
  readonly kart: Kart;
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group();
  private readonly body = new THREE.Group();
  private wheels: { node: THREE.Object3D; front: boolean }[] = [];
  private driverSeat: THREE.Object3D | null = null;
  private flyer: THREE.Object3D | null = null;
  private mixers: THREE.AnimationMixer[] = [];
  private flyerActions: { drive?: THREE.AnimationAction; fall?: THREE.AnimationAction } = {};
  private bodyMats: THREE.MeshPhysicalMaterial[] = [];
  private trail: { mesh: THREE.Mesh; pts: THREE.Vector3[]; tail: THREE.Vector3 } | null = null;
  private readonly extras: Record<string, THREE.Object3D> = {};
  private flame!: THREE.Group;
  private flameOuter!: THREE.MeshBasicMaterial;
  private flameColor = 0xffa630;
  /** Lift-off backfire: a short pop of flame when the throttle is released at speed. */
  private backfire = 0;
  private lastThrottle = 0;
  private glow: THREE.Mesh | null = null;
  private glowMode = 'none';
  private glowColor = new THREE.Color();
  private loaded = false;
  private time = 0;

  constructor(kart: Kart, private readonly world: THREE.Group, private readonly night = false) {
    this.kart = kart;
    this.root.add(this.tilt);
    this.tilt.add(this.body);
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 5.2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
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
    const paint = finish?.look.paint !== undefined ? Number(finish.look.paint) : car.paint ?? driver.colors.paint;
    // Blender-built buggies carry named materials (paint, accent, helmet, suit) for the driver's colours.
    let named = false;
    model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.material as THREE.Material).name === 'paint') named = true; });
    if (!named) recolorBody(model, paint, car.body);
    // Scale: karts ~3.3 m long, cars ~4.2 m.
    const box = new THREE.Box3().setFromObject(model);
    const len = box.max.z - box.min.z;
    const isKart = car.body.startsWith('kart');
    const scale = (isKart ? 3.3 : 4.2) / len;
    model.scale.setScalar(scale);
    model.position.y = -box.min.y * scale;
    this.body.add(model);
    const kitMats = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
    model.traverse((o) => {
      if (/^wheel/.test(o.name)) { o.rotation.order = 'YXZ'; this.wheels.push({ node: o, front: /front/.test(o.name) }); }
      if (o.name === 'character') { this.driverSeat = o; o.visible = false; }
      const m = o as THREE.Mesh;
      if (named && m.isMesh) {
        const src = m.material as THREE.MeshStandardMaterial;
        // The buggy's own seated driver (suit, gloves, helmet, visor, skin) — hidden when the car is parked.
        if (['suit', 'helmet', 'visor', 'skin', 'glove'].includes(src.name)) m.userData.driver = true;
        const tone: Record<string, number> = { paint, accent: driver.colors.accent, helmet: driver.colors.accent };
        if (src.userData.wbr_paint) {
          // Imported car body: its own texture, re-tinted (one material per source, shared by its meshes).
          let mat = kitMats.get(src);
          if (!mat) {
            // Real cars leave the factory in their own colour (the player's) or in the rival's colours (so a grid of the
            // same model tells apart); a paint finish or the car's own livery (Samy's satin black) overrides both.
            const factory = src.userData.wbr_factory as number | undefined;
            const tone = finish?.look.paint !== undefined || car.paint !== undefined || factory === undefined || !k.setup.isPlayer ? paint : factory;
            mat = kitPaint(src, tone);
            if (car.finish && (!finish || finish.id === 'finish-gloss')) {
              mat.roughness = car.finish.roughness;
              mat.metalness = car.finish.metalness;
              mat.clearcoat = car.finish.clearcoat;
              mat.clearcoatRoughness = 0.45;
            } else if (finish) {
              mat.roughness = Number(finish.look.roughness ?? mat.roughness);
              mat.metalness = Number(finish.look.metalness ?? mat.metalness);
              if (mat.roughness > 0.6) { mat.clearcoat = 0.15; mat.clearcoatRoughness = 0.5; }
              if (finish.look.emissive) { mat.emissive = new THREE.Color(driver.colors.glow); mat.emissiveIntensity = Number(finish.look.emissive) * 0.5; mat.userData.keepEmissive = true; }
            }
            // Real paint: only a faint edge sheen (a strong rim makes a body look like plastic).
            addRim(mat, new THREE.Color(0xffffff), 0.05);
            kitMats.set(src, mat);
            this.bodyMats.push(mat);
          }
          m.material = mat;
        } else if (src.name in tone) {
          // Candy paint under a mirror clear-coat.
          const mat = new THREE.MeshPhysicalMaterial({ color: tone[src.name], roughness: 0.28, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.35, vertexColors: src.vertexColors });
          if (finish && src.name === 'paint') {
            mat.roughness = Number(finish.look.roughness ?? mat.roughness);
            mat.metalness = Number(finish.look.metalness ?? mat.metalness);
            if (mat.roughness > 0.6) { mat.clearcoat = 0.15; mat.clearcoatRoughness = 0.5; }
            if (finish.look.emissive) { mat.emissive = new THREE.Color(driver.colors.glow); mat.emissiveIntensity = Number(finish.look.emissive) * 0.5; mat.userData.keepEmissive = true; }
          }
          addRim(mat, new THREE.Color(driver.colors.accent).lerp(new THREE.Color(0xffffff), 0.5), 0.3);
          m.material = mat;
          this.bodyMats.push(mat);
        } else if (src.name === 'suit') {
          m.material = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.7, vertexColors: src.vertexColors });
        } else {
          src.envMapIntensity = 1.2;
        }
        return;
      }
      if (m.isMesh && !/wheel/.test(m.name + m.parent?.name)) {
        const src = m.material as THREE.MeshStandardMaterial;
        // High-gloss premium paint: candy base under a mirror clear-coat that catches sky and neon.
        const mat = new THREE.MeshPhysicalMaterial({
          map: src.map, color: src.color.clone(), vertexColors: src.vertexColors, normalMap: src.normalMap,
          roughness: 0.3, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.35,
        });
        if (finish) {
          mat.roughness = Number(finish.look.roughness ?? mat.roughness);
          mat.metalness = Number(finish.look.metalness ?? mat.metalness);
          if (mat.roughness > 0.6) { mat.clearcoat = 0.15; mat.clearcoatRoughness = 0.5; } // matte finishes stay matte
          if (finish.look.emissive) { mat.emissive = new THREE.Color(driver.colors.glow); mat.emissiveIntensity = Number(finish.look.emissive) * 0.5; mat.userData.keepEmissive = true; }
        }
        addRim(mat, new THREE.Color(driver.colors.accent).lerp(new THREE.Color(0xffffff), 0.5), 0.35);
        m.material = mat;
        this.bodyMats.push(mat);
      }
    });

    // Driver: seated in open karts; also used as the ejected "flyer" when busted.
    const charG = await loadGLB(racerPath(driver.model, true));
    const seated = cloneScene(charG);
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
    // Blender buggies eject a helmeted Blender racer in the driver's colours.
    const flyer = named ? cloneScene(await loadGLB(racerPath(driver.model, true))) : cloneScene(charG);
    // The racer wears the driver's outfit (garage skin) — not the car's paint.
    const outfit = outfitColours(k.setup.skin ?? 0, driver.colors.paint);
    if (named) paintRacer(flyer, outfit ? outfit[0] : driver.colors.paint, driver.colors.accent);
    flyer.scale.setScalar(named ? 1.1 : 2.4);
    flyer.visible = false;
    this.world.add(flyer);
    this.flyer = flyer;
    const fm = new THREE.AnimationMixer(flyer);
    const fall = charG.animations.find((a) => a.name === 'fall');
    if (fall) this.flyerActions.fall = fm.clipAction(fall);
    this.mixers.push(fm);

    this.buildCosmetics(scale, isKart);
    this.buildStatusVisuals();
    if (this.night) this.buildNightLights();
    this.loaded = true;
  }

  private buildCosmetics(scale: number, isKart: boolean): void {
    const { cosmetics, driver } = this.kart.setup;
    const accent = driver.colors.accent;
    const livery = cosmetics.livery ? cosmeticById(cosmetics.livery) : null;
    const length = isKart ? 3.3 : 4.2;
    const topY = new THREE.Box3().setFromObject(this.body).max.y;
    if (livery && livery.look.pattern !== 'none') {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 256;
      const g = c.getContext('2d')!;
      const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
      if (livery.look.pattern === 'stripes') { g.fillStyle = hex(accent); g.fillRect(34, 0, 22, 256); g.fillRect(72, 0, 22, 256); }
      if (livery.look.pattern === 'cyber') { g.strokeStyle = hex(driver.colors.glow); g.lineWidth = 6; for (let y = 0; y < 256; y += 40) { g.beginPath(); g.moveTo(10, y); g.lineTo(64, y + 20); g.lineTo(118, y); g.stroke(); } }
      if (livery.look.pattern === 'tribal') { g.fillStyle = hex(accent); for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(64, 30 + i * 40, 50 - i * 6, 10, 0, 0, Math.PI * 2); g.fill(); } }
      if (livery.look.pattern === 'checker') { g.fillStyle = hex(accent); for (let y = 0; y < 256; y += 16) for (let x = (y / 16) % 2 * 16; x < 128; x += 32) g.fillRect(x, y, 16, 16); }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.3, length * 0.7), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }));
      decal.rotation.x = -Math.PI / 2;
      decal.position.set(0, topY + 0.02, 0);
      this.body.add(decal);
    }
    // Rims: hub caps on the wheel outer faces.
    const rims = cosmetics.rims ? cosmeticById(cosmetics.rims) : null;
    const rimColor = Number(rims?.look.color ?? 0);
    if (rims && rims.look.style !== 'stock') {
      for (const w of this.wheels) {
        const r = 0.55 / scale * (isKart ? 0.8 : 1);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.06 / scale, 18),
          new THREE.MeshStandardMaterial({ color: rimColor || 0xd0d6e0, metalness: 0.9, roughness: 0.2, emissive: rims?.look.style === 'neon' ? rimColor : 0, emissiveIntensity: 1.5 }));
        cap.rotation.z = Math.PI / 2;
        cap.position.x = Math.sign(w.node.position.x) * 0.12 / scale;
        w.node.add(cap);
        if (rims?.look.style === 'spikes') for (let a = 0; a < 6; a++) {
          const sp = new THREE.Mesh(new THREE.ConeGeometry(0.06 / scale, 0.3 / scale, 6), cap.material);
          sp.position.set(Math.sign(w.node.position.x) * 0.15 / scale, Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
          sp.rotation.z = -Math.sign(w.node.position.x) * Math.PI / 2;
          w.node.add(sp);
        }
      }
    }
    // Underglow.
    const glowC = cosmetics.underglow ? cosmeticById(cosmetics.underglow) : null;
    if (glowC && glowC.look.mode !== 'none') {
      this.glowMode = String(glowC.look.mode);
      this.glowColor.setHex(Number(glowC.look.color ?? driver.colors.glow));
      this.glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, length * 0.95), new THREE.MeshBasicMaterial({ color: this.glowColor, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.glow.rotation.x = -Math.PI / 2;
      this.glow.position.y = 0.08;
      this.root.add(this.glow);
    }
    // Exhaust / boost flame.
    const ex = cosmetics.exhaust ? cosmeticById(cosmetics.exhaust) : null;
    const flameColor = Number(ex?.look.color ?? 0xffa630);
    this.flameColor = flameColor;
    // Twin tailpipe flames under the rear bumper: a hot white-blue core inside the coloured outer flame.
    const bb = new THREE.Box3().setFromObject(this.body);
    const pipeY = bb.min.y + (bb.max.y - bb.min.y) * 0.22, pipeZ = bb.min.z - 0.05, pipeX = (bb.max.x - bb.min.x) * 0.24;
    this.flame = new THREE.Group();
    this.flameOuter = new THREE.MeshBasicMaterial({ color: flameColor, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const core = new THREE.MeshBasicMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    const outerG = new THREE.ConeGeometry(0.16, 1.1, 10).translate(0, -0.55, 0);
    const coreG = new THREE.ConeGeometry(0.07, 0.55, 8).translate(0, -0.275, 0);
    for (const sx of [-1, 1]) {
      const pipe = new THREE.Group();
      pipe.position.set(sx * pipeX, pipeY, pipeZ);
      pipe.rotation.x = Math.PI / 2;
      pipe.add(new THREE.Mesh(outerG, this.flameOuter), new THREE.Mesh(coreG, core));
      this.flame.add(pipe);
    }
    this.flame.visible = false;
    this.tilt.add(this.flame);
    this.extras.pipes = this.flame;
  }

  private buildStatusVisuals(): void {
    const add = (name: string, o: THREE.Object3D, parent: THREE.Object3D = this.root) => { o.visible = false; parent.add(o); this.extras[name] = o; };
    // Reflect Aegis: translucent gold geodesic dome with glowing struts.
    const dome = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(2.6, 1);
    dome.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffd36a, transparent: true, opacity: 0.18, emissive: 0xffb020, emissiveIntensity: 0.35, roughness: 0.15, metalness: 0.6, depthWrite: false, flatShading: true })));
    dome.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: new THREE.Color(0xffe08a).multiplyScalar(1.4), transparent: true, opacity: 0.8, toneMapped: false })));
    add('shield', dome);
    this.extras.shield.position.y = 1.1;
    add('zerog', new THREE.Mesh(new THREE.SphereGeometry(2.8, 24, 16), new THREE.MeshStandardMaterial({ color: 0xc8b4ff, transparent: true, opacity: 0.18, emissive: 0x9b5cff, emissiveIntensity: 0.8, depthWrite: false })));
    this.extras.zerog.position.y = 1.1;
    const wings = new THREE.Group();
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 1.4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.4 }));
      w.position.set(s * 2.4, 1.3, -0.2);
      w.rotation.z = s * 0.12;
      wings.add(w);
    }
    add('wings', wings, this.tilt);
    const chute = new THREE.Group();
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(2.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff5a1f, side: THREE.DoubleSide, roughness: 0.8 }));
    canopy.rotation.x = -Math.PI / 2;
    canopy.position.set(0, 2.2, -5.5);
    chute.add(canopy);
    add('chute', chute, this.tilt);
    const drones = new THREE.Group();
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.45), new THREE.MeshStandardMaterial({ color: 0xd0d6e0, emissive: 0x7fb4ff, emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.2 }));
      d.position.set(i ? 2 : -2, 2.6, 0);
      drones.add(d);
    }
    add('drones', drones);
    add('windup', new THREE.Mesh(new THREE.SphereGeometry(3, 24, 16), new THREE.MeshBasicMaterial({ color: 0x9b5cff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.extras.windup.position.y = 1.1;
    const lights = new THREE.Group();
    for (const s of [-0.6, 0.6]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshBasicMaterial({ color: 0x3ff2ff }));
      l.position.set(s, 0.8, 2.1);
      lights.add(l);
    }
    add('headlights', lights, this.tilt);
    // Vali — Hyper-Draft Tunnel: blue warp rings rushing past ahead of the car.
    const tunnel = new THREE.Group();
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.08, 6, 36), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4f8bff).multiplyScalar(1.6), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      r.position.set(0, 1.2, 4 + i * 3);
      tunnel.add(r);
    }
    add('tunnel', tunnel, this.tilt);
    // Amine — Sandstorm Shield: a swirling golden dust vortex.
    const vortex = new THREE.Mesh(new THREE.CylinderGeometry(2.9, 2.2, 3.2, 24, 4, true), new THREE.MeshBasicMaterial({ color: 0xe8c070, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, wireframe: true }));
    vortex.position.y = 1.4;
    add('vortex', vortex);
    add('aura', new THREE.Mesh(new THREE.RingGeometry(3, 25, 48), new THREE.MeshBasicMaterial({ color: 0x8a1f1f, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false })));
    this.extras.aura.rotation.x = -Math.PI / 2;
    this.extras.aura.position.y = 0.2;
    add('burn', new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.4, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
    this.extras.burn.position.y = 1.4;
    add('ram', new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 12), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })));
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
    // Drift swing, slope pitch, lean, landing squash.
    const targetYaw = k.drifting ? -k.driftDir * 0.4 : 0;
    const roll = k.drifting ? k.driftDir * 0.08 : k.steerVis * 0.05 * Math.min(Math.abs(k.speed) / 20, 1);
    const f = 1 - Math.exp(-10 * dt);
    this.tilt.rotation.y += (targetYaw - this.tilt.rotation.y) * f;
    this.tilt.rotation.z += (roll - this.tilt.rotation.z) * f;
    this.tilt.rotation.x = k.pitch + (k.boostTime > 0 ? -0.05 : 0) + (k.airborne ? Math.min(k.airTime * 0.3, 0.25) : 0);
    const squash = 1 - k.landImpact * 0.15;
    this.body.scale.set(1, squash, 1);
    // Bust: car spins out while the driver is thrown and tumbles.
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
      if (this.extras.seated) this.extras.seated.visible = !this.parked;
    }
    const shrink = k.has('shrink') ? 0.5 : 1;
    this.tilt.scale.lerp(new THREE.Vector3(shrink, shrink, shrink), 1 - Math.exp(-8 * dt));

    for (const w of this.wheels) {
      w.node.rotation.x += (k.speed / 0.45) * dt;
      if (w.front) w.node.rotation.y = -k.steerVis * 0.45;
    }

    const boosting = k.boostTime > 0;
    const throttle = k.throttleIn;
    if (!boosting && this.lastThrottle > 0.5 && throttle < 0.2 && k.speed > 22 && Math.random() < 0.6) this.backfire = 0.12 + Math.random() * 0.1;
    this.lastThrottle = throttle;
    this.backfire = Math.max(0, this.backfire - dt);
    this.flame.visible = boosting || this.backfire > 0;
    this.flameOuter.color.setHex(boosting && k.boostMul >= 1.1 ? 0x3fb6ff : this.flameColor);
    if (this.flame.visible) {
      const len = boosting ? (k.boostMul > 1.2 ? 1.7 : 1.2) : 0.6;
      for (const pipe of this.flame.children) { const s = 0.85 + Math.random() * 0.35; pipe.scale.set(s, len * (0.8 + Math.random() * 0.4), s); }
    }

    // Status visuals.
    const vis = (name: string, on: boolean) => { if (this.extras[name]) this.extras[name].visible = on; };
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
    if (this.extras.tunnel.visible) this.extras.tunnel.children.forEach((r, i) => { r.position.z = 4 + ((i * 3 - this.time * 30) % 18 + 18) % 18; });
    if (this.extras.vortex.visible) this.extras.vortex.rotation.y += dt * 9;
    vis('windup', k.ultWindup > 0 || (k.driver.ultimate === 'time-stop' && k.ultTime > 0));
    vis('headlights', k.ultWindup > 0 ? Math.sin(this.time * 40) > 0 : k.driver.ultimate === 'time-stop' && k.ultTime > 0);
    if (this.extras.drones.visible) this.extras.drones.rotation.y += dt * 3;
    if (this.extras.windup.visible) this.extras.windup.scale.setScalar(1 + Math.sin(this.time * 18) * 0.12);
    if (this.extras.halo) { this.extras.halo.rotation.z += dt; (this.extras.halo as THREE.Mesh).position.y = 0.3 + Math.sin(this.time * 3) * 0.1; }
    if (this.extras.blob) { this.extras.blob.position.y = groundY - k.pos.y + 0.05; this.extras.blob.scale.setScalar(Math.max(0.4, 1 - (k.pos.y - groundY) * 0.12)); }

    const ghost = k.has('ghost') || k.has('cloak');
    const frozen = k.has('timestop') || k.fxv('grip', 1) < 0.2;
    for (const m of this.bodyMats) {
      const op = Math.min(ghost ? (k.isPlayer ? 0.5 : 0.25) : 1, camFade);
      m.transparent = op < 1;
      m.opacity = op;
      m.depthWrite = op > 0.6;
      if (frozen) { m.emissive.setHex(k.has('timestop') ? 0x2a7a8a : 0x5fc8ff); m.emissiveIntensity = 0.6; }
      else if (k.ultTime > 0 && k.driver.ultimate !== 'time-stop') { m.emissive.setHex(k.driver.colors.glow); m.emissiveIntensity = 0.35 + Math.sin(this.time * 10) * 0.15; }
      else if (!m.userData.keepEmissive) { m.emissive.setHex(0x000000); }
    }
    this.updateTrail();
    if (this.glow) {
      const mat = this.glow.material as THREE.MeshBasicMaterial;
      if (this.glowMode === 'pulse') mat.opacity = 0.5 + Math.sin(this.time * 4) * 0.35;
      if (this.glowMode === 'rgb') mat.color.setHSL((this.time * 0.25) % 1, 1, 0.55);
    }
  }

  /** Night races: glowing head/tail lights, a headlight beam and red tail-light streaks. */
  private buildNightLights(): void {
    const box = new THREE.Box3().setFromObject(this.body);
    const front = box.max.z - 0.05, rear = box.min.z + 0.05, y = box.min.y + (box.max.y - box.min.y) * 0.38;
    const halfW = (box.max.x - box.min.x) * 0.32;
    // Flat lenses facing out of the car, so a pack seen from behind shows tail lights, not headlights.
    // Samy's stage 3 runs on one headlight: the left lens is dark.
    const oneEyed = !!this.kart.setup.car.boss;
    const lamp = (color: number, z: number, scale: number, facing: number, sides = [-halfW, halfW]) => {
      for (const x of sides) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(0.17 * scale, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), toneMapped: false }));
        m.position.set(x, y, z);
        m.rotation.y = facing;
        this.body.add(m);
      }
    };
    lamp(0xfff4dc, front + 0.02, 1.2, 0, oneEyed ? [halfW] : undefined);
    lamp(0xff2030, rear - 0.02, 1, Math.PI);
    // The player's headlights light the road ahead.
    if (this.kart.isPlayer) {
      const spot = new THREE.SpotLight(0xfff0d8, oneEyed ? 22 : 30, 45, 0.5, 0.7, 2);
      const sx = oneEyed ? halfW : 0;
      spot.position.set(sx, y + 0.4, front);
      spot.target.position.set(sx * 0.5, -2, front + 25);
      this.body.add(spot, spot.target);
    }
    // Tail-light streak ribbon (world space).
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3));
    const col = new Float32Array(TRAIL * 2 * 3);
    for (let i = 0; i < TRAIL; i++) { const f = Math.pow(1 - i / TRAIL, 1.5) * 0.55; col.set([f, f * 0.08, f * 0.12, f, f * 0.08, f * 0.12], i * 6); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const idx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    mesh.frustumCulled = false;
    this.world.add(mesh);
    this.trail = { mesh, pts: [], tail: new THREE.Vector3(0, y, rear) };
  }

  private updateTrail(): void {
    const tr = this.trail;
    if (!tr) return;
    const k = this.kart;
    const p = this.body.localToWorld(tr.tail.clone());
    if (k.eliminated || Math.abs(k.speed) < 4) tr.pts.length = Math.max(0, tr.pts.length - 2);
    else { tr.pts.unshift(p); if (tr.pts.length > TRAIL) tr.pts.length = TRAIL; }
    const pos = tr.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    const side = new THREE.Vector3();
    for (let i = 0; i < TRAIL; i++) {
      const a = tr.pts[Math.min(i, tr.pts.length - 1)] ?? p;
      const b = tr.pts[Math.min(i + 1, tr.pts.length - 1)] ?? a;
      side.subVectors(a, b).cross(new THREE.Vector3(0, 1, 0));
      if (side.lengthSq() < 1e-6) side.set(Math.cos(k.heading), 0, -Math.sin(k.heading));
      side.normalize().multiplyScalar(0.3 * (1 - i / TRAIL));
      pos.setXYZ(i * 2, a.x + side.x, a.y, a.z + side.z);
      pos.setXYZ(i * 2 + 1, a.x - side.x, a.y, a.z - side.z);
    }
    pos.needsUpdate = true;
  }

  /** Parked in the paddock: nobody in the seat. */
  private parked = false;

  park(): void {
    this.parked = true;
    if (this.extras.seated) this.extras.seated.visible = false;
    this.body.traverse((o) => {
      if (o.userData.driver) o.visible = false;
      // Engine off: lamps idle at a soft glow instead of full beam.
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m?.emissive && m.emissiveIntensity > 1 && !m.userData.keepEmissive) { const c = m.clone(); c.emissiveIntensity *= 0.15; (o as THREE.Mesh).material = c; }
    });
    if (this.extras.halo) this.extras.halo.visible = false;
  }

  dispose(): void {
    if (this.flyer) this.world.remove(this.flyer);
    if (this.trail) this.world.remove(this.trail.mesh);
  }
}
