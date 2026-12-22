// Note Hunt: printed cards carrying a note slide toward the keyboard; play the note before a card lands.
// Tiers: in-lane (reflex), names (any octave), exact pitch with octave, and notation on a staff.

import { t as tr } from '../../core/i18n';
import type { ModeController } from '../../game/context';
import type { GameCtx } from '../../game/context';
import type { NoteEvent } from '../../input/hub';
import { ArcadeBase, arcadeHud, farScale } from './common';
import { FLAT_NAMES, SHARP_NAMES, isBlack, noteName, octaveOf, pc } from '../../music/theory';
import { PALETTE } from '../../core/palette';
import { Card } from '../../stage/card';
import { linRgb, rng } from '../../core/math';
import { BLACK_TOP, WHITE_TOP } from '../../stage/keyboard3d';

export type HuntTier = 'lanes' | 'names' | 'octaves' | 'staff';

interface Target {
  midi: number;
  card: Card;
  x: number;
  z: number;
}

/** Where cards appear: near enough to read, far enough for about ten seconds of flight. */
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

  constructor(ctx: GameCtx, private tier: HuntTier) {
    super(ctx, 'notehunt', 5);
    arcadeHud.set({ prompt: this.promptFor(), tally: 0 });
  }

  private promptFor(): string {
    switch (this.tier) {
      case 'lanes':
        return tr('Play the key each card slides towards');
      case 'names':
        return tr('Play the named note, any octave');
      case 'octaves':
        return tr('Play the exact key: C4 is middle C');
      case 'staff':
        return tr('Read the note on the staff and play it');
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

  private name(midi: number): string {
    const flat = isBlack(midi) && this.rand() < 0.5;
    const name = (flat ? FLAT_NAMES : SHARP_NAMES)[pc(midi)];
    return this.tier === 'octaves' ? `${name}${octaveOf(midi)}` : name;
  }

  private spawn(): void {
    const pool = this.pool();
    if (pool.length === 0) return;
    let midi = pool[Math.floor(this.rand() * pool.length)];
    if (this.targets.some((t) => t.midi === midi)) midi = pool[Math.floor(this.rand() * pool.length)];
    const L = this.ctx.stage.layout;
    const inLane = this.tier === 'lanes';
    // clear of the last two cards, so none stands in front of another
    const near = this.targets.slice(-2);
    let x = L.x(midi);
    if (!inLane) {
      const span = Math.min(20, L.width * 0.62);
      for (let k = 0; k < 12; k++) {
        x = (this.rand() - 0.5) * span;
        if (near.every((t) => Math.abs(t.x - x) > 5.2)) break;
      }
    }
    const staff = this.tier === 'staff';
    const card = new Card(staff ? { staff: midi } : { text: this.name(midi) }, staff ? 4.4 : inLane ? 2.2 : 3.4, inLane ? 0.35 : 0.9);
    card.group.position.set(x, 0, -SPAWN_Z);
    card.group.scale.setScalar(farScale(-SPAWN_Z, SPAWN_Z, 0.85));
    this.ctx.stage.world.add(card.group);
    this.targets.push({ midi, card, x, z: -SPAWN_Z });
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
    const at = t.card.centre(this.tmp2);
    this.ctx.stage.fx.beam(from, at, c, 0.25);
    this.ctx.stage.fx.explode(at, c, 36, 0.7);
    this.ctx.stage.fx.mark('tick', at.x, at.y, at.z, 3.4, PALETTE.blue, 0.7);
    this.ctx.sfx.shatter();
    this.ctx.stage.kick(0.35);
    this.discard(t.card.group);
    this.combo++;
    this.hits++;
    const early = Math.max(0, Math.min(1, -t.z / SPAWN_Z));
    this.score += Math.round((100 + early * 100) * (1 + Math.min(this.combo, 30) * 0.05));
    if (this.hits % 10 === 0) {
      this.level++;
      this.speed *= 1.12;
      this.interval = Math.max(0.75, this.interval * 0.88);
      this.flash(tr('Level {n}', { n: this.level }), 'info');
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
    this.rules(this.over ? 0 : dt, this.speed);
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
      t.card.group.position.set(t.x, 0, t.z);
      t.card.group.scale.setScalar(farScale(t.z, SPAWN_Z, 0.85));
      if (t.z > -0.8 && !this.over) {
        const at = t.card.centre(this.tmp2);
        this.ctx.stage.fx.mark('circle', at.x, at.y, at.z, 4, PALETTE.red, 0.9);
        this.discard(t.card.group);
        this.lives--;
        this.combo = 0;
        this.ctx.sfx.fail();
        this.ctx.stage.shake(0.6);
        this.flash(tr('{note} got through', { note: this.tier === 'names' ? SHARP_NAMES[pc(t.midi)] : noteName(t.midi) }), 'bad');
        if (this.lives <= 0) this.gameOver(`${tr('{n} notes', { n: this.hits })} · ${tr('Level {n}', { n: this.level })}`);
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
    this.hud(now, { tally: this.hits });
  }

  dispose(): void {
    this.disposeBase();
  }
}
