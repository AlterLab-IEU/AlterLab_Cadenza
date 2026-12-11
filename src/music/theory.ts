// Music theory helpers: note names, scales, chords, chord detection and key finding.

export const pc = (m: number): number => ((m % 12) + 12) % 12;
const BLACK_PCS = new Set([1, 3, 6, 8, 10]);
export const isBlack = (m: number): boolean => BLACK_PCS.has(pc(m));

export const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
/** Chord-root spelling that reads naturally in pop and classical charts. */
export const ROOT_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/**
 * Root names when no key is known. Major-family chords and keys prefer flats (D♭, A♭: fewer accidentals in their
 * keys); minor-family ones prefer C♯ and G♯ (C♯ minor has four sharps, D♭ minor would need eight flats).
 */
export const MAJOR_ROOT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const MINOR_ROOT_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];

export const octaveOf = (m: number): number => Math.floor(m / 12) - 1;

export function noteName(m: number, opts: { flats?: boolean; octave?: boolean } = {}): string {
  const n = (opts.flats ? FLAT_NAMES : SHARP_NAMES)[pc(m)];
  return opts.octave === false ? n : `${n}${octaveOf(m)}`;
}

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C4", "F#3", "Bb2", "C♯5", "Eb-1" to MIDI number. Throws on bad input so song data fails loudly. */
export function parseNote(s: string): number {
  const m = /^([A-Ga-g])([#♯b♭]*)(-?\d)$/.exec(s.trim());
  if (!m) throw new Error(`Bad note name: ${s}`);
  let p = LETTER_PC[m[1].toUpperCase()];
  for (const ch of m[2]) p += ch === '#' || ch === '♯' ? 1 : -1;
  return (parseInt(m[3], 10) + 1) * 12 + p;
}

// ---------- Scales ----------

export type ScaleId =
  | 'major' | 'minor' | 'dorian' | 'mixolydian' | 'harmMinor' | 'majPent' | 'minPent' | 'blues'
  | 'lydian' | 'melMinor' | 'bebopDom';

export interface ScaleDef {
  name: string;
  steps: number[];
  family: 'major' | 'minor';
  /** The 7-note parent used to build chords for pentatonic and blues scales. */
  parent: number[];
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const NAT_MINOR = [0, 2, 3, 5, 7, 8, 10];

export const SCALES: Record<ScaleId, ScaleDef> = {
  major: { name: 'Major', steps: MAJOR, family: 'major', parent: MAJOR },
  minor: { name: 'Natural minor', steps: NAT_MINOR, family: 'minor', parent: NAT_MINOR },
  dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10], family: 'minor', parent: [0, 2, 3, 5, 7, 9, 10] },
  mixolydian: { name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10], family: 'major', parent: [0, 2, 4, 5, 7, 9, 10] },
  harmMinor: { name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11], family: 'minor', parent: [0, 2, 3, 5, 7, 8, 11] },
  majPent: { name: 'Major pentatonic', steps: [0, 2, 4, 7, 9], family: 'major', parent: MAJOR },
  minPent: { name: 'Minor pentatonic', steps: [0, 3, 5, 7, 10], family: 'minor', parent: NAT_MINOR },
  blues: { name: 'Blues', steps: [0, 3, 5, 6, 7, 10], family: 'minor', parent: NAT_MINOR },
  lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11], family: 'major', parent: [0, 2, 4, 6, 7, 9, 11] },
  melMinor: { name: 'Melodic minor', steps: [0, 2, 3, 5, 7, 9, 11], family: 'minor', parent: [0, 2, 3, 5, 7, 9, 11] },
  // Bebop dominant: mixolydian with a passing major seventh, so chord tones land on the beat in running eighths.
  bebopDom: { name: 'Bebop dominant', steps: [0, 2, 4, 5, 7, 9, 10, 11], family: 'major', parent: [0, 2, 4, 5, 7, 9, 10] },
};

export const SCALE_ORDER: ScaleId[] = ['major', 'minor', 'majPent', 'minPent', 'blues', 'dorian', 'mixolydian', 'harmMinor', 'lydian', 'melMinor', 'bebopDom'];

export function scalePcs(root: number, scale: ScaleId): Set<number> {
  return new Set(SCALES[scale].steps.map((s) => pc(root + s)));
}

// ---------- Chords ----------

export type ChordQuality =
  | 'maj' | 'min' | 'dim' | 'aug' | 'sus2' | 'sus4' | '7' | 'maj7' | 'm7' | 'm7b5' | 'dim7' | '6' | 'm6' | 'add9' | '5' | 'mMaj7';

interface ChordDef {
  iv: number[];
  suffix: string;
  weight: number;
}

export const CHORD_DEFS: Record<ChordQuality, ChordDef> = {
  maj: { iv: [0, 4, 7], suffix: '', weight: 0.6 },
  min: { iv: [0, 3, 7], suffix: 'm', weight: 0.55 },
  dim: { iv: [0, 3, 6], suffix: 'dim', weight: 0.1 },
  aug: { iv: [0, 4, 8], suffix: 'aug', weight: 0 },
  sus2: { iv: [0, 2, 7], suffix: 'sus2', weight: 0.05 },
  sus4: { iv: [0, 5, 7], suffix: 'sus4', weight: 0.1 },
  '7': { iv: [0, 4, 7, 10], suffix: '7', weight: 0.5 },
  maj7: { iv: [0, 4, 7, 11], suffix: 'maj7', weight: 0.45 },
  m7: { iv: [0, 3, 7, 10], suffix: 'm7', weight: 0.45 },
  m7b5: { iv: [0, 3, 6, 10], suffix: 'm7♭5', weight: 0.2 },
  dim7: { iv: [0, 3, 6, 9], suffix: 'dim7', weight: 0.15 },
  '6': { iv: [0, 4, 7, 9], suffix: '6', weight: 0.1 },
  m6: { iv: [0, 3, 7, 9], suffix: 'm6', weight: 0.1 },
  add9: { iv: [0, 2, 4, 7], suffix: 'add9', weight: 0.1 },
  '5': { iv: [0, 7], suffix: '5', weight: -0.2 },
  mMaj7: { iv: [0, 3, 7, 11], suffix: 'm(maj7)', weight: 0.05 },
};

const QUALITIES = Object.keys(CHORD_DEFS) as ChordQuality[];

export interface ChordSym {
  root: number; // pitch class
  quality: ChordQuality;
  bass: number; // pitch class
  name: string;
  tones: number[]; // pitch classes
}

const MINORISH = new Set<ChordQuality>(['min', 'm7', 'm6', 'm7b5', 'dim', 'dim7', 'mMaj7']);

/** A spelling function for chord roots, such as one bound to a key (see keys.ts). */
export type RootSpeller = (pitchClass: number, minorish: boolean) => string;
const defaultSpeller: RootSpeller = (p, minorish) => (minorish ? MINOR_ROOT_NAMES : MAJOR_ROOT_NAMES)[pc(p)];

export function makeChord(root: number, quality: ChordQuality, bass = root, speller: RootSpeller = defaultSpeller): ChordSym {
  const r = pc(root);
  const b = pc(bass);
  const def = CHORD_DEFS[quality];
  const minorish = MINORISH.has(quality);
  return {
    root: r,
    quality,
    bass: b,
    name: `${speller(r, minorish)}${def.suffix}${b !== r ? `/${speller(b, false)}` : ''}`,
    tones: def.iv.map((i) => pc(r + i)),
  };
}

/** The same chord renamed with another speller (for example, in the session's key). */
export function respell(ch: ChordSym, speller: RootSpeller): ChordSym {
  return makeChord(ch.root, ch.quality, ch.bass, speller);
}

const SUFFIX_TO_QUALITY: Record<string, ChordQuality> = {
  '': 'maj', m: 'min', min: 'min', dim: 'dim', aug: 'aug', sus2: 'sus2', sus4: 'sus4', '7': '7',
  maj7: 'maj7', m7: 'm7', m7b5: 'm7b5', 'm7♭5': 'm7b5', ø7: 'm7b5', dim7: 'dim7', '°7': 'dim7', '6': '6', m6: 'm6', add9: 'add9', '5': '5',
  'm(maj7)': 'mMaj7', mMaj7: 'mMaj7',
};

/** "Am", "F#m7", "Bb", "G7", "C/E". */
export function parseChord(s: string): ChordSym {
  const [main, slash] = s.split('/');
  const m = /^([A-G])([#b♯♭]?)(.*)$/.exec(main.trim());
  if (!m) throw new Error(`Bad chord: ${s}`);
  let root = LETTER_PC[m[1]];
  if (m[2] === '#' || m[2] === '♯') root += 1;
  if (m[2] === 'b' || m[2] === '♭') root -= 1;
  const q = SUFFIX_TO_QUALITY[m[3]];
  if (!q) throw new Error(`Unknown chord suffix in ${s}`);
  let bass = root;
  if (slash) {
    const b = /^([A-G])([#b♯♭]?)$/.exec(slash.trim());
    if (!b) throw new Error(`Bad bass in ${s}`);
    bass = LETTER_PC[b[1]] + (b[2] === '#' || b[2] === '♯' ? 1 : b[2] ? -1 : 0);
  }
  return makeChord(root, q, bass);
}

/**
 * Name the chord in a set of sounding notes (any inversion, any octave).
 * Scores every root present against every chord type: matched tones, missing tones (a missing fifth is cheap),
 * extra tones, and a bonus when the root is in the bass. Returns null below the confidence floor.
 */
export function detectChord(midis: readonly number[], minScore = 3.2): ChordSym | null {
  if (midis.length < 2) return null;
  const set = new Set(midis.map(pc));
  if (set.size < 2) return null;
  let low = midis[0];
  for (const m of midis) if (m < low) low = m;
  const bass = pc(low);
  let best: ChordSym | null = null;
  let bestScore = -Infinity;
  for (let root = 0; root < 12; root++) {
    if (!set.has(root)) continue;
    for (const q of QUALITIES) {
      const def = CHORD_DEFS[q];
      let matched = 0;
      let missing = 0;
      for (const i of def.iv) {
        if (set.has((root + i) % 12)) matched++;
        else missing += i === 7 ? 0.3 : 1;
      }
      let extra = 0;
      for (const p of set) if (!def.iv.includes((p - root + 12) % 12)) extra++;
      const score = matched * 2 - missing * 2.2 - extra * 2.4 + (root === bass ? 0.8 : 0) + def.weight;
      if (score > bestScore) {
        bestScore = score;
        best = makeChord(root, q, bass);
      }
    }
  }
  return bestScore >= minScore ? best : null;
}

/** True when the pressed notes contain every chord tone and nothing outside the chord (doublings allowed). */
export function chordSatisfied(pressed: readonly number[], chord: ChordSym): boolean {
  const set = new Set(pressed.map(pc));
  for (const t of chord.tones) if (!set.has(t)) return false;
  for (const p of set) if (!chord.tones.includes(p)) return false;
  return true;
}

// ---------- Keys and progressions ----------

const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

function corr(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

export interface KeyGuess {
  root: number;
  mode: 'major' | 'minor';
  score: number;
  margin: number;
  name: string;
}

/** Krumhansl-Kessler key finding over a 12-bin pitch-class histogram. */
export function detectKey(hist: readonly number[]): KeyGuess | null {
  let total = 0;
  for (const h of hist) total += h;
  if (total <= 0) return null;
  const results: { root: number; mode: 'major' | 'minor'; score: number }[] = [];
  for (let r = 0; r < 12; r++) {
    const rot = hist.map((_, i) => hist[(i + r) % 12]);
    results.push({ root: r, mode: 'major', score: corr(rot, KK_MAJOR) });
    results.push({ root: r, mode: 'minor', score: corr(rot, KK_MINOR) });
  }
  results.sort((a, b) => b.score - a.score);
  const [a, b] = results;
  return {
    root: a.root,
    mode: a.mode,
    score: a.score,
    margin: a.score - b.score,
    name: `${(a.mode === 'minor' ? MINOR_ROOT_NAMES : MAJOR_ROOT_NAMES)[a.root]} ${a.mode}`,
  };
}

function qualityFromStack(third: number, fifth: number, seventh: number | null): ChordQuality {
  const tri: ChordQuality =
    third === 4 && fifth === 7 ? 'maj' : third === 3 && fifth === 7 ? 'min' : third === 3 && fifth === 6 ? 'dim' : third === 4 && fifth === 8 ? 'aug' : 'maj';
  if (seventh === null) return tri;
  if (tri === 'maj') return seventh === 11 ? 'maj7' : '7';
  if (tri === 'min') return seventh === 11 ? 'mMaj7' : 'm7';
  if (tri === 'dim') return seventh === 9 ? 'dim7' : 'm7b5';
  return tri; // augmented with a seventh has no symbol here; the triad stands
}

/** Diatonic chord on a scale degree (0-based), stacked in thirds from the scale's 7-note parent. */
export function diatonicChord(keyRoot: number, scale: ScaleId, degree: number, seventh = false): ChordSym {
  const s = SCALES[scale].parent;
  const at = (i: number) => s[i % 7] + 12 * Math.floor(i / 7);
  const base = at(degree);
  const third = at(degree + 2) - base;
  const fifth = at(degree + 4) - base;
  const sev = seventh ? at(degree + 6) - base : null;
  return makeChord(keyRoot + base, qualityFromStack(third, fifth, sev));
}

/** A looping progression (one chord per bar) that suits the chosen scale. */
export function progressionFor(keyRoot: number, scale: ScaleId): ChordSym[] {
  const d = (deg: number, sev = false) => diatonicChord(keyRoot, scale, deg, sev);
  switch (scale) {
    case 'major':
    case 'majPent':
      return [d(0), d(4), d(5), d(3)];
    case 'minor':
    case 'minPent':
      return [d(0), d(5), d(2), d(6)];
    case 'dorian':
      return [d(0, true), d(0, true), d(3, true), d(3, true)];
    case 'mixolydian':
    case 'bebopDom':
      return [d(0), d(6), d(3), d(0)];
    case 'lydian':
      return [d(0, true), d(1), d(0, true), d(1)];
    case 'melMinor':
      return [d(0), d(3), d(0), d(4)];
    case 'harmMinor':
      return [d(0), d(3), d(4), d(0)];
    case 'blues': {
      const I = makeChord(keyRoot, '7');
      const IV = makeChord(keyRoot + 5, '7');
      const V = makeChord(keyRoot + 7, '7');
      return [I, I, I, I, IV, IV, I, I, V, IV, I, V];
    }
  }
}

/**
 * A jazz progression for the session band when the player isn't leading the harmony: one array of chords per bar,
 * the bar split evenly between them. Swing in a major key turns around ii-V-I-VI; a minor key goes iiø-V-i; dorian
 * vamps i7-IV7; blues, mixolydian and bebop dominant play a 12-bar jazz blues.
 */
export function jazzProgression(keyRoot: number, scale: ScaleId): ChordSym[][] {
  const k = (iv: number, q: ChordQuality) => makeChord(keyRoot + iv, q);
  switch (scale) {
    case 'blues':
    case 'mixolydian':
    case 'bebopDom':
      return [
        [k(0, '7')], [k(5, '7')], [k(0, '7')], [k(7, 'm7'), k(0, '7')],
        [k(5, '7')], [k(6, 'dim7')], [k(0, '7')], [k(9, '7')],
        [k(2, 'm7')], [k(7, '7')], [k(0, '7'), k(9, '7')], [k(2, 'm7'), k(7, '7')],
      ];
    case 'dorian':
      return [[k(0, 'm7')], [k(5, '7')], [k(0, 'm7')], [k(5, '7')]];
    case 'minor':
    case 'minPent':
    case 'harmMinor':
    case 'melMinor':
      return [[k(2, 'm7b5')], [k(7, '7')], [k(0, 'm7')], [k(0, 'm7')]];
    case 'lydian':
      return [[k(0, 'maj7')], [k(2, '7')], [k(0, 'maj7')], [k(2, '7')]];
    case 'major':
    case 'majPent':
      return [[k(2, 'm7')], [k(7, '7')], [k(0, 'maj7')], [k(9, '7')]];
  }
}

/** Intervals above the root for a jazz voicing of each quality: guide tones plus colour (9ths, 13ths). */
const JAZZ_TONES: Record<ChordQuality, number[]> = {
  maj: [4, 7, 9, 14], // 6/9
  min: [3, 7, 10, 14], // m9
  dim: [3, 6, 9, 12],
  aug: [4, 8, 10, 14],
  sus2: [2, 7, 10, 14],
  sus4: [5, 7, 10, 14],
  '7': [4, 9, 10, 14], // 3, 13, b7, 9
  maj7: [4, 7, 11, 14],
  m7: [3, 7, 10, 14],
  m7b5: [3, 6, 10, 12],
  dim7: [3, 6, 9, 12],
  '6': [4, 7, 9, 14],
  m6: [3, 7, 9, 14],
  add9: [4, 7, 11, 14],
  '5': [7, 12, 14, 19],
  mMaj7: [3, 7, 11, 14],
};

/**
 * Rootless jazz voicing (the bass has the root). A form stacks 3-5-7-9 up from the third, B form 7-9-3-5 up from
 * the seventh; whichever moves least from the previous voicing wins, lowest note kept between lo and lo + 12.
 */
export function jazzVoicing(ch: ChordSym, prev: readonly number[] | null, lo = 50, hi = 74): number[] {
  const iv = JAZZ_TONES[ch.quality];
  const a = [iv[0], iv[1], iv[2], iv[3]]; // 3 5 7 9 (or the quality's equivalents)
  const b = [iv[2], iv[3], iv[0] + 12, iv[1] + 12]; // 7 9 3 5
  const forms = [a, b].map((f) => f.map((x) => x - f[0]));
  const firsts = [a[0], b[0]];
  const cands: number[][] = [];
  forms.forEach((f, i) => {
    for (let start = lo; start < lo + 12; start++) {
      if (pc(start) !== pc(ch.root + firsts[i])) continue;
      const v = f.map((x) => start + x);
      if (v[v.length - 1] <= hi) cands.push(v);
    }
  });
  if (cands.length === 0) return voiceChord(ch, prev, lo, hi);
  const center = lo + 9;
  const cost = (v: number[]): number => {
    if (!prev || prev.length === 0) return Math.abs(v[0] - center);
    let c = 0;
    for (const n of v) {
      let best = Infinity;
      for (const p of prev) best = Math.min(best, Math.abs(n - p));
      c += best;
    }
    return c + Math.abs(v[0] - center) * 0.15;
  };
  cands.sort((x, y) => cost(x) - cost(y));
  return cands[0];
}

/** Shell voicing (root, 3rd, 7th or 6th) for a left hand or a guitar's Freddie Green chords. */
export function shellVoicing(ch: ChordSym, lo = 43): number[] {
  const root = lo + ((ch.root - pc(lo) + 12) % 12);
  const third = CHORD_DEFS[ch.quality].iv.includes(3) ? 3 : CHORD_DEFS[ch.quality].iv.includes(5) && !CHORD_DEFS[ch.quality].iv.includes(4) ? 5 : 4;
  const sev = CHORD_DEFS[ch.quality].iv.find((x) => x >= 9) ?? (ch.quality === 'maj' ? 9 : ch.quality === 'min' ? 10 : 7);
  return [root, root + sev, root + third + 12];
}

/**
 * Voice a chord as a pad or comp would: 3 or 4 tones inside [lo, hi], moving as little as possible from the
 * previous voicing (or sitting near the middle of the range when there is none).
 */
export function voiceChord(ch: ChordSym, prev: readonly number[] | null, lo = 55, hi = 74): number[] {
  const tones = ch.tones.slice(0, 4);
  const candidates: number[][] = [];
  for (let inv = 0; inv < tones.length; inv++) {
    const order = [...tones.slice(inv), ...tones.slice(0, inv)];
    for (let start = lo; start < lo + 12; start++) {
      if (pc(start) !== order[0]) continue;
      const v = [start];
      for (let i = 1; i < order.length; i++) {
        let n = v[i - 1] + 1;
        while (pc(n) !== order[i]) n++;
        v.push(n);
      }
      if (v[v.length - 1] <= hi) candidates.push(v);
    }
  }
  if (candidates.length === 0) return tones.map((t) => lo + ((t - pc(lo) + 12) % 12));
  const center = (lo + hi) / 2;
  const cost = (v: number[]): number => {
    if (!prev || prev.length === 0) return Math.abs(v.reduce((a, b) => a + b, 0) / v.length - center);
    let c = 0;
    for (const n of v) {
      let best = Infinity;
      for (const p of prev) best = Math.min(best, Math.abs(n - p));
      c += best;
    }
    return c;
  };
  candidates.sort((a, b) => cost(a) - cost(b));
  return candidates[0];
}

/** Dynamic markings with their velocity bands, from the same table as the touch meter (dynamics.ts EDGES). */
export const DYNAMICS: { mark: string; lo: number; hi: number }[] = [
  { mark: 'pp', lo: 1, hi: 40 },
  { mark: 'p', lo: 41, hi: 56 },
  { mark: 'mp', lo: 57, hi: 71 },
  { mark: 'mf', lo: 72, hi: 87 },
  { mark: 'f', lo: 88, hi: 103 },
  { mark: 'ff', lo: 104, hi: 127 },
];
