// More originals for Cadenza (AlterLab): a bossa nova, a jazz waltz, and the theme written for the app's launch film.
// Jazz pieces are written in straight eighths and swung on the way in (jazz.ts); the bossa and the theme stay straight.

import { SongBuilder, type SeqItem } from './builder';
import { chart, guideTones, swungBars, voice } from './jazz';
import { parseChord, parseNote } from './theory';
import type { Song } from './song';

/** Guide tones in the two-bar bossa rhythm (x . . x . . x . | . . x . . x . .), one chord or two per bar. */
function compBossa(b: SongBuilder, firstBar: number, bars: string[][], vel = 58): void {
  let prev: [number, number] = [53, 58];
  bars.forEach((bar, i) => {
    const at = b.bar(firstBar + i);
    const last = i === bars.length - 1;
    const hits: [string, number, number][] = last
      ? [[bar[0], 0, 3.8]]
      : bar.length === 2
        ? [[bar[0], 0, 1.4], [bar[0], 1.5, 0.4], [bar[1], 2, 1.4], [bar[1], 3.5, 0.4]]
        : i % 2 === 0
          ? [[bar[0], 0, 1.4], [bar[0], 1.5, 1.4], [bar[0], 3, 0.9]]
          : [[bar[0], 1, 1.4], [bar[0], 2.5, 1.4]];
    for (const [sym, off, dur] of hits) {
      const v = voice(guideTones(sym), prev);
      prev = v;
      b.note('L', v[0], at + off, dur, vel).note('L', v[1], at + off, dur, vel - 4);
    }
  });
}

/** Guide tones on one and late on two, the waltz's Charleston; the last bar holds root and guide tones. */
function compWaltz(b: SongBuilder, firstBar: number, bars: string[][], vel = 58): void {
  let prev: [number, number] = [53, 58];
  bars.forEach((bar, i) => {
    const at = b.bar(firstBar + i);
    const last = i === bars.length - 1;
    const hits: [number, number][] = last ? [[0, 2.8]] : [[0, 0.9], [5 / 3, 1.1]];
    for (const [off, dur] of hits) {
      const v = voice(guideTones(bar[0]), prev);
      prev = v;
      b.note('L', v[0], at + off, dur, vel).note('L', v[1], at + off, dur, vel - 4);
      if (last) b.note('L', parseChord(bar[0]).root + 36, at + off, dur, vel);
    }
  });
}

function saltAir(): Song {
  const b = new SongBuilder({
    id: 'salt-air',
    title: 'Salt Air',
    composer: 'AlterLab',
    credit: 'Original for Cadenza. A 16-bar bossa nova, played twice.',
    category: 'jazz',
    stars: 2,
    description:
      'Bossa nova in C: long, easy notes in the right hand over a left hand that plays the two-bar bossa rhythm with '
      + 'thirds and sevenths. Straight eighths, never swung; let the guitar and bass carry the groove.',
    bpm: 128,
    meter: { num: 4, den: 4 },
    keyName: 'C major',
  });
  const head: SeqItem[][] = [
    [['E5', 1.5], ['D5', 0.5], ['E5', 2]],
    [['G5', 1.5], ['E5', 0.5], ['B4', 2]],
    [['C5', 1], ['D5', 0.5], ['F5', 1], ['E5', 0.5], ['D5', 1]],
    [['B4', 3], [null, 1]],
    [['G5', 1.5], ['D5', 0.5], ['E5', 2]],
    [['C#5', 1.5], ['E5', 0.5], ['G5', 2]],
    [['F5', 1.5], ['E5', 0.5], ['D5', 1], ['C5', 1]],
    [['B4', 1.5], ['C5', 0.5], ['D5', 2]],
    [['E5', 1.5], ['G5', 0.5], ['B5', 2]],
    [['Bb5', 1.5], ['G5', 0.5], ['E5', 2]],
    [['A5', 2], ['G5', 1], ['F5', 1]],
    [['Ab5', 2], ['F5', 1], ['D5', 1]],
    [['G5', 1.5], ['E5', 0.5], ['D5', 2]],
    [['C#5', 1.5], ['E5', 0.5], ['G5', 1], ['E5', 1]],
    [['F5', 1], ['D5', 1], ['B4', 1], ['G4', 1]],
    [['C5', 3], [null, 1]],
  ];
  let q = 0;
  for (const bar of [...head, ...head]) q = b.seq('R', q, bar, { vel: 76, legato: 0.95 });
  const changes = [['Cmaj7'], ['Cmaj7'], ['Dm7'], ['G7'], ['Em7'], ['A7'], ['Dm7'], ['G7'], ['Cmaj7'], ['C7'], ['Fmaj7'], ['Fm6'], ['Em7'], ['A7'], ['Dm7', 'G7'], ['Cmaj7']];
  compBossa(b, 0, [...changes, ...changes]);
  chart(b, 0, [...changes, ...changes]);
  b.phrase('Opening', 'a1', b.bar(0), b.bar(4))
    .phrase('Through A7', 'a2', b.bar(4), b.bar(8))
    .phrase('Up to the minor six', 'b1', b.bar(8), b.bar(12))
    .phrase('Home', 'b2', b.bar(12), b.bar(16))
    .phrase('Opening', 'a1', b.bar(16), b.bar(20))
    .phrase('Through A7', 'a2', b.bar(20), b.bar(24))
    .phrase('Up to the minor six', 'b1', b.bar(24), b.bar(28))
    .phrase('Home, to end', 'b2', b.bar(28), b.bar(32));
  b.backing('bossa', {
    voices: { kit: 'studio', bass: 'upright', keys: 'guitar' },
    intensity: [[0, 0.4], [8, 0.5], [16, 0.55], [24, 0.6], [31, 0.35]],
  });
  return b.build();
}

function lanterns(): Song {
  const b = new SongBuilder({
    id: 'lanterns',
    title: 'Lanterns',
    composer: 'AlterLab',
    credit: 'Original for Cadenza. A 16-bar jazz waltz in D minor, played twice.',
    category: 'jazz',
    stars: 3,
    description:
      'A jazz waltz: three beats to the bar, swung eighths, and a minor ii-V (Em7♭5 to A7) pulling back to D minor. '
      + 'The left hand comps on one and late on two while the bass walks in three.',
    bpm: 138,
    meter: { num: 3, den: 4 },
    keyName: 'D minor',
  });
  const head: SeqItem[][] = [
    [['A4', 1], ['D5', 1], ['F5', 1]],
    [['E5', 2], ['D5', 1]],
    [['Bb4', 1], ['D5', 1], ['G5', 1]],
    [['F5', 2], ['E5', 1]],
    [['A5', 1.5], ['G5', 0.5], ['F5', 1]],
    [['D5', 2], ['F5', 1]],
    [['G5', 1], ['E5', 1], ['Bb4', 1]],
    [['C#5', 3]],
    [['A4', 1], ['D5', 1], ['F5', 1]],
    [['F#5', 2], ['A5', 1]],
    [['Bb5', 1.5], ['A5', 0.5], ['G5', 1]],
    [['E5', 2], ['G5', 1]],
    [['A5', 1], ['F5', 1], ['C5', 1]],
    [['D5', 1], ['E5', 0.5], ['G5', 0.5], ['Bb5', 1]],
    [['G5', 1], ['E5', 1], ['C#5', 1]],
    [['D5', 3]],
  ];
  swungBars(b, 'R', 0, [...head, ...head], 80);
  const changes = [['Dm7'], ['Dm7'], ['Gm7'], ['C7'], ['Fmaj7'], ['Bbmaj7'], ['Em7b5'], ['A7'], ['Dm7'], ['D7'], ['Gm7'], ['C7'], ['Fmaj7'], ['Em7b5'], ['A7'], ['Dm7']];
  compWaltz(b, 0, [...changes, ...changes]);
  chart(b, 0, [...changes, ...changes]);
  b.phrase('Rising in D minor', 'a1', b.bar(0), b.bar(4))
    .phrase('To the minor ii-V', 'a2', b.bar(4), b.bar(8))
    .phrase('D7, a brighter turn', 'b1', b.bar(8), b.bar(12))
    .phrase('Home', 'b2', b.bar(12), b.bar(16))
    .phrase('Rising in D minor', 'a1', b.bar(16), b.bar(20))
    .phrase('To the minor ii-V', 'a2', b.bar(20), b.bar(24))
    .phrase('D7, a brighter turn', 'b1', b.bar(24), b.bar(28))
    .phrase('Home, to end', 'b2', b.bar(28), b.bar(32));
  b.backing('jazzwaltz', {
    voices: { kit: 'brushes', bass: 'upright', keys: 'vibes' },
    intensity: [[0, 0.38], [8, 0.5], [16, 0.58], [24, 0.62], [31, 0.32]],
  });
  return b.build();
}

/**
 * The launch film's theme, for solo piano: 42 bars at 120 BPM and a last chord left to ring for six seconds, 90 seconds
 * in all. A two-bar prelude, the theme over a flowing left hand, a syncopated second theme, the theme in octaves, a
 * music-box interlude high on the keys, the theme once more and a cadence.
 */
function openingNight(): Song {
  const b = new SongBuilder({
    id: 'opening-night',
    title: 'Opening Night',
    composer: 'AlterLab',
    credit: 'Original for Cadenza, written for its launch film, where it is played on the Salamander grand (Alexander Holm, CC BY 3.0).',
    category: 'song',
    stars: 4,
    description:
      'A theme for solo piano: a quiet prelude, the theme over a flowing left hand, a syncopated second theme, the '
      + 'theme in octaves, a music-box interlude high on the keys and a last return. Ninety seconds, pedalled bar by bar, '
      + 'and a last chord held while it rings.',
    bpm: 120,
    meter: { num: 4, den: 4 },
    keyName: 'C major',
  });
  // one key struck once: a note that lands on a key already struck at that moment (melody and left hand meeting) is
  // left out
  const struck = new Set<string>();
  const put = (hand: 'L' | 'R', m: number, q: number, d: number, v: number) => {
    const k = `${Math.round(q * 1000)}:${m}`;
    if (struck.has(k)) return;
    struck.add(k);
    b.note(hand, m, q, d, v);
  };
  // one chord a bar
  const theme = ['Fmaj7', 'G', 'Em7', 'Am'];
  const answer = ['Dm7', 'G', 'Csus4', 'C'];
  const second = ['Am', 'F', 'C', 'G', 'Am', 'F', 'Dm7', 'G'];
  const musicBox = ['Dm7', 'Em7', 'Fmaj7', 'G'];
  const cadence = ['Dm7', 'G7', 'Csus4', 'C'];
  /** Bars of prelude before the theme, and bars the last chord rings. */
  const PRE = 2;
  const RING = 3;
  const changes = [...theme.slice(0, PRE), ...theme, ...theme, ...answer, ...second, ...theme, ...answer, ...musicBox, ...theme, ...cadence, 'C'];
  const FINAL = changes.length - 1;

  // ---- melody, a bar per row
  const A: SeqItem[][] = [
    [['A4', 1.5], ['C5', 0.5], ['E5', 2]],
    [['D5', 1.5], ['B4', 0.5], ['G4', 2]],
    [['G4', 1.5], ['B4', 0.5], ['D5', 1], ['E5', 1]],
    [['C5', 2.5], ['E5', 0.5], ['D5', 0.5], ['B4', 0.5]],
  ];
  const B: SeqItem[][] = [
    [['F5', 1.5], ['E5', 0.5], ['D5', 1], ['A4', 1]],
    [['B4', 1], ['D5', 1], ['G5', 2]],
    [['F5', 1.5], ['G5', 0.5], ['F5', 1], ['D5', 1]],
    [['E5', 3], ['D5', 0.5], ['E5', 0.5]],
  ];
  const S: SeqItem[][] = [
    [[null, 0.5], ['E5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 1], ['A4', 1]],
    [[null, 0.5], ['F5', 0.5], ['F5', 0.5], ['E5', 0.5], ['C5', 1], ['A4', 1]],
    [[null, 0.5], ['G5', 0.5], ['G5', 0.5], ['E5', 0.5], ['C5', 1], ['E5', 1]],
    [['D5', 1.5], ['B4', 0.5], ['G4', 2]],
    [[null, 0.5], ['E5', 0.5], ['E5', 0.5], ['D5', 0.5], ['C5', 1], ['A4', 1]],
    [[null, 0.5], ['A5', 0.5], ['A5', 0.5], ['G5', 0.5], ['F5', 1], ['C5', 1]],
    [['D5', 1], ['E5', 1], ['F5', 1], ['A5', 1]],
    [['G5', 1.5], ['F5', 0.5], ['D5', 1], ['B4', 1]],
  ];
  const prelude: SeqItem[][] = [[['A4', 2], ['E5', 2]], [['D5', 2], ['B4', 2]]];
  const box: SeqItem[][] = [
    [['A5', 1], ['F5', 1], ['E5', 1], ['D5', 1]],
    [['B5', 1], ['G5', 1], ['E5', 1], ['D5', 1]],
    [['C6', 1], ['A5', 1], ['G5', 1], ['E5', 1]],
    [['D6', 2], ['B5', 1], ['G5', 1]],
  ];
  const close: SeqItem[][] = [
    [['F5', 1.5], ['E5', 0.5], ['D5', 1], ['A5', 1]],
    [['G5', 1], ['F5', 1], ['D5', 1], ['B4', 1]],
    [['F5', 2], ['G5', 1], ['D5', 1]],
    [['E5', 4]],
  ];
  /** [bars, texture, velocity from, velocity to]: 1 the line alone, 2 with a chord tone under long notes, 3 in octaves. */
  const rh: [SeqItem[][], 1 | 2 | 3, number, number][] = [
    [prelude, 1, 44, 50], [A, 1, 58, 66], [A, 2, 72, 78], [B, 2, 76, 82], [S, 2, 78, 90],
    [A, 3, 96, 104], [B, 3, 100, 108], [box, 1, 38, 62], [A, 3, 104, 110], [close, 3, 106, 92],
  ];
  const tones = (sym: string) => parseChord(sym).tones;
  /** The nearest chord tone a third to a sixth under the melody note. */
  const under = (m: number, sym: string): number | null => {
    for (let d = 3; d <= 9; d++) if (tones(sym).includes((((m - d) % 12) + 12) % 12)) return m - d;
    return null;
  };
  let bar = 0;
  for (const [bars, tex, v0, v1] of rh) {
    bars.forEach((row, k) => {
      const sym = changes[bar];
      const vBar = Math.round(v0 + ((v1 - v0) * k) / Math.max(1, bars.length - 1));
      let q = b.bar(bar);
      for (const [p, d] of row) {
        if (p !== null) {
          const m = typeof p === 'string' ? parseNote(p) : (p as number);
          const accent = q % 4 === 0 ? 4 : q % 1 === 0 ? 0 : -4;
          const vel = Math.max(30, Math.min(118, vBar + accent));
          put('R', m, q, d * 0.96, vel);
          if (tex >= 2 && d >= 1) {
            const u = under(m, sym);
            if (u !== null) put('R', u, q, d * 0.96, vel - 16);
          }
          if (tex === 3) put('R', m - 12, q, d * 0.96, vel - 10);
        }
        q += d;
      }
      bar++;
    });
  }

  // ---- left hand
  /** The chord's root in the bottom octave of a 61-key keyboard, C2 to B2. */
  const low = (sym: string): number => 36 + (((parseChord(sym).root % 12) + 12) % 12);
  const third = (sym: string): number => (sym.includes('sus4') ? 5 : /^[A-G][#b]?m(?!aj)/.test(sym) ? 3 : 4);
  const sev = (sym: string): number => (sym.includes('maj7') ? 11 : /7/.test(sym) ? 10 : 12);
  const ninth = (sym: string): number => (sym.startsWith('Em') ? 12 : 14);
  changes.forEach((sym, bar) => {
    const at = b.bar(bar);
    const r = low(sym);
    const th = third(sym);
    // i counts bars as if the prelude were four bars long, so the sections below keep their four-bar grid
    const i = bar + 4 - PRE;
    if (bar < PRE) {
      // prelude: an open fifth held through the bar
      put('L', r, at, 3.9, 48 + bar * 3);
      put('L', r + 7, at, 3.9, 42 + bar * 3);
    } else if (i < 16) {
      // the flowing hand: root, fifth, ninth, tenth and back, in eighths
      const pat = [0, 7, ninth(sym), 12 + th, 19, 12 + th, ninth(sym), 7];
      const v = i < 8 ? 50 + (i - 4) * 2 : 60 + (i - 8);
      pat.forEach((iv, k) => put('L', r + iv, at + k * 0.5, 0.48, v + (k === 0 ? 8 : k === 4 ? 3 : 0)));
      if (i === 8 || i === 12) put('L', r + 12, at, 1.9, v + 6);
    } else if (i < 24) {
      // wider: the seventh at the top of each wave
      const pat = [0, 7, 12, 12 + th, 12 + sev(sym), 12 + th, 12, 7];
      pat.forEach((iv, k) => put('L', r + iv, at + k * 0.5, 0.48, 66 + (i - 16) + (k === 0 ? 8 : 0)));
    } else if (i < 32 || (i >= 36 && i < 43)) {
      // full: octave in the bass on one, then the wave from the fifth
      const v = i < 32 ? 84 + (i - 24) : 90;
      put('L', r, at, 1.9, v + 6);
      put('L', r + 12, at, 1.9, v);
      const pat = [7, 12 + th, 12 + sev(sym), 19, 12 + sev(sym), 12 + th, 12];
      pat.forEach((iv, k) => put('L', r + iv, at + (k + 1) * 0.5, 0.48, v - 14 + (k === 3 ? 4 : 0)));
    } else if (i < 36) {
      // music box: the bass alone, very soft, then rising into the return
      put('L', r, at, 3.9, 38 + (i - 32) * 8);
      put('L', r + 7, at + 2, 1.9, 34 + (i - 32) * 8);
      if (i === 35) [12, 12 + th, 19, 24].forEach((iv, k) => put('L', r + iv, at + 2 + k * 0.5, 0.48, 60 + k * 8));
    } else if (i === 43) {
      // the last C: up the keyboard into the final chord
      [0, 7, 12, 16, 19, 24, 28, 31].forEach((iv, k) => put('L', r + iv, at + k * 0.5, 0.48, 70 + k * 3));
    }
  });
  // the final chord, rolled from the bottom and held while it rings
  const last = b.bar(FINAL);
  const held = RING * b.barQ - 0.1;
  [36, 43, 48, 52, 55].forEach((m, k) => put('L', m, last + k * 0.0625, held - k * 0.0625, 88 + k * 2));
  [64, 67, 72, 76, 79, 84].forEach((m, k) => put('R', m, last + (5 + k) * 0.0625, held - (5 + k) * 0.0625, 92 + k * 2));

  // pedal bar by bar (lifted as the new harmony sounds), held through the last chord
  changes.forEach((_, i) => b.pedal(b.bar(i) + 0.12, i === FINAL ? b.bar(i + RING) : b.bar(i + 1) + 0.02));
  chart(b, 0, changes.slice(0, FINAL).map((c) => [c]));
  b.chord(last, RING * b.barQ, 'C');
  const at = (bar: number) => b.bar(bar + PRE - 4);
  b.phrase('Prelude', 'prelude', b.bar(0), b.bar(PRE))
    .phrase('Theme', 'theme', at(4), at(8))
    .phrase('Theme, in full', 'theme-full', at(8), at(12))
    .phrase('Answer', 'answer', at(12), at(16))
    .phrase('Second theme', 'second-a', at(16), at(20))
    .phrase('Second theme, climbing', 'second-b', at(20), at(24))
    .phrase('Theme in octaves', 'oct-theme', at(24), at(28))
    .phrase('Answer in octaves', 'oct-answer', at(28), at(32))
    .phrase('Music box', 'music-box', at(32), at(36))
    .phrase('Theme, last time', 'oct-theme', at(36), at(40))
    .phrase('Cadence', 'cadence', at(40), at(44))
    .phrase('Final chord', 'final', last, last + RING * b.barQ);
  return b.build();
}

export const originalSongs = (): Song[] => [saltAir(), lanterns(), openingNight()];
