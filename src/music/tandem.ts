// Tandem: the hand-coordination ladder. Twelve two-bar patterns in the C five-finger position, ordered by how
// hard the relation between the hands is: mirrored fingers, parallel notes, one hand holding, one hand twice as
// fast, hands that never meet, a broken chord under a tune, a syncopation, three against two.
//
// The premise is from the tapping literature (Klapp, Nelson and Jagacinski 1998; Summers and Kennedy 1992): two
// rhythms practised apart do not add up to the two played at once. What is learned is one combined pattern that
// says, at each moment, both, left or right. So every rung is described here as that one pattern (`composite`),
// and nothing moves: the thumbs stay on C and G, and the only thing to solve is the hands against each other.

import { t } from '../core/i18n';
import { SongBuilder } from './builder';
import type { Hand, Song } from './song';

/** Ticks in a quarter note: eighths (3) and triplet quarters (4) both fall on the grid. */
export const TPQ = 6;
/** The tempo of the song the rungs are written in; each rung is played at its own share of it. */
export const BASE_BPM = 100;
/** Each rung is its two bars twice, then a bar of rest that the count-in of the next pass runs through. */
export const RUNG_BARS = 4;
const SLOT_BARS = RUNG_BARS + 1;
/** Ticks in the two bars a rung is written in. */
export const PATTERN = TPQ * 8;

/** C D E F G under the five fingers: left hand little finger on C3, right hand thumb on middle C. */
export const LEFT_KEYS = [48, 50, 52, 53, 55] as const;
export const RIGHT_KEYS = [60, 62, 64, 65, 67] as const;
/** Keys below this belong to the left hand's position, keys from it up to the right's. */
export const HAND_SPLIT = 58;

/** [start tick, length in ticks, degree 0 to 4 of the five-finger position]. */
export type Ev = [number, number, number];

export interface Rung {
  id: string;
  title: string;
  /** What each hand does, in a line. */
  cue: string;
  /** The tempo, in quarter notes a minute, at which the rung is cleared. */
  goal: number;
  /** Two bars of 4/4. */
  left: Ev[];
  right: Ev[];
  /** A rhythm that has to be heard first: the piano plays the rung once before the player does. */
  hear?: boolean;
  /** Words that carry the combined rhythm, when there is a well-known phrase for it. */
  say?: string;
}

/** Notes `step` ticks apart from tick `at`, each `len` ticks long; null is a rest. */
const run = (step: number, degrees: (number | null)[], len = step, at = 0): Ev[] =>
  degrees.flatMap((d, i) => (d === null ? [] : [[at + i * step, len, d] as Ev]));

const UP_DOWN = [0, 1, 2, 3, 4, 3, 2, 1];

export const RUNGS: Rung[] = [
  {
    id: 'mirror',
    title: 'Mirror',
    cue: 'Both thumbs start. The same fingers move together, in opposite directions.',
    goal: 96,
    right: run(6, UP_DOWN),
    left: run(6, [4, 3, 2, 1, 0, 1, 2, 3]),
  },
  {
    id: 'parallel',
    title: 'Parallel',
    cue: 'The same notes an octave apart. The fingers no longer match.',
    goal: 96,
    right: run(6, UP_DOWN),
    left: run(6, UP_DOWN),
  },
  {
    id: 'hold-walk',
    title: 'Hold and walk',
    cue: 'The left holds one note for the whole bar while the right walks.',
    goal: 96,
    right: run(6, UP_DOWN),
    left: [[0, 24, 0], [24, 24, 4]],
  },
  {
    id: 'walk-hold',
    title: 'Walk and hold',
    cue: 'The other way round: the right holds, the left walks.',
    goal: 92,
    right: [[0, 24, 2], [24, 24, 1]],
    left: run(6, UP_DOWN),
  },
  {
    id: 'two-for-one',
    title: 'Two for one',
    cue: 'Left in quarters, right in eighths. Every left note lands with a right one.',
    goal: 80,
    right: run(3, [...UP_DOWN, ...UP_DOWN]),
    left: run(6, [0, 4, 2, 4, 0, 4, 2, 4]),
  },
  {
    id: 'left-runs',
    title: 'The left runs',
    cue: 'Now the left has the eighths and the right the tune in quarters.',
    goal: 76,
    right: run(6, [2, 1, 0, 1, 2, 3, 4, 2]),
    left: run(3, [...UP_DOWN, ...UP_DOWN]),
  },
  {
    id: 'hand-to-hand',
    title: 'Hand to hand',
    cue: 'The hands never meet: left on the beat, right between the beats.',
    goal: 84,
    hear: true,
    right: run(6, [2, 2, 2, 2, 3, 3, 3, 3], 3, 3),
    left: run(6, [0, 4, 0, 4, 1, 4, 1, 4], 3),
  },
  {
    id: 'off-the-beat',
    title: 'Left off the beat',
    cue: 'The tune is on the beat in the right; the left answers between the beats.',
    goal: 80,
    hear: true,
    right: run(6, [4, 2, 3, 1, 2, 0, 1, 0]),
    left: run(6, [0, 2, 0, 2, 0, 2, 0, 2], 3, 3),
  },
  {
    id: 'alberti',
    title: 'Broken chord',
    cue: 'An Alberti bass in the left, long notes above it. The left must run by itself.',
    goal: 72,
    hear: true,
    right: [[0, 12, 2], [12, 12, 4], [24, 6, 3], [30, 6, 2], [36, 12, 1]],
    left: run(3, [0, 4, 2, 4, 0, 4, 2, 4, 1, 4, 3, 4, 1, 4, 3, 4]),
  },
  {
    id: 'tresillo',
    title: 'Three, three, two',
    cue: 'The left keeps the four beats. The right plays long, long, short across them.',
    goal: 84,
    hear: true,
    right: [[0, 9, 4], [9, 9, 2], [18, 6, 0], [24, 9, 3], [33, 9, 1], [42, 6, 0]],
    left: run(6, [0, 4, 0, 4, 0, 4, 0, 4]),
  },
  {
    id: 'three-two',
    title: 'Three against two',
    cue: 'Three even notes in the right for every two in the left.',
    goal: 66,
    hear: true,
    say: 'nice cup of tea',
    right: run(4, [0, 2, 4, 4, 2, 0, 1, 3, 4, 4, 3, 1]),
    left: run(6, [0, 4, 0, 4, 0, 4, 0, 4]),
  },
  {
    id: 'two-three',
    title: 'Two against three',
    cue: 'The same rhythm with the hands exchanged: the left has the three.',
    goal: 66,
    hear: true,
    say: 'nice cup of tea',
    right: run(6, [2, 4, 2, 4, 3, 4, 3, 1]),
    left: run(4, [0, 2, 4, 4, 2, 0, 0, 2, 4, 4, 2, 0]),
  },
];

export type SlotKind = 'T' | 'L' | 'R';

export interface Slot {
  tick: number;
  kind: SlotKind;
}

/** The rung as one rhythm: every moment at which something is played, and by which hands. */
export function composite(r: Rung): Slot[] {
  const l = new Set(r.left.map((e) => e[0]));
  const rt = new Set(r.right.map((e) => e[0]));
  return [...new Set([...l, ...rt])]
    .sort((a, b) => a - b)
    .map((tick) => ({ tick, kind: l.has(tick) && rt.has(tick) ? 'T' : l.has(tick) ? 'L' : 'R' }));
}

const WORD: Record<SlotKind, string> = { T: 'both', L: 'left', R: 'right' };

/** The shortest stretch, in ticks, after which the combined rhythm repeats: a beat, two beats, a bar or both bars. */
export function period(r: Rung): number {
  const slots = composite(r);
  const key = (s: Slot, p: number) => `${s.tick % p}${s.kind}`;
  for (const p of [TPQ, TPQ * 2, TPQ * 4, PATTERN]) {
    const first = new Set(slots.filter((s) => s.tick < p).map((s) => key(s, p)));
    const all = new Set(slots.map((s) => key(s, p)));
    if (first.size === all.size && slots.length === first.size * (PATTERN / p)) return p;
  }
  return PATTERN;
}

/** The combined rhythm in words, once through: "both, right" or "both, right, left, right". */
export function sayIt(r: Rung): string {
  const p = period(r);
  return composite(r)
    .filter((s) => s.tick < p)
    .map((s) => t(WORD[s.kind]))
    .join(', ');
}

/** Finger for a key of the position: 1 is the thumb in both hands. */
export function fingerFor(hand: Hand, midi: number): number {
  const d = (hand === 'R' ? RIGHT_KEYS : LEFT_KEYS).indexOf(midi as never);
  return d < 0 ? 0 : hand === 'R' ? d + 1 : 5 - d;
}

let cached: Song | null = null;

/** The whole ladder as one song: a phrase a rung, so moving on is moving the loop. */
export function tandemSong(): Song {
  if (cached) return cached;
  const b = new SongBuilder({
    id: 'tandem',
    title: 'Tandem',
    composer: 'Hands together',
    credit: 'Generated.',
    category: 'exercise',
    stars: 1,
    description: 'Two hands, one rhythm.',
    bpm: BASE_BPM,
    meter: { num: 4, den: 4 },
    keyName: 'C major',
  });
  RUNGS.forEach((r, k) => {
    const q0 = k * SLOT_BARS * 4;
    for (let rep = 0; rep < RUNG_BARS / 2; rep++) {
      const at = q0 + rep * 8;
      for (const [t, d, deg] of r.left) b.note('L', LEFT_KEYS[deg], at + t / TPQ, (d / TPQ) * 0.92, 76);
      for (const [t, d, deg] of r.right) b.note('R', RIGHT_KEYS[deg], at + t / TPQ, (d / TPQ) * 0.92, 76);
    }
    b.phrase(r.title, r.id, q0, q0 + RUNG_BARS * 4);
  });
  const song = b.build();
  for (const n of song.notes) n.finger = fingerFor(n.hand, n.midi) || undefined;
  // every rung counts its own four bars (the bar of rest after it has no number), and its triplets are triplets
  song.barCycle = SLOT_BARS;
  song.tuplets = true;
  cached = song;
  return song;
}
