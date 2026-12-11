import { describe, expect, it } from 'vitest';
import { keyForScale, keySpeller, makeKey, parseKey, scaleTitle, signatureAlter, signatureLetters, spell, spellPc, LETTERS } from '../src/music/keys';
import { SCALES, diatonicChord, makeChord, respell, detectKey } from '../src/music/theory';

const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

describe('key signatures', () => {
  it('uses the conventional spelling for every tonic', () => {
    const major = Array.from({ length: 12 }, (_, p) => makeKey(p, 'major'));
    expect(major.map((k) => k.name.split(' ')[0])).toEqual(['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']);
    expect(major.map((k) => k.fifths)).toEqual([0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5]);
    const minor = Array.from({ length: 12 }, (_, p) => makeKey(p, 'minor'));
    expect(minor.map((k) => k.name.split(' ')[0])).toEqual(['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']);
    expect(minor.map((k) => k.fifths)).toEqual([-3, 4, -1, 6, 1, -4, 3, -2, 5, 0, -5, 2]);
  });

  it('writes sharps F C G D A E B and flats B E A D G C F', () => {
    expect(signatureLetters(makeKey(4, 'major')).map((s) => LETTERS[s.letter])).toEqual(['F', 'C', 'G', 'D']);
    expect(signatureLetters(makeKey(8, 'major')).map((s) => LETTERS[s.letter])).toEqual(['B', 'E', 'A', 'D']);
    expect(signatureAlter(makeKey(3, 'major'), 6)).toBe(-1); // E♭ major has B♭
    expect(signatureAlter(makeKey(3, 'major'), 3)).toBe(0); // and F natural
  });
});

describe('spelling', () => {
  it('spells every major and harmonic minor scale with seven different letters', () => {
    for (let p = 0; p < 12; p++) {
      for (const [mode, steps] of [['major', SCALES.major.steps], ['minor', SCALES.harmMinor.steps]] as const) {
        const key = makeKey(p, mode);
        const spelled = steps.map((s) => spell(60 + p + s, key));
        expect(new Set(spelled.map((x) => x.letter)).size).toBe(7);
      }
    }
  });

  it('round-trips letter, accidental and octave back to the MIDI pitch', () => {
    for (let p = 0; p < 12; p++) {
      for (const mode of ['major', 'minor'] as const) {
        const key = makeKey(p, mode);
        for (let m = 21; m <= 108; m++) {
          const s = spell(m, key);
          expect((s.octave + 1) * 12 + LETTER_PC[s.letter] + s.alter).toBe(m);
          expect(Math.abs(s.alter)).toBeLessThanOrEqual(2);
        }
      }
    }
  });

  it('spells chromatic notes the common-practice way', () => {
    const C = makeKey(0, 'major');
    expect(Array.from({ length: 12 }, (_, i) => spellPc(i, C))).toEqual(['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']);
    const a = makeKey(9, 'minor');
    expect([spellPc(8, a), spellPc(6, a), spellPc(3, a), spellPc(10, a)]).toEqual(['G♯', 'F♯', 'D♯', 'B♭']);
    expect(spell(68, makeKey(8, 'minor')).name).toBe('G♯4');
    expect(spell(67, makeKey(8, 'minor')).name).toBe('F𝄪4'); // leading tone of G♯ minor
    expect(spell(60, makeKey(1, 'minor')).name).toBe('B♯3'); // leading tone of C♯ minor, sounds as C4
    expect(spell(65, makeKey(6, 'major')).name).toBe('E♯4');
    expect(spell(63, makeKey(3, 'major')).name).toBe('E♭4');
  });
});

describe('reading keys and scales', () => {
  it('parses key names and scale titles', () => {
    expect(parseKey('E-flat major')?.fifths).toBe(-3);
    expect(parseKey('A minor')?.fifths).toBe(0);
    expect(parseKey('C♯ Harmonic minor')?.fifths).toBe(4);
    expect(parseKey('D Dorian')?.fifths).toBe(0);
    expect(parseKey('G Mixolydian')?.fifths).toBe(0);
    expect(parseKey('F Lydian')?.fifths).toBe(0);
    expect(parseKey('B♭ Blues')?.fifths).toBe(-5);
    expect(parseKey('F Major pentatonic')?.fifths).toBe(-1);
    expect(parseKey('Bb minor')?.fifths).toBe(-5);
    // "blues" and "bebop" start with a b that is not a flat
    expect(parseKey('A Blues')?.name).toBe('A minor');
    expect(parseKey('A blues')?.tonic).toBe(9);
    expect(parseKey('C Bebop')?.tonic).toBe(0);
    expect(parseKey('Bb blues')?.tonic).toBe(10);
  });

  it('spells the band chords of an A blues in A', () => {
    const k = keyForScale(9, 'blues');
    expect(k.name).toBe('A minor');
    expect(spellPc(4, k)).toBe('E');
    expect(spellPc(3, k)).toBe('D♯');
    expect(keySpeller(k)).toBeTypeOf('function');
  });

  it('titles scales with the tonic their family expects', () => {
    expect(scaleTitle(1, 'major')).toBe('D♭ Major');
    expect(scaleTitle(1, 'minor')).toBe('C♯ Natural minor');
    expect(scaleTitle(3, 'major')).toBe('E♭ Major');
    expect(scaleTitle(8, 'harmMinor')).toBe('G♯ Harmonic minor');
    expect(keyForScale(3, 'major').fifths).toBe(-3);
  });
});

describe('chord names', () => {
  it('names roots by quality when no key is known', () => {
    expect(makeChord(1, 'maj').name).toBe('D♭');
    expect(makeChord(1, 'min').name).toBe('C♯m');
    expect(makeChord(8, 'min').name).toBe('G♯m');
    expect(makeChord(8, 'maj').name).toBe('A♭');
  });

  it('spells roots in the key when one is given', () => {
    const E = keySpeller(makeKey(4, 'major'));
    expect(respell(makeChord(8, 'min'), E).name).toBe('G♯m');
    expect(respell(makeChord(3, 'maj'), E).name).toBe('D♯'); // III in E: chromatic, raised
    const Bb = keySpeller(makeKey(10, 'major'));
    expect(respell(makeChord(3, '7'), Bb).name).toBe('E♭7');
    expect(respell(makeChord(0, 'min', 3), Bb).name).toBe('Cm/E♭');
  });

  it('builds diatonic triads and sevenths with the right qualities', () => {
    const q = (scale: Parameters<typeof diatonicChord>[1], seventh: boolean) => Array.from({ length: 7 }, (_, d) => diatonicChord(0, scale, d, seventh).quality);
    expect(q('major', false)).toEqual(['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim']);
    expect(q('major', true)).toEqual(['maj7', 'm7', 'm7', 'maj7', '7', 'm7', 'm7b5']);
    expect(q('harmMinor', true)[0]).toBe('mMaj7');
    expect(q('harmMinor', true)[4]).toBe('7');
    expect(q('harmMinor', true)[6]).toBe('dim7');
  });

  it('finds keys by the Krumhansl-Kessler profiles', () => {
    const hist = new Array(12).fill(0);
    for (const s of SCALES.major.steps) hist[(s + 2) % 12] += 1; // D major scale
    hist[2] += 2; hist[9] += 1; // tonic and dominant weight
    expect(detectKey(hist)?.name).toBe('D major');
  });
});

import { keyFact, meterFact, rangeFact } from '../src/music/describe';
import { builtinSongs } from '../src/music/library';

describe('piece facts', () => {
  const song = (id: string) => builtinSongs().find((s) => s.id === id)!;
  it('explains key and time signatures in words', () => {
    expect(keyFact(song('chopin-nocturne-9-2'))).toBe('E-flat major: three flats in the key signature, B♭ E♭ A♭.');
    expect(keyFact(song('bach-minuet-g'))).toBe('G major: one sharp in the key signature, F♯.');
    expect(keyFact(song('ode-to-joy'))).toBe('C major: no sharps or flats.');
    expect(meterFact(song('chopin-nocturne-9-2'))).toBe('12/8: four beats in each bar, each a dotted quarter (three eighth notes).');
    expect(meterFact(song('fur-elise'))).toBe('3/8: three eighth-note beats in each bar.');
    expect(rangeFact(song('fur-elise'))).toBe('Lowest note E2, highest E5.');
  });
  it('numbers a pickup bar 0', () => {
    expect(song('fur-elise').barBase).toBe(0);
    expect(song('chopin-nocturne-9-2').barBase).toBe(0);
    expect(song('ode-to-joy').barBase).toBe(1);
    expect(song('bach-invention-1').barBase).toBe(1);
  });
});
