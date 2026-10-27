// 3D menu backdrops: garage turntable studio, trophy hall, and track flyover.
import * as THREE from 'three';
import { Kart } from '../game/kart';
import type { KartSetup } from '../game/kart';
import { KartView } from './kartView';
import { loadGLB, cloneScene, racerPath, paintRacer } from './assets';
import type { Profile } from '../core/profile';
import type { Palette } from '../data/tracks';
import { Track } from '../game/track';
import { trackById } from '../data/tracks';
import { buildTrackView } from './trackView';
import { SECTIONS } from '../data/campaign';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { cosmeticById } from '../data/economy';
import { flagSvg } from '../ui/icons';

export const STUDIO: Palette = {
  skyTop: 0x2a3550, skyHorizon: 0x1a2030, fog: 0x1a2030, sun: 0xffd2a0, sunIntensity: 0.9, ground: 0x6a6c70, ground2: 0x4a4c50,
  shoulder: 0x6a6c70, road: 0x2a2a3a, line: 0xffffff, curbA: 0xffffff, curbB: 0xffffff, wall: 0xffffff, water: 0x2a4a8a, ambient: 0xd8dce6, hemi: 0.55, exposure: 0.86,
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
    g.fillStyle = '#6c6f73'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 260; i++) {
      const x = r() * W, y = r() * H, rad = 30 + r() * 160, l = 88 + r() * 40;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${l},${l + 2},${l + 5},0.22)`); gr.addColorStop(1, `rgba(${l},${l},${l},0)`);
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    for (let i = 0; i < 9000; i++) {
      const l = 90 + r() * 90;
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
    g.strokeStyle = '#f2bb12'; g.lineWidth = 0.12 * PX;
    g.strokeRect(X(-2.0), Z(-3.0), 4.0 * PX, 6.0 * PX);
    g.fillStyle = '#f2bb12';
    g.font = `italic 900 ${0.55 * PX}px "Saira Condensed", "Arial Narrow", sans-serif`;
    g.textAlign = 'center';
    g.save(); g.translate(X(0), Z(2.55)); g.fillText('BAY 01', 0, 0); g.restore();
    // Hazard stripes along the door threshold.
    const hx0 = X(ROOM.door0), hx1 = X(ROOM.door1), hy = Z(-7), hh = 0.5 * PX;
    g.save(); g.beginPath(); g.rect(hx0, hy, hx1 - hx0, hh); g.clip();
    g.fillStyle = '#f2bb12'; g.fillRect(hx0, hy, hx1 - hx0, hh);
    g.fillStyle = '#1a1a1a';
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
    g.fillStyle = '#c3c7cc'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1e2f52'; g.fillRect(0, y(1.2), W, 1.2 * 128);
    g.fillStyle = '#f2bb12'; g.fillRect(0, y(1.38), W, 0.18 * 128);
    // Running-bond blocks 0.4 x 0.2 m.
    g.strokeStyle = 'rgba(70,74,80,0.28)'; g.lineWidth = 2;
    for (let k = 0; k * 0.2 < ROOM.h; k++) {
      const yy = y(k * 0.2);
      g.beginPath(); g.moveTo(0, yy); g.lineTo(W, yy); g.stroke();
      for (let x = (k % 2) * 25.6; x < W; x += 51.2) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x, yy - 25.6); g.stroke(); }
    }
    for (let i = 0; i < 4000; i++) { const l = 120 + r() * 100; g.fillStyle = `rgba(${l},${l},${l},0.12)`; g.fillRect(r() * W, r() * H, 2, 2); }
    const gr = g.createLinearGradient(0, H, 0, H - 0.5 * 128);
    gr.addColorStop(0, 'rgba(20,20,20,0.5)'); gr.addColorStop(1, 'rgba(20,20,20,0)');
    g.fillStyle = gr; g.fillRect(0, H - 0.5 * 128, W, 0.5 * 128);
  }, true);
}

/** Corrugated roof sheeting seen from below. */
function roofTex(): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    for (let x = 0; x < 256; x++) { const l = 52 + Math.round(18 * Math.sin((x / 256) * Math.PI * 8)); g.fillStyle = `rgb(${l},${l + 3},${l + 8})`; g.fillRect(x, 0, 1, 256); }
  }, true);
}

/** Workshop banner: game name in yellow condensed italics on a black board. */
function bannerTex(): THREE.CanvasTexture {
  return canvasTex(1024, 220, (g) => {
    g.fillStyle = '#101317'; g.fillRect(0, 0, 1024, 220);
    g.fillStyle = '#f2bb12'; g.fillRect(0, 0, 1024, 14); g.fillRect(0, 206, 1024, 14);
    g.font = 'italic 900 118px "Saira Condensed", "Arial Narrow", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#f2bb12'; g.fillText('WORLD BUGGY RACING', 512, 96);
    g.font = '700 34px "Barlow Condensed", "Arial Narrow", sans-serif';
    g.fillStyle = '#e8ecf2'; g.fillText('RACE WORKSHOP  ·  22 COUNTRIES', 512, 178);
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

export class Showroom {
  readonly group = new THREE.Group();
  mode: 'garage' | 'archive' | 'track' | 'none' = 'none';
  focus = new THREE.Vector3(0, 0.8, 0);
  private car: KartView | null = null;
  private turntable = new THREE.Group();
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
    this.turntable = new THREE.Group();
  }

  /** Race workshop: polished concrete, block walls, steel roof, Blender-modelled props, sunset street through the door. */
  private async workshop(hq: boolean, flagEmoji: string): Promise<void> {
    const { x0, x1, z0, z1, h, door0, door1, doorH } = ROOM;
    if (hq) {
      const mirror = new Reflector(new THREE.PlaneGeometry(x1 - x0, z1 - z0), { textureWidth: 1024, textureHeight: 1024, color: 0x5a5c62 });
      mirror.rotation.x = -Math.PI / 2;
      mirror.position.set((x0 + x1) / 2, -0.005, (z0 + z1) / 2);
      this.group.add(mirror);
    }
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0),
      new THREE.MeshStandardMaterial({ map: floorTex(), roughness: 0.5, metalness: 0.05, transparent: hq, opacity: hq ? 0.94 : 1 }));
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
      const l = new THREE.PointLight(0xf2f6ff, 14, 13, 1.6);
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

  /** Underglow pool under the car (the cosmetic's colour), pulsing gently. */
  private underglow(glow: number): void {
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1.7, 48), new THREE.MeshBasicMaterial({ map: glowTex(), color: glow, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(0.9, 1.4, 1);
    pool.position.y = 0.02;
    this.turntable.add(pool);
    this.glowRing = pool;
    this.underLight = new THREE.PointLight(glow, 6, 4, 2);
    this.underLight.position.set(0, 0.25, 0);
    this.turntable.add(this.underLight);
    this.group.add(this.turntable);
  }

  async garage(setup: KartSetup, hq = true): Promise<void> {
    this.lastHq = hq;
    const tk = ++this.token;
    this.clear();
    this.mode = 'garage';
    this.palette = STUDIO;
    const glowC = setup.cosmetics.underglow ? cosmeticById(setup.cosmetics.underglow) : null;
    this.rgb = glowC?.look.mode === 'rgb';
    await this.workshop(hq, setup.driver.flag);
    if (tk !== this.token) return;
    this.underglow(Number(glowC?.look.color ?? setup.driver.colors.glow));
    const kart = new Kart(0, { ...setup, isPlayer: true });
    kart.pos.set(0, 0.25, 0);
    const view = new KartView(kart, this.group);
    await view.load();
    if (tk !== this.token) return;
    view.update(0.016, 0.25);
    this.turntable.add(view.root);
    view.root.position.set(0, 0.02, 0);
    view.root.rotation.y = 0.35;
    this.car = view;
    // Idle exhaust: a few soft puffs drifting up from behind the car.
    const box = new THREE.Box3().setFromObject(view.root);
    const n = 28;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: glowTex(), color: 0xcfd6ff, size: 0.32, transparent: true, opacity: 0.22, depthWrite: false }));
    pts.frustumCulled = false;
    this.turntable.add(pts);
    this.exhaust = { points: pts, life: new Float32Array(n).map(() => Math.random()), origin: new THREE.Vector3(0.35, box.min.y + 0.55, box.min.z + 0.1) };
    // Driver standing beside the car, idling.
    const g = await loadGLB(racerPath(setup.driver.model, false));
    if (tk !== this.token) return;
    const ch = cloneScene(g);
    paintRacer(ch, setup.driver.colors.paint, setup.driver.colors.accent);
    ch.scale.setScalar(1.15);
    ch.position.set(-2.3, 0, 1.0);
    ch.rotation.y = 0.75;
    this.turntable.add(ch);
    const mixer = new THREE.AnimationMixer(ch);
    const idle = g.animations.find((a) => a.name === 'idle');
    if (idle) mixer.clipAction(idle).play();
    this.mixers.push(mixer);
    this.focus.set(0, 0.75, 0);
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
    const pedestal = new THREE.MeshStandardMaterial({ color: 0x1e2f52, roughness: 0.35, metalness: 0.3 });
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

let glowTexCache: THREE.CanvasTexture | null = null;
function glowTex(): THREE.CanvasTexture {
  if (glowTexCache) return glowTexCache;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  glowTexCache = new THREE.CanvasTexture(c);
  return glowTexCache;
}
