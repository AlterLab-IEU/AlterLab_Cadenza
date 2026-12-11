// Canvas-drawn text for the 3D scene: chord symbols over the highway, targets in the arcade, key names.

import * as THREE from 'three';

export const DISPLAY_FONT = '"EB Garamond Variable", "EB Garamond", Garamond, Georgia, serif';
export const UI_FONT = '"Inter Variable", Inter, "Segoe UI", system-ui, sans-serif';
/** SMuFL music font (Bravura, SIL OFL): clefs, noteheads, accidentals and dynamics come from its glyphs. */
export const MUSIC_FONT = 'Bravura, serif';

export interface TextStyle {
  px?: number;
  weight?: number;
  color?: string;
  glow?: string;
  glowBlur?: number;
  font?: string;
  pad?: number;
  plate?: string;
  italic?: boolean;
}

export function textCanvas(text: string, s: TextStyle = {}): HTMLCanvasElement {
  const px = s.px ?? 96;
  const pad = s.pad ?? Math.round(px * 0.35);
  const font = `${s.italic ? 'italic ' : ''}${s.weight ?? 600} ${px}px ${s.font ?? DISPLAY_FONT}`;
  const c = document.createElement('canvas');
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + pad * 2;
  const h = Math.ceil(px * 1.25) + pad * 2;
  c.width = w;
  c.height = h;
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (s.plate) {
    g.fillStyle = s.plate;
    const r = h * 0.28;
    g.beginPath();
    g.roundRect(pad * 0.4, pad * 0.4, w - pad * 0.8, h - pad * 0.8, r);
    g.fill();
  }
  // Printed text casts no glow: the old glow option is accepted and ignored.
  g.fillStyle = s.color ?? '#1B1A17';
  g.fillText(text, w / 2, h / 2 + px * 0.04);

  return c;
}

export function canvasTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** A pool of sprites re-used every frame for transient labels (chord names on the highway). */
export class LabelPool {
  readonly group = new THREE.Group();
  private sprites: THREE.Sprite[] = [];
  private cache = new Map<string, { tex: THREE.CanvasTexture; aspect: number }>();
  private used = 0;

  constructor(private style: TextStyle) {}

  begin(): void {
    this.used = 0;
  }

  push(text: string, x: number, y: number, z: number, height: number, opacity = 1, color?: string): void {
    const key = `${text}|${color ?? ''}`;
    let entry = this.cache.get(key);
    if (!entry) {
      const c = textCanvas(text, { ...this.style, color: color ?? this.style.color });
      entry = { tex: canvasTexture(c), aspect: c.width / c.height };
      this.cache.set(key, entry);
    }
    let sp = this.sprites[this.used];
    if (!sp) {
      sp = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, toneMapped: false }));
      this.sprites.push(sp);
      this.group.add(sp);
    }
    this.used++;
    const mat = sp.material as THREE.SpriteMaterial;
    if (mat.map !== entry.tex) {
      mat.map = entry.tex;
      mat.needsUpdate = true;
    }
    mat.opacity = opacity;
    sp.visible = true;
    sp.position.set(x, y, z);
    sp.scale.set(height * entry.aspect, height, 1);
  }

  end(): void {
    for (let i = this.used; i < this.sprites.length; i++) this.sprites[i].visible = false;
  }

  /** Drop cached textures (after web fonts arrive, so labels redraw in the real face). */
  clear(): void {
    for (const e of this.cache.values()) e.tex.dispose();
    this.cache.clear();
    for (const sp of this.sprites) (sp.material as THREE.SpriteMaterial).map = null;
  }
}
