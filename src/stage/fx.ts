// Marks on the page: ink specks, ink rings and strokes for the arcade, and a teacher's pencil for play: a blue
// tick for a clean note, a red circle for a miss. Everything uses normal blending (additive light is invisible on
// paper) and fades; nothing flashes.

import * as THREE from 'three';

const MAX_P = 5000;

const P_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec4 aCol;
  uniform float uScale;
  varying vec4 vCol;
  void main() {
    vCol = aCol;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / max(0.5, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;

const P_FRAG = /* glsl */ `
  varying vec4 vCol;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p);
    float a = 1.0 - smoothstep(0.1, 0.5, r);
    gl_FragColor = vec4(vCol.rgb, a * vCol.a);
  }
`;

interface Ring {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  life: number;
  max: number;
  grow: number;
  color: THREE.Color;
}

interface Beam {
  mesh: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  life: number;
  max: number;
  color: THREE.Color;
}

type MarkKind = 'tick' | 'circle' | 'dash';

/** A pencil stroke drawn once onto a canvas: pressure tapers at both ends and the line wobbles a little. */
function pencilCanvas(kind: MarkKind, color: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.strokeStyle = color;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const stroke = (pts: [number, number][], w: number) => {
    for (let i = 1; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      g.lineWidth = w * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.1)));
      g.globalAlpha = 0.82 + 0.18 * Math.sin(i * 1.7);
      g.beginPath();
      g.moveTo(pts[i - 1][0], pts[i - 1][1]);
      g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
    }
  };
  if (kind === 'tick') {
    const a: [number, number][] = [];
    for (let i = 0; i <= 10; i++) a.push([62 + i * 4.2, 128 + i * 5.2 + Math.sin(i) * 0.8]);
    for (let i = 1; i <= 26; i++) a.push([104 + i * 4.4, 180 - i * 4.9 - i * i * 0.05]);
    stroke(a, 15);
  } else if (kind === 'circle') {
    const a: [number, number][] = [];
    for (let i = 0; i <= 64; i++) {
      const t = -0.5 + (i / 64) * (Math.PI * 2 + 0.7);
      const r = 1 + 0.03 * Math.sin(t * 3);
      a.push([128 + Math.cos(t) * 104 * r, 128 + Math.sin(t) * 76 * r + t * 1.6]);
    }
    stroke(a, 11);
  } else {
    const a: [number, number][] = [];
    for (let i = 0; i <= 20; i++) a.push([40 + i * 8.8, 132 + Math.sin(i * 0.5) * 2]);
    stroke(a, 12);
  }
  return c;
}

interface Mark {
  sprite: THREE.Sprite;
  life: number;
  max: number;
}

export class Fx {
  readonly group = new THREE.Group();
  private pos = new Float32Array(MAX_P * 3);
  private vel = new Float32Array(MAX_P * 3);
  private col = new Float32Array(MAX_P * 4);
  private base = new Float32Array(MAX_P * 4);
  private size = new Float32Array(MAX_P);
  private life = new Float32Array(MAX_P);
  private maxLife = new Float32Array(MAX_P);
  private drag = new Float32Array(MAX_P);
  private grav = new Float32Array(MAX_P);
  private n = 0;
  private geo = new THREE.BufferGeometry();
  private points: THREE.Points;
  private mat: THREE.ShaderMaterial;
  private rings: Ring[] = [];
  private beams: Beam[] = [];
  private tmp = new THREE.Vector3();
  private marks: Mark[] = [];
  private markTex = new Map<string, THREE.CanvasTexture>();

  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: P_VERT,
      fragmentShader: P_FRAG,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.group.add(this.points);
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(0.82, 1, 48),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
      );
      m.visible = false;
      this.group.add(m);
      this.rings.push({ mesh: m, life: 0, max: 1, grow: 1, color: new THREE.Color() });
    }
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false }),
      );
      m.visible = false;
      this.group.add(m);
      this.beams.push({ mesh: m, life: 0, max: 1, color: new THREE.Color() });
    }
  }

  setScale(px: number): void {
    this.mat.uniforms.uScale.value = px;
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, r: number, g: number, b: number, size: number, life: number, drag: number, grav: number): void {
    let i: number;
    if (this.n < MAX_P) i = this.n++;
    else i = Math.floor(Math.random() * MAX_P);
    // Born up to 35 ms into flight, so a burst never starts as a single stacked point.
    const t0 = Math.random() * 0.035;
    this.pos[i * 3] = x + vx * t0;
    this.pos[i * 3 + 1] = y + vy * t0;
    this.pos[i * 3 + 2] = z + vz * t0;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.base[i * 4] = r;
    this.base[i * 4 + 1] = g;
    this.base[i * 4 + 2] = b;
    this.base[i * 4 + 3] = 1;
    this.size[i] = size;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
  }

  /** Where a note lands: a few ink specks settle around the key, like a nib touching the page. */
  burst(x: number, y: number, z: number, c: [number, number, number], count = 26, power = 1): void {
    const n = Math.min(8, Math.max(3, Math.round(count / 4)));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.6 + Math.random() * 1.4) * power;
      this.spawn(x + (Math.random() - 0.5) * 0.3, y, z, Math.cos(a) * s, 1 + Math.random() * 2, -Math.abs(Math.sin(a)) * s, c[0], c[1], c[2], 0.05 + Math.random() * 0.05, 0.35 + Math.random() * 0.25, 4, 9);
    }
  }

  /** A held note leaves no sparks on paper. */
  ember(_x: number, _y: number, _z: number, _c: [number, number, number]): void {}

  /** A large spherical explosion (arcade targets). */
  explode(p: THREE.Vector3, c: [number, number, number], count = 120, power = 1): void {
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const s = (3 + Math.random() * 9) * power;
      this.spawn(p.x, p.y, p.z, r * Math.cos(a) * s, u * s, r * Math.sin(a) * s, c[0], c[1], c[2], 0.12 + Math.random() * 0.25, 0.5 + Math.random() * 0.9, 1.6, 3);
    }
  }

  ring(x: number, y: number, z: number, c: [number, number, number], size = 1.2, life = 0.45, flat = true): void {
    const r = this.rings.find((q) => q.life <= 0) ?? this.rings[0];
    r.life = life;
    r.max = life;
    r.grow = size;
    r.color.setRGB(c[0], c[1], c[2]);
    r.mesh.position.set(x, y, z);
    r.mesh.rotation.set(flat ? -Math.PI / 2 : 0, 0, 0);
    r.mesh.visible = true;
  }

  beam(from: THREE.Vector3, to: THREE.Vector3, c: [number, number, number], life = 0.22): void {
    const b = this.beams.find((q) => q.life <= 0) ?? this.beams[0];
    const d = this.tmp.subVectors(to, from);
    const len = d.length();
    b.mesh.position.copy(from).addScaledVector(d, 0.5);
    b.mesh.scale.set(0.12, 0.12, len);
    b.mesh.lookAt(to);
    b.life = life;
    b.max = life;
    b.color.setRGB(c[0], c[1], c[2]);
    b.mesh.visible = true;
  }

  private markTexture(kind: MarkKind, color: string): THREE.CanvasTexture {
    const key = `${kind}|${color}`;
    let t = this.markTex.get(key);
    if (!t) {
      t = new THREE.CanvasTexture(pencilCanvas(kind, color));
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      this.markTex.set(key, t);
    }
    return t;
  }

  /** A pencil mark standing over the keyboard: tick (clean note), circle (miss), dash (late or early). */
  mark(kind: MarkKind, x: number, y: number, z: number, size: number, color: string, life = 0.9): void {
    let m = this.marks.find((q) => q.life <= 0);
    if (!m) {
      if (this.marks.length >= 48) m = this.marks.reduce((a, b) => (a.life < b.life ? a : b));
      else {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false }));
        sp.renderOrder = 8;
        this.group.add(sp);
        m = { sprite: sp, life: 0, max: 1 };
        this.marks.push(m);
      }
    }
    const mat = m.sprite.material as THREE.SpriteMaterial;
    const tex = this.markTexture(kind, color);
    if (mat.map !== tex) {
      mat.map = tex;
      mat.needsUpdate = true;
    }
    m.sprite.position.set(x, y, z);
    m.sprite.scale.set(size, size, 1);
    m.sprite.visible = true;
    m.life = life;
    m.max = life;
  }

  update(dt: number): void {
    for (const m of this.marks) {
      if (m.life <= 0) continue;
      m.life -= dt;
      const age = m.max - m.life;
      // Drawn in over 90 ms, held, then lifted off over the last third: a pencil stroke, never a flash.
      const a = Math.min(1, age / 0.09) * Math.min(1, Math.max(0, m.life) / (m.max * 0.35));
      (m.sprite.material as THREE.SpriteMaterial).opacity = a;
      if (m.life <= 0) m.sprite.visible = false;
    }
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const l = this.life[i] - dt;
      if (l <= 0) continue;
      const k = Math.exp(-this.drag[i] * dt);
      const vx = this.vel[i * 3] * k;
      const vy = (this.vel[i * 3 + 1] - this.grav[i] * dt) * k;
      const vz = this.vel[i * 3 + 2] * k;
      if (w !== i) {
        this.base[w * 4] = this.base[i * 4];
        this.base[w * 4 + 1] = this.base[i * 4 + 1];
        this.base[w * 4 + 2] = this.base[i * 4 + 2];
        this.size[w] = this.size[i];
        this.maxLife[w] = this.maxLife[i];
        this.drag[w] = this.drag[i];
        this.grav[w] = this.grav[i];
      }
      this.pos[w * 3] = this.pos[i * 3] + vx * dt;
      this.pos[w * 3 + 1] = Math.max(0.02, this.pos[i * 3 + 1] + vy * dt);
      this.pos[w * 3 + 2] = this.pos[i * 3 + 2] + vz * dt;
      this.vel[w * 3] = vx;
      this.vel[w * 3 + 1] = vy;
      this.vel[w * 3 + 2] = vz;
      this.life[w] = l;
      const f = l / this.maxLife[w];
      // Fade in over the first 60 ms: a burst's sparks start close together and are additive, so at full
      // strength on their first frame they summed into one hot spot that bloom spread over the whole keyboard.
      const age = this.maxLife[w] - l;
      const a = f * f * Math.min(1, age / 0.06);
      this.col[w * 4] = this.base[w * 4];
      this.col[w * 4 + 1] = this.base[w * 4 + 1];
      this.col[w * 4 + 2] = this.base[w * 4 + 2];
      this.col[w * 4 + 3] = a;
      w++;
    }
    this.n = w;
    this.geo.setDrawRange(0, w);
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aCol as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;

    for (const r of this.rings) {
      if (r.life <= 0) continue;
      r.life -= dt;
      const t = 1 - Math.max(0, r.life) / r.max;
      const s = 0.2 + r.grow * (1 - Math.pow(1 - t, 3));
      r.mesh.scale.set(s, s, s);
      r.mesh.material.color.copy(r.color);
      r.mesh.material.opacity = (1 - t) * Math.min(1, (r.max - Math.max(0, r.life)) / 0.05) * 0.8;
      if (r.life <= 0) r.mesh.visible = false;
    }
    for (const b of this.beams) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const t = Math.max(0, b.life) / b.max;
      b.mesh.material.color.copy(b.color);
      b.mesh.material.opacity = t;
      b.mesh.scale.x = b.mesh.scale.y = 0.04 + 0.14 * t;
      if (b.life <= 0) b.mesh.visible = false;
    }
  }
}
