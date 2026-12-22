// Echo: ear training. The piano plays a short phrase and you play it back by ear, note for note. Phrases grow
// longer and leave the five-note pentatonic for the major scale, then for any key. A wrong note costs a life and
// the phrase plays again; three clean echoes in a row raise the level.

import { t, tn } from '../../core/i18n';
import type { GameCtx, ModeController } from '../../game/context';
import type { NoteEvent } from '../../input/hub';
import { ArcadeBase, READY_MS, arcadeHud } from './common';
import { PALETTE } from '../../core/palette';
import { linRgb, rng } from '../../core/math';
import { Ribbon } from '../../game/ribbon';
import { isBlack } from '../../music/theory';
import { BLACK_TOP, WHITE_TOP } from '../../stage/keyboard3d';

const PENTA = [0, 2, 4, 7, 9];
const MAJOR = [0, 2, 4, 5, 7, 9, 11];

/** The level's phrase: its length, the notes it may use (semitones from the tonic) and its span. */
export function echoSpec(level: number): { length: number; steps: number[]; span: number; maxLeap: number } {
  const length = Math.min(8, 2 + Math.floor((level - 1) / 2));
  const steps = level <= 3 ? PENTA : level <= 7 ? MAJOR : [...MAJOR, 3, 10, 6];
  return { length, steps, span: level <= 3 ? 9 : level <= 7 ? 12 : 17, maxLeap: level <= 2 ? 4 : level <= 6 ? 7 : 12 };
}

/** A phrase that starts on the tonic or near it and moves mostly by step within the level's notes. */
export function makeEchoPhrase(level: number, tonic: number, rand: () => number): number[] {
  const spec = echoSpec(level);
  const pool: number[] = [];
  for (let m = tonic - 5; m <= tonic + spec.span; m++) if (spec.steps.includes((((m - tonic) % 12) + 12) % 12)) pool.push(m);
  let idx = pool.indexOf(tonic);
  const out = [pool[idx]];
  while (out.length < spec.length) {
    const r = rand();
    const move = r < 0.55 ? 1 : r < 0.85 ? 2 : 3;
    const dir = rand() < 0.5 ? -1 : 1;
    let next = idx + dir * move;
    if (next < 0 || next >= pool.length) next = idx - dir * move;
    next = Math.max(0, Math.min(pool.length - 1, next));
    if (Math.abs(pool[next] - pool[idx]) > spec.maxLeap || next === idx) next = Math.max(0, Math.min(pool.length - 1, idx + dir));
    idx = next;
    out.push(pool[idx]);
  }
  return out;
}

type Phase = 'listen' | 'echo' | 'pause';

export class Echo extends ArcadeBase implements ModeController {
  readonly kind = 'arcade';
  private rand = rng((Date.now() >> 7) & 0xffff);
  private ribbon = new Ribbon();
  private phrase: number[] = [];
  private got = 0;
  private phase: Phase = 'pause';
  private phaseUntil = 0;
  private streak = 0;
  private echoes = 0;
  private tonic = 60;
  private ink = linRgb(PALETTE.ink, 1);
  private blue = linRgb(PALETTE.blue, 1);
  private red = linRgb(PALETTE.red, 1);
  private lit: { midi: number; until: number; c: [number, number, number] }[] = [];

  constructor(ctx: GameCtx) {
    super(ctx, 'echo', 3);
    arcadeHud.set({ prompt: t('Listen, then play it back by ear'), slots: null });
    // the first phrase waits for the start card to go: it must be heard, not talked over
    this.phaseUntil = performance.now() + READY_MS + 300;
  }

  /** A pause stops the phrase mid-air; on resume the same phrase is played again from its first note. */
  protected onPause(): void {
    this.ctx.piano.allOff('assist');
    this.lit = [];
    this.replay = this.phrase.length > 0;
    this.phase = 'pause';
    this.phaseUntil = Infinity;
    arcadeHud.set({ prompt: t('Paused') });
  }

  protected onResume(): void {
    this.phaseUntil = performance.now() + 600;
  }

  private beat(): number {
    return Math.max(0.36, 0.6 - this.level * 0.02);
  }

  private play(newPhrase: boolean): void {
    if (newPhrase) {
      // the tonic moves around the keyboard from level 8
      this.tonic = this.level >= 8 ? 55 + Math.floor(this.rand() * 10) : 60;
      this.phrase = makeEchoPhrase(this.level, this.tonic, this.rand);
    }
    this.got = 0;
    this.phase = 'listen';
    const b = this.beat();
    const t0 = this.ctx.eng.now + 0.25;
    this.phrase.forEach((m, i) => {
      this.ctx.piano.noteOn(m, 82, 'assist', t0 + i * b, b * 0.85);
      // the first levels show the keys as they sound, to tie the sound to the place; after that it is ears only
      if (this.level <= 3) this.lit.push({ midi: m, until: performance.now() + (0.25 + i * b) * 1000, c: this.ink });
    });
    this.phaseUntil = performance.now() + (0.25 + this.phrase.length * b + 0.15) * 1000;
    arcadeHud.set({ prompt: t('Listen…'), slots: { n: this.phrase.length, done: 0, wrong: false } });
  }

  noteOn(e: NoteEvent): void {
    if (this.over) return;
    this.ribbon.add(e.midi, e.perf, e.vel, this.ink);
    if (this.phase !== 'echo') return;
    const L = this.ctx.stage.layout;
    const want = this.phrase[this.got];
    const y = (isBlack(e.midi) ? BLACK_TOP : WHITE_TOP) + 0.4;
    if (e.midi === want) {
      this.got++;
      this.combo++;
      if (L.inRange(e.midi)) this.ctx.stage.fx.mark('tick', L.x(e.midi), y + 0.6, 2.2, 1.0, PALETTE.blue, 0.7);
      this.lit.push({ midi: e.midi, until: performance.now() + 260, c: this.blue });
      arcadeHud.set({ slots: { n: this.phrase.length, done: this.got, wrong: false } });
      if (this.got === this.phrase.length) {
        this.echoes++;
        this.streak++;
        this.score += 100 * this.phrase.length * this.level + 25 * this.combo;
        this.ctx.sfx.levelUp();
        if (this.streak >= 3) {
          this.level++;
          this.streak = 0;
          const s = echoSpec(this.level);
          this.flash(t('Level {n}', { n: this.level }), 'good');
          arcadeHud.set({ prompt: `${t('{n} notes', { n: s.length })}${this.level === 4 ? t(', now the whole major scale') : this.level === 8 ? t(', any key, a wider range') : ''}` });
        } else this.flash(t('Echoed'), 'good');
        this.phase = 'pause';
        this.phaseUntil = performance.now() + 900;
      }
    } else {
      this.combo = 0;
      this.streak = 0;
      this.lives--;
      this.ctx.sfx.fail();
      if (L.inRange(e.midi)) this.ctx.stage.fx.mark('dash', L.x(e.midi), y + 0.35, 2.4, 0.7, PALETTE.red, 0.7);
      this.lit.push({ midi: e.midi, until: performance.now() + 380, c: this.red });
      arcadeHud.set({ slots: { n: this.phrase.length, done: this.got, wrong: true } });
      if (this.lives <= 0) {
        this.gameOver(tn(this.echoes, '{n} phrase echoed, up to {k} notes long.', '{n} phrases echoed, up to {k} notes long.', { k: this.phrase.length }));
        return;
      }
      this.flash(t('That was not it: listen again'), 'bad');
      this.phase = 'pause';
      this.phaseUntil = performance.now() + 1000;
      this.replay = true;
    }
  }

  private replay = false;

  noteOff(e: NoteEvent): void {
    this.ribbon.release(e.midi, e.perf);
  }

  update(dt: number, now: number): void {
    const { stage, eng } = this.ctx;
    eng.refresh();
    if (!this.over && now >= this.phaseUntil) {
      if (this.phase === 'pause') {
        this.play(!this.replay);
        this.replay = false;
      } else if (this.phase === 'listen') {
        this.phase = 'echo';
        this.phaseUntil = Infinity;
        arcadeHud.set({ prompt: t('Your turn: play it back') });
      }
    }
    this.ribbon.draw(stage, now, 9);
    this.lit = this.lit.filter((l) => l.until > now - 400);
    for (const l of this.lit) {
      if (l.until > now || !stage.layout.inRange(l.midi)) continue;
      const a = Math.max(0, 1 - (now - l.until) / 400);
      stage.keyboard.tint(l.midi, l.c[0], l.c[1], l.c[2], 0.55 * a);
      stage.highway.setLane(l.midi, l.c[0], l.c[1], l.c[2], 0.3 * a);
    }
    // home note, faintly, so the ear has an anchor
    if (stage.layout.inRange(this.tonic)) stage.keyboard.tint(this.tonic, this.red[0], this.red[1], this.red[2], 0.12);
    this.hud(now);
    void dt;
  }

  dispose(): void {
    this.ribbon.clear();
    arcadeHud.set({ slots: null });
    this.disposeBase();
  }
}
