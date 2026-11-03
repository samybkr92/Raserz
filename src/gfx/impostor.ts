// Realistic trees as impostors: CC0 Poly Haven trees baked from 8 directions (tools/blender/impostor.py) and drawn
// as camera-facing cards, one instanced draw per tree kind. Each card turns to face the camera around its trunk and
// shows the baked view nearest to the camera's direction relative to the tree's own heading.
import * as THREE from 'three';

export interface ImpostorDef {
  /** Side of the square baked frame, metres (the tree's foot sits on the bottom edge). */
  frame: number;
  /** Real height of the baked tree, metres. */
  height: number;
}

/** Bake output (IMPOSTOR name height width frame). */
export const IMPOSTORS: Record<string, ImpostorDef> = {
  jacaranda: { frame: 24.91, height: 19.47 },
  small: { frame: 4.65, height: 4.56 },
  island: { frame: 4.29, height: 3.41 },
};

export interface TreeSpot { x: number; y: number; z: number; yaw: number; height: number }

const VIEWS = 8;
const loader = new THREE.TextureLoader();
const textures = new Map<string, THREE.Texture>();

function strip(name: string): THREE.Texture {
  let t = textures.get(name);
  if (!t) {
    t = loader.load(`${import.meta.env.BASE_URL ?? './'}models/hero/impostor_${name}.webp`);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    textures.set(name, t);
  }
  return t;
}

/** One instanced mesh of `name` trees at `spots` (each scaled to its own height). */
export function impostorTrees(name: string, spots: TreeSpot[]): THREE.InstancedMesh {
  const def = IMPOSTORS[name];
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.translate(0, 0.5, 0);
  const yaw = new Float32Array(spots.length);
  const mat = new THREE.MeshStandardMaterial({
    map: strip(name), alphaTest: 0.5, alphaToCoverage: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide,
    color: new THREE.Color(0.9, 0.9, 0.9),
  });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aYaw;
        vec3 impCentre() { return (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; }
        vec2 impFacing(vec3 c) { vec2 d = cameraPosition.xz - c.xz; return length(d) > 1e-4 ? normalize(d) : vec2(0.0, 1.0); }`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        {
          vec2 f = impFacing(impCentre());
          float ang = atan(f.x, f.y) - aYaw;
          float idx = mod(floor(ang / (6.2831853 / ${VIEWS}.0) + 0.5), ${VIEWS}.0);
          vMapUv.x = (vMapUv.x + idx) / ${VIEWS}.0;
        }`)
      .replace('#include <normal_vertex>', `#include <normal_vertex>
        {
          // Lit as a soft rounded crown: half towards the camera, half up to the sky.
          vec2 f = impFacing(impCentre());
          vNormal = normalize(mat3(viewMatrix) * normalize(vec3(f.x, 0.0, f.y) * 0.6 + vec3(0.0, 0.8, 0.0)));
        }`)
      .replace('#include <project_vertex>', `{
          vec3 c = impCentre();
          float s = length((modelMatrix * instanceMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
          vec2 f = impFacing(c);
          vec3 right = vec3(f.y, 0.0, -f.x);
          vec3 wp = c + right * transformed.x * s + vec3(0.0, transformed.y * s, 0.0);
          vec4 mvPosition = viewMatrix * vec4(wp, 1.0);
          gl_Position = projectionMatrix * mvPosition;
        `)
      // close the block opened above after the fog/clip chunks that use mvPosition
      .replace('#include <fog_vertex>', '#include <fog_vertex>\n}');
  };
  mat.customProgramCacheKey = () => 'raserz-impostor';
  const mesh = new THREE.InstancedMesh(geo, mat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  spots.forEach((t, i) => {
    const s = def.frame * (t.height / def.height);
    m.compose(p.set(t.x, t.y, t.z), q, sc.set(s, s, s));
    mesh.setMatrixAt(i, m);
    yaw[i] = t.yaw;
  });
  geo.setAttribute('aYaw', new THREE.InstancedBufferAttribute(yaw, 1));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  // Instances spread over the whole city: cull by the bounds of all of them, not the unit card.
  mesh.frustumCulled = false;
  return mesh;
}
