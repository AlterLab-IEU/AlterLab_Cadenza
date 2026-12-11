// The space around the highway: a flat, even light like a music desk under a window, and nothing else. The page
// is the scene; there is no horizon glow, no dust and no light show. The band is shown in the interface instead.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { BandPart } from '../audio/band';

export interface StageTones {
  brass: THREE.Color;
  ivory: THREE.Color;
  felt: THREE.Color;
  verdigris: THREE.Color;
}

export class Environment {
  readonly group = new THREE.Group();
  /** Band activity per part, 0..1, eased; read by the interface for its quiet level marks. */
  readonly band: Record<BandPart, number> = { drums: 0, bass: 0, pad: 0 } as Record<BandPart, number>;
  private bandTarget: Record<string, number> = {};
  private bandOn = false;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, _fog: { color: THREE.Color; density: number }, _t: StageTones) {
    // A dim room for the few lit materials (arcade targets); the page itself is unlit.
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.35;
    pmrem.dispose();
    this.group.add(new THREE.HemisphereLight('#fffaf0', '#d8cfbd', 1.1));
    const key = new THREE.DirectionalLight('#fffaf2', 1.0);
    key.position.set(-6, 18, 12);
    this.group.add(key);
  }

  setWidth(_width: number): void {}

  showBand(v: boolean): void {
    this.bandOn = v;
  }

  get bandVisible(): boolean {
    return this.bandOn;
  }

  bandHit(part: BandPart, strength: number): void {
    this.bandTarget[part] = Math.max(this.bandTarget[part] ?? 0, Math.min(1, strength));
  }

  update(dt: number, _time: number, _energy: number): void {
    for (const k of Object.keys(this.band) as BandPart[]) {
      const t = this.bandTarget[k] ?? 0;
      this.band[k] += (t - this.band[k]) * (1 - Math.exp(-dt * 12));
      this.bandTarget[k] = t * Math.exp(-dt * (k === 'pad' ? 1.0 : 2.6));
    }
  }
}
