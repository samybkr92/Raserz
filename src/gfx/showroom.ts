// 3D menu backdrops: garage turntable studio, trophy hall, and track flyover.
import * as THREE from 'three';
import { Kart } from '../game/kart';
import type { KartSetup } from '../game/kart';
import { KartView } from './kartView';
import { loadGLB, cloneScene } from './assets';
import type { Profile } from '../core/profile';
import type { Palette } from '../data/tracks';
import { Track } from '../game/track';
import { trackById } from '../data/tracks';
import { buildTrackView } from './trackView';
import { SECTIONS } from '../data/campaign';

export const STUDIO: Palette = {
  skyTop: 0x1a1446, skyHorizon: 0x6a3fa8, fog: 0x2a1a5a, sun: 0xfff0e0, sunIntensity: 3.2, ground: 0x3a2a6a, ground2: 0x2a1a4a,
  shoulder: 0x3a2a6a, road: 0x2a2a3a, line: 0xffffff, curbA: 0xffffff, curbB: 0xffffff, wall: 0xffffff, water: 0x2a4a8a, ambient: 0xc8b4ff,
};

export class Showroom {
  readonly group = new THREE.Group();
  mode: 'garage' | 'archive' | 'track' | 'none' = 'none';
  focus = new THREE.Vector3(0, 0.8, 0);
  private car: KartView | null = null;
  private turntable = new THREE.Group();
  private mixers: THREE.AnimationMixer[] = [];
  private trackCache = new Map<string, THREE.Group>();
  private token = 0;
  trackId: string | null = null;
  palette: Palette = STUDIO;

  private clear(): void {
    this.car?.dispose();
    this.car = null;
    this.mixers = [];
    this.group.clear();
    this.turntable = new THREE.Group();
  }

  private studioFloor(): void {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    const gr = g.createRadialGradient(256, 256, 20, 256, 256, 256);
    gr.addColorStop(0, '#5a4aa0'); gr.addColorStop(0.6, '#2a1f5a'); gr.addColorStop(1, '#140f30');
    g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25, metalness: 0.4 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.4, 0.25, 64), new THREE.MeshStandardMaterial({ color: 0x2b2550, roughness: 0.2, metalness: 0.6 }));
    disc.position.y = 0.12;
    disc.receiveShadow = true;
    this.turntable.add(disc);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(4.35, 0.06, 8, 96), new THREE.MeshBasicMaterial({ color: 0xff4f8b, toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.25;
    this.turntable.add(ring);
    this.group.add(this.turntable);
    for (let i = 0; i < 6; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9, 0.25), new THREE.MeshBasicMaterial({ color: i % 2 ? 0x3ff2ff : 0xff4f8b, toneMapped: false }));
      const a = (i / 6) * Math.PI * 2;
      bar.position.set(Math.cos(a) * 18, 4.5, Math.sin(a) * 18);
      this.group.add(bar);
    }
  }

  async garage(setup: KartSetup): Promise<void> {
    const tk = ++this.token;
    this.clear();
    this.mode = 'garage';
    this.palette = STUDIO;
    this.studioFloor();
    const kart = new Kart(0, { ...setup, isPlayer: true });
    kart.pos.set(0, 0.25, 0);
    const view = new KartView(kart, this.group);
    await view.load();
    if (tk !== this.token) return;
    view.update(0.016, 0.25);
    this.turntable.add(view.root);
    view.root.position.set(0, 0.25, 0);
    this.car = view;
    // Driver standing beside the car, idling.
    const g = await loadGLB(`chars/${setup.driver.model}.glb`);
    if (tk !== this.token) return;
    const ch = cloneScene(g);
    ch.scale.setScalar(2.6);
    ch.position.set(3.2, 0.25, 1.2);
    ch.rotation.y = -0.6;
    this.turntable.add(ch);
    const mixer = new THREE.AnimationMixer(ch);
    const idle = g.animations.find((a) => a.name === 'idle');
    if (idle) mixer.clipAction(idle).play();
    this.mixers.push(mixer);
    this.focus.set(0, 1, 0);
  }

  async archive(p: Profile): Promise<void> {
    ++this.token;
    this.clear();
    this.mode = 'archive';
    this.palette = { ...STUDIO, skyTop: 0x140c2a, skyHorizon: 0x4a2a6a };
    this.studioFloor();
    const gold = new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 1, roughness: 0.18 });
    const silver = new THREE.MeshStandardMaterial({ color: 0xd8dde8, metalness: 1, roughness: 0.15 });
    const ghost = new THREE.MeshStandardMaterial({ color: 0x1a1430, metalness: 0.2, roughness: 0.6, transparent: true, opacity: 0.55 });
    const pedestal = new THREE.MeshStandardMaterial({ color: 0x2b2550, roughness: 0.3, metalness: 0.4 });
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
      const a = (i / items.length) * Math.PI * 2;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, 1.2, 24), pedestal);
      const holder = new THREE.Group();
      holder.position.set(Math.cos(a) * 7, 0, Math.sin(a) * 7);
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
      d.position.set(-4.75 + (i % 10) * 1.05, 2.2 + Math.floor(i / 10) * 1.1, -12);
      this.group.add(d);
    });
    this.focus.set(0, 1.5, 0);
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
    for (const m of this.mixers) m.update(dt);
    if (this.mode === 'garage') this.turntable.rotation.y += dt * 0.35;
    this.group.traverse((o) => { if (o.userData.spin) o.rotation.y += dt * 0.6; });
    if (this.car) this.car.update(dt, 0.25);
  }
}
