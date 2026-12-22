// The cards of the training games: a printed card standing on the page, with a thin line down to the place on the
// floor it stands over, so its distance can be read. Letters, a note on a staff, or a chord with one open note head
// for each of its notes, filled in as you hold them.

import * as THREE from 'three';
import { PALETTE } from '../core/palette';
import { canvasTexture, DISPLAY_FONT } from './labels';
import { staffCanvas } from './staff';

export interface CardFace {
  text?: string;
  /** A note on a five-line staff instead of letters. */
  staff?: number;
  /** Open note heads under the text, the first `done` of them filled. */
  heads?: { n: number; done: number };
}

export function cardCanvas(f: CardFace): HTMLCanvasElement {
  if (f.staff !== undefined) return staffCanvas(f.staff);
  const W = f.heads ? 460 : 320;
  const H = f.heads ? 380 : 380;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  g.fillStyle = PALETTE.paperBright;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = PALETTE.ink;
  g.lineWidth = 7;
  g.strokeRect(3.5, 3.5, W - 7, H - 7);
  g.lineWidth = 1.5;
  g.strokeRect(17, 17, W - 34, H - 34);
  g.fillStyle = PALETTE.ink;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const text = f.text ?? '';
  let px = f.heads ? 190 : 250;
  const font = () => `italic 560 ${px}px ${DISPLAY_FONT}`;
  g.font = font();
  while (px > 60 && g.measureText(text).width > W - 64) {
    px -= 8;
    g.font = font();
  }
  // capitals and accidentals sit between the baseline and about two thirds of the size above it
  const mid = f.heads ? H * 0.42 : H * 0.5;
  g.fillText(text, W / 2 - px * 0.02, mid + px * 0.31);
  if (f.heads) {
    const { n, done } = f.heads;
    const step = 62;
    for (let i = 0; i < n; i++) {
      g.save();
      g.translate(W / 2 + (i - (n - 1) / 2) * step, H - 72);
      g.rotate(-0.36);
      g.beginPath();
      g.ellipse(0, 0, 20, 13.5, 0, 0, Math.PI * 2);
      g.lineWidth = 5;
      g.strokeStyle = i < done ? PALETTE.blue : PALETTE.ink;
      g.fillStyle = i < done ? PALETTE.blue : PALETTE.paperBright;
      g.fill();
      g.stroke();
      g.restore();
    }
  }
  return c;
}

const WHITE = new THREE.Color('#ffffff');
const TINT = new THREE.Color(PALETTE.red);

export class Card {
  /** Its origin is on the floor, under the card. */
  readonly group = new THREE.Group();
  private mat: THREE.MeshBasicMaterial;
  private key = '';

  /** `lift` is how far above the floor the card's lower edge stands. */
  constructor(private face: CardFace, height: number, lift: number) {
    const c = cardCanvas(face);
    this.key = JSON.stringify(face);
    const w = (height * c.width) / c.height;
    this.mat = new THREE.MeshBasicMaterial({ map: canvasTexture(c), toneMapped: false, fog: false });
    const card = new THREE.Mesh(new THREE.PlaneGeometry(w, height), this.mat);
    card.position.y = lift + height / 2;
    card.rotation.x = -0.12;
    this.group.add(card);
    const line = new THREE.LineBasicMaterial({ color: PALETTE.ink, toneMapped: false, fog: false });
    this.group.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.03, 0), new THREE.Vector3(0, lift, 0)]), line));
    const foot = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, 0.09), new THREE.MeshBasicMaterial({ color: PALETTE.ink, toneMapped: false, fog: false }));
    foot.rotation.x = -Math.PI / 2;
    foot.position.y = 0.04;
    this.group.add(foot);
  }

  /** The middle of the card in the world, for marks and lines drawn to it. */
  centre(out: THREE.Vector3): THREE.Vector3 {
    return this.group.children[0].getWorldPosition(out);
  }

  setHeads(done: number): void {
    if (!this.face.heads || this.face.heads.done === done) return;
    this.face = { ...this.face, heads: { n: this.face.heads.n, done } };
    const key = JSON.stringify(this.face);
    if (key === this.key) return;
    this.key = key;
    this.mat.map?.dispose();
    this.mat.map = canvasTexture(cardCanvas(this.face));
    this.mat.needsUpdate = true;
  }

  /** 0 to 1: how much red pencil is on it. */
  hurt(k: number): void {
    this.mat.color.copy(WHITE).lerp(TINT, Math.max(0, Math.min(1, k)) * 0.35);
  }
}
