// Wet-road reflections: the scene rendered mirrored in the ground plane under the camera (half resolution, HDR)
// and added onto the wet road, stretched into streaks and rippled by the asphalt's normal map — cars, lamps, neon
// and sky shimmer in the wet like in the key art. High quality only (it is a second render of the scene).
import * as THREE from 'three';

const BIAS = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class WetMirror {
  /** Height of the mirror plane (the road under the player). */
  planeY = 0;
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly cam = new THREE.PerspectiveCamera();
  private readonly matrix = new THREE.Matrix4();
  private readonly clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)];
  private readonly hidden: THREE.Object3D[] = [];
  private readonly size = new THREE.Vector2();
  private readonly look = new THREE.Vector3();

  constructor(private readonly scale = 0.5) {
    this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 0 });
    this.rt.texture.generateMipmaps = false;
  }

  /** Add the reflection to a road material (`wet` 0..1 sets how strongly the road mirrors). */
  attach(mat: THREE.MeshStandardMaterial, wet: number): void {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      prev.call(mat, shader, renderer);
      shader.uniforms.tReflect = { value: this.rt.texture };
      shader.uniforms.uReflMatrix = { value: this.matrix };
      shader.uniforms.uWet = { value: Math.min(1, wet) * 0.9 };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uReflMatrix;\nvarying vec4 vReflUv;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvReflUv = uReflMatrix * (modelMatrix * vec4(transformed, 1.0));');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tReflect;\nuniform float uWet;\nvarying vec4 vReflUv;')
        .replace('#include <opaque_fragment>', `{
          vec2 ruv = vReflUv.xy / vReflUv.w + vec2(normal.x, 0.0) * 0.035;
          // Lights smear towards the viewer on wet asphalt: a short vertical streak.
          vec3 refl = texture2D(tReflect, ruv).rgb * 0.38 + texture2D(tReflect, ruv - vec2(0.0, 0.012)).rgb * 0.27
            + texture2D(tReflect, ruv - vec2(0.0, 0.026)).rgb * 0.2 + texture2D(tReflect, ruv + vec2(0.0, 0.01)).rgb * 0.15;
          float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
          outgoingLight += refl * uWet * mix(0.2, 0.9, fres);
        }
        #include <opaque_fragment>`);
    };
    mat.customProgramCacheKey = () => `wetmirror${wet.toFixed(2)}`;
    mat.needsUpdate = true;
  }

  /** Objects left out of the reflection (the road itself). */
  hide(o: THREE.Object3D): void { this.hidden.push(o); }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const size = renderer.getDrawingBufferSize(this.size);
    const w = Math.max(16, Math.round(size.x * this.scale)), h = Math.max(16, Math.round(size.y * this.scale));
    if (this.rt.width !== w || this.rt.height !== h) this.rt.setSize(w, h);
    // Mirror the camera in the plane y = planeY.
    const y0 = this.planeY;
    camera.updateMatrixWorld();
    const pos = camera.getWorldPosition(new THREE.Vector3());
    const dir = camera.getWorldDirection(new THREE.Vector3());
    this.look.copy(pos).add(dir);
    pos.y = 2 * y0 - pos.y;
    this.look.y = 2 * y0 - this.look.y;
    this.cam.position.copy(pos);
    this.cam.up.set(0, 1, 0).applyQuaternion(camera.quaternion).multiply(new THREE.Vector3(1, -1, 1));
    this.cam.lookAt(this.look);
    this.cam.fov = camera.fov; this.cam.aspect = camera.aspect; this.cam.near = camera.near; this.cam.far = Math.min(camera.far, 420);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    this.matrix.copy(BIAS).multiply(this.cam.projectionMatrix).multiply(this.cam.matrixWorldInverse);
    // Render what stands above the plane, without the road and without refreshing the shadow maps.
    this.clip[0].constant = -y0;
    const vis = this.hidden.map((o) => o.visible);
    for (const o of this.hidden) o.visible = false;
    const prevClip = renderer.clippingPlanes, prevShadow = renderer.shadowMap.autoUpdate, prevRt = renderer.getRenderTarget();
    renderer.clippingPlanes = this.clip;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(scene, this.cam);
    renderer.setRenderTarget(prevRt);
    renderer.clippingPlanes = prevClip;
    renderer.shadowMap.autoUpdate = prevShadow;
    this.hidden.forEach((o, i) => { o.visible = vis[i]; });
  }

  dispose(): void { this.rt.dispose(); }
}
