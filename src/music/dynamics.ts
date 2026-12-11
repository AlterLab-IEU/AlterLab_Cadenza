// Dynamics: velocity to the printed levels (pp to ff), whether a piece's data carries real dynamics, and where
// to engrave a mark when the level changes. Many sources store one velocity for every note; those get no marks
// and the touch feedback measures evenness instead of a target.

import type { HandSel, Note, Song } from './song';
import { handOk } from './song';

export const LEVELS = ['pp', 'p', 'mp', 'mf', 'f', 'ff'] as const;
export type Level = (typeof LEVELS)[number];
/** SMuFL dynamics glyphs (Bravura). */
export const GLYPH: Record<Level, string> = { pp: '', p: '', mp: '', mf: '', f: '', ff: '' };
/**
 * Lower velocity of each level above pp. The common notation-software mapping puts pp at 33, p 49, mp 64, mf 80,
 * f 96, ff 112; the edges sit halfway between. One table for the whole app (Updraft, the touch meter, marks).
 */
export const EDGES = [41, 57, 72, 88, 104];

export function touchLevel(vel: number): number {
  let i = 0;
  while (i < EDGES.length && vel >= EDGES[i]) i++;
  return i;
}

/** True when the velocities spread enough to be dynamics rather than one default value. */
export function hasDynamics(notes: readonly Note[]): boolean {
  if (notes.length < 8) return false;
  const v = notes.map((n) => n.vel);
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length);
  const levels = new Set(v.map(touchLevel));
  return sd > 8 && levels.size >= 2;
}

/** A mark at the start of the song and wherever a phrase's typical level changes. */
export function dynamicMarks(song: Song, hands: HandSel): { t: number; glyph: string }[] {
  const out: { t: number; glyph: string }[] = [];
  let prev = -1;
  for (const p of song.phrases) {
    const vs = song.notes.filter((n) => n.phrase === p.index && handOk(hands, n.hand)).map((n) => n.vel).sort((a, b) => a - b);
    if (!vs.length) continue;
    const lvl = touchLevel(vs[Math.floor(vs.length / 2)]);
    if (lvl !== prev) {
      const first = song.notes.find((n) => n.phrase === p.index);
      out.push({ t: first ? first.t : p.start, glyph: GLYPH[LEVELS[lvl]] });
      prev = lvl;
    }
  }
  return out;
}

/** Spread of a set of velocities as 0..1 evenness (1 = every note the same weight). */
export function evenness(vels: readonly number[]): number | null {
  if (vels.length < 6) return null;
  const mean = vels.reduce((a, b) => a + b, 0) / vels.length;
  const sd = Math.sqrt(vels.reduce((a, b) => a + (b - mean) * (b - mean), 0) / vels.length);
  return Math.max(0, Math.min(1, 1 - sd / 30));
}
