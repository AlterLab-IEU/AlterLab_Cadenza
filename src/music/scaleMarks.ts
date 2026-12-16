// What a jam marks on the keys: the notes of the scale, spelled from its tonic by scale degree (so E blues has a B♭
// for its flat fifth, F lydian a natural B for its sharp fourth, G bebop both F and F♯), each with its degree.

import { SCALES, pc, type ScaleId } from './theory';
import { ACC, LETTERS, keyForScale } from './keys';

/** How the scale is printed on the keys: note names, scale degrees, or the coloured keys alone. */
export type MarkMode = 'names' | 'degrees' | 'wash';

export const MARK_NAMES: Record<MarkMode, string> = { names: 'Note names', degrees: 'Degrees', wash: 'Colour only' };

const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

/** Semitones above the tonic to a degree, as players say them: ♭3, ♭7, and ♭5 in the blues or ♯4 in lydian. */
const DEGREE: Record<number, [number, number]> = {
  0: [1, 0], 1: [2, -1], 2: [2, 0], 3: [3, -1], 4: [3, 0], 5: [4, 0], 7: [5, 0], 8: [6, -1], 9: [6, 0], 10: [7, -1], 11: [7, 0],
};

/** The degree of a step in a scale: [number 1..7, alteration]. The tritone is ♯4 where the scale has no fourth. */
export function degreeOf(semis: number, steps: readonly number[]): [number, number] {
  const s = pc(semis);
  if (s === 6) return steps.includes(5) ? [5, -1] : [4, 1];
  return DEGREE[s];
}

export function degreeLabel(semis: number, steps: readonly number[]): string {
  const [n, a] = degreeOf(semis, steps);
  return `${ACC(a)}${n}`;
}

export interface ScaleNote {
  /** Pitch class 0..11. */
  pc: number;
  /** Spelled from the tonic by degree: "B♭", "E♯". */
  name: string;
  /** "1", "♭3", "♯4". */
  degree: string;
  tonic: boolean;
}

/** The scale from its tonic up, each note spelled by its degree in the key the scale is written in. */
export function scaleNotes(root: number, scale: ScaleId): ScaleNote[] {
  const key = keyForScale(root, scale);
  const steps = SCALES[scale].steps;
  return steps.map((s) => {
    const p = pc(root + s);
    const [n] = degreeOf(s, steps);
    const letter = (key.letter + n - 1) % 7;
    let alter = pc(p - LETTER_PC[letter]);
    if (alter > 6) alter -= 12;
    return { pc: p, name: `${LETTERS[letter]}${ACC(alter)}`, degree: degreeLabel(s, steps), tonic: s === 0 };
  });
}
