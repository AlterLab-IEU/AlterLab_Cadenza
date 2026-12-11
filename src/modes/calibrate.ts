// Latency calibration: play along with clicks; the median offset between the click you hear and the key you
// press becomes the judge's correction. Same idea as Rocksmith's calibration step.

import type { GameCtx, ModeController } from '../game/context';
import type { NoteEvent } from '../input/hub';
import { createStore } from '../core/store';
import { linRgb, median } from '../core/math';
import { PALETTE } from '../core/palette';

const BLUE = linRgb(PALETTE.blue, 1);

export interface CalibHud {
  active: boolean;
  beat: number;
  hits: number[];
  total: number;
  countIn: number;
  done: boolean;
  resultMs: number | null;
  spreadMs: number | null;
}

export const calibHud = createStore<CalibHud>({ active: false, beat: -1, hits: [], total: 12, countIn: 4, done: false, resultMs: null, spreadMs: null });

export class CalibrateController implements ModeController {
  readonly kind = 'calibrate';
  private t0: number;
  private beatSec = 60 / 90;
  private offsets: number[] = [];
  private hitBeats: number[] = [];
  private lastBeat = -1;
  private readonly countIn = 4;
  private readonly total = 12;

  constructor(private ctx: GameCtx) {
    this.t0 = ctx.eng.now + 0.8;
    for (let k = 0; k < this.countIn + this.total; k++) ctx.band.click(this.t0 + k * this.beatSec, k % 4 === 0);
    ctx.stage.setCameraMode('highway');
    ctx.stage.focus(48, 84, 30);
    calibHud.set({ active: true, beat: -1, hits: [], total: this.total, countIn: this.countIn, done: false, resultMs: null, spreadMs: null });
  }

  noteOn(e: NoteEvent): void {
    const heard = this.ctx.eng.heardAt(e.perf);
    const k = Math.round((heard - this.t0) / this.beatSec);
    if (k < this.countIn || k >= this.countIn + this.total) return;
    const off = heard - (this.t0 + k * this.beatSec);
    if (Math.abs(off) > this.beatSec * 0.45 || this.hitBeats.includes(k)) return;
    this.offsets.push(off);
    this.hitBeats.push(k);
    calibHud.set({ hits: [...this.hitBeats.map((b) => b - this.countIn)] });
  }

  noteOff(): void {}

  update(_dt: number, now: number): void {
    this.ctx.eng.refresh();
    const heard = this.ctx.eng.heardAt(now);
    const k = Math.floor((heard - this.t0) / this.beatSec + 1e-3);
    if (k !== this.lastBeat && k >= 0 && k < this.countIn + this.total) {
      this.lastBeat = k;
      this.ctx.stage.beat(k % 4 === 0 ? 1 : 0.6);
      calibHud.set({ beat: k });
    }
    for (const [m] of this.ctx.input.held) this.ctx.stage.highway.setLane(m, BLUE[0], BLUE[1], BLUE[2], 0.8);
    if (!calibHud.get().done && heard > this.t0 + (this.countIn + this.total) * this.beatSec + 0.3) {
      const ms = this.offsets.map((o) => o * 1000);
      const med = median(ms);
      const spread = ms.length > 1 ? Math.sqrt(ms.reduce((a, b) => a + (b - med) ** 2, 0) / ms.length) : null;
      calibHud.set({ done: true, resultMs: ms.length >= 6 ? Math.round(med) : null, spreadMs: spread === null ? null : Math.round(spread) });
    }
  }

  dispose(): void {
    // the clicks are all scheduled up front: leaving must silence the ones still to come
    this.ctx.band.stopAll(0.02);
    calibHud.set({ active: false });
  }
}
