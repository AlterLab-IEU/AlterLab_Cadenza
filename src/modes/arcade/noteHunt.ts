// Note Hunt: crystals carrying a note drift toward the keyboard; play the note to shoot them down.
// Tiers: in-lane (reflex), names (any octave), exact pitch with octave, and notation on a staff.

import * as THREE from 'three';
import type { ModeController } from '../../game/context';
import type { GameCtx } from '../../game/context';
import type { NoteEvent } from '../../input/hub';
import { ArcadeBase, arcadeHud, farScale } from './common';
import { FLAT_NAMES, SHARP_NAMES, isBlack, noteName, octaveOf, pc } from '../../music/theory';
import { canvasTexture, textCanvas } from '../../stage/labels';
import { PALETTE } from '../../core/palette';
import { staffCanvas } from '../../stage/staff';
import { linRgb, rng } from '../../core/math';
import { BLACK_TOP, WHITE_TOP } from '../../stage/keyboard3d';

export type HuntTier = 'lanes' | 'names' | 'octaves' | 'staff';

interface Target {
  midi: number;
  group: THREE.Group;
  crystal: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  spin: number;
  born: number;
}

/** Where crystals appear: near enough to read, far enough for about ten seconds of flight. */
const SPAWN_Z = 50;
const RED_KEY: [number, number, number] = linRgb(PALETTE.red, 1);
const AMBER = linRgb(PALETTE.rightHand, 1.4);
const COOL = linRgb(PALETTE.leftHand, 1.3);

export class NoteHunt extends ArcadeBase implements ModeController {
  private wrongUntil = new Map<number, number>();
  readonly kind = 'arcade';
  private targets: Target[] = [];
  private spawnIn = 1.2;
  private speed = 4.6;
  private interval = 2.4;
  private hits = 0;
  private rand = rng(Date.now() & 0xffff);
  private crystalGeo = new THREE.OctahedronGeometry(0.85, 0);
  private crystalEdges = new THREE.EdgesGeometry(this.crystalGeo);
  private time = 0;

  constructor(ctx: GameCtx, private tier: HuntTier) {
    super(ctx, 'notehunt', 5);
    this.shared.add(this.crystalGeo).add(this.crystalEdges);
    arcadeHud.set({ prompt: this.promptFor() });
  }

  private promptFor(): string {
    switch (this.tier) {
      case 'lanes':
        return 'Play the key under each crystal';
      case 'names':
        return 'Play the named note, any octave';
      case 'octaves':
        return 'Play the exact pitch: C4 is middle C';
      case 'staff':
        return 'Read the note on the staff and play it';
    }
  }

  private pool(): number[] {
    const L = this.ctx.stage.layout;
    const lvl = this.level;
    let lo = 60;
    let hi = 71;
    if (this.tier === 'lanes') {
      lo = Math.max(L.lo, 48 - (lvl > 2 ? 12 : 0));
      hi = Math.min(L.hi, 83 + (lvl > 2 ? 12 : 0));
    } else if (this.tier === 'names') {
      lo = 60;
      hi = 71;
    } else {
      lo = lvl >= 2 ? 48 : 60;
      hi = lvl >= 2 ? 84 : 72;
      if (this.tier === 'staff' && lvl >= 3) {
        lo = 43;
        hi = 88;
      }
    }
    const naturalsOnly = lvl < 3 && this.tier !== 'lanes';
    const out: number[] = [];
    for (let m = Math.max(lo, L.lo); m <= Math.min(hi, L.hi); m++) if (!naturalsOnly || !isBlack(m)) out.push(m);
    return out;
  }

  private label(midi: number): HTMLCanvasElement {
    if (this.tier === 'staff') return staffCanvas(midi);
    const flat = isBlack(midi) && this.rand() < 0.5;
    const name = this.tier === 'octaves' ? `${(flat ? FLAT_NAMES : SHARP_NAMES)[pc(midi)]}${octaveOf(midi)}` : this.tier === 'names' ? (flat ? FLAT_NAMES : SHARP_NAMES)[pc(midi)] : noteName(midi, { octave: false });
    return textCanvas(name, { px: 120, weight: 560, italic: true, color: PALETTE.ivory, glow: PALETTE.brass, glowBlur: 24 });
  }

  private spawn(): void {
    const pool = this.pool();
    if (pool.length === 0) return;
    let midi = pool[Math.floor(this.rand() * pool.length)];
    if (this.targets.some((t) => t.midi === midi)) midi = pool[Math.floor(this.rand() * pool.length)];
    const L = this.ctx.stage.layout;
    const inLane = this.tier === 'lanes';
    const x = inLane ? L.x(midi) : (this.rand() - 0.5) * Math.min(14, L.width * 0.5);
    const y = inLane ? 1.3 : 2.4 + this.rand() * 2.4;
    const group = new THREE.Group();
    const c = isBlack(midi) ? COOL : AMBER;
    // An engraved crystal: paper facets with ink edges (a shade deeper for a black-key note).
    void c;
    const crystal = new THREE.Mesh(this.crystalGeo, new THREE.MeshStandardMaterial({ color: isBlack(midi) ? PALETTE.paper2 : PALETTE.paperBright, roughness: 0.85, flatShading: true }));
    crystal.add(new THREE.LineSegments(this.crystalEdges, new THREE.LineBasicMaterial({ color: PALETTE.ink, toneMapped: false, fog: false })));
    group.add(crystal);
    const canvas = this.label(midi);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false, fog: false }));
    const h = this.tier === 'staff' ? 4.2 : 3.0;
    sp.scale.set((h * canvas.width) / canvas.height, h, 1);
    sp.position.set(0, this.tier === 'staff' ? 2.9 : 2.1, 0);
    group.add(sp);
    group.position.set(x, y, -SPAWN_Z);
    group.scale.setScalar(farScale(-SPAWN_Z, SPAWN_Z, 0.85));
    this.ctx.stage.world.add(group);
    this.targets.push({ midi, group, crystal, x, y, z: -SPAWN_Z, spin: (this.rand() - 0.5) * 3, born: this.time });
  }

  noteOn(e: NoteEvent): void {
    if (this.over || performance.now() < this.readyAt) return;
    const match = (t: Target) => (this.tier === 'names' ? pc(t.midi) === pc(e.midi) : t.midi === e.midi);
    const cands = this.targets.filter(match).sort((a, b) => b.z - a.z);
    const L = this.ctx.stage.layout;
    if (cands.length === 0) {
      this.combo = 0;
      // held for a moment: tints are asked for every frame, so a one-frame request only flickered
      this.wrongUntil.set(e.midi, performance.now() + 400);
      return;
    }
    const t = cands[0];
    this.targets = this.targets.filter((x) => x !== t);
    const from = this.tmp.set(L.x(e.midi), (isBlack(e.midi) ? BLACK_TOP : WHITE_TOP) + 0.2, 0.2);
    const c = isBlack(t.midi) ? COOL : AMBER;
    this.ctx.stage.fx.beam(from, t.group.position, c, 0.25);
    this.ctx.stage.fx.explode(t.group.position, c, 90, 0.9);
    this.ctx.stage.fx.ring(t.group.position.x, t.group.position.y, t.group.position.z, c, 2.4, 0.5, false);
    this.ctx.sfx.shatter();
    this.ctx.stage.kick(0.35);
    this.discard(t.group);
    this.combo++;
    this.hits++;
    const early = Math.max(0, Math.min(1, -t.z / SPAWN_Z));
    this.score += Math.round((100 + early * 100) * (1 + Math.min(this.combo, 30) * 0.05));
    if (this.hits % 10 === 0) {
      this.level++;
      this.speed *= 1.12;
      this.interval = Math.max(0.75, this.interval * 0.88);
      this.flash(`Level ${this.level}`, 'info');
      this.ctx.sfx.levelUp();
    }
  }

  noteOff(): void {}

  update(dt: number, now: number): void {
    for (const [m, until] of this.wrongUntil) {
      if (now > until) this.wrongUntil.delete(m);
      else this.ctx.stage.keyboard.tint(m, RED_KEY[0], RED_KEY[1], RED_KEY[2], 0.8);
    }
    dt = this.step(dt, now);
    this.time += dt;
    if (!this.over) {
      this.spawnIn -= dt;
      if (this.spawnIn <= 0) {
        this.spawn();
        this.spawnIn = this.interval * (0.7 + this.rand() * 0.6);
      }
    }
    const keep: Target[] = [];
    for (const t of this.targets) {
      if (!this.over) t.z += this.speed * dt;
      t.group.position.set(t.x + Math.sin(this.time * 0.8 + t.born) * 0.3, t.y + Math.sin(this.time * 1.7 + t.born * 3) * 0.15, t.z);
      t.group.scale.setScalar(farScale(t.z, SPAWN_Z, 0.85));
      t.crystal.rotation.y += t.spin * dt;
      t.crystal.rotation.x += dt * 0.6;
      if (t.z > -0.8 && !this.over) {
        this.ctx.stage.fx.explode(t.group.position, RED_KEY, 60, 0.6);
        this.discard(t.group);
        this.lives--;
        this.combo = 0;
        this.ctx.sfx.fail();
        this.ctx.stage.shake(0.6);
        this.flash(`${this.tier === 'names' ? SHARP_NAMES[pc(t.midi)] : noteName(t.midi)} got through`, 'bad');
        if (this.lives <= 0) this.gameOver(`${this.hits} notes · level ${this.level}`);
        continue;
      }
      if (this.tier === 'lanes' || this.tier === 'octaves') {
        const ahead = -t.z / this.speed;
        if (ahead < 1.5 && this.tier === 'lanes') this.ctx.stage.highway.setLane(t.midi, AMBER[0], AMBER[1], AMBER[2], 0.5 * (1 - ahead / 1.5));
      }
      keep.push(t);
    }
    this.targets = keep;
    for (const [m] of this.ctx.input.held) this.ctx.stage.highway.setLane(m, 1, 0.95, 0.85, 0.5);
    this.hud(now);
  }

  dispose(): void {
    this.disposeBase();
    this.crystalGeo.dispose();
    this.crystalEdges.dispose();
  }
}
