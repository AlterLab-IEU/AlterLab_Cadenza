// Post-processing for the printed page: MSAA render, a soft vignette like light falling off a music desk, sRGB
// output, then a fixed paper tooth. No bloom, no aberration, no tone curve: paper must stay paper and ink must
// stay ink, and nothing on the page may pulse.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const DeskShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uVignette: { value: 0.07 },
    uShade: { value: new THREE.Color('#D9D0BC') },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform vec3 uShade;
    varying vec2 vUv;
    void main() {
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      vec2 c = vUv - vec2(0.5, 0.46);
      float v = smoothstep(0.32, 0.95, length(c * vec2(1.0, 1.3)));
      col = mix(col, col * uShade, v * uVignette * 4.0);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// Paper tooth in display space: a fixed pattern (it never animates, so it cannot shimmer), a little stronger in
// the light paper than in the ink.
const ToothShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uAmt: { value: 0.012 },
    uRes: { value: new THREE.Vector2(1, 1) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uAmt;
    uniform vec2 uRes;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec2 p = floor(vUv * uRes / 1.5);
      float n = (h(p) + h(floor(p / 3.0) + 7.0) * 0.6) / 1.6 - 0.5;
      float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
      gl_FragColor = vec4(c.rgb + n * uAmt * (0.35 + 0.65 * l), c.a);
    }
  `,
};

export type Quality = 'high' | 'medium' | 'low';

export class Post {
  readonly composer: EffectComposer;
  private desk: ShaderPass;
  private tooth: ShaderPass;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, quality: Quality) {
    const size = renderer.getSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: quality === 'high' ? 4 : quality === 'medium' ? 2 : 0,
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.desk = new ShaderPass(DeskShader);
    this.composer.addPass(this.desk);
    this.composer.addPass(new OutputPass());
    this.tooth = new ShaderPass(ToothShader);
    this.composer.addPass(this.tooth);
  }

  setQuality(q: Quality): void {
    const s = q === 'high' ? 4 : q === 'medium' ? 2 : 0;
    this.composer.renderTarget1.samples = s;
    this.composer.renderTarget2.samples = s;
    this.tooth.enabled = q !== 'low';
  }

  setSize(w: number, h: number, dpr: number): void {
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    (this.tooth.uniforms.uRes.value as THREE.Vector2).set(w * dpr, h * dpr);
  }

  /** Kept for the modes that ask for a flare on big moments: on paper nothing flares. */
  kick(_amount: number): void {}

  render(dt: number): void {
    this.composer.render(dt);
    void this.renderer;
  }
}
