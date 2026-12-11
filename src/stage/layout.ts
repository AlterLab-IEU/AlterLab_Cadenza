// Key geometry shared by the 3D keyboard, the highway lanes and the floor shader.

import { isBlack, pc } from '../music/theory';

export const WHITE_W = 1.0;
export const WHITE_GAP = 0.07;
export const BLACK_W = 0.56;
export const WHITE_LEN = 6.2;
export const BLACK_LEN = 3.95;

/** Black key offsets from the boundary between its two white neighbours, in white-key widths. */
export const BLACK_OFF: Record<number, number> = { 1: -0.08, 3: 0.08, 6: -0.1, 8: 0, 10: 0.1 };
/** White-key index within an octave, indexed by pitch class (black keys map to the white key below). */
const WHITE_IDX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];

const globalWhite = (m: number): number => Math.floor(m / 12) * 7 + WHITE_IDX[pc(m)];

export interface KeyGeom {
  midi: number;
  black: boolean;
  x: number;
  w: number;
}

export class KeyLayout {
  readonly lo: number;
  readonly hi: number;
  readonly keys: KeyGeom[] = [];
  readonly numWhite: number;
  readonly width: number;
  readonly startX: number;
  /** Index (0 = C .. 6 = B) of the lowest white key, for the floor shader. */
  readonly whiteOffset: number;

  constructor(lo: number, hi: number) {
    this.lo = isBlack(lo) ? lo - 1 : lo;
    this.hi = isBlack(hi) ? hi + 1 : hi;
    this.numWhite = globalWhite(this.hi) - globalWhite(this.lo) + 1;
    this.width = this.numWhite * WHITE_W;
    this.startX = -this.width / 2;
    this.whiteOffset = WHITE_IDX[pc(this.lo)];
    for (let m = this.lo; m <= this.hi; m++) this.keys.push({ midi: m, black: isBlack(m), x: this.x(m), w: this.laneWidth(m) });
  }

  /** Centre x of any MIDI note (extrapolates outside the range). */
  x(m: number): number {
    if (!isBlack(m)) return this.startX + (globalWhite(m) - globalWhite(this.lo)) * WHITE_W + WHITE_W / 2;
    const left = this.x(m - 1);
    return left + WHITE_W / 2 + BLACK_OFF[pc(m)] * WHITE_W;
  }

  laneWidth(m: number): number {
    return isBlack(m) ? BLACK_W * 0.92 : WHITE_W - WHITE_GAP * 2;
  }

  inRange(m: number): boolean {
    return m >= this.lo && m <= this.hi;
  }
}
