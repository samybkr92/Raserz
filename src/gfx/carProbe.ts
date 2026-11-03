// Live reflection probe for the player's car (ultra): a small cube map of the world around the car, refreshed one
// face per frame, so the paint, glass and chrome mirror the real street, sky and rivals instead of a fixed sky.
import * as THREE from 'three';

export class CarProbe {
  private readonly rt = new THREE.WebGLCubeRenderTarget(160, { type: THREE.HalfFloatType });
  private readonly cube = new THREE.CubeCamera(0.8, 420, this.rt);
  private face = 0;
  private primed = false;

  /** `car` is hidden while the probe looks out from its roof. */
  constructor(private readonly car: THREE.Object3D) {}

  get texture(): THREE.CubeTexture { return this.rt.texture; }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    if (this.cube.coordinateSystem !== renderer.coordinateSystem) {
      // Orients the six face cameras (CubeCamera.update would do this; faces are rendered one by one here).
      this.cube.coordinateSystem = renderer.coordinateSystem;
      this.cube.updateCoordinateSystem();
    }
    this.cube.position.copy(this.car.position).setY(this.car.position.y + 1.1);
    this.cube.updateMatrixWorld(true);
    const prevRt = renderer.getRenderTarget(), prevShadow = renderer.shadowMap.autoUpdate, prevXr = renderer.xr.enabled;
    renderer.shadowMap.autoUpdate = false;
    renderer.xr.enabled = false;
    const vis = this.car.visible;
    this.car.visible = false;
    // The first frame fills all six faces; after that one face a frame keeps the cost to one small extra render.
    const faces = this.primed ? [this.face] : [0, 1, 2, 3, 4, 5];
    const cams = this.cube.children as THREE.PerspectiveCamera[];
    for (const f of faces) {
      renderer.setRenderTarget(this.rt, f);
      renderer.clear();
      renderer.render(scene, cams[f]);
    }
    this.face = (this.face + 1) % 6;
    this.primed = true;
    this.car.visible = vis;
    renderer.setRenderTarget(prevRt);
    renderer.shadowMap.autoUpdate = prevShadow;
    renderer.xr.enabled = prevXr;
    this.rt.texture.needsPMREMUpdate = true;
  }

  dispose(): void { this.rt.dispose(); }
}
