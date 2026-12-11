// Chord Siege: monoliths with chord symbols advance down the highway. Hold every chord tone (any inversion,
// any octave, nothing extra) to shatter one before it reaches the keys.

import * as THREE from 'three';
import type { GameCtx, ModeController } from '../../game/context';
import type { NoteEvent } from '../../input/hub';
import { ArcadeBase, arcadeHud, farScale } from './common';
import { chordSatisfied, parseChord, pc, type ChordSym } from '../../music/theory';
import { canvasTexture, textCanvas } from '../../stage/labels';
import { PALETTE } from '../../core/palette';
import { linRgb, rng } from '../../core/math';

const WAVES: string[][] = [
  ['C', 'F', 'G', 'Am', 'Dm', 'Em'],
  ['D', 'E', 'A', 'Bb', 'Eb', 'Cm', 'Fm', 'Gm', 'Bm', 'F#m'],
  ['C7', 'G7', 'D7', 'A7', 'Cmaj7', 'Fmaj7', 'Am7', 'Dm7', 'Em7', 'Gmaj7'],
  ['Bdim', 'Csus4', 'Dsus2', 'Gsus4', 'Bm7b5', 'Ebmaj7', 'Abmaj7', 'Bb7', 'E7'],
];

interface Slab {
  chord: ChordSym;
  group: THREE.Group;
  mat: THREE.MeshPhysicalMaterial;
  z: number;
  x: number;
  hurt: number;
}

const AMBER = linRgb(PALETTE.rightHand, 1.4);
const RED = linRgb(PALETTE.red, 1);
const RED_PENCIL = new THREE.Color(PALETTE.red);

export class ChordSiege extends ArcadeBase implements ModeController {
  readonly kind = 'arcade';
  private slabs: Slab[] = [];
  private spawnIn = 0.8;
  private speed = 3.6;
  private destroyed = 0;
  private rand = rng((Date.now() >> 3) & 0xffff);
  private geo = new THREE.BoxGeometry(2.6, 3.6, 0.5);
  private edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(2.62, 3.62, 0.52));
  private wrongAt = 0;

  constructor(ctx: GameCtx, private hints: boolean, private startWave: number) {
    super(ctx, 'chordsiege', 3);
    this.shared.add(this.geo).add(this.edgeGeo);
    arcadeHud.set({ prompt: hints ? 'Hints on: chord tones glow on the keys (half points)' : 'Hold all the chord tones together' });
    this.level = startWave;
  }

  private wave(): number {
    return Math.min(WAVES.length, this.startWave + Math.floor(this.destroyed / 8));
  }

  private spawn(): void {
    const w = this.wave();
    const pool = WAVES.slice(0, w).flat();
    const recent = WAVES[w - 1];
    const sym = this.rand() < 0.6 ? recent[Math.floor(this.rand() * recent.length)] : pool[Math.floor(this.rand() * pool.length)];
    const chord = parseChord(sym);
    const group = new THREE.Group();
    // A paper monolith with ink edges; damage shows as red pencil spreading over it.
    const mat = new THREE.MeshPhysicalMaterial({ color: PALETTE.paperBright, roughness: 0.9, metalness: 0, emissive: new THREE.Color(0, 0, 0) });
    group.add(new THREE.Mesh(this.geo, mat));
    group.add(new THREE.LineSegments(this.edgeGeo, new THREE.LineBasicMaterial({ color: PALETTE.ink, toneMapped: false, fog: false })));
    const c = textCanvas(chord.name, { px: 160, weight: 560, italic: true, color: PALETTE.ivory, glow: PALETTE.brass, glowBlur: 30 });
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(2.2, (2.2 * c.height) / c.width),
      new THREE.MeshBasicMaterial({ map: canvasTexture(c), transparent: true, depthWrite: false, toneMapped: false, fog: false }),
    );
    face.position.set(0, 0.5, 0.27);
    group.add(face);
    const x = (this.rand() - 0.5) * 8;
    group.position.set(x, 1.9, -64);
    this.ctx.stage.world.add(group);
    this.slabs.push({ chord, group, mat, z: -64, x, hurt: 0 });
  }

  private check(perf: number): void {
    if (this.over || this.slabs.length === 0) return;
    const held = [...this.ctx.input.held.keys()];
    if (held.length < 2) return;
    const front = [...this.slabs].sort((a, b) => b.z - a.z);
    for (const s of front) {
      if (chordSatisfied(held, s.chord)) {
        this.destroy(s);
        return;
      }
    }
    const target = front[0];
    const extra = held.some((m) => !target.chord.tones.includes(pc(m)));
    if (held.length >= target.chord.tones.length && extra && perf - this.wrongAt > 400) {
      this.wrongAt = perf;
      target.hurt = 1;
      this.combo = 0;
    }
  }

  private destroy(s: Slab): void {
    this.slabs = this.slabs.filter((x) => x !== s);
    const p = s.group.position;
    this.ctx.stage.fx.explode(p, AMBER, 160, 1.2);
    this.ctx.stage.fx.ring(p.x, p.y, p.z, AMBER, 4, 0.6, false);
    for (const m of this.ctx.input.held.keys()) {
      const from = this.tmp.set(this.ctx.stage.layout.x(m), 0.8, 0.2);
      this.ctx.stage.fx.beam(from, p, AMBER, 0.3);
    }
    this.ctx.sfx.shatter();
    this.ctx.stage.kick(0.6);
    this.ctx.stage.shake(0.3);
    this.discard(s.group);
    this.combo++;
    this.destroyed++;
    const early = Math.max(0, Math.min(1, -s.z / 60));
    const pts = Math.round((150 + early * 150) * (1 + Math.min(this.combo, 20) * 0.1) * (this.hints ? 0.5 : 1));
    this.score += pts;
    this.flash(`${s.chord.name}  +${pts}`, 'good');
    if (this.destroyed % 6 === 0) this.speed *= 1.1;
    // the wave shown is the wave being played: it changes with the chords, every eighth one
    const w = this.wave();
    if (w !== this.level) {
      this.level = w;
      this.flash(`Wave ${w}`, 'info');
      this.ctx.sfx.levelUp();
    }
  }

  noteOn(e: NoteEvent): void {
    this.check(e.perf);
  }

  noteOff(): void {}

  update(dt: number, now: number): void {
    dt = this.step(dt, now);
    if (!this.over) {
      this.spawnIn -= dt;
      const maxOnField = this.destroyed > 12 ? 2 : 1;
      if (this.spawnIn <= 0 && this.slabs.length < maxOnField) {
        this.spawn();
        this.spawnIn = 2.5 + this.rand() * 1.5;
      }
    }
    const keep: Slab[] = [];
    const front = this.slabs.reduce<Slab | null>((a, b) => (!a || b.z > a.z ? b : a), null);
    for (const s of this.slabs) {
      if (!this.over) s.z += this.speed * dt;
      s.hurt = Math.max(0, s.hurt - dt * 3);
      s.group.position.set(s.x * Math.min(1, -s.z / 30), 1.9 + Math.sin(now / 600 + s.x) * 0.1, s.z);
      s.group.rotation.y = Math.sin(now / 900 + s.x) * 0.08;
      s.group.scale.setScalar(farScale(s.z, 64, 0.8));
      s.mat.color.set(PALETTE.paperBright).lerp(RED_PENCIL, Math.min(1, s.hurt) * 0.6);
      if (s.z > -1.2 && !this.over) {
        this.ctx.stage.fx.explode(s.group.position, RED, 80, 0.8);
        this.discard(s.group);
        this.lives--;
        this.combo = 0;
        this.ctx.sfx.fail();
        this.ctx.stage.shake(0.8);
        this.flash(`${s.chord.name} broke through`, 'bad');
        if (this.lives <= 0) this.gameOver(`${this.destroyed} chords · wave ${this.level}`);
        continue;
      }
      keep.push(s);
    }
    this.slabs = keep;
    if (this.hints && front) {
      const L = this.ctx.stage.layout;
      for (const k of L.keys) if (front.chord.tones.includes(pc(k.midi)) && k.midi >= 48 && k.midi < 72) this.ctx.stage.keyboard.tint(k.midi, AMBER[0], AMBER[1], AMBER[2], 0.25);
    }
    for (const [m] of this.ctx.input.held) this.ctx.stage.highway.setLane(m, AMBER[0], AMBER[1], AMBER[2], 0.6);
    this.hud(now, { prompt: front ? `Next: ${front.chord.name}` : arcadeHud.get().prompt });
  }

  dispose(): void {
    this.disposeBase();
    this.geo.dispose();
    this.edgeGeo.dispose();
  }
}
