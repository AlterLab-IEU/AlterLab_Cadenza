// Walking bass and comping figures, as pure functions of the chords so they can be tested without audio.
//
// The walking line follows the rules a jazz bassist learns first: the root on the beat a chord arrives, a chord
// tone on the other strong beat, passing tones between, and the beat before a chord change approaches the new
// root by a half step (or from its fifth). At the lowest intensity the bass plays a two-feel; at the highest it
// adds the skip notes (a ghosted triplet pickup) that push the time forward.

import { CHORD_DEFS, SCALES, pc, type ChordSym, type ScaleId } from '../music/theory';

export const BASS_LO = 31; // G1
export const BASS_HI = 50; // D3

export interface WalkNote {
  /** Beat in the bar (0-based). */
  beat: number;
  /** Offset from the beat in beats; negative for a skip note that falls before it. */
  offset: number;
  midi: number;
  vel: number;
  /** Length in beats. */
  dur: number;
  ghost?: boolean;
}

export interface WalkState {
  prev: number | null;
  dir: 1 | -1;
}

export const newWalk = (): WalkState => ({ prev: null, dir: 1 });

/** The MIDI note with pitch class p nearest to `near`, inside [lo, hi]. */
export function nearestPc(p: number, near: number, lo = BASS_LO, hi = BASS_HI): number {
  let best = lo + ((p - pc(lo) + 12) % 12);
  let bestD = Infinity;
  for (let m = best; m <= hi; m += 12) {
    const d = Math.abs(m - near);
    if (d < bestD) {
      bestD = d;
      best = m;
    }
  }
  return best;
}

function chordPcs(ch: ChordSym): number[] {
  return CHORD_DEFS[ch.quality].iv.map((i) => pc(ch.root + i));
}

/** Scale degrees the passing tones are drawn from: the chord's own mode (mixolydian for a 7, dorian for m7...). */
function passingPcs(ch: ChordSym): Set<number> {
  const mode: ScaleId =
    ch.quality === '7' ? 'mixolydian' : ch.quality === 'm7' || ch.quality === 'min' || ch.quality === 'm6' ? 'dorian' : ch.quality === 'm7b5' || ch.quality === 'dim' || ch.quality === 'dim7' ? 'minor' : 'major';
  return new Set(SCALES[mode].steps.map((s) => pc(ch.root + s)));
}

function rootNear(ch: ChordSym, near: number): number {
  // Keep the root in the low, round register most of the time.
  const target = Math.max(BASS_LO + 2, Math.min(43, near));
  return nearestPc(ch.root, target);
}

/** One walking note for beat `beat` of a bar, given the chord now and the chord on the next beat. */
export function walkStep(
  s: WalkState,
  now: ChordSym,
  prevBeatChord: ChordSym | null,
  after: ChordSym | null,
  beat: number,
  beatsPerBar: number,
  tier: number,
  rnd: () => number,
): WalkNote[] {
  const prev = s.prev ?? 38;
  const out: WalkNote[] = [];
  const arriving = beat === 0 || !prevBeatChord || prevBeatChord.name !== now.name;
  const changing = !!after && after.name !== now.name;
  const lastBeat = beat === beatsPerBar - 1;
  const strong = beat === 0 || (beatsPerBar === 4 && beat === 2);

  if (tier === 0) {
    // Two-feel: half notes on one and three (dotted half in 3/4), root then fifth.
    if (!(beat === 0 || (beatsPerBar === 4 && beat === 2))) return out;
    const len = beatsPerBar === 4 ? 2 : 3;
    const midi = arriving ? rootNear(now, prev) : nearestPc(pc(now.root + 7), prev);
    s.prev = midi;
    out.push({ beat, offset: 0, midi, vel: beat === 0 ? 0.85 : 0.75, dur: len * 0.9 });
    return out;
  }

  let midi: number;
  if (arriving) {
    midi = rootNear(now, prev);
  } else if (changing || (lastBeat && after)) {
    // Approach the next root: a half step from whichever side continues the line, sometimes from its fifth.
    const target = rootNear(after ?? now, prev);
    const below = target - 1;
    const above = target + 1;
    if (tier >= 2 && rnd() < 0.2 && target + 7 <= BASS_HI && Math.abs(target + 7 - prev) <= 7) midi = target + 7;
    else midi = Math.abs(below - prev) <= Math.abs(above - prev) ? below : above;
    if (midi === prev) midi = midi === below ? above : below;
  } else if (strong) {
    // A chord tone (third or fifth) other than the note just played, moving in the line's direction.
    const tones = chordPcs(now).filter((p) => p !== pc(now.root));
    const cands = tones.map((p) => nearestPc(p, prev + s.dir * 3)).filter((m) => m !== prev);
    cands.sort((a, b) => Math.abs(a - (prev + s.dir * 3)) - Math.abs(b - (prev + s.dir * 3)));
    midi = cands[0] ?? rootNear(now, prev);
  } else {
    // A passing tone: the next scale step in the line's direction.
    const scale = passingPcs(now);
    midi = prev + s.dir;
    while (!scale.has(pc(midi))) midi += s.dir;
    if (midi === prev) midi += s.dir;
  }
  if (midi > BASS_HI) midi -= 12;
  if (midi < BASS_LO) midi += 12;
  if (midi >= 46) s.dir = -1;
  else if (midi <= 35) s.dir = 1;
  else if (rnd() < 0.15) s.dir = s.dir === 1 ? -1 : 1;
  s.prev = midi;

  if (tier >= 3 && !strong && rnd() < 0.4) {
    // Skip note: a ghosted triplet pickup into the beat, on the note before.
    out.push({ beat, offset: -1 / 3, midi: prev, vel: 0.32, dur: 0.12, ghost: true });
  }
  out.push({ beat, offset: 0, midi, vel: strong ? 0.86 : 0.74, dur: 0.92 });
  return out;
}

/** A whole bar of walking bass from the chord on each beat and the chord that starts the next bar. */
export function walkBar(
  s: WalkState,
  chords: readonly (ChordSym | null)[],
  next: ChordSym | null,
  tier: number,
  rnd: () => number,
  prevBarChord: ChordSym | null = null,
): WalkNote[] {
  const n = chords.length;
  const out: WalkNote[] = [];
  let last = prevBarChord;
  for (let b = 0; b < n; b++) {
    const now = chords[b] ?? last;
    if (!now) continue;
    const after = b + 1 < n ? chords[b + 1] ?? now : next;
    out.push(...walkStep(s, now, b === 0 ? null : last, after, b, n, tier, rnd));
    last = now;
  }
  return out;
}

export interface CompHit {
  step: number;
  /** Length in steps. */
  len: number;
  accent: boolean;
}

/** Parse a comp figure: x/o start a chord, - holds it, . rests. */
export function parseComp(fig: string): CompHit[] {
  const out: CompHit[] = [];
  for (let i = 0; i < fig.length; i++) {
    const c = fig[i];
    if (c !== 'x' && c !== 'o') continue;
    let len = 1;
    while (fig[i + len] === '-') len++;
    out.push({ step: i, len, accent: c === 'x' });
  }
  return out;
}
