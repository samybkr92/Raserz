// Photo mode: the race stays frozen while a free camera orbits the player's car. Drag, arrows or the right stick
// turn it, wheel or Q / E zoom, Enter saves a PNG of the frame (HUD hidden), Esc goes back to the pause menu.
import * as THREE from 'three';

export class PhotoMode {
  active = false;
  /** Set to grab the next rendered frame. */
  shot = false;
  private yaw = 0;
  private pitch = 0.22;
  private dist = 7.5;
  private height = 1;
  private keys = new Set<string>();
  private drag: { x: number; y: number } | null = null;
  private readonly target = new THREE.Vector3();

  private readonly onKey = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (e.type === 'keydown') this.keys.add(k); else this.keys.delete(k);
  };
  private readonly onDown = (e: PointerEvent) => { this.drag = { x: e.clientX, y: e.clientY }; };
  private readonly onMove = (e: PointerEvent) => {
    if (!this.drag) return;
    this.yaw -= (e.clientX - this.drag.x) * 0.006;
    this.pitch += (e.clientY - this.drag.y) * 0.005;
    this.drag = { x: e.clientX, y: e.clientY };
  };
  private readonly onUp = () => { this.drag = null; };
  private readonly onWheel = (e: WheelEvent) => { this.dist *= Math.exp(e.deltaY * 0.0012); };

  constructor(private readonly canvas: HTMLCanvasElement) {}

  enter(heading: number): void {
    if (this.active) return;
    this.active = true;
    this.yaw = heading + Math.PI * 0.8;
    this.pitch = 0.22;
    this.dist = 7.5;
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    this.canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointermove', this.onMove);
    window.addEventListener('pointerup', this.onUp);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: true });
    document.body.classList.add('photo');
  }

  exit(): void {
    if (!this.active) return;
    this.active = false;
    this.keys.clear();
    this.drag = null;
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    this.canvas.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    document.body.classList.remove('photo');
  }

  /** Place the camera on its orbit around the car. */
  apply(cam: THREE.PerspectiveCamera, car: THREE.Vector3, dt: number, stick: { x: number; y: number }): void {
    const k = this.keys;
    const turn = (k.has('arrowleft') || k.has('a') ? 1 : 0) - (k.has('arrowright') || k.has('d') ? 1 : 0) - stick.x;
    const tilt = (k.has('arrowup') || k.has('w') ? 1 : 0) - (k.has('arrowdown') || k.has('s') ? 1 : 0) - stick.y;
    const zoom = (k.has('e') ? -1 : 0) + (k.has('q') ? 1 : 0);
    this.yaw += turn * 1.6 * dt;
    this.pitch += tilt * 1.1 * dt;
    this.dist *= Math.exp(zoom * 1.2 * dt);
    this.pitch = THREE.MathUtils.clamp(this.pitch, -0.05, 1.35);
    this.dist = THREE.MathUtils.clamp(this.dist, 2.6, 40);
    this.target.copy(car).y += this.height;
    const c = Math.cos(this.pitch);
    cam.position.set(
      this.target.x + Math.sin(this.yaw) * c * this.dist,
      this.target.y + Math.sin(this.pitch) * this.dist,
      this.target.z + Math.cos(this.yaw) * c * this.dist,
    );
    cam.lookAt(this.target);
    if (cam.fov !== 42) { cam.fov = 42; cam.updateProjectionMatrix(); }
  }

  /** Save the frame that was just drawn (call straight after rendering, in the same task). */
  save(canvas: HTMLCanvasElement): void {
    this.shot = false;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `raserz-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }, 'image/png');
  }
}
