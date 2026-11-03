// Minimal typings for n8ao (ships JavaScript only): the parts the post stack uses.
declare module 'n8ao' {
  import type * as THREE from 'three';
  import { Pass } from 'postprocessing';
  export class N8AOPostPass extends Pass {
    constructor(scene: THREE.Scene, camera: THREE.Camera, width?: number, height?: number);
    configuration: {
      aoRadius: number; distanceFalloff: number; intensity: number; color: THREE.Color; halfRes: boolean;
      depthAwareUpsampling: boolean; aoSamples: number; denoiseSamples: number; denoiseRadius: number; gammaCorrection: boolean;
    };
    setQualityMode(mode: 'Performance' | 'Low' | 'Medium' | 'High' | 'Ultra'): void;
    dispose(): void;
  }
}
