// The stage: renderer, scene, camera rig and the render loop. Modes draw into the highway, keyboard, fx and
// world each frame; the stage composes and renders.

import * as THREE from 'three';
import { Highway } from './highway';
import { Keyboard3D } from './keyboard3d';
import { KeyLayout, WHITE_LEN } from './layout';
import { Fx } from './fx';
import { Environment } from './environment';
import { LabelPool, DISPLAY_FONT, MUSIC_FONT } from './labels';
import { Post, type Quality } from './post';
import { damp } from '../core/math';
import { PALETTE } from '../core/palette';

const BASE_FOV = 38;
const ARCADE_FOV = 30;

export type CameraMode = 'highway' | 'orbit' | 'arcade' | 'session';

/** Stage colours from the edition: ink, red pencil, blue pencil. */
export const TONES = {
  brass: new THREE.Color(PALETTE.redDeep),
  ivory: new THREE.Color(PALETTE.ink),
  felt: new THREE.Color(PALETTE.red),
  verdigris: new THREE.Color(PALETTE.blue),
};

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.1, 400);
  private viewH = 900;
  readonly highway: Highway;
  readonly keyboard: Keyboard3D;
  readonly env: Environment;
  readonly fx = new Fx();
  /** Chord symbols and other words on the page. */
  readonly labels = new LabelPool({ px: 76, weight: 560, italic: true, color: PALETTE.ink, font: DISPLAY_FONT });
  /** Fingering numbers beside the noteheads. */
  readonly fingers = new LabelPool({ px: 64, weight: 640, italic: true, color: PALETTE.ink, font: DISPLAY_FONT, pad: 6 });
  /** Dynamics and bar numbers, engraved in the margin. */
  readonly marks = new LabelPool({ px: 72, weight: 400, color: PALETTE.ink, font: MUSIC_FONT, pad: 10 });
  readonly margin = new LabelPool({ px: 56, weight: 500, italic: true, color: PALETTE.graphite, font: DISPLAY_FONT, pad: 6 });
  readonly world = new THREE.Group();
  layout: KeyLayout;
  private post: Post;
  private mode: CameraMode = 'orbit';
  private cx = 0;
  private span = 30;
  private targetCx = 0;
  private targetSpan = 30;
  private orbitT = 0;
  private camPos = new THREE.Vector3(0, 9, 26);
  private camLook = new THREE.Vector3(0, 0, -12);
  private pulse = 0;
  private energy = 0;
  private energyTarget = 0;
  private shakeAmt = 0;
  private last = performance.now();
  private time = 0;
  private onFrame: ((dt: number, now: number) => void) | null = null;
  private running = false;
  private dpr = 1;
  private quality: Quality;
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  /** Accessibility: no shake, no aberration flares, no camera sway. */
  reduceMotion = false;
  /**
   * The camera never moves: no orbit on the menus, no sway, no shake, no following the hands. The whole keyboard
   * stays framed, and a change of view (menu, song, game) is a cut, not a move.
   */
  lockCamera = false;

  constructor(canvas: HTMLCanvasElement, lo: number, hi: number, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    // Paper and ink are flat colours: no tone curve, so the page renders as the palette says.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const fogColor = new THREE.Color(PALETTE.fog);
    this.scene.background = fogColor;
    const fog = { color: fogColor, density: 0.009 };
    this.layout = new KeyLayout(lo, hi);
    this.highway = new Highway(this.layout, fog);
    this.keyboard = new Keyboard3D(this.layout);
    this.env = new Environment(this.renderer, this.scene, fog, TONES);
    this.env.setWidth(this.layout.width);
    this.scene.add(this.env.group, this.highway.group, this.keyboard.group, this.fx.group, this.labels.group, this.fingers.group, this.marks.group, this.margin.group, this.world);
    this.post = new Post(this.renderer, this.scene, this.camera, quality);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setRange(lo: number, hi: number): void {
    this.layout = new KeyLayout(lo, hi);
    this.highway.setLayout(this.layout);
    this.keyboard.setLayout(this.layout);
    this.env.setWidth(this.layout.width);
  }

  setQuality(q: Quality): void {
    this.quality = q;
    this.post.setQuality(q);
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const maxDpr = this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.25 : 1;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post.setSize(w, h, this.dpr);
    this.viewH = h;
    this.fx.setScale((h * this.dpr * this.camera.zoom) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))));
  }

  setCameraMode(m: CameraMode): void {
    this.mode = m;
  }

  /** Frame a MIDI range on the keyboard (the camera eases there). */
  focus(lo: number, hi: number, minSpan = 15): void {
    if (this.lockCamera) return this.focusAll();
    const xl = this.layout.x(Math.max(this.layout.lo, lo));
    const xh = this.layout.x(Math.min(this.layout.hi, hi));
    const span = Math.max(minSpan, xh - xl + 5);
    this.targetSpan = Math.min(span, this.layout.width + 3);
    const half = this.targetSpan / 2;
    const c = (xl + xh) / 2;
    const lim = Math.max(0, this.layout.width / 2 - half + 1.5);
    this.targetCx = Math.max(-lim, Math.min(lim, c));
  }

  focusAll(): void {
    this.targetSpan = this.layout.width + 3;
    this.targetCx = 0;
  }

  beat(strength: number): void {
    this.pulse = Math.max(this.pulse, strength);
  }

  /** Overall excitement, 0..1. Eased (fast-ish up, slow down) so lights never jump with a note or a miss. */
  setEnergy(e: number): void {
    this.energyTarget = Math.max(0, Math.min(1, e));
  }

  shake(a: number): void {
    if (!this.reduceMotion && !this.lockCamera) this.shakeAmt = Math.min(1, this.shakeAmt + a);
  }

  kick(a: number): void {
    if (!this.reduceMotion) this.post.kick(a);
  }

  /** Drop every cached label texture (after web fonts arrive, so labels redraw in the real faces). */
  clearLabels(): void {
    for (const p of [this.labels, this.fingers, this.marks, this.margin]) p.clear();
  }

  /**
   * Compile every material and upload the pencil and label textures up front, so the first hit, miss or label of a
   * run never stalls a frame. Renders one frame with a sample of each to the post chain.
   */
  warmUp(): void {
    this.fx.mark('tick', 0, -50, 0, 0.1, PALETTE.blue, 0.001);
    this.fx.mark('circle', 0, -50, 0, 0.1, PALETTE.red, 0.001);
    this.fx.mark('dash', 0, -50, 0, 0.1, PALETTE.graphite, 0.001);
    this.labels.begin();
    this.fingers.begin();
    this.marks.begin();
    this.margin.begin();
    for (let f = 1; f <= 5; f++) this.fingers.push(String(f), 0, -50, 0, 0.1);
    for (const d of ['\uE520', '\uE521', '\uE522', '\uE52C', '\uE52D', '\uE52F']) this.marks.push(d, 0, -50, 0, 0.1);
    this.labels.end();
    this.fingers.end();
    this.marks.end();
    this.margin.end();
    this.renderer.compile(this.scene, this.camera);
    this.post.render(0);
  }

  project(v: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight, visible: p.z < 1 };
  }

  start(onFrame: (dt: number, now: number) => void): void {
    this.onFrame = onFrame;
    if (this.running) return;
    this.running = true;
    const loop = () => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.frame(dt, now);
    };
    requestAnimationFrame(loop);
  }

  private frame(dt: number, now: number): void {
    this.time += dt;
    this.highway.begin();
    this.keyboard.begin();
    this.labels.begin();
    this.fingers.begin();
    this.marks.begin();
    this.margin.begin();
    this.onFrame?.(dt, now);
    this.pulse *= Math.exp(-dt * 7);
    const er = this.energyTarget > this.energy ? 1.2 : 0.45;
    this.energy += (this.energyTarget - this.energy) * (1 - Math.exp(-dt * er));
    this.highway.setPulse(this.pulse);
    this.keyboard.setRailPulse(this.pulse);
    this.highway.end(dt, this.time);
    this.keyboard.update(dt);
    this.labels.end();
    this.fingers.end();
    this.marks.end();
    this.margin.end();
    this.fx.update(dt);
    this.env.update(dt, this.time, this.energy);
    this.updateCamera(dt);
    this.post.render(dt);
  }

  private updateCamera(dt: number): void {
    // The training games use a longer lens from further back: the far end of the highway sits higher in the frame
    // and targets lose less size with distance, so they can be read the moment they appear.
    const still = this.lockCamera;
    const fovT = this.mode === 'arcade' ? ARCADE_FOV : BASE_FOV;
    if (Math.abs(this.camera.fov - fovT) > 0.01) {
      this.camera.fov = still || Math.abs(this.camera.fov - fovT) < 0.02 ? fovT : damp(this.camera.fov, fovT, 3, dt);
      this.camera.updateProjectionMatrix();
    }
    if (still) {
      // held on the whole keyboard, whatever was framed when the lock went on or the range changed
      this.focusAll();
      this.cx = this.targetCx;
      this.span = this.targetSpan;
    } else {
      this.cx = damp(this.cx, this.targetCx, 2.2, dt);
      this.span = damp(this.span, this.targetSpan, 1.6, dt);
    }
    const s = this.span;
    const pos = this.v1;
    const look = this.v2;
    const t = this.reduceMotion || still ? 0 : this.time;
    if (this.mode === 'orbit') {
      if (!still) this.orbitT += dt * (this.reduceMotion ? 0.015 : 0.05);
      const a = still ? 0 : Math.sin(this.orbitT) * 0.55;
      const r = 24;
      pos.set(Math.sin(a) * r, 6.5 + Math.sin(t * 0.13) * 0.8, 6 + Math.cos(a) * r);
      look.set(Math.sin(a) * 4, 0.5, -10);
    } else {
      // Solved by projection for spans 15 to 38: the case front lands at about 84% of frame height (clear of
      // the phrase strip), the hit line near 60%, the far end of the highway near the top.
      const sway = Math.sin(t * 0.17) * 0.08;
      if (this.mode === 'arcade') {
        // Solved for spans 20 to 38 at 30 degrees: the case front at about 84% of frame height, the keyboard's ends
        // 7.5% in from the sides, and room above the far end for Updraft's highest gate (y 9.5) as it appears.
        pos.set(this.cx + sway, -6.13 + s * 0.833, 6.12 + s * 0.965);
        look.set(this.cx, 1.96, -s * 0.405);
      } else {
        pos.set(this.cx + sway, 3.9 + s * 0.4, 17.1 + s * 0.39);
        look.set(this.cx, 0.55, -s * 0.18);
      }
    }
    if (still) {
      this.camPos.copy(pos);
      this.camLook.copy(look);
      this.shakeAmt = 0;
    } else {
      this.camPos.x = damp(this.camPos.x, pos.x, 3, dt);
      this.camPos.y = damp(this.camPos.y, pos.y, 3, dt);
      this.camPos.z = damp(this.camPos.z, pos.z, 3, dt);
      this.camLook.x = damp(this.camLook.x, look.x, 3, dt);
      this.camLook.y = damp(this.camLook.y, look.y, 3, dt);
      this.camLook.z = damp(this.camLook.z, look.z, 3, dt);
    }
    this.shakeAmt *= Math.exp(-dt * 8);
    const sh = this.shakeAmt * 0.18;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * sh, this.camPos.y + (Math.random() - 0.5) * sh, this.camPos.z);
    this.camera.lookAt(this.camLook);
    // The front corners are nearer the lens than the strike line. Fit both into the viewport, even for
    // 52 white keys or a narrow window. A moving camera can still zoom in on a smaller span of notes.
    const camera = this.camera;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    let zoom = 1;
    if (still || this.mode !== 'orbit') {
      camera.updateMatrixWorld();
      const full = this.targetSpan === this.layout.width + 3;
      const center = full ? 0 : this.cx;
      const halfWidth = (full ? this.targetSpan : s) / 2 - 0.6;
      for (const side of [-1, 1]) {
        const edge = this.v1.set(center + side * halfWidth, 0.5, WHITE_LEN + 1.1).applyMatrix4(camera.matrixWorldInverse);
        zoom = Math.min(zoom, Math.max(0.1, -edge.z * tan * camera.aspect * 0.98 / Math.abs(edge.x)));
      }
    }
    if (Math.abs(camera.zoom - zoom) > 0.0001) {
      camera.zoom = zoom;
      // Anchor the keys in the lower part of the frame, below the lesson card.
      camera.setViewOffset(camera.aspect, 1, 0, -0.23 * (1 - zoom), camera.aspect, 1);
    }
    this.fx.setScale((this.viewH * this.dpr * camera.zoom) / (2 * tan));
  }
}
