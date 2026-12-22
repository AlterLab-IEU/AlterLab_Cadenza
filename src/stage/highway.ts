// The note highway as an engraved page: paper floor with ruled lanes, pencil washes on lanes in use, ink barlines,
// and instanced notes with noteheads, all with custom shaders.

import * as THREE from 'three';
import { KeyLayout, WHITE_W } from './layout';
import { PALETTE } from '../core/palette';

export const HIGHWAY_LEN = 72;
const MAX_NOTES = 3000;
const MAX_BEATS = 96;

export const NOTE_STATE = { normal: 0, held: 1, missed: 2, ghost: 3, flash: 4 } as const;

export interface Fog {
  color: THREE.Color;
  density: number;
}

const fogChunk = /* glsl */ `
  float fogD = length(vViewPos);
  float fogF = 1.0 - exp(-uFogDensity * uFogDensity * fogD * fogD);
  col = mix(col, uFogColor, clamp(fogF, 0.0, 1.0));
`;

const NOTE_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute vec4 aInfo;
  attribute float aOpen;
  varying vec3 vColor;
  varying vec4 vInfo;
  varying float vOpen;
  varying vec3 vLocal;
  varying vec3 vLocalN;
  varying vec3 vViewPos;
  void main() {
    vColor = aColor;
    vInfo = aInfo;
    vOpen = aOpen;
    vLocal = position;
    vLocalN = normal;
    mat4 im = mat4(1.0);
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    vec4 mv = viewMatrix * modelMatrix * im * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// Notes are engraved bars: solid ink for the right hand, a bottle-green outline around a lighter wash for the left, so
// the hands differ in shape, in weight and in colour, and neither sinks into the paper. Held notes take
// a blue-pencil wash, misses turn to red pencil, ghosts (the other hand, or notes played for you) are faint
// graphite outlines. Every state is a flat colour: nothing pulses.
const NOTE_FRAG = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uPaper;
  uniform vec3 uBlue;
  uniform vec3 uRed;
  varying vec3 vColor;
  varying vec4 vInfo;
  varying float vOpen;
  varying vec3 vLocal;
  varying vec3 vLocalN;
  varying vec3 vViewPos;
  void main() {
    float state = vInfo.x;
    float len = max(vInfo.y, 0.001);
    float wid = vInfo.z;
    float fade = vInfo.w;
    float ex = (0.5 - abs(vLocal.x)) * wid;
    float ez = (0.5 - abs(vLocal.z)) * len;
    float edge = min(ex, ez);
    float aa = max(fwidth(edge), 1e-4);
    float topFace = step(0.5, vLocalN.y);
    vec3 ink = vColor;
    float open = vOpen;
    vec3 fill = mix(ink, uPaper, open * 0.6);
    if (state > 0.5 && state < 1.5) {
      fill = open > 0.5 ? mix(uPaper, uBlue, 0.5) : mix(ink, uBlue, 0.45);
    } else if (state > 1.5 && state < 2.5) {
      ink = uRed;
      fill = mix(uPaper, uRed, 0.12);
      open = 1.0;
    } else if (state > 2.5 && state < 3.5) {
      ink = mix(uPaper, ink, 0.32);
      fill = mix(uPaper, ink, 0.08);
      open = 1.0;
    }
    float rimW = mix(0.035, 0.085, open);
    float rim = 1.0 - smoothstep(rimW - aa, rimW + aa, edge);
    vec3 col = mix(fill, ink, rim);
    // The sides read as the thickness of the ink: a little darker than the top, never lit.
    col = mix(mix(ink, fill, 0.35) * 0.9, col, topFace);
    ${fogChunk}
    col = mix(uFogColor, col, fade);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Noteheads: a tilted ellipse at the leading end of every note, filled or open like the bar it heads.
const HEAD_VERT = /* glsl */ `
  attribute vec4 aHead;
  attribute vec3 aHeadCol;
  varying vec4 vHead;
  varying vec3 vHeadCol;
  varying vec2 vUv;
  varying vec3 vViewPos;
  void main() {
    vHead = aHead;
    vHeadCol = aHeadCol;
    vUv = uv - 0.5;
    mat4 im = mat4(1.0);
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    vec4 mv = viewMatrix * modelMatrix * im * vec4(position, 1.0);
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const HEAD_FRAG = /* glsl */ `
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform vec3 uPaper;
  varying vec4 vHead;
  varying vec3 vHeadCol;
  varying vec2 vUv;
  varying vec3 vViewPos;
  void main() {
    float open = vHead.x;
    float fade = vHead.y;
    float cs = cos(0.38), sn = sin(0.38);
    vec2 p = mat2(cs, -sn, sn, cs) * vUv;
    float r = length(p / vec2(0.5, 0.34));
    float aa = max(fwidth(r), 1e-3);
    float outer = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r);
    if (outer <= 0.001) discard;
    vec2 q = mat2(cs, sn, -sn, cs) * vUv;
    float ri = length(q / vec2(0.28, 0.15));
    float hole = (1.0 - smoothstep(1.0 - aa * 1.6, 1.0 + aa * 1.6, ri)) * open;
    vec3 col = mix(vHeadCol, uPaper, hole);
    ${fogChunk}
    col = mix(uFogColor, col, fade);
    gl_FragColor = vec4(col, outer);
  }
`;

const FLOOR_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vViewPos;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vWorld = w.xyz;
    vec4 mv = viewMatrix * w;
    vViewPos = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

// The page under the notes: warm paper with a faint tooth, ruled lanes, a heavier rule at every C, black-key lanes
// as graphite-washed bands with ruled edges (no rule through them, so each reads as one lane), ruled edges of the
// page, and a double barline where the notes meet the keys. Contrast is set so a note's lane can be followed by eye
// from the far end of the page to its key.
const FLOOR_FRAG = /* glsl */ `
  uniform float uStartX;
  uniform float uW;
  uniform float uNumWhite;
  uniform float uWhiteOffset;
  uniform float uLen;
  uniform vec3 uPaper;
  uniform vec3 uPaper2;
  uniform vec3 uInk;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vWorld;
  varying vec3 vViewPos;
  const float BOFF[7] = float[7](-0.08, 0.08, 0.0, -0.1, 0.0, 0.1, 0.0);
  const float HASB[7] = float[7](1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 0.0);
  float lineAA(float d, float hw, float px) {
    float w = max(hw, px * 0.75);
    float c = 1.0 - smoothstep(w - px * 0.5, w + px * 0.5, d);
    return c * min(1.0, hw / (px * 0.75));
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    float wx = (vWorld.x - uStartX) / uW;
    float z = vWorld.z;
    float inside = step(0.0, wx) * step(wx, uNumWhite) * step(z, 0.05);
    float cell = floor(wx);
    float fx = wx - cell;
    int n = int(mod(cell + uWhiteOffset, 7.0));
    int nl = int(mod(cell + uWhiteOffset + 6.0, 7.0));
    float px = max(fwidth(wx), 1e-4);
    float pz = max(fwidth(z), 1e-4);
    float bw = 0.28;
    float dR = abs(fx - (1.0 + BOFF[n]));
    float dL = abs(fx - BOFF[nl]);
    float soft = max(0.03, px);
    float black = max(HASB[n] * (1.0 - smoothstep(bw - soft, bw + soft, dR)), HASB[nl] * (1.0 - smoothstep(bw - soft, bw + soft, dL)));
    // the rule between two white lanes, left out where a black-key lane covers it
    float sep = lineAA(min(fx, 1.0 - fx), 0.016 / uW, px) * (1.0 - black);
    float bedge = max(HASB[n] * lineAA(abs(dR - bw), 0.011 / uW, px), HASB[nl] * lineAA(abs(dL - bw), 0.011 / uW, px));
    float dOct = n == 0 ? fx : (int(mod(cell + uWhiteOffset + 1.0, 7.0)) == 0 ? 1.0 - fx : 1.0);
    float octave = lineAA(dOct, 0.026 / uW, px);
    float along = clamp(-z / uLen, 0.0, 1.0);
    // Paper tooth fixed to the page (world space, low frequency so it never crawls as the camera eases).
    float tooth = vnoise(vWorld.xz * 1.7) * 0.6 + vnoise(vWorld.xz * 5.3) * 0.4;
    vec3 paper = uPaper * (0.985 + tooth * 0.03);
    vec3 col = mix(paper, uPaper2 * (0.985 + tooth * 0.03), black * inside);
    float ink = 0.0;
    ink = max(ink, sep * 0.34 * (1.0 - along * 0.35));
    ink = max(ink, bedge * 0.26 * (1.0 - along * 0.35));
    ink = max(ink, octave * 0.78 * (1.0 - along * 0.4));
    float rail = lineAA(abs(wx), 0.03 / uW, px) + lineAA(abs(wx - uNumWhite), 0.03 / uW, px);
    ink = max(ink * inside, min(1.0, rail) * 0.85 * step(z, 0.05));
    // Double barline: a hairline, then the heavy line the notes land on.
    float thin = lineAA(abs(z + 0.34), 0.016, pz);
    float thick = lineAA(abs(z + 0.13), 0.06, pz);
    float bars = max(thin * 0.9, thick) * step(-0.02, wx) * step(wx, uNumWhite + 0.02);
    ink = max(ink, bars);
    col = mix(col, uInk, ink);
    ${fogChunk}
    gl_FragColor = vec4(col, 1.0);
  }
`;

const LANE_VERT = /* glsl */ `
  attribute vec4 aGlow;
  varying vec4 vGlow;
  varying vec3 vLocal;
  void main() {
    vGlow = aGlow;
    vLocal = position;
    mat4 im = mat4(1.0);
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * im * vec4(position, 1.0);
  }
`;

// A lane being asked for, or held, takes a pencil wash near the keys: shading, not light.
const LANE_FRAG = /* glsl */ `
  varying vec4 vGlow;
  varying vec3 vLocal;
  void main() {
    float along = -vLocal.z;
    float edge = 1.0 - smoothstep(0.36, 0.5, abs(vLocal.x));
    float near = exp(-along * 7.0);
    // strongest at the keys, and a wash the whole length so the lane can be followed back to the falling note
    float a = vGlow.a * (near * 0.30 + 0.085 * (1.0 - along * 0.6)) * edge;
    gl_FragColor = vec4(vGlow.rgb, a);
  }
`;

const BEAT_VERT = /* glsl */ `
  attribute vec4 aCol;
  varying vec4 vCol;
  varying vec3 vLocal;
  varying float vZ;
  varying float vThin;
  void main() {
    vCol = aCol;
    vLocal = position;
    mat4 im = mat4(1.0);
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    vec4 c = modelMatrix * im * vec4(0.0, 0.0, 0.0, 1.0);
    float depth = max(1.0, -(viewMatrix * c).z);
    float s = length(im[2].xyz);
    float thick = max(s, depth * 0.0042);
    vThin = s / thick;
    vec4 w = modelMatrix * im * vec4(position.x, position.y, position.z * thick / max(s, 1e-4), 1.0);
    vZ = w.z;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// Barlines in ink, beats as faint graphite rules. Normal blending: on paper a line darkens, it never adds light.
const BEAT_FRAG = /* glsl */ `
  uniform float uLen;
  varying vec4 vCol;
  varying vec3 vLocal;
  varying float vZ;
  varying float vThin;
  void main() {
    float e = 1.0 - smoothstep(0.2, 0.5, abs(vLocal.z));
    float sides = 1.0 - smoothstep(0.46, 0.5, abs(vLocal.x));
    float far = 1.0 - smoothstep(0.35, 0.95, clamp(-vZ / uLen, 0.0, 1.0));
    gl_FragColor = vec4(vCol.rgb, vCol.a * e * sides * far * vThin);
  }
`;

export class Highway {
  readonly group = new THREE.Group();
  private floor: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private lanes!: THREE.InstancedMesh;
  private laneGlow!: THREE.InstancedBufferAttribute;
  private laneOf = new Map<number, number>();
  private laneTarget = new Float32Array(128 * 4);
  private laneCur = new Float32Array(128 * 4);
  private beats: THREE.InstancedMesh;
  private beatCol: THREE.InstancedBufferAttribute;
  private notes: THREE.InstancedMesh;
  private noteColor: THREE.InstancedBufferAttribute;
  private noteInfo: THREE.InstancedBufferAttribute;
  private noteOpen: THREE.InstancedBufferAttribute;
  private heads: THREE.InstancedMesh;
  private headInfo: THREE.InstancedBufferAttribute;
  private headCol: THREE.InstancedBufferAttribute;
  private nHeads = 0;
  /** Draw noteheads at the leading end of each note. */
  showHeads = true;
  private nNotes = 0;
  private nBeats = 0;
  readonly noteMat: THREE.ShaderMaterial;
  private laneMat: THREE.ShaderMaterial;
  private beatMat: THREE.ShaderMaterial;
  private layout: KeyLayout;
  private tmp = new THREE.Matrix4();
  private red = new THREE.Color(PALETTE.red);
  private blue = new THREE.Color(PALETTE.blue);
  private paperC = new THREE.Color(PALETTE.paper);
  visible = true;

  constructor(layout: KeyLayout, fog: Fog) {
    this.layout = layout;
    const fogUniforms = { uFogColor: { value: fog.color }, uFogDensity: { value: fog.density } };
    const paper = new THREE.Color(PALETTE.paper);
    const ink = new THREE.Color(PALETTE.ink);

    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        vertexShader: FLOOR_VERT,
        fragmentShader: FLOOR_FRAG,
        uniforms: {
          uStartX: { value: 0 },
          uW: { value: WHITE_W },
          uNumWhite: { value: 0 },
          uWhiteOffset: { value: 0 },
          uLen: { value: HIGHWAY_LEN },
          uPaper: { value: paper },
          // black-key lanes: paper shade with a touch of graphite, about 8 % under the paper: enough to follow a lane, not enough to swallow a left-hand note
          uPaper2: { value: new THREE.Color(PALETTE.paperShade).lerp(new THREE.Color(PALETTE.graphite), 0.05) },
          uInk: { value: ink },
          ...fogUniforms,
        },
        // The page is pushed back in depth a little, so the lane washes and barlines 1 to 2 cm above it never
        // lose the depth test to it at the far end of the highway, where depth steps are coarsest.
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 4,
      }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.group.add(this.floor);

    this.laneMat = new THREE.ShaderMaterial({
      vertexShader: LANE_VERT,
      fragmentShader: LANE_FRAG,
      uniforms: { uDir: { value: 1 } },
      transparent: true,
      depthWrite: false,
    });

    const beatGeo = new THREE.PlaneGeometry(1, 1);
    beatGeo.rotateX(-Math.PI / 2);
    this.beatMat = new THREE.ShaderMaterial({
      vertexShader: BEAT_VERT,
      fragmentShader: BEAT_FRAG,
      uniforms: { uLen: { value: HIGHWAY_LEN } },
      transparent: true,
      depthWrite: false,
    });
    this.beats = new THREE.InstancedMesh(beatGeo, this.beatMat, MAX_BEATS);
    this.beatCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BEATS * 4), 4);
    this.beatCol.setUsage(THREE.DynamicDrawUsage);
    beatGeo.setAttribute('aCol', this.beatCol);
    this.beats.frustumCulled = false;
    this.beats.renderOrder = 2;
    this.group.add(this.beats);

    const noteGeo = new THREE.BoxGeometry(1, 1, 1);
    this.noteMat = new THREE.ShaderMaterial({
      vertexShader: NOTE_VERT,
      fragmentShader: NOTE_FRAG,
      uniforms: { uTime: { value: 0 }, uPaper: { value: paper }, uBlue: { value: new THREE.Color(PALETTE.blue) }, uRed: { value: new THREE.Color(PALETTE.red) }, ...fogUniforms },
    });
    this.notes = new THREE.InstancedMesh(noteGeo, this.noteMat, MAX_NOTES);
    this.noteColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NOTES * 3), 3);
    this.noteInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NOTES * 4), 4);
    this.noteOpen = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NOTES), 1);
    this.noteColor.setUsage(THREE.DynamicDrawUsage);
    this.noteInfo.setUsage(THREE.DynamicDrawUsage);
    this.noteOpen.setUsage(THREE.DynamicDrawUsage);
    (this.notes.instanceMatrix as THREE.InstancedBufferAttribute).setUsage(THREE.DynamicDrawUsage);
    noteGeo.setAttribute('aColor', this.noteColor);
    noteGeo.setAttribute('aInfo', this.noteInfo);
    noteGeo.setAttribute('aOpen', this.noteOpen);
    this.notes.frustumCulled = false;
    this.notes.count = 0;
    this.group.add(this.notes);

    const headGeo = new THREE.PlaneGeometry(1, 1);
    headGeo.rotateX(-Math.PI / 2);
    this.heads = new THREE.InstancedMesh(
      headGeo,
      new THREE.ShaderMaterial({
        vertexShader: HEAD_VERT,
        fragmentShader: HEAD_FRAG,
        uniforms: { uPaper: { value: paper }, ...fogUniforms },
        transparent: true,
        depthWrite: false,
      }),
      MAX_NOTES,
    );
    this.headInfo = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NOTES * 4), 4);
    this.headCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX_NOTES * 3), 3);
    this.headInfo.setUsage(THREE.DynamicDrawUsage);
    this.headCol.setUsage(THREE.DynamicDrawUsage);
    (this.heads.instanceMatrix as THREE.InstancedBufferAttribute).setUsage(THREE.DynamicDrawUsage);
    headGeo.setAttribute('aHead', this.headInfo);
    headGeo.setAttribute('aHeadCol', this.headCol);
    this.heads.frustumCulled = false;
    this.heads.count = 0;
    this.heads.renderOrder = 3;
    this.group.add(this.heads);

    this.setLayout(layout);
  }

  setLayout(layout: KeyLayout): void {
    this.layout = layout;
    const u = this.floor.material.uniforms;
    u.uStartX.value = layout.startX;
    u.uNumWhite.value = layout.numWhite;
    u.uWhiteOffset.value = layout.whiteOffset;
    this.floor.scale.set(layout.width + 30, HIGHWAY_LEN + 6, 1);
    this.floor.position.set(0, 0, -(HIGHWAY_LEN + 6) / 2 + 0.4);

    if (this.lanes) {
      this.group.remove(this.lanes);
      this.lanes.geometry.dispose();
    }
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -0.5);
    const n = layout.keys.length;
    this.lanes = new THREE.InstancedMesh(geo, this.laneMat, n);
    this.laneGlow = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    this.laneGlow.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aGlow', this.laneGlow);
    this.laneOf.clear();
    const m = new THREE.Matrix4();
    layout.keys.forEach((k, i) => {
      this.laneOf.set(k.midi, i);
      m.makeScale(k.w * 1.05, 1, HIGHWAY_LEN);
      m.setPosition(k.x, k.black ? 0.016 : 0.012, 0);
      this.lanes.setMatrixAt(i, m);
    });
    this.lanes.frustumCulled = false;
    this.lanes.renderOrder = 1;
    this.group.add(this.lanes);
  }

  /** Kept for callers that pulse the stage on the beat: the page does not pulse. */
  setPulse(_p: number): void {}

  begin(): void {
    this.nNotes = 0;
    this.nBeats = 0;
    this.nHeads = 0;
    this.laneTarget.fill(0);
  }

  /**
   * zFront is nearer the keyboard (larger z) than zBack. `open` draws the note as an ink outline around paper (the
   * left hand); `head` adds a notehead at the leading end.
   */
  pushNote(x: number, w: number, zFront: number, zBack: number, y: number, h: number, r: number, g: number, b: number, state: number, fade = 1, open = 0, head = true): void {
    if (this.nNotes >= MAX_NOTES) return;
    const len = Math.max(0.12, zFront - zBack);
    const hh = Math.min(h, 0.08);
    // Notes lie on the page: black-key notes sit a hair higher so they never z-fight a neighbour.
    const yy = Math.min(y - h / 2 + hh / 2, 0.1);
    const i = this.nNotes++;
    // An engraved note is a slim stem-weight bar led by a wider notehead.
    const bw = this.showHeads && head ? Math.max(0.2, w * 0.42) : w;
    const a = this.notes.instanceMatrix.array as Float32Array;
    const o = i * 16;
    a[o] = bw; a[o + 1] = 0; a[o + 2] = 0; a[o + 3] = 0;
    a[o + 4] = 0; a[o + 5] = hh; a[o + 6] = 0; a[o + 7] = 0;
    a[o + 8] = 0; a[o + 9] = 0; a[o + 10] = len; a[o + 11] = 0;
    a[o + 12] = x; a[o + 13] = yy; a[o + 14] = zFront - len / 2; a[o + 15] = 1;
    const c = this.noteColor.array as Float32Array;
    c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b;
    const inf = this.noteInfo.array as Float32Array;
    inf[i * 4] = state; inf[i * 4 + 1] = len; inf[i * 4 + 2] = bw; inf[i * 4 + 3] = fade;
    (this.noteOpen.array as Float32Array)[i] = open;
    if (head && this.showHeads && this.nHeads < MAX_NOTES) {
      const j = this.nHeads++;
      const hw = Math.max(w * 1.08, 0.5);
      const hl = hw * 0.7;
      const ha = this.heads.instanceMatrix.array as Float32Array;
      const q = j * 16;
      ha[q] = hw; ha[q + 1] = 0; ha[q + 2] = 0; ha[q + 3] = 0;
      ha[q + 4] = 0; ha[q + 5] = 1; ha[q + 6] = 0; ha[q + 7] = 0;
      ha[q + 8] = 0; ha[q + 9] = 0; ha[q + 10] = hl; ha[q + 11] = 0;
      ha[q + 12] = x; ha[q + 13] = yy + hh / 2 + 0.006; ha[q + 14] = zFront - hl * 0.42; ha[q + 15] = 1;
      let cr = r, cg = g, cb = b;
      let op = open;
      if (state === NOTE_STATE.missed) {
        const red = this.red;
        cr = red.r; cg = red.g; cb = red.b;
        op = 1;
      } else if (state === NOTE_STATE.ghost) {
        const p = this.paperC;
        cr = p.r + (r - p.r) * 0.32; cg = p.g + (g - p.g) * 0.32; cb = p.b + (b - p.b) * 0.32;
        op = 1;
      } else if (state === NOTE_STATE.held && open < 0.5) {
        const bl = this.blue;
        cr = r + (bl.r - r) * 0.45; cg = g + (bl.g - g) * 0.45; cb = b + (bl.b - b) * 0.45;
      }
      const hc = this.headCol.array as Float32Array;
      hc[j * 3] = cr; hc[j * 3 + 1] = cg; hc[j * 3 + 2] = cb;
      const hi = this.headInfo.array as Float32Array;
      hi[j * 4] = op; hi[j * 4 + 1] = fade; hi[j * 4 + 2] = 0; hi[j * 4 + 3] = 0;
    }
  }

  pushBeat(z: number, strength: number, r = 0.0106, g = 0.0097, b = 0.0083): void {
    if (this.nBeats >= MAX_BEATS || z > 0.5 || z < -HIGHWAY_LEN) return;
    const i = this.nBeats++;
    const m = this.tmp.makeScale(this.layout.width, 1, strength > 0.7 ? 0.075 : 0.045);
    m.setPosition(0, 0.02, z);
    this.beats.setMatrixAt(i, m);
    const c = this.beatCol.array as Float32Array;
    c[i * 4] = r; c[i * 4 + 1] = g; c[i * 4 + 2] = b; c[i * 4 + 3] = strength > 0.7 ? 0.62 : 0.2 * Math.min(1, strength / 0.32);
  }

  /** Light a lane; the brightest request this frame wins. */
  setLane(midi: number, r: number, g: number, b: number, a: number): void {
    if (midi < 0 || midi > 127) return;
    const o = midi * 4;
    if (a > this.laneTarget[o + 3]) {
      this.laneTarget[o] = r;
      this.laneTarget[o + 1] = g;
      this.laneTarget[o + 2] = b;
      this.laneTarget[o + 3] = a;
    }
  }

  end(dt: number, time: number): void {
    this.notes.count = this.nNotes;
    this.notes.instanceMatrix.needsUpdate = true;
    this.noteColor.needsUpdate = true;
    this.noteInfo.needsUpdate = true;
    this.noteOpen.needsUpdate = true;
    this.heads.count = this.nHeads;
    this.heads.instanceMatrix.needsUpdate = true;
    this.headInfo.needsUpdate = true;
    this.headCol.needsUpdate = true;
    this.beats.count = this.nBeats;
    this.beats.instanceMatrix.needsUpdate = true;
    this.beatCol.needsUpdate = true;
    this.noteMat.uniforms.uTime.value = time;
    const k = 1 - Math.exp(-dt * 16);
    const glow = this.laneGlow.array as Float32Array;
    for (const [midi, i] of this.laneOf) {
      const o = midi * 4;
      for (let j = 0; j < 4; j++) {
        this.laneCur[o + j] += (this.laneTarget[o + j] - this.laneCur[o + j]) * k;
        glow[i * 4 + j] = this.laneCur[o + j];
      }
    }
    this.laneGlow.needsUpdate = true;
    this.group.visible = this.visible;
  }
}
