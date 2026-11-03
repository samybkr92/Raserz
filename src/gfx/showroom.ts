// 3D menu backdrops: Luxury Marina Paddock Club, Architectural LED Studio Garage, Trophy Hall, and Track Flyover.
import * as THREE from 'three';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { Kart } from '../game/kart';
import type { KartSetup } from '../game/kart';
import { KartView } from './kartView';
import { loadGLB, cloneScene, instanceProp } from './assets';
import type { Profile } from '../core/profile';
import type { Palette } from '../data/tracks';
import { Track } from '../game/track';
import { trackById } from '../data/tracks';
import { buildTrackView } from './trackView';
import { CHAPTERS } from '../data/campaign';
import { dressOutfit } from './outfit';
import { DRIVERS } from '../data/roster';

RectAreaLightUniformsLib.init();

export const STUDIO: Palette = {
  skyTop: 0x020305,
  skyHorizon: 0x05070b,
  fog: 0x030407,
  sun: 0xffffff,
  sunIntensity: 0.35,
  ground: 0x040508,
  ground2: 0x020305,
  shoulder: 0x040508,
  road: 0x030407,
  line: 0xffffff,
  curbA: 0xff2b3d,
  curbB: 0xffffff,
  wall: 0xffffff,
  water: 0x0d2847,
  ambient: 0x8ea4c8,
  hemi: 0.26,
  exposure: 0.86,
};

const ROOM = { x0: -9, x1: 9, z0: -8, z1: 8.5, h: 6.2, door0: -6.6, door1: -2.2, doorH: 4.0 };
const PX = 64;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Architectural pure-black obsidian epoxy studio floor with precision telemetry bay markings. */
function studioFloorTex(): THREE.CanvasTexture {
  const W = (ROOM.x1 - ROOM.x0) * PX, H = (ROOM.z1 - ROOM.z0) * PX;
  const X = (x: number) => (x - ROOM.x0) * PX, Z = (z: number) => (z - ROOM.z0) * PX;
  return canvasTex(W, H, (g) => {
    const r = rng(19);
    g.fillStyle = '#050609';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 200; i++) {
      const x = r() * W, y = r() * H, rad = 40 + r() * 180, l = 10 + r() * 12;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${l},${l + 2},${l + 6},0.28)`);
      gr.addColorStop(1, 'rgba(4,5,8,0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    // Expansion joints
    g.strokeStyle = 'rgba(0,0,0,0.95)';
    g.lineWidth = 2;
    for (let x = -8; x <= 8; x += 4) {
      g.beginPath();
      g.moveTo(X(x), 0);
      g.lineTo(X(x), H);
      g.stroke();
    }
    for (let z = -8; z <= 8; z += 4) {
      g.beginPath();
      g.moveTo(0, Z(z));
      g.lineTo(W, Z(z));
      g.stroke();
    }
    // Dual circular turntable telemetry rings
    g.strokeStyle = 'rgba(0,229,255,0.65)';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(X(0), Z(0), 3.38 * PX, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,30,56,0.55)';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(X(0), Z(0), 3.68 * PX, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    g.lineWidth = 2;
    g.strokeRect(X(-2.8), Z(-3.8), 5.6 * PX, 7.6 * PX);

    g.fillStyle = 'rgba(255,255,255,0.55)';
    g.font = `700 ${0.32 * PX}px "Barlow Semi Condensed", sans-serif`;
    g.textAlign = 'center';
    g.fillText('FORZA WORKS LAB  ·  TELEMETRY BAY 01', X(0), Z(4.25));
  });
}

/** Pure-black carbon acoustic slat & obsidian architectural wall panels. */
function studioWallTex(): THREE.CanvasTexture {
  const W = 512, H = 512;
  return canvasTex(W, H, (g) => {
    g.fillStyle = '#040508';
    g.fillRect(0, 0, W, H);
    // Lower jet-black carbon wainscot
    g.fillStyle = '#020204';
    g.fillRect(0, H * 0.72, W, H * 0.28);
    // Vertical matte obsidian slats in upper section
    for (let x = 0; x < W; x += 16) {
      g.fillStyle = x % 32 === 0 ? '#0a0d13' : '#06080c';
      g.fillRect(x + 2, 24, 10, H * 0.68);
    }
    // A thin white light strip at the horizon line
    g.fillStyle = '#f4f5f7';
    g.fillRect(0, H * 0.72 - 2, W, 2);
  }, true);
}

/** Paddock apron texture: smooth dark motorsport tarmac + crisp white/cyan pit-box bay markings. */
function paddockBayTex(): THREE.CanvasTexture {
  return canvasTex(1024, 1024, (g) => {
    const r = rng(42);
    g.fillStyle = '#232730';
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 9000; i++) {
      const v = 30 + r() * 28;
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},0.22)`;
      g.fillRect(r() * 1024, r() * 1024, 2, 2);
    }
    // Pit lane concrete slab joints
    g.strokeStyle = 'rgba(12,14,18,0.65)';
    g.lineWidth = 3;
    g.strokeRect(4, 4, 1016, 1016);
    g.beginPath();
    g.moveTo(512, 0);
    g.lineTo(512, 1024);
    g.moveTo(0, 512);
    g.lineTo(1024, 512);
    g.stroke();
    // Angled pit-box parking brackets on right half (where car sits)
    g.strokeStyle = 'rgba(248,250,252,0.55)';
    g.lineWidth = 8;
    g.strokeRect(560, 290, 360, 460);
    g.strokeStyle = 'rgba(6,182,212,0.75)';
    g.lineWidth = 4;
    g.strokeRect(574, 304, 332, 432);
  }, true);
}

/** Travertine limestone promenade tiles for the waterfront Marina walkway. */
function promenadeTex(): THREE.CanvasTexture {
  return canvasTex(512, 512, (g) => {
    const r = rng(91);
    g.fillStyle = '#cfc9be';
    g.fillRect(0, 0, 512, 512);
    const cols = 4, rows = 8;
    const cw = 512 / cols, ch = 512 / rows;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const off = (y % 2) * (cw * 0.5);
        const shade = 196 + Math.round(r() * 24);
        g.fillStyle = `rgb(${shade},${shade - 5},${shade - 13})`;
        g.fillRect(((x * cw + off) % 512) + 2, y * ch + 2, cw - 4, ch - 4);
      }
    }
  }, true);
}

function bannerTex(): THREE.CanvasTexture {
  return canvasTex(1024, 220, (g) => {
    g.fillStyle = '#020204';
    g.fillRect(0, 0, 1024, 220);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 1024, 4);
    g.fillStyle = '#ff1e38';
    g.fillRect(0, 214, 1024, 6);
    g.font = 'italic 800 104px "Barlow Semi Condensed", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText('RASERZ', 512, 92);
    g.font = '600 24px "Plus Jakarta Sans", sans-serif';
    g.fillStyle = '#a2a7af';
    g.fillText('S T R E E T   S E R I E S', 512, 170);
  });
}

const PLOT_W = 18;
interface Plot {
  id: string;
  group: THREE.Group;
  state: 'empty' | 'loading' | 'ready';
  mixer: THREE.AnimationMixer | null;
  car: KartView | null;
  carKey: string;
  skin: number;
}

/** Golden-hour Marina Paddock Club lighting. */
export const PADDOCK: Palette = {
  skyTop: 0x1e2658,
  skyHorizon: 0xff9d52,
  fog: 0xd89a8a,
  sun: 0xffe4c4,
  sunIntensity: 2.5,
  ground: 0x2c303a,
  ground2: 0x22262e,
  shoulder: 0x2c303a,
  road: 0x22262e,
  line: 0xffffff,
  curbA: 0xffffff,
  curbB: 0xf4f5f7,
  wall: 0xffffff,
  water: 0x165e8a,
  ambient: 0xe2e8f4,
  hemi: 1.05,
  exposure: 1.02,
};

/**
 * Load the high-fidelity rigged driver character model from public/models/paddock/<id>.glb,
 * stripping background set geometry, centering the character at origin with feet at y = 0,
 * and orienting their gaze forward (+Z).
 */
export async function loadDriverCharacter(
  driverId: string,
  skinIndex = 0,
  paintColor = 0xffffff,
  accentColor = 0xff2b3d,
): Promise<{ group: THREE.Group; mixer: THREE.AnimationMixer | null } | null> {
  void accentColor;
  const gltf = await loadGLB(`paddock/${driverId}.glb`)
    .catch(() => loadGLB('paddock/leo.glb'))
    .catch(() => null);
  if (!gltf) return null;

  const charScene = cloneScene(gltf);

  // Strip paddock set geometry (workbenches, crates, backdrops)
  const toRemove: THREE.Object3D[] = [];
  charScene.traverse((o) => {
    if (o.name.startsWith('set_') || /set_/i.test(o.name)) {
      toRemove.push(o);
    }
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
  toRemove.forEach((o) => o.parent?.remove(o));

  // Compute character bounding box
  charScene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(charScene);
  const center = new THREE.Vector3();
  box.getCenter(center);

  const wrapper = new THREE.Group();
  wrapper.name = `driver_${driverId}`;

  // Center character horizontally around (0,0) and place soles of shoes directly on y = 0
  const minY = isFinite(box.min.y) ? box.min.y : 0;
  const cx = isFinite(center.x) ? center.x : 0;
  const cz = isFinite(center.z) ? center.z : 0;
  charScene.position.set(-cx, -minY, -cz);
  wrapper.add(charScene);

  // Align character so their face points along +Z in wrapper space
  let eyeObj: THREE.Object3D | null = null;
  charScene.traverse((o) => {
    if (!eyeObj && /eyes|eyebrows|head/i.test(o.name)) {
      eyeObj = o;
    }
  });
  if (eyeObj) {
    const eyeBox = new THREE.Box3().setFromObject(eyeObj);
    const eyeCenter = new THREE.Vector3();
    eyeBox.getCenter(eyeCenter);
    const dx = eyeCenter.x - center.x;
    const dz = eyeCenter.z - center.z;
    if (Math.hypot(dx, dz) > 0.02) {
      const faceAngle = Math.atan2(dx, dz);
      charScene.rotation.y = -faceAngle;
    }
  }

  // Dress with selected outfit
  if (skinIndex > 0) {
    dressOutfit(charScene, skinIndex, paintColor);
  }

  let mixer: THREE.AnimationMixer | null = null;
  if (gltf.animations.length > 0) {
    mixer = new THREE.AnimationMixer(charScene);
    const clip =
      gltf.animations.find((a) => a.name.includes('rig')) ??
      gltf.animations.find((a) => /idle|stand|walk/i.test(a.name)) ??
      gltf.animations[0];
    if (clip) {
      mixer.clipAction(clip).play();
    }
  }

  return { group: wrapper, mixer };
}

export class Showroom {
  readonly group = new THREE.Group();
  mode: 'paddock' | 'studio' | 'archive' | 'track' | 'none' = 'none';
  focus = new THREE.Vector3(0, 0.8, 0);
  private car: KartView | null = null;
  private studioDriver: THREE.Object3D | null = null;
  private mixers: THREE.AnimationMixer[] = [];
  private time = 0;
  private trackCache = new Map<string, THREE.Group>();
  private token = 0;
  trackId: string | null = null;
  palette: Palette = STUDIO;
  private lastHq = true;

  private clear(): void {
    void this.studioDriver;
    this.car?.dispose();
    this.car = null;
    this.studioDriver = null;
    this.mixers = [];
    this.group.traverse((o) => {
      if (o instanceof Reflector) o.dispose();
    });
    this.group.clear();
  }

  /** Architectural Dark LED Motorsport Studio: RectAreaLight softboxes, Reflector floor, illuminated turntable & props. */
  private async workshop(hq: boolean, turntable = false, accentHex = 0xff2b3d): Promise<void> {
    const { x0, x1, z0, z1, h, door0, door1, doorH } = ROOM;
    if (hq) {
      const mirror = new Reflector(new THREE.PlaneGeometry(x1 - x0, z1 - z0), {
        textureWidth: 1024,
        textureHeight: 1024,
        color: 0x151922,
      });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.set((x0 + x1) / 2, -0.006, (z0 + z1) / 2);
      this.group.add(mirror);
    }

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0, z1 - z0),
      new THREE.MeshPhysicalMaterial({
        map: studioFloorTex(),
        roughness: 0.18,
        metalness: 0.24,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        transparent: hq,
        opacity: hq ? 0.9 : 1,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    floor.receiveShadow = true;
    this.group.add(floor);

    if (turntable) {
      // Sleek raised carbon-and-alloy display plinth with dual glowing LED perimeter rings
      const plinth = new THREE.Mesh(
        new THREE.CylinderGeometry(3.25, 3.42, 0.08, 64),
        new THREE.MeshPhysicalMaterial({ color: 0x07090e, roughness: 0.16, metalness: 0.82, clearcoat: 0.95 }),
      );
      plinth.position.set(0, 0.04, 0);
      plinth.receiveShadow = true;
      this.group.add(plinth);

      const ledRing = new THREE.Mesh(
        new THREE.TorusGeometry(3.32, 0.026, 12, 96),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4f5f7).multiplyScalar(1.6), toneMapped: false }),
      );
      ledRing.rotation.x = Math.PI / 2;
      ledRing.position.y = 0.045;
      this.group.add(ledRing);

      const outerRing = new THREE.Mesh(
        new THREE.TorusGeometry(3.48, 0.018, 12, 96),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff1e38).multiplyScalar(1.6), toneMapped: false }),
      );
      outerRing.rotation.x = Math.PI / 2;
      outerRing.position.y = 0.015;
      this.group.add(outerRing);
    }

    // Architectural slat walls
    const wt = studioWallTex();
    const wall = (ax: number, az: number, bx: number, bz: number, y0 = 0, y1 = h) => {
      const len = Math.hypot(bx - ax, bz - az);
      const t = wt.clone();
      t.needsUpdate = true;
      t.repeat.set(len / 4, (y1 - y0) / h);
      t.offset.set(0, y0 / h);
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(len, y1 - y0),
        new THREE.MeshStandardMaterial({ map: t, roughness: 0.55, metalness: 0.35 }),
      );
      m.position.set((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2);
      m.rotation.y = Math.atan2(-(bz - az), bx - ax);
      m.receiveShadow = true;
      this.group.add(m);
    };
    wall(x0, z0, x1, z0);
    wall(x0, z1, x0, z0);
    wall(x1, z0, x1, z1);
    wall(x1, z1, x0, z1);
    void door0;
    void door1;
    void doorH;

    const roof = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0, z1 - z0),
      new THREE.MeshStandardMaterial({ color: 0x040508, roughness: 0.7, metalness: 0.5 }),
    );
    roof.rotation.x = Math.PI / 2;
    roof.position.set((x0 + x1) / 2, h, (z0 + z1) / 2);
    this.group.add(roof);

    // Overhead geometric LED softbox banks + ceiling light-portal ribs
    const softboxMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4f8ff).multiplyScalar(1.65), toneMapped: false });
    const portalCyanMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xf4f5f7).multiplyScalar(1.3), toneMapped: false });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x05070b, metalness: 0.85, roughness: 0.25 });
    for (const bx of [-2.4, 2.4]) {
      const area = new THREE.RectAreaLight(0xf4f8ff, 4.8, 1.35, 7.0);
      area.position.set(bx, 4.95, 0.2);
      area.lookAt(bx * 0.35, 0.5, 0.2);
      this.group.add(area);

      const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 7.0), softboxMat);
      panel.position.copy(area.position);
      panel.lookAt(bx * 0.35, 0.5, 0.2);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.46, 7.12, 0.08), frameMat);
      frame.position.copy(area.position).add(new THREE.Vector3(0, 0.05, 0));
      frame.quaternion.copy(panel.quaternion);
      this.group.add(panel, frame);
    }

    // Ceiling & outer-wall LED portal arch ribs (flush with outer walls so they never obstruct camera sightlines)
    for (const pz of [-5.2, -1.8, 2.2]) {
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.06, 0.08), portalCyanMat);
      topBar.position.set(0, 5.85, pz);
      this.group.add(topBar);
      for (const sx of [x0 + 0.08, x1 - 0.08]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 5.85, 0.08), portalCyanMat);
        pillar.position.set(sx, 2.925, pz);
        this.group.add(pillar);
      }
    }

    // Calibrated Rim & Key spotlights for deep, rich clearcoat reflections without washing out car color
    const key = new THREE.SpotLight(0xffffff, 38, 26, 0.58, 0.75, 1.35);
    key.position.set(4.2, 5.6, 5.2);
    key.target.position.set(0, 0.6, 0);
    key.castShadow = hq;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0002;
    this.group.add(key, key.target);

    const rim = new THREE.SpotLight(accentHex, 28, 24, 0.68, 0.78, 1.4);
    rim.position.set(-4.5, 4.2, -5.0);
    rim.target.position.set(0, 0.6, 0);
    this.group.add(rim, rim.target);

    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(6.8, 1.45),
      new THREE.MeshStandardMaterial({ map: bannerTex(), emissive: 0xffffff, emissiveMap: bannerTex(), emissiveIntensity: 0.42, roughness: 0.35 }),
    );
    banner.position.set(1.8, 3.95, z0 + 0.05);
    this.group.add(banner);

    // Sleek Forza/Asphalt Dark Carbon Pit-Bay Tool Cabinets & Pirelli Slick Tire Stacks
    const cabinetMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0d14, roughness: 0.25, metalness: 0.78, clearcoat: 0.6 });
    const crimsonDrawerMat = new THREE.MeshPhysicalMaterial({ color: 0xcc0a1b, roughness: 0.22, metalness: 0.55, clearcoat: 0.85 });
    const steelTopMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.2, metalness: 0.9 });
    for (const cx of [-4.6, 4.4]) {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.15, 0.95), cabinetMat);
      cab.position.set(cx, 0.575, z0 + 0.65);
      cab.castShadow = true;
      cab.receiveShadow = true;
      this.group.add(cab);

      const top = new THREE.Mesh(new THREE.BoxGeometry(2.86, 0.06, 1.0), steelTopMat);
      top.position.set(cx, 1.18, z0 + 0.65);
      this.group.add(top);

      for (let d = 0; d < 3; d++) {
        const drawer = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.24, 0.04), crimsonDrawerMat);
        drawer.position.set(cx, 0.3 + d * 0.32, z0 + 1.13);
        this.group.add(drawer);
      }
    }

    // Stacked Motorsport Slick Tires in the rear corners
    const tireRubberMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.78, metalness: 0.1 });
    const tireRimMat = new THREE.MeshStandardMaterial({ color: 0xdbe4f0, roughness: 0.18, metalness: 0.88 });
    for (const [tx, tz, count] of [
      [-6.8, -5.8, 4],
      [-5.7, -6.1, 3],
      [6.6, -5.6, 4],
    ] as const) {
      for (let i = 0; i < count; i++) {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.32, 28), tireRubberMat);
        tire.position.set(tx, 0.16 + i * 0.33, tz);
        tire.castShadow = true;
        tire.receiveShadow = true;
        const rimMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.33, 20), tireRimMat);
        rimMesh.position.copy(tire.position);
        this.group.add(tire, rimMesh);
      }
    }
  }


  /** Dedicated Dark Architectural Studio Garage mode (player car on illuminated turntable + driver beside it). */
  /** The studio turntable; the driver stands beside the car only where the screen is about drivers. */
  async studioGarage(setup: KartSetup, hq = true, withDriver = false): Promise<void> {
    const tk = ++this.token;
    this.lastHq = hq;
    this.clear();
    this.mode = 'studio';
    this.palette = STUDIO;
    await this.workshop(hq, true, setup.driver.colors.accent);
    if (tk !== this.token) return;

    const kart = new Kart(0, { ...setup });
    kart.pos.set(0.45, 0.08, 0.2);
    kart.heading = -0.52;
    const view = new KartView(kart, this.group, false);
    await view.load();
    if (tk !== this.token) {
      view.dispose();
      return;
    }
    view.park();
    view.update(0.016, 0.08);
    this.group.add(view.root);
    this.car = view;

    // The driver stands beside the turntable on driver screens only; elsewhere the car has the stage to itself.
    const charResult = !withDriver ? null : await loadDriverCharacter(
      setup.driver.id,
      setup.skin ?? 0,
      setup.driver.colors.paint,
      setup.driver.colors.accent,
    );
    if (charResult && tk === this.token) {
      const { group: driverGroup, mixer } = charResult;
      driverGroup.scale.setScalar(1.08);
      // Place standing beside the car on the studio turntable, facing towards the camera
      driverGroup.position.set(1.92, 0.04, -0.58);
      driverGroup.rotation.y = 0.35;
      this.group.add(driverGroup);
      this.studioDriver = driverGroup;
      if (mixer) {
        this.mixers.push(mixer);
      }
    }
    this.focus.set(0.55, 0.72, 0.15);
  }

  // ---------- Luxury Marina Paddock Club ----------

  private plots: Plot[] = [];
  private paddockRoot: THREE.Group | null = null;
  private focusTarget = new THREE.Vector3();
  private focusIdx = 0;
  private setupFor: ((id: string) => KartSetup) | null = null;
  private selected: KartSetup | null = null;

  async garage(setup: KartSetup, hq = true, setupFor?: (id: string) => KartSetup, focusId = setup.driver.id): Promise<void> {
    ++this.token;
    this.lastHq = hq;
    this.clear();
    this.mode = 'paddock';
    this.palette = PADDOCK;
    if (setupFor) this.setupFor = setupFor;
    const changed =
      !this.selected ||
      this.selected.driver.id !== setup.driver.id ||
      this.selected.car.id !== setup.car.id ||
      JSON.stringify(this.selected.cosmetics) !== JSON.stringify(setup.cosmetics);
    const prev = this.selected;
    this.selected = setup;
    if (!this.paddockRoot) this.buildPaddock();
    this.group.add(this.paddockRoot!);
    if (changed) {
      for (const pl of this.plots) {
        if (pl.id === setup.driver.id || pl.id === prev?.driver.id) this.dropCar(pl);
      }
    }
    const first = this.focus.lengthSq() === 0 || this.focus.y < 0.2;
    this.focusDriver(focusId, first);
    await this.streamPlots();
  }

  focusDriver(id: string, snap = false): void {
    const i = Math.max(0, DRIVERS.findIndex((d) => d.id === id));
    this.focusIdx = i;
    this.focusTarget.set(i * PLOT_W + 0.9, 0.35, 0);
    if (snap) this.focus.copy(this.focusTarget);
    void this.streamPlots();
  }

  private buildPaddock(): void {
    const root = new THREE.Group();
    root.name = 'paddock';
    const len = DRIVERS.length * PLOT_W + 220;
    const centerX = len / 2 - 110;

    // Dark brushed motorsport pit-apron tarmac with individual pit-box lines
    const bayT = paddockBayTex();
    bayT.repeat.set(len / PLOT_W, 48 / 18);
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(len, 48),
      new THREE.MeshPhysicalMaterial({
        map: bayT,
        roughness: 0.55,
        metalness: 0.12,
        clearcoat: 0.25,
        clearcoatRoughness: 0.35,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(centerX, -0.09, -4);
    ground.receiveShadow = true;
    root.add(ground);

    // Deep shimmering ocean behind theMarina seawall
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(len + 4000, 3000),
      new THREE.MeshPhysicalMaterial({
        color: 0x16527e,
        roughness: 0.08,
        metalness: 0.22,
        clearcoat: 1,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.5,
      }),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(centerX, -0.65, -1528);
    root.add(sea);

    // Waterfront Marina stone seawall + stainless glass balustrade along rear edge (z = -12.5)
    const seawall = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.85, 1.4),
      new THREE.MeshStandardMaterial({ color: 0xc8c2b6, roughness: 0.72 }),
    );
    seawall.position.set(centerX, 0.12, -13.2);
    seawall.receiveShadow = true;
    root.add(seawall);

    const railGlass = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.95, 0.06),
      new THREE.MeshPhysicalMaterial({ color: 0xa8d8ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.32, clearcoat: 1 }),
    );
    railGlass.position.set(centerX, 0.98, -12.7);
    const railTop = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.06, 0.1),
      new THREE.MeshStandardMaterial({ color: 0xd8dfe8, metalness: 0.9, roughness: 0.2 }),
    );
    railTop.position.set(centerX, 1.48, -12.7);
    root.add(railGlass, railTop);

    // Travertine stone front promenade + pit-lane red/white curb strip
    const promT = promenadeTex();
    promT.repeat.set(len / 6, 1.2);
    const walk = new THREE.Mesh(
      new THREE.PlaneGeometry(len, 5.6),
      new THREE.MeshStandardMaterial({ map: promT, roughness: 0.68 }),
    );
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(centerX, -0.05, 8.8);
    walk.receiveShadow = true;
    root.add(walk);

    const curbEdge = new THREE.Mesh(
      new THREE.BoxGeometry(len, 0.09, 0.35),
      new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.4, metalness: 0.3 }),
    );
    curbEdge.position.set(centerX, -0.03, 5.95);
    root.add(curbEdge);

    // Architectural carbon pit-gantry arches & palms between plots
    const palms: THREE.Matrix4[] = [], lamps: THREE.Matrix4[] = [], posts: THREE.Matrix4[] = [];
    for (let i = -1; i <= DRIVERS.length; i++) {
      const x = i * PLOT_W + PLOT_W / 2;
      palms.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, -0.08, 4.8),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7),
          new THREE.Vector3(1, 1, 1).multiplyScalar(0.92 + (i % 3) * 0.08),
        ),
      );
      palms.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x + 0.6, -0.08, -6.2),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.3),
          new THREE.Vector3(1.08, 1.08, 1.08),
        ),
      );
      lamps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, 7.5), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
      posts.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 1.0, -12.7), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
    }
    const postInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.08, 1.05, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 }),
      posts.length,
    );
    posts.forEach((m, idx) => postInst.setMatrixAt(idx, m));
    root.add(postInst);

    void instanceProp('hero/palm.glb', palms, 60).then((g) => root.add(g));
    void instanceProp('hero/lamp_ornate.glb', lamps, 60).then((g) => root.add(g));

    this.plots = DRIVERS.map((d, i) => {
      const g = new THREE.Group();
      g.position.set(i * PLOT_W, 0, 0);
      g.visible = false;

      // Subtle glowing LED bay pad under each driver's parked car (at local x=3.5, z=1.3)
      const bayRing = new THREE.Mesh(
        new THREE.RingGeometry(2.55, 2.66, 48),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(d.colors.accent).multiplyScalar(1.5),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
          toneMapped: false,
        }),
      );
      bayRing.rotation.x = -Math.PI / 2;
      bayRing.position.set(3.5, 0.015, 1.3);
      g.add(bayRing);

      root.add(g);
      return { id: d.id, group: g, state: 'empty', mixer: null, car: null, carKey: '', skin: 0 };
    });
    this.paddockRoot = root;
  }

  private dropCar(pl: Plot): void {
    if (!pl.car) return;
    pl.group.remove(pl.car.root);
    pl.car.dispose();
    pl.car = null;
    pl.carKey = '';
  }

  private async streamPlots(): Promise<void> {
    const near = this.plots.filter((_, i) => Math.abs(i - this.focusIdx) <= 2);
    await Promise.all(
      near.map(async (pl) => {
        if (pl.state === 'empty') {
          pl.state = 'loading';
          const g = await loadGLB(`paddock/${pl.id}.glb`).catch(() => null);
          if (!g) {
            pl.state = 'empty';
            return;
          }
          const scene = cloneScene(g);
          scene.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh) {
              m.castShadow = true;
              m.receiveShadow = true;
            }
          });
          pl.group.add(scene);
          if (g.animations.length) {
            pl.mixer = new THREE.AnimationMixer(scene);
            pl.mixer.clipAction(g.animations[0]).play();
            pl.mixer.update(Math.random() * 4);
          }
          pl.state = 'ready';
        }
        const setup = this.selected && this.selected.driver.id === pl.id ? this.selected : this.setupFor?.(pl.id);
        if (!setup) return;
        const skin = setup.skin ?? 0;
        if (pl.state === 'ready' && pl.skin !== skin) {
          dressOutfit(pl.group, skin, setup.driver.colors.paint);
          pl.skin = skin;
        }
        const key = `${setup.car.id}|${JSON.stringify(setup.cosmetics)}`;
        if (pl.car && pl.carKey === key) return;
        this.dropCar(pl);
        pl.carKey = key;
        const kart = new Kart(0, { ...setup, isPlayer: false });
        kart.pos.set(3.5, 0.02, 1.3);
        kart.heading = -0.45;
        const view = new KartView(kart, pl.group);
        await view.load();
        if (pl.carKey !== key) {
          view.dispose();
          return;
        }
        view.park();
        view.update(0.016, 0.02);
        pl.group.add(view.root);
        pl.car = view;
      }),
    );
  }

  async archive(p: Profile): Promise<void> {
    const tk = ++this.token;
    this.clear();
    this.mode = 'archive';
    this.palette = STUDIO;
    await this.workshop(this.lastHq);
    if (tk !== this.token) return;
    const gold = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, metalness: 0.92, roughness: 0.12, clearcoat: 1.0 });
    const silver = new THREE.MeshPhysicalMaterial({ color: 0xe2e8f0, metalness: 1, roughness: 0.12, clearcoat: 0.9 });
    const ghost = new THREE.MeshStandardMaterial({ color: 0x2c3240, metalness: 0.35, roughness: 0.65 });
    const pedestal = new THREE.MeshPhysicalMaterial({ color: 0x10131a, roughness: 0.24, metalness: 0.6, clearcoat: 0.7 });
    const cup = (m: THREE.Material, scale = 1) => {
      const pts = [
        [0, 0], [0.7, 0], [0.7, 0.15], [0.2, 0.3], [0.15, 1.0],
        [0.6, 1.3], [0.9, 2.1], [0.95, 2.2], [0.75, 2.2],
      ].map(([x, y]) => new THREE.Vector2(x * scale, y * scale));
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 40), m));
      for (const s of [-1, 1]) {
        const h = new THREE.Mesh(new THREE.TorusGeometry(0.35 * scale, 0.07 * scale, 8, 20, Math.PI), m);
        h.position.set(s * 0.9 * scale, 1.7 * scale, 0);
        h.rotation.z = s * -Math.PI / 2;
        g.add(h);
      }
      return g;
    };
    const items: { obj: THREE.Object3D; won: boolean }[] = [];
    const t = p.trophies;
    for (const c of ['africa', 'americas', 'asia', 'europe', 'oceania']) {
      items.push({ obj: cup(t.cups.includes(c) ? gold : ghost), won: t.cups.includes(c) });
    }
    const globe = new THREE.Group();
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 20), t.intercontinental ? silver : ghost));
    globe.add(new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 48), t.intercontinental ? gold : ghost));
    globe.children[1].rotation.x = 1.2;
    globe.position.y = 1.2;
    items.push({ obj: globe, won: t.intercontinental });
    items.push({ obj: cup(t.worldCup ? gold : ghost, 1.4), won: t.worldCup });
    for (const c of [250, 500, 750, 1000]) {
      items.push({ obj: cup(t.leagues.includes(c) ? silver : ghost, 0.8), won: t.leagues.includes(c) });
    }
    const relic = new THREE.Group();
    relic.add(new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 12, 48), t.chronoRelic ? gold : ghost));
    relic.add(
      new THREE.Mesh(
        new THREE.CircleGeometry(0.85, 48),
        new THREE.MeshStandardMaterial({
          color: t.chronoRelic ? 0x101a4a : 0x1a1430,
          emissive: t.chronoRelic ? 0x3ff2ff : 0,
          emissiveIntensity: 0.4,
        }),
      ),
    );
    relic.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.05), gold).translateY(0.25));
    relic.position.y = 1.3;
    items.push({ obj: relic, won: t.chronoRelic });

    items.forEach((it, i) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, 1.2, 28), pedestal);
      const holder = new THREE.Group();
      holder.position.set(-3.4 + i * 0.9, 0, -4.3 + (i % 2) * 0.5);
      holder.scale.setScalar(0.55);
      base.position.y = 0.6;
      it.obj.position.y += 1.2;
      it.obj.traverse((o) => {
        o.castShadow = true;
      });
      holder.add(base, it.obj);
      if (it.won) holder.userData.spin = true;
      this.group.add(holder);
    });

    CHAPTERS.forEach((s, i) => {
      const won = t.badges.includes(s.index);
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 24), won ? gold : ghost);
      d.rotation.x = Math.PI / 2;
      d.position.set(-1.0 + (i % 10) * 0.48, 4.6 - Math.floor(i / 10) * 0.5, -7.92);
      d.scale.setScalar(0.45);
      this.group.add(d);
    });
    this.focus.set(1.8, 1.0, -4.3);
  }

  async track(id: string): Promise<void> {
    const tk = ++this.token;
    this.clear();
    this.mode = 'track';
    this.trackId = id;
    const def = trackById(id);
    this.palette = def.palette;
    let view = this.trackCache.get(id);
    if (!view) {
      const tv = await buildTrackView(new Track(def), 0.55);
      view = tv.group;
      if (this.trackCache.size > 2) this.trackCache.clear();
      this.trackCache.set(id, view);
    }
    if (tk !== this.token) return;
    this.group.add(view);
    const t = new Track(def);
    this.focus.copy(t.points[0]);
  }

  update(dt: number): void {
    this.time += dt;
    for (const m of this.mixers) m.update(dt);
    if (this.mode === 'paddock') {
      this.focus.lerp(this.focusTarget, 1 - Math.exp(-3.8 * dt));
      const at = this.focus.x / PLOT_W;
      this.plots.forEach((pl, i) => {
        pl.group.visible = pl.state === 'ready' && Math.abs(i - at) < 1.65;
        if (pl.group.visible) {
          pl.mixer?.update(dt);
          pl.car?.update(dt, 0.02);
        }
      });
    }
    if (this.mode === 'studio' && this.car) {
      this.car.kart.heading += dt * 0.18;
      this.car.update(dt, 0.08);
    }
    this.group.traverse((o) => {
      if (o.userData.spin) o.rotation.y += dt * 0.6;
    });
  }
}
