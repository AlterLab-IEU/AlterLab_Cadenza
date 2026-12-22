// Chord Siege: cards with chord symbols come down the page. Hold every chord tone (any inversion, any octave,
// nothing extra) to tick one off before it reaches the keys.

import { t } from '../../core/i18n';
import type { GameCtx, ModeController } from '../../game/context';
import type { NoteEvent } from '../../input/hub';
import { ArcadeBase, arcadeHud, farScale } from './common';
import { chordSatisfied, parseChord, pc, type ChordSym } from '../../music/theory';
import { Card } from '../../stage/card';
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
  card: Card;
  z: number;
  x: number;
  hurt: number;
}

const AMBER = linRgb(PALETTE.rightHand, 1.4);

export class ChordSiege extends ArcadeBase implements ModeController {
  readonly kind = 'arcade';
  private slabs: Slab[] = [];
  private spawnIn = 0.8;
  private speed = 3.6;
  private destroyed = 0;
  private side = 1;
  private rand = rng((Date.now() >> 3) & 0xffff);
  private wrongAt = 0;

  constructor(ctx: GameCtx, private hints: boolean, private startWave: number) {
    super(ctx, 'chordsiege', 3);
    arcadeHud.set({ prompt: t(hints ? 'Hints on: the chord’s keys are marked (half points)' : 'Hold all the notes of the chord together'), tally: 0 });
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
    // A printed card with the chord's name and an open note head for each of its notes.
    const card = new Card({ text: chord.name, heads: { n: chord.tones.length, done: 0 } }, 4, 0.5);
    // left and right in turn, so the next card is never hidden behind the one in front
    this.side = -this.side;
    const x = this.side * (2.6 + this.rand() * 2.2);
    card.group.position.set(x, 0, -64);
    this.ctx.stage.world.add(card.group);
    this.slabs.push({ chord, card, z: -64, x, hurt: 0 });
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
    const p = s.card.centre(this.tmp2);
    this.ctx.stage.fx.explode(p, AMBER, 60, 0.9);
    this.ctx.stage.fx.mark('tick', p.x, p.y, p.z, 5, PALETTE.blue, 0.8);
    for (const m of this.ctx.input.held.keys()) {
      const from = this.tmp.set(this.ctx.stage.layout.x(m), 0.8, 0.2);
      this.ctx.stage.fx.beam(from, p, AMBER, 0.3);
    }
    this.ctx.sfx.shatter();
    this.ctx.stage.kick(0.6);
    this.discard(s.card.group);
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
      this.flash(t('Wave {n}', { n: w }), 'info');
      this.ctx.sfx.levelUp();
    }
  }

  noteOn(e: NoteEvent): void {
    this.check(e.perf);
  }

  noteOff(): void {}

  update(dt: number, now: number): void {
    dt = this.step(dt, now);
    this.rules(this.over ? 0 : dt, this.speed);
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
      s.card.group.position.set(s.x * Math.min(1, -s.z / 30), 0, s.z);
      s.card.group.scale.setScalar(farScale(s.z, 64, 0.8));
      s.card.hurt(s.hurt);
      if (s.z > -1.2 && !this.over) {
        const at = s.card.centre(this.tmp2);
        this.ctx.stage.fx.mark('circle', at.x, at.y, at.z, 5, PALETTE.red, 0.9);
        this.discard(s.card.group);
        this.lives--;
        this.combo = 0;
        this.ctx.sfx.fail();
        this.ctx.stage.shake(0.8);
        this.flash(t('{chord} got through', { chord: s.chord.name }), 'bad');
        if (this.lives <= 0) this.gameOver(`${t('{n} chords', { n: this.destroyed })} · ${t('Wave {n}', { n: this.level })}`);
        continue;
      }
      keep.push(s);
    }
    this.slabs = keep;
    // the front card fills in a note head for each of its notes that is down
    const down = new Set([...this.ctx.input.held.keys()].map(pc));
    if (front && keep.includes(front)) front.card.setHeads(front.chord.tones.filter((x) => down.has(x)).length);
    if (this.hints && front) {
      const L = this.ctx.stage.layout;
      for (const k of L.keys) if (front.chord.tones.includes(pc(k.midi)) && k.midi >= 48 && k.midi < 72) this.ctx.stage.keyboard.tint(k.midi, AMBER[0], AMBER[1], AMBER[2], 0.25);
    }
    for (const [m] of this.ctx.input.held) this.ctx.stage.highway.setLane(m, AMBER[0], AMBER[1], AMBER[2], 0.6);
    this.hud(now, { tally: this.destroyed, prompt: front ? t('Next: {title}', { title: front.chord.name }) : arcadeHud.get().prompt });
  }

  dispose(): void {
    this.disposeBase();
  }
}
