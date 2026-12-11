// Keys and pitch spelling, the way a score spells them.
//
// A key is a tonic and a mode. Its signature is a count of fifths (sharps positive, flats negative), chosen the
// conventional way: D-flat major rather than C-sharp major, C-sharp minor rather than D-flat minor. Every pitch is
// spelled relative to the key as a scale degree plus an alteration: notes of the key take the key's letters;
// chromatic notes take the spellings common practice uses (in major: raised 1 and 4, lowered 3, 6 and 7; in minor:
// lowered 2, raised 3, 4, 6 and 7, so the leading tone of G-sharp minor is F double sharp). Octave numbers follow
// the letter, so C-flat 5 sounds as B4 and B-sharp 3 as C4 (scientific pitch, C4 = middle C = MIDI 60).

import { MAJOR_ROOT_NAMES, MINOR_ROOT_NAMES, SCALES, pc, type RootSpeller, type ScaleId } from './theory';

export type Mode = 'major' | 'minor';
export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'] as const;
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
/** Order in which sharps are added to a key signature (flats run the other way). */
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3]; // B E A D G C F

export interface Key {
  tonic: number; // pitch class
  mode: Mode;
  letter: number; // 0..6, C..B
  alter: number; // tonic's own accidental
  fifths: number; // -7..7
  name: string; // "E♭ major"
}

export interface Spelled {
  letter: number;
  alter: number; // -2..2
  octave: number;
  /** Diatonic staff step, C4 = 28. */
  step: number;
  name: string; // "F♯4"
}

/** Conventional tonic spelling per pitch class: [letter, alter] for major and minor keys. */
const MAJOR_TONIC: [number, number][] = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
const MINOR_TONIC: [number, number][] = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [6, -1], [6, 0]];

/** Circle-of-fifths position of a major key whose tonic is letter+alter. */
function majorFifths(letter: number, alter: number): number {
  const natural = [0, 2, 4, -1, 1, 3, 5][letter]; // C G D A E B and F at -1
  return natural + 7 * alter;
}

export const ACC = (a: number): string => (a === 0 ? '' : a === 1 ? '♯' : a === -1 ? '♭' : a === 2 ? '𝄪' : a === -2 ? '𝄫' : '');

export function makeKey(tonicPc: number, mode: Mode, spelling?: [number, number]): Key {
  const p = pc(tonicPc);
  const [letter, alter] = spelling ?? (mode === 'major' ? MAJOR_TONIC : MINOR_TONIC)[p];
  // A minor key shares the signature of its relative major three semitones up (and two letters up).
  const fifths = mode === 'major' ? majorFifths(letter, alter) : majorFifths(letter, alter) - 3;
  return { tonic: p, mode, letter, alter, fifths, name: `${LETTERS[letter]}${ACC(alter)} ${mode}` };
}

/** Accidental the key signature puts on a letter. */
export function signatureAlter(key: Key, letter: number): number {
  const f = key.fifths;
  let a = 0;
  if (f > 0) for (let i = 0; i < Math.min(7, f); i++) if (SHARP_ORDER[i] === letter) a = 1;
  if (f > 7) for (let i = 0; i < f - 7; i++) if (SHARP_ORDER[i] === letter) a = 2;
  if (f < 0) for (let i = 0; i < Math.min(7, -f); i++) if (FLAT_ORDER[i] === letter) a = -1;
  if (f < -7) for (let i = 0; i < -f - 7; i++) if (FLAT_ORDER[i] === letter) a = -2;
  return a;
}

/** The letters a signature alters, in the order they are written. */
export function signatureLetters(key: Key): { letter: number; alter: number }[] {
  const f = Math.max(-7, Math.min(7, key.fifths));
  if (f > 0) return SHARP_ORDER.slice(0, f).map((letter) => ({ letter, alter: 1 }));
  if (f < 0) return FLAT_ORDER.slice(0, -f).map((letter) => ({ letter, alter: -1 }));
  return [];
}

// Semitones above the tonic to [scale degree 0..6, alteration against the natural scale of the mode].
const MAJOR_MAP: [number, number][] = [[0, 0], [0, 1], [1, 0], [2, -1], [2, 0], [3, 0], [3, 1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
const MINOR_MAP: [number, number][] = [[0, 0], [1, -1], [1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [5, 0], [5, 1], [6, 0], [6, 1]];

function letterAlterOf(p: number, key: Key): [number, number] {
  const off = pc(p - key.tonic);
  const [deg] = (key.mode === 'major' ? MAJOR_MAP : MINOR_MAP)[off];
  const letter = (key.letter + deg) % 7;
  let alter = pc(p) - LETTER_PC[letter];
  if (alter > 6) alter -= 12;
  if (alter < -6) alter += 12;
  return [letter, alter];
}

/** Spell a MIDI pitch in a key. */
export function spell(midi: number, key: Key): Spelled {
  const [letter, alter] = letterAlterOf(midi, key);
  const natural = midi - alter;
  const octave = Math.floor(natural / 12) - 1;
  return { letter, alter, octave, step: octave * 7 + letter, name: `${LETTERS[letter]}${ACC(alter)}${octave}` };
}

/** Spell a pitch class in a key, without octave: "F♯", "B♭". */
export function spellPc(p: number, key: Key): string {
  const [letter, alter] = letterAlterOf(p, key);
  return `${LETTERS[letter]}${ACC(alter)}`;
}

/**
 * Read a key from a song's key name: "E-flat major", "C♯ minor", "Bb minor", "F major", or a scale title such as
 * "D Dorian" or "E♭ Harmonic minor" (modes and scales map to the major or minor key they are usually written in).
 */
export function parseKey(name: string): Key | null {
  // A lone "b" is a flat only when no word follows it: "Bb major" is B flat, "A blues" and "C bebop" are not flats.
  const m = /^\s*([A-Ga-g])\s*(-?\s*(?:flat|sharp)|[#♯♭]|b(?![a-z]))?\s*(.*)$/i.exec(name);
  if (!m) return null;
  const letter = 'CDEFGAB'.indexOf(m[1].toUpperCase());
  const accRaw = (m[2] ?? '').replace(/[-\s]/g, '').toLowerCase();
  const alter = accRaw === '#' || accRaw === '♯' || accRaw === 'sharp' ? 1 : accRaw === 'b' || accRaw === '♭' || accRaw === 'flat' ? -1 : 0;
  const rest = (m[3] ?? '').toLowerCase();
  const tonicPc = pc(LETTER_PC[letter] + alter);
  if (/minor|dorian|phrygian|aeolian|blues|minpent/.test(rest) && !/major pent/.test(rest)) {
    if (/dorian/.test(rest)) {
      // Dorian is natural minor with a raised sixth, one fifth sharper: D dorian has no sharps or flats.
      const k = makeKey(tonicPc, 'minor', [letter, alter]);
      return { ...k, fifths: k.fifths + 1, name: `${LETTERS[letter]}${ACC(alter)} dorian` };
    }
    return makeKey(tonicPc, 'minor', [letter, alter]);
  }
  if (/mixolydian|bebop/.test(rest)) {
    const k = makeKey(tonicPc, 'major', [letter, alter]);
    return { ...k, fifths: k.fifths - 1, name: `${LETTERS[letter]}${ACC(alter)} mixolydian` };
  }
  if (/lydian/.test(rest)) {
    const k = makeKey(tonicPc, 'major', [letter, alter]);
    return { ...k, fifths: k.fifths + 1, name: `${LETTERS[letter]}${ACC(alter)} lydian` };
  }
  return makeKey(tonicPc, 'major', [letter, alter]);
}

/** The conventional name of a key on a pitch class, for titles and menus: "D♭ major", "C♯ minor". */
export function keyName(tonicPc: number, mode: Mode): string {
  return makeKey(tonicPc, mode).name;
}

/** A chord-root speller bound to a key, for makeChord and respell. */
export const keySpeller = (key: Key): RootSpeller => (p) => spellPc(p, key);

/** The name a scale's tonic takes: D♭ for a major-family scale on C♯/D♭, C♯ for a minor-family one. */
export function scaleTonicName(root: number, scale: ScaleId): string {
  return (SCALES[scale].family === 'minor' ? MINOR_ROOT_NAMES : MAJOR_ROOT_NAMES)[pc(root)];
}

/** "D♭ Major", "C♯ Harmonic minor". */
export function scaleTitle(root: number, scale: ScaleId): string {
  return `${scaleTonicName(root, scale)} ${SCALES[scale].name}`;
}

/** The key a scale on a root is written in (modes with their usual signatures). */
export function keyForScale(root: number, scale: ScaleId): Key {
  return parseKey(scaleTitle(root, scale)) ?? makeKey(root, SCALES[scale].family);
}
