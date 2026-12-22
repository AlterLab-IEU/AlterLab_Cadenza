// Timing windows and note matching. Pure functions so they can be tested without audio or a browser.
// Judging is event-driven: each key press carries its MIDI timestamp, mapped onto the audio output clock. It is
// never quantized to frames (a 16.7 ms step would eat a third of the perfect window).

import { TUNING } from './tuning';

export type Rating = 'perfect' | 'great' | 'good';

export const WINDOW = TUNING.window;

export const POINTS: Record<Rating, number> = {
  perfect: TUNING.points.perfect,
  great: TUNING.points.great,
  good: TUNING.points.good,
};

export function rate(delta: number, scale = 1): Rating | null {
  const a = Math.abs(delta);
  if (a <= WINDOW.perfect * scale) return 'perfect';
  if (a <= WINDOW.great * scale) return 'great';
  if (a <= WINDOW.good * scale) return 'good';
  return null;
}

/** Streak multiplier: x1, then +1 every TUNING.multStep notes, up to TUNING.multCap. */
export const multiplier = (streak: number): number => Math.min(TUNING.multCap, 1 + Math.floor(streak / TUNING.multStep));

export interface Matchable {
  midi: number;
  t: number;
}

/**
 * Find the pending note that a key press at song time `s` should claim: same pitch, inside the window, and the
 * earliest such note (rhythm-game "note lock"). Taking the nearest instead let a late press for one note steal the
 * next one of the same pitch, which then left the earlier note to be missed and the next press to count as wrong.
 * `pending(i)` says whether note i can still be claimed. Notes are sorted by time.
 */
export function findMatch(notes: readonly Matchable[], pending: (i: number) => boolean, midi: number, s: number, window: number = WINDOW.good): number {
  let lo = 0;
  let hi = notes.length;
  const from = s - window;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (notes[m].t < from) lo = m + 1;
    else hi = m;
  }
  for (let i = lo; i < notes.length && notes[i].t <= s + window; i++) {
    if (notes[i].midi === midi && pending(i)) return i;
  }
  return -1;
}

/**
 * How long each note has to be held to count in full, in song seconds: a share of its written length, or of the time
 * to the same hand's next note when that comes first (the hand has to move on). 0 for a note too short to judge.
 */
export function holdNeeds(notes: readonly { t: number; dur: number; hand: string }[]): Float32Array {
  const out = new Float32Array(notes.length);
  const next: Record<string, { t: number; after: number }> = {};
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const h = (next[n.hand] ??= { t: Infinity, after: Infinity });
    // notes struck together share the next onset
    if (n.t < h.t - 0.03) {
      h.after = h.t;
      h.t = n.t;
    }
    const len = Math.min(n.dur, h.after - n.t);
    if (len >= TUNING.hold.min) out[i] = len * TUNING.hold.share;
  }
  return out;
}

/**
 * The DD rule at the end of each phrase. Levelling up is immediate and visible (the reward); levelling down
 * waits for `downPasses` rough passes in a row so one stumble does not take notes away (hysteresis).
 * `fails` is the count of consecutive rough passes before this one.
 */
export function levelChange(acc: number, level: number, max: number, fails = TUNING.dd.downPasses - 1): { change: -1 | 0 | 1; fails: number } {
  if (acc >= TUNING.dd.up && level < max) return { change: 1, fails: 0 };
  if (acc < TUNING.dd.down) {
    const f = fails + 1;
    if (f >= TUNING.dd.downPasses && level > 0) return { change: -1, fails: 0 };
    return { change: 0, fails: f };
  }
  return { change: 0, fails: 0 };
}
