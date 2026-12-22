// The keyboard as a line engraving: paper-white keys with ink outlines, solid ink sharps with a paper highlight,
// hatched key fronts, and a hatched key slip behind them where the highway's double barline ends. Keys pressed
// take a blue-pencil hatch, keys asked for take graphite shading, a wrong key takes red pencil. In a jam the keys of
// the scale carry a teacher's mark: an ink ring with the note's name or degree, filled on the tonic.

import * as THREE from 'three';
import { BLACK_LEN, BLACK_W, KeyLayout, WHITE_GAP, WHITE_LEN, WHITE_W } from './layout';
import { canvasTexture, textCanvas, UI_FONT } from './labels';
import { noteName, pc } from '../music/theory';
import { PALETTE } from '../core/palette';

const INK_VERT = /* glsl */ `
  varying vec3 vLocal;
  varying vec3 vN;
  void main() {
    vLocal = position;
    vN = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const INK_FRAG = /* glsl */ `
  uniform vec3 uHalf;
  uniform vec3 uFill;
  uniform vec3 uInk;
  uniform vec3 uPaper;
  uniform vec3 uTint;
  uniform float uTintAmt;
  uniform float uWash;
  uniform float uBlack;
  uniform float uFrontHatch;
  uniform float uLine;
  varying vec3 vLocal;
  varying vec3 vN;
  float lineAA(float d, float hw) {
    float px = max(fwidth(d), 1e-4);
    float w = max(hw, px * 0.6);
    return (1.0 - smoothstep(w - px * 0.5, w + px * 0.5, d)) * min(1.0, hw / (px * 0.6));
  }
  void main() {
    vec3 an = abs(vN);
    vec2 q;
    vec2 h;
    if (an.y > 0.5) { q = vLocal.xz; h = uHalf.xz; }
    else if (an.z > 0.5) { q = vLocal.xy; h = uHalf.xy; }
    else { q = vLocal.zy; h = uHalf.zy; }
    vec2 d = h - abs(q);
    float e = min(d.x, d.y);
    float outline = lineAA(e, uLine);
    vec3 col = uFill;
    // Engraved shading: hatching on the faces turned away from the light.
    float front = step(0.5, vN.z);
    float side = step(0.5, an.x);
    // Hatching fades to its mean tone as its period nears the pixel size, so it cannot alias into shimmer
    // while the camera drifts or a key goes down.
    float ha = (vLocal.x + vLocal.y + vLocal.z) * 11.0;
    float hb = (vLocal.x - vLocal.y - vLocal.z) * 11.0;
    float hk = 1.0 - smoothstep(0.18, 0.36, max(fwidth(ha), fwidth(hb)));
    float hat = mix(0.24, lineAA(abs(fract(ha) - 0.5), 0.12), hk);
    col = mix(col, uInk, hat * (front * uFrontHatch * 0.55 + side * (1.0 - uBlack) * 0.25));
    if (uBlack > 0.5 && vN.y > 0.5) {
      // A sharp's top: solid ink with a thin paper highlight along its length, as engravers cut it.
      float hl = lineAA(abs(vLocal.x + uHalf.x * 0.45), 0.018) * smoothstep(uHalf.z, uHalf.z * 0.2, abs(vLocal.z));
      col = mix(col, uPaper, hl * 0.75);
    }
    if (uTintAmt > 0.001) {
      float cross = max(hat, mix(0.24, lineAA(abs(fract(hb) - 0.5), 0.12), hk));
      float top = step(0.5, vN.y);
      // a pencil hatch for a key held or asked for; a flat wash, no hatch, for the keys of a scale
      float shade = mix(uBlack > 0.5 ? 0.55 : (0.18 + 0.62 * cross), 1.0, uWash);
      col = mix(col, uTint, uTintAmt * shade * mix(0.6, 1.0, top));
    }
    col = mix(col, uInk, outline);
    gl_FragColor = vec4(col, 1.0);
  }
`;

interface InkOpts {
  fill: THREE.Color;
  half: THREE.Vector3;
  black?: boolean;
  frontHatch?: number;
  line?: number;
}

export function inkMaterial(o: InkOpts): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: INK_VERT,
    fragmentShader: INK_FRAG,
    uniforms: {
      uHalf: { value: o.half },
      uFill: { value: o.fill },
      uInk: { value: new THREE.Color(PALETTE.ink) },
      uPaper: { value: new THREE.Color(PALETTE.paperBright) },
      uTint: { value: new THREE.Color(0, 0, 0) },
      uTintAmt: { value: 0 },
      uWash: { value: 0 },
      uBlack: { value: o.black ? 1 : 0 },
      uFrontHatch: { value: o.frontHatch ?? 0 },
      uLine: { value: o.line ?? 0.016 },
    },
  });
}

function inkBox(w: number, h: number, d: number, fill: string, frontHatch = 0, line = 0.02): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), inkMaterial({ fill: new THREE.Color(fill), half: new THREE.Vector3(w / 2, h / 2, d / 2), frontHatch, line }));
}

interface Key {
  midi: number;
  black: boolean;
  pivot: THREE.Group;
  mat: THREE.ShaderMaterial;
  press: number;
  pressed: boolean;
  tint: THREE.Color;
  tintAmt: number;
  tintTarget: THREE.Color;
  tintTargetAmt: number;
  /** 0 a pencil hatch, 1 a flat wash; and what was asked for this frame. */
  wash: number;
  washTarget: number;
  /** The printed name on a white key (labels setting), hidden while a mark sits there. */
  label?: THREE.Mesh;
}

/**
 * A mark printed on a key top: `scale` an ink ring, `tonic` a filled disc. `inChord` adds a blue rule
 * under it: the band's chord holds this note now.
 */
export interface KeyMark {
  midi: number;
  text: string;
  style: 'scale' | 'tonic';
  inChord?: boolean;
}

const MARK_PX = 128;
const MARK_H = 160;
/** Mark diameters on a white and a black key top (key widths 0.86 and 0.56): the sharp's fills its width. */
const MARK_D = { white: 0.66, black: 0.52 };

function markCanvas(m: KeyMark, black: boolean): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = MARK_PX;
  c.height = MARK_H;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const r = MARK_PX / 2;
  const cx = r;
  const cy = r;
  const lw = 9;
  g.beginPath();
  g.arc(cx, cy, r - lw / 2 - 1, 0, Math.PI * 2);
  if (m.style === 'tonic') {
    g.fillStyle = black ? PALETTE.paperBright : PALETTE.ink;
    g.fill();
  } else {
    // paper inside the ring so the name reads over the key's own hatching (ink inside it on a sharp)
    g.fillStyle = black ? PALETTE.ink : PALETTE.paperBright;
    g.fill();
    g.lineWidth = lw;
    g.strokeStyle = black ? PALETTE.paperBright : PALETTE.ink;
    g.stroke();
  }
  if (m.text) {
    let px = m.text.length <= 1 ? 66 : m.text.length === 2 ? 56 : 46;
    const font = (n: number) => `700 ${n}px ${UI_FONT}`;
    g.font = font(px);
    while (px > 30 && g.measureText(m.text).width > MARK_PX * 0.68) g.font = font((px -= 2));
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = (m.style === 'tonic') !== black ? PALETTE.paperBright : PALETTE.ink;
    g.fillText(m.text, cx, cy + px * 0.05);
  }
  if (m.inChord) {
    // a blue pencil rule under the ring: this note is in the chord the band is playing now
    g.fillStyle = PALETTE.blue;
    g.fillRect(MARK_PX * 0.24, MARK_PX + 14, MARK_PX * 0.52, 12);
  }
  return c;
}

export const WHITE_TOP = 0.26;
export const BLACK_TOP = 0.78;

const BLUE = new THREE.Color(PALETTE.blue);
const GRAPHITE = new THREE.Color(PALETTE.graphite);

export class Keyboard3D {
  readonly group = new THREE.Group();
  private keys = new Map<number, Key>();
  private whiteGeo: THREE.BufferGeometry;
  private blackGeo: THREE.BufferGeometry;
  private labelMode: 'off' | 'c' | 'all' = 'c';
  private marks: KeyMark[] = [];
  private markSig = '';
  private markMeshes = new Map<number, THREE.Mesh>();
  private markTex = new Map<string, THREE.CanvasTexture>();
  private markGeo = {
    white: new THREE.PlaneGeometry(MARK_D.white, (MARK_D.white * MARK_H) / MARK_PX),
    black: new THREE.PlaneGeometry(MARK_D.black, (MARK_D.black * MARK_H) / MARK_PX),
  };
  layout: KeyLayout;

  constructor(layout: KeyLayout, _accent?: THREE.Color) {
    this.layout = layout;
    this.whiteGeo = new THREE.BoxGeometry(WHITE_W - WHITE_GAP * 2, 0.9, WHITE_LEN);
    this.blackGeo = new THREE.BoxGeometry(BLACK_W, 0.72, BLACK_LEN);
    this.build();
  }

  setLabels(mode: 'off' | 'c' | 'all'): void {
    if (mode === this.labelMode) return;
    this.labelMode = mode;
    this.build();
  }

  setLayout(layout: KeyLayout): void {
    this.layout = layout;
    this.build();
  }

  private build(): void {
    for (const child of [...this.group.children]) this.group.remove(child);
    this.keys.clear();
    const L = this.layout;
    const caseW = L.width + 1.6;
    const base = inkBox(caseW, 1.2, WHITE_LEN + 1.6, PALETTE.paper2, 1, 0.024);
    base.position.set(0, -1.2, WHITE_LEN / 2 + 0.25);
    this.group.add(base);
    for (const side of [-1, 1]) {
      const cheek = inkBox(0.72, 1.7, WHITE_LEN + 1.4, PALETTE.paper2, 1, 0.024);
      cheek.position.set(side * (L.width / 2 + 0.42), -0.38, WHITE_LEN / 2 + 0.2);
      this.group.add(cheek);
    }
    // The back rail sits 2 cm behind the key slip: their front faces used to share a plane (z -0.05) and fought
    // in depth, flickering in the gaps between E-F and B-C where no sharp hides them.
    const back = inkBox(caseW, 0.6, 0.62, PALETTE.paper2, 1, 0.022);
    back.position.set(0, -0.2, -0.38);
    this.group.add(back);
    // The key slip behind the keys, at key-top height: the heavy rule of the double barline continues here.
    const slip = inkBox(L.width + 0.2, 0.3, 0.22, PALETTE.ink, 0, 0.012);
    slip.position.set(0, 0.15, -0.16);
    this.group.add(slip);

    const white = new THREE.Color(PALETTE.paperBright);
    const ink = new THREE.Color(PALETTE.ink);
    for (const k of L.keys) {
      const len = k.black ? BLACK_LEN : WHITE_LEN;
      const h = k.black ? 0.72 : 0.9;
      const w = k.black ? BLACK_W : WHITE_W - WHITE_GAP * 2;
      const mat = inkMaterial({ fill: (k.black ? ink : white).clone(), half: new THREE.Vector3(w / 2, h / 2, len / 2), black: k.black, frontHatch: k.black ? 0 : 1, line: 0.016 });
      const pivot = new THREE.Group();
      const top = k.black ? BLACK_TOP : WHITE_TOP;
      pivot.position.set(k.x, top, 0);
      const mesh = new THREE.Mesh(k.black ? this.blackGeo : this.whiteGeo, mat);
      mesh.position.set(0, -h / 2, len / 2);
      pivot.add(mesh);
      const label = this.labelMode === 'all' ? !k.black : this.labelMode === 'c' ? pc(k.midi) === 0 : false;
      let labelMesh: THREE.Mesh | undefined;
      if (label) {
        const c = textCanvas(noteName(k.midi), { px: 64, weight: 600, color: pc(k.midi) === 0 ? PALETTE.ink : PALETTE.graphite, pad: 8, font: UI_FONT });
        const tex = canvasTexture(c);
        const lw = 0.62;
        const plane = new THREE.Mesh(
          new THREE.PlaneGeometry(lw, (lw * c.height) / c.width),
          // Printed on the key top: pulled toward the camera in depth so it never fights the key's own face
          // (3 mm above it is under one depth step at the playing distance).
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
        );
        plane.rotation.x = -Math.PI / 2;
        plane.position.set(0, 0.004, len - 0.7);
        pivot.add(plane);
        labelMesh = plane;
      }
      this.group.add(pivot);
      this.keys.set(k.midi, { midi: k.midi, black: k.black, pivot, mat, press: 0, pressed: false, tint: new THREE.Color(0, 0, 0), tintAmt: 0, tintTarget: new THREE.Color(0, 0, 0), tintTargetAmt: 0, wash: 0, washTarget: 0, label: labelMesh });
    }
    // the keys are new: put the marks back on them
    for (const mesh of this.markMeshes.values()) (mesh.material as THREE.Material).dispose();
    this.markMeshes.clear();
    this.markSig = '';
    this.setMarks(this.marks);
  }

  /**
   * Print marks on key tops (a jam's scale), or clear them with null. Cheap to call every frame: nothing changes
   * unless the marks do, and a mark that only changes style swaps its texture.
   */
  setMarks(list: KeyMark[] | null): void {
    const next = list ?? [];
    const sig = next.map((m) => `${m.midi}:${m.text}:${m.style}:${m.inChord ? 1 : 0}`).join(',');
    if (sig === this.markSig) return;
    this.markSig = sig;
    this.marks = next;
    const want = new Map(next.map((m) => [m.midi, m]));
    for (const [midi, mesh] of this.markMeshes) {
      if (want.has(midi)) continue;
      mesh.parent?.remove(mesh);
      (mesh.material as THREE.Material).dispose();
      this.markMeshes.delete(midi);
    }
    for (const k of this.keys.values()) if (k.label) k.label.visible = !want.has(k.midi);
    for (const m of next) {
      const k = this.keys.get(m.midi);
      if (!k) continue;
      const id = `${m.text}|${m.style}|${m.inChord ? 1 : 0}|${k.black ? 'b' : 'w'}`;
      let tex = this.markTex.get(id);
      if (!tex) {
        tex = canvasTexture(markCanvas(m, k.black));
        this.markTex.set(id, tex);
      }
      const have = this.markMeshes.get(m.midi);
      if (have) {
        (have.material as THREE.MeshBasicMaterial).map = tex;
        continue;
      }
      const mesh = new THREE.Mesh(
        k.black ? this.markGeo.black : this.markGeo.white,
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
      );
      mesh.rotation.x = -Math.PI / 2;
      // near the front of the key, where a finger lands and the camera sees it whole
      const len = k.black ? BLACK_LEN : WHITE_LEN;
      const d = k.black ? MARK_D.black : MARK_D.white;
      mesh.position.set(0, 0.005, len - (k.black ? 0.25 : 0.42) - d * 0.62);
      k.pivot.add(mesh);
      this.markMeshes.set(m.midi, mesh);
    }
  }

  /** The shading asked for on a key this frame (for QA). */
  tintOf(midi: number): { amt: number; wash: boolean; color: string } | null {
    const k = this.keys.get(midi);
    return k ? { amt: k.tintTargetAmt, wash: k.washTarget === 1, color: k.tintTarget.getHexString() } : null;
  }

  /** The marks printed now (for QA): key, text and style. */
  markedKeys(): { midi: number; text: string; style: string; inChord: boolean }[] {
    return this.marks.filter((m) => this.markMeshes.has(m.midi)).map((m) => ({ midi: m.midi, text: m.text, style: m.style, inChord: !!m.inChord }));
  }

  /** Per-frame reset: pressed state and tints are requested again every frame. */
  begin(): void {
    for (const k of this.keys.values()) {
      k.tintTargetAmt = 0;
      k.pressed = false;
    }
  }

  setPressed(midi: number, down: boolean): void {
    const k = this.keys.get(midi);
    if (k) k.pressed = down;
  }

  /**
   * Ask for shading on a key this frame; the strongest request wins. Dark (ink) colours shade in graphite, any
   * other colour (red for a wrong key) is drawn as that pencil. `wash` lays the colour as given, flat instead of hatched.
   */
  tint(midi: number, r: number, g: number, b: number, amt: number, wash = false): void {
    const k = this.keys.get(midi);
    if (!k || amt <= k.tintTargetAmt) return;
    k.washTarget = wash ? 1 : 0;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (!wash && lum < 0.05 && r < 0.3) k.tintTarget.copy(GRAPHITE);
    else k.tintTarget.setRGB(r, g, b);
    k.tintTargetAmt = amt;
  }

  setRailPulse(_p: number): void {}

  update(dt: number): void {
    const kp = 1 - Math.exp(-dt * 38);
    const kt = 1 - Math.exp(-dt * 22);
    for (const k of this.keys.values()) {
      k.press += ((k.pressed ? 1 : 0) - k.press) * kp;
      k.pivot.rotation.x = k.press * (k.black ? 0.05 : 0.034);
      // A key held down is hatched in blue pencil unless something stronger (a miss in red) is asked for.
      if (k.pressed && k.tintTargetAmt < 0.85) {
        k.tintTarget.copy(BLUE);
        k.tintTargetAmt = 0.85;
        k.washTarget = 0;
      }
      k.tint.lerp(k.tintTarget, kt);
      k.tintAmt += (k.tintTargetAmt - k.tintAmt) * kt;
      const u = k.mat.uniforms;
      (u.uTint.value as THREE.Color).copy(k.tint);
      u.uTintAmt.value = Math.min(1, k.tintAmt);
      k.wash += (k.washTarget - k.wash) * kt;
      u.uWash.value = k.wash;
    }
  }

  /** World position on the top of a key near its back edge, where notes land. */
  landing(midi: number, out: THREE.Vector3): THREE.Vector3 {
    const black = this.keys.get(midi)?.black ?? false;
    return out.set(this.layout.x(midi), black ? BLACK_TOP + 0.05 : WHITE_TOP + 0.05, 0.3);
  }
}
