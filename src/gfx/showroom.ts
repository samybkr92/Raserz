// 3D menu backdrops: garage turntable studio, trophy hall, and track flyover.
import * as THREE from 'three';
import { Kart } from '../game/kart';
import type { KartSetup } from '../game/kart';
import { KartView } from './kartView';
import { loadGLB, cloneScene, instanceProp } from './assets';
import type { Profile } from '../core/profile';
import type { Palette } from '../data/tracks';
import { Track } from '../game/track';
import { trackById } from '../data/tracks';
import { buildTrackView } from './trackView';
import { SECTIONS } from '../data/campaign';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { flagSvg } from '../ui/icons';
import { DRIVERS } from '../data/roster';

export const STUDIO: Palette = {
  skyTop: 0x2a3550, skyHorizon: 0x1a2030, fog: 0x1a2030, sun: 0xffd2a0, sunIntensity: 0.9, ground: 0x6a6c70, ground2: 0x4a4c50,
  shoulder: 0x6a6c70, road: 0x2a2a3a, line: 0xffffff, curbA: 0xffffff, curbB: 0xffffff, wall: 0xffffff, water: 0x2a4a8a, ambient: 0xd8dce6, hemi: 0.5, exposure: 0.95,
};

// Workshop shell (game space): x -8..8, z -7..8, 5.9 m high; roller door opening on the back wall at x -6.6..-2.2.
const ROOM = { x0: -8, x1: 8, z0: -7, z1: 8, h: 5.9, door0: -6.6, door1: -2.2, doorH: 4.0 };
const PX = 64; // floor texture pixels per metre

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Deterministic noise so the floor looks the same every visit. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** Power-floated concrete: mottling, saw-cut joints, oil stains, the painted service bay and door hazard stripes. */
function floorTex(): THREE.CanvasTexture {
  const W = (ROOM.x1 - ROOM.x0) * PX, H = (ROOM.z1 - ROOM.z0) * PX;
  const X = (x: number) => (x - ROOM.x0) * PX, Z = (z: number) => (z - ROOM.z0) * PX;
  return canvasTex(W, H, (g) => {
    const r = rng(7);
    g.fillStyle = '#3c3e42'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = r() * H, rad = 30 + r() * 160, l = 52 + r() * 34;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${l},${l + 2},${l + 5},0.22)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`);
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 9000; i++) {
      const l = 50 + r() * 60;
      g.fillStyle = `rgba(${l},${l},${l + 4},${0.15 + r() * 0.2})`;
      g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
    }
    // Trowel swirls.
    g.lineWidth = 1.2;
    for (let i = 0; i < 120; i++) {
      const x = r() * W, y = r() * H, rad = 20 + r() * 60;
      g.strokeStyle = `rgba(${r() < 0.5 ? '255,255,255' : '40,40,40'},0.05)`;
      g.beginPath(); g.arc(x, y, rad, r() * 6, r() * 6 + 1.5); g.stroke();
    }
    // Saw-cut joints every 4 m.
    g.strokeStyle = 'rgba(40,42,46,0.75)'; g.lineWidth = 2;
    for (let x = -8; x <= 8; x += 4) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
    for (let z = -7; z <= 8; z += 4) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
    // Oil stains and tyre marks.
    const stain = (x: number, z: number, rad: number, a: number) => {
      const gr = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), rad * PX);
      gr.addColorStop(0, `rgba(28,26,24,${a})`); gr.addColorStop(0.6, `rgba(36,34,32,${a * 0.5})`); gr.addColorStop(1, 'rgba(40,40,40,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(X(x), Z(z), rad * PX, rad * PX * (0.6 + r() * 0.4), r() * 3, 0, Math.PI * 2); g.fill();
    };
    stain(0.2, 0.9, 0.9, 0.55); stain(-0.4, -1.0, 0.6, 0.4); stain(-6.6, 0.4, 1.0, 0.45); stain(3.4, -5.6, 0.7, 0.35); stain(-2.6, 1.8, 0.5, 0.5); stain(1.6, 4.5, 0.6, 0.3);
    g.strokeStyle = 'rgba(30,30,30,0.18)'; g.lineWidth = 0.22 * PX;
    for (const x of [-0.8, 0.8]) { g.beginPath(); g.moveTo(X(x), Z(-7)); g.bezierCurveTo(X(x), Z(-4), X(x * 0.6 - 1.5), Z(-3), X(x - 3.8), Z(-0.2)); g.stroke(); }
    // Painted service bay around the car.
    g.strokeStyle = '#e8e8ea'; g.lineWidth = 0.1 * PX;
    g.strokeRect(X(-2.0), Z(-3.0), 4.0 * PX, 6.0 * PX);
    g.fillStyle = '#e8e8ea';
    g.font = `800 ${0.5 * PX}px "Barlow Semi Condensed", "Arial Narrow", sans-serif`;
    g.textAlign = 'center';
    g.save(); g.translate(X(0), Z(2.55)); g.fillText('BAY 01', 0, 0); g.restore();
    // Hazard stripes along the door threshold.
    const hx0 = X(ROOM.door0), hx1 = X(ROOM.door1), hy = Z(-7), hh = 0.5 * PX;
    g.save(); g.beginPath(); g.rect(hx0, hy, hx1 - hx0, hh); g.clip();
    g.fillStyle = '#e8e8ea'; g.fillRect(hx0, hy, hx1 - hx0, hh);
    g.fillStyle = '#141414';
    for (let x = hx0 - hh; x < hx1 + hh; x += hh * 0.9) { g.beginPath(); g.moveTo(x, hy); g.lineTo(x + hh * 0.45, hy); g.lineTo(x + hh * 0.45 + hh, hy + hh); g.lineTo(x + hh, hy + hh); g.fill(); }
    g.restore();
    // Grime along the walls.
    const edge = (x0: number, y0: number, x1: number, y1: number) => {
      const gr = g.createLinearGradient(x0, y0, x1, y1);
      gr.addColorStop(0, 'rgba(40,38,36,0.45)'); gr.addColorStop(1, 'rgba(40,38,36,0)');
      g.fillStyle = gr; g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || W, Math.abs(y1 - y0) || H);
    };
    edge(0, 0, 0, 0.6 * PX); edge(0, 0, 0.6 * PX, 0); edge(W, 0, W - 0.6 * PX, 0);
  });
}

/** Painted concrete-block wall, 4 m wide tile: dark blue dado, yellow band, light grey above, faint block joints. */
function wallTex(): THREE.CanvasTexture {
  const W = 512, H = Math.round(ROOM.h * 128);
  return canvasTex(W, H, (g) => {
    const r = rng(3);
    const y = (m: number) => H - m * 128;
    g.fillStyle = '#4a4c51'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#16171a'; g.fillRect(0, y(1.2), W, 1.2 * 128);
    g.fillStyle = '#d8d8dc'; g.fillRect(0, y(1.26), W, 0.06 * 128);
    // Running-bond blocks 0.4 x 0.2 m.
    g.strokeStyle = 'rgba(20,22,26,0.35)'; g.lineWidth = 2;
    for (let k = 0; k * 0.2 < ROOM.h; k++) {
      const yy = y(k * 0.2);
      g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke();
      for (let x = (k % 2) * 25.6; x < W; x += 51.2) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x, yy - 25.6); g.stroke(); }
    }
    for (let i = 0; i < 4000; i++) { const l = 40 + r() * 60; g.fillStyle = `rgba(${l},${l},${l},0.12)`; g.fillRect(r() * W, r() * H, 2, 2); }
    const gr = g.createLinearGradient(0, H, 0, H - 0.5 * 128);
    gr.addColorStop(0, 'rgba(20,20,20,0.5)'); gr.addColorStop(1, 'rgba(20,20,20,0)');
    g.fillStyle = gr; g.fillRect(0, H - 0.5 * 128, W, 0.5 * 128);
  }, true);
}

/** Corrugated roof sheeting seen from below. */
function roofTex(): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    for (let x = 0; x < 256; x++) { const l = 24 + Math.round(10 * Math.sin((x / 256) * Math.PI * 8)); g.fillStyle = `rgb(${l},${l + 1},${l + 3})`; g.fillRect(x, 0, 1, 256); }
  }, true);
}

/** Workshop banner: game name in yellow condensed italics on a black board. */
function bannerTex(): THREE.CanvasTexture {
  return canvasTex(1024, 220, (g) => {
    g.fillStyle = '#060607'; g.fillRect(0, 0, 1024, 220);
    g.font = '800 104px "Barlow Semi Condensed", "Arial Narrow", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffffff'; g.fillText('WORLD BUGGY RACING', 512, 92);
    g.font = '600 30px "Barlow", "Arial Narrow", sans-serif';
    g.fillStyle = '#8e8e96'; g.fillText('RACE WORKSHOP  ·  22 COUNTRIES', 512, 176);
  });
}

/** Sunset sky seen through the open roller door. */
function outsideTex(): THREE.CanvasTexture {
  return canvasTex(64, 256, (g) => {
    const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#3a4a8a'); gr.addColorStop(0.45, '#c86a7a'); gr.addColorStop(0.8, '#ffa24a'); gr.addColorStop(1, '#ffd08a');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  });
}

// Paddock plots: 16 m country sets spaced along the promenade (tools/blender/paddock.py).
const PLOT_W = 18;
interface Plot { id: string; group: THREE.Group; state: 'empty' | 'loading' | 'ready'; mixer: THREE.AnimationMixer | null; car: KartView | null; carKey: string }

/** Outdoor golden-hour light for the paddock. */
export const PADDOCK: Palette = {
  skyTop: 0x2a2468, skyHorizon: 0xffa04e, fog: 0xd89a8a, sun: 0xffe0c0, sunIntensity: 2.4, ground: 0x9a8a72, ground2: 0x8a7a62,
  shoulder: 0x9a8a72, road: 0x2a2a3a, line: 0xffffff, curbA: 0xffffff, curbB: 0xffffff, wall: 0xffffff, water: 0x2a6a9a, ambient: 0xdce0ec, hemi: 1.0, exposure: 1.0,
};

export class Showroom {
  readonly group = new THREE.Group();
  mode: 'paddock' | 'archive' | 'track' | 'none' = 'none';
  focus = new THREE.Vector3(0, 0.8, 0);
  private car: KartView | null = null;
  private mixers: THREE.AnimationMixer[] = [];
  private exhaust: { points: THREE.Points; life: Float32Array; origin: THREE.Vector3 } | null = null;
  private underLight: THREE.PointLight | null = null;
  private glowRing: THREE.Mesh | null = null;
  private rgb = false;
  private time = 0;
  private trackCache = new Map<string, THREE.Group>();
  private token = 0;
  trackId: string | null = null;
  palette: Palette = STUDIO;
  private lastHq = true;

  private clear(): void {
    this.car?.dispose();
    this.car = null;
    this.mixers = [];
    this.exhaust = null;
    this.underLight = null;
    this.glowRing = null;
    this.group.traverse((o) => { if (o instanceof Reflector) o.dispose(); });
    this.group.clear();
  }

  /** Race workshop: polished concrete, block walls, steel roof, Blender-modelled props, sunset street through the door. */
  private async workshop(hq: boolean, flagEmoji: string): Promise<void> {
    const { x0, x1, z0, z1, h, door0, door1, doorH } = ROOM;
    if (hq) {
      const mirror = new Reflector(new THREE.PlaneGeometry(x1 - x0, z1 - z0), { textureWidth: 1024, textureHeight: 1024, color: 0x34363a });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.set((x0 + x1) / 2, -0.005, (z0 + z1) / 2);
      this.group.add(mirror);
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0),
      new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.4, metalness: 0.1, transparent: hq, opacity: hq ? 0.93 : 1 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    floor.receiveShadow = true;
    this.group.add(floor);
    // Walls: one tiled block texture, the back wall split around the roller door opening.
    const wt = wallTex();
    const wall = (ax: number, az: number, bx: number, bz: number, y0 = 0, y1 = h) => {
      const len = Math.hypot(bx - ax, bz - az);
      const t = wt.clone();
      t.needsUpdate = true;
      t.repeat.set(len / 4, (y1 - y0) / h);
      t.offset.set(0, y0 / h);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, y1 - y0), new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }));
      m.position.set((ax + bx) / 2, (y0 + y1) / 2, (az + bz) / 2);
      m.rotation.y = Math.atan2(-(bz - az), bx - ax);
      m.receiveShadow = true;
      this.group.add(m);
    };
    wall(x0, z0, door0, z0);
    wall(door0, z0, door1, z0, doorH, h);
    wall(door1, z0, x1, z0);
    wall(x0, z1, x0, z0);
    wall(x1, z0, x1, z1);
    wall(x1, z1, x0, z1);
    const rt = roofTex();
    rt.repeat.set(4, 4);
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ map: rt, roughness: 0.6, metalness: 0.5 }));
    roof.rotation.x = Math.PI / 2;
    roof.position.set((x0 + x1) / 2, h, (z0 + z1) / 2);
    this.group.add(roof);
    // Banner over the workbench and the driver's national flag on the left wall.
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.33), new THREE.MeshStandardMaterial({ map: bannerTex(), roughness: 0.6 }));
    banner.position.set(2.6, 3.55, z0 + 0.04);
    this.group.add(banner);
    const flagCanvas = document.createElement('canvas');
    flagCanvas.width = 600; flagCanvas.height = 400;
    const flagTex = new THREE.CanvasTexture(flagCanvas);
    flagTex.colorSpace = THREE.SRGBColorSpace;
    const img = new Image();
    img.onload = () => { flagCanvas.getContext('2d')!.drawImage(img, 0, 0, 600, 400); flagTex.needsUpdate = true; };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(flagSvg(flagEmoji));
    const flagM = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.2), new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.8, side: THREE.DoubleSide }));
    flagM.position.set(x0 + 0.05, 3.05, 1.2);
    flagM.rotation.y = Math.PI / 2;
    this.group.add(flagM);
    // Sunset sky behind the street.
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(70, 30), new THREE.MeshBasicMaterial({ map: outsideTex(), fog: false }));
    sky.position.set(-4, 12, -24);
    this.group.add(sky);
    // Lights: overhead tubes, warm sunset spill through the door, a soft key on the car.
    for (const z of [-4.3, -0.8, 2.8]) {
      const l = new THREE.PointLight(0xf2f6ff, 22, 14, 1.5);
      l.position.set(0, 4.1, z);
      this.group.add(l);
    }
    const spill = new THREE.SpotLight(0xffa860, 260, 26, 0.55, 0.7, 1.4);
    spill.position.set(-4.4, 3.2, -13);
    spill.target.position.set(-2, 0, 0.5);
    spill.castShadow = hq;
    spill.shadow.mapSize.set(1024, 1024);
    this.group.add(spill, spill.target);
    const key = new THREE.SpotLight(0xfff4e8, 60, 20, 0.5, 0.8, 1.4);
    key.position.set(3.5, 5.2, 4.5);
    key.target.position.set(0, 0.6, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    this.group.add(key, key.target);
    // Blender-modelled props: roof steel, tube lights, tool wall, chest, racking, tyres, drums, street outside.
    const g = await loadGLB('garage/garage.glb');
    const props = cloneScene(g);
    props.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const mesh = o as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    this.group.add(props);
  }

  // ---------- driver paddock: every driver in their country plot, their car parked beside them ----------

  private plots: Plot[] = [];
  private paddockRoot: THREE.Group | null = null;
  private focusTarget = new THREE.Vector3();
  private focusIdx = 0;
  private setupFor: ((id: string) => KartSetup) | null = null;
  private selected: KartSetup | null = null;

  /** The garage and hub backdrop: drivers line the promenade; `focusId` is framed, `selected` is the player's car. */
  async garage(setup: KartSetup, hq = true, setupFor?: (id: string) => KartSetup, focusId = setup.driver.id): Promise<void> {
    ++this.token;
    this.lastHq = hq;
    this.clear();
    this.mode = 'paddock';
    this.palette = PADDOCK;
    if (setupFor) this.setupFor = setupFor;
    const changed = !this.selected || this.selected.driver.id !== setup.driver.id || this.selected.car.id !== setup.car.id || JSON.stringify(this.selected.cosmetics) !== JSON.stringify(setup.cosmetics);
    const prev = this.selected;
    this.selected = setup;
    if (!this.paddockRoot) this.buildPaddock();
    this.group.add(this.paddockRoot!);
    // The player's own car (with its cosmetics) parks at their driver's plot; refresh the plots it left and joined.
    if (changed) for (const pl of this.plots) if (pl.id === setup.driver.id || pl.id === prev?.driver.id) this.dropCar(pl);
    const first = this.focus.lengthSq() === 0 || this.focus.y < 0.5;
    this.focusDriver(focusId, first);
    await this.streamPlots();
  }

  /** Glide the camera to a driver's plot. */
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
    // Promenade in front of the plots, a strip of land behind them, then the sea to the horizon.
    const len = DRIVERS.length * PLOT_W + 200;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(len, 48), new THREE.MeshStandardMaterial({ color: 0x9a8a72, roughness: 0.95 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(len / 2 - 100, -0.12, -4);
    ground.receiveShadow = true;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(len + 4000, 3000), new THREE.MeshPhysicalMaterial({ color: 0x2a5a8a, roughness: 0.12, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.4 }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(len / 2 - 100, -0.6, -1528);
    root.add(sea);
    const walk = new THREE.Mesh(new THREE.PlaneGeometry(len, 5), new THREE.MeshStandardMaterial({ color: 0xd8cfc0, roughness: 0.8 }));
    walk.rotation.x = -Math.PI / 2;
    walk.position.set(len / 2 - 100, -0.08, 8.6);
    walk.receiveShadow = true;
    root.add(ground, walk);
    // Palms and ornate lamps between the plots along the promenade.
    const palms: THREE.Matrix4[] = [], lamps: THREE.Matrix4[] = [];
    for (let i = -1; i <= DRIVERS.length; i++) {
      const x = i * PLOT_W + PLOT_W / 2;
      palms.push(new THREE.Matrix4().compose(new THREE.Vector3(x, -0.1, 4.5), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 1.7), new THREE.Vector3(1, 1, 1).multiplyScalar(0.9 + (i % 3) * 0.08)));
      palms.push(new THREE.Matrix4().compose(new THREE.Vector3(x + 0.6, -0.1, -5.5), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * 2.3), new THREE.Vector3(1.1, 1.1, 1.1)));
      lamps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, 7.4), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)));
    }
    void instanceProp('hero/palm.glb', palms, 60).then((g) => root.add(g));
    void instanceProp('hero/lamp_ornate.glb', lamps, 60).then((g) => root.add(g));
    this.plots = DRIVERS.map((d, i) => {
      const g = new THREE.Group();
      g.position.set(i * PLOT_W, 0, 0);
      g.visible = false;
      root.add(g);
      return { id: d.id, group: g, state: 'empty', mixer: null, car: null, carKey: '' };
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

  /** Load the plots around the focus (scenery + animated driver + parked car); hide the far ones. */
  private async streamPlots(): Promise<void> {
    const near = this.plots.filter((_, i) => Math.abs(i - this.focusIdx) <= 2);
    await Promise.all(near.map(async (pl) => {
      if (pl.state === 'empty') {
        pl.state = 'loading';
        const g = await loadGLB(`paddock/${pl.id}.glb`).catch(() => null);
        if (!g) { pl.state = 'empty'; return; }
        const scene = cloneScene(g);
        scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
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
      const key = `${setup.car.id}|${JSON.stringify(setup.cosmetics)}`;
      if (pl.car && pl.carKey === key) return;
      this.dropCar(pl);
      pl.carKey = key;
      const kart = new Kart(0, { ...setup, isPlayer: false });
      kart.pos.set(3.5, 0.02, 1.3);
      kart.heading = -0.45;
      const view = new KartView(kart, pl.group);
      await view.load();
      if (pl.carKey !== key) { view.dispose(); return; }
      view.park();
      view.update(0.016, 0.02);
      pl.group.add(view.root);
      pl.car = view;
    }));
  }

  async archive(p: Profile, flagEmoji: string): Promise<void> {
    const tk = ++this.token;
    this.clear();
    this.mode = 'archive';
    this.palette = STUDIO;
    await this.workshop(this.lastHq, flagEmoji);
    if (tk !== this.token) return;
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 1, roughness: 0.18 });
    const silver = new THREE.MeshStandardMaterial({ color: 0xd8dde8, metalness: 1, roughness: 0.15 });
    const ghost = new THREE.MeshStandardMaterial({ color: 0x3a3e46, metalness: 0.3, roughness: 0.7 });
    const pedestal = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.3, metalness: 0.4 });
    const cup = (m: THREE.Material, scale = 1) => {
      const pts = [[0, 0], [0.7, 0], [0.7, 0.15], [0.2, 0.3], [0.15, 1.0], [0.6, 1.3], [0.9, 2.1], [0.95, 2.2], [0.75, 2.2]].map(([x, y]) => new THREE.Vector2(x * scale, y * scale));
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.LatheGeometry(pts, 40), m));
      for (const s of [-1, 1]) { const h = new THREE.Mesh(new THREE.TorusGeometry(0.35 * scale, 0.07 * scale, 8, 20, Math.PI), m); h.position.set(s * 0.9 * scale, 1.7 * scale, 0); h.rotation.z = s * -Math.PI / 2; g.add(h); }
      return g;
    };
    const items: { obj: THREE.Object3D; won: boolean }[] = [];
    const t = p.trophies;
    for (const c of ['africa', 'americas', 'asia', 'europe']) items.push({ obj: cup(t.cups.includes(c) ? gold : ghost), won: t.cups.includes(c) });
    const globe = new THREE.Group();
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(0.9, 32, 20), t.intercontinental ? silver : ghost));
    globe.add(new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.08, 8, 48), t.intercontinental ? gold : ghost));
    globe.children[1].rotation.x = 1.2;
    globe.position.y = 1.2;
    items.push({ obj: globe, won: t.intercontinental });
    items.push({ obj: cup(t.worldCup ? gold : ghost, 1.4), won: t.worldCup });
    for (const c of [250, 500, 750, 1000]) items.push({ obj: cup(t.leagues.includes(c) ? silver : ghost, 0.8), won: t.leagues.includes(c) });
    const relic = new THREE.Group();
    relic.add(new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.12, 12, 48), t.chronoRelic ? gold : ghost));
    relic.add(new THREE.Mesh(new THREE.CircleGeometry(0.85, 48), new THREE.MeshStandardMaterial({ color: t.chronoRelic ? 0x101a4a : 0x1a1430, emissive: t.chronoRelic ? 0x3ff2ff : 0, emissiveIntensity: 0.4 })));
    relic.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.6, 0.05), gold).translateY(0.25));
    relic.position.y = 1.3;
    items.push({ obj: relic, won: t.chronoRelic });
    items.forEach((it, i) => {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, 1.2, 24), pedestal);
      const holder = new THREE.Group();
      holder.position.set(-3.0 + i * 0.95, 0, -4.3 + (i % 2) * 0.5);
      holder.scale.setScalar(0.55);
      base.position.y = 0.6;
      it.obj.position.y += 1.2;
      it.obj.traverse((o) => { o.castShadow = true; });
      holder.add(base, it.obj);
      if (it.won) holder.userData.spin = true;
      this.group.add(holder);
    });
    // Badge wall: 20 discs.
    SECTIONS.forEach((s, i) => {
      const won = t.badges.includes(s.index);
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 24), won ? gold : ghost);
      d.rotation.x = Math.PI / 2;
      d.position.set(-1.0 + (i % 10) * 0.48, 4.6 - Math.floor(i / 10) * 0.5, -6.92);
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
      const tv = await buildTrackView(new Track(def), 0.5);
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
      this.focus.lerp(this.focusTarget, 1 - Math.exp(-3.2 * dt));
      const at = this.focus.x / PLOT_W;
      this.plots.forEach((pl, i) => {
        pl.group.visible = pl.state === 'ready' && Math.abs(i - at) < 1.6;
        if (pl.group.visible) { pl.mixer?.update(dt); pl.car?.update(dt, 0.02); }
      });
    }
    if (this.underLight) this.underLight.intensity = 5 + Math.sin(this.time * 2.4) * 1.5;
    if (this.rgb && this.glowRing && this.underLight) {
      const c = new THREE.Color().setHSL((this.time * 0.15) % 1, 1, 0.55);
      this.underLight.color.copy(c);
      (this.glowRing.material as THREE.MeshBasicMaterial).color.copy(c);
    }
    if (this.exhaust) {
      const { points, life, origin } = this.exhaust;
      const pos = points.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < life.length; i++) {
        life[i] += dt * 0.45;
        if (life[i] > 1) life[i] -= 1;
        const f = life[i], side = i % 2 ? 1 : -1;
        pos.setXYZ(i, origin.x * side + Math.sin(f * 6 + i) * 0.15, origin.y + f * 1.6, origin.z - f * 1.2);
      }
      pos.needsUpdate = true;
    }
    this.group.traverse((o) => { if (o.userData.spin) o.rotation.y += dt * 0.6; });
    if (this.car) this.car.update(dt, 0.25);
  }
}

