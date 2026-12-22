// Built-in pieces. The compositions are public domain (Beethoven, Bach, Hanon) or original to AlterLab
// ("Amber Hour"); the arrangements and note data in this file were written for Cadenza. The Prelude in C and the
// Für Elise theme were checked note by note against Mutopia Project editions. More classical pieces live in
// classics.ts (generated from Mutopia sources) and the original jazz tunes in jazz.ts.

import { scaleTitle } from './keys';
import { SongBuilder, type SeqItem } from './builder';
import { SCORES, songFromScore } from './classics';
import { originalSongs } from './originals';
import { songbook } from './songbook';
import { TUNES } from './tunes';
import { jazzSongs } from './jazz';
import { SCALES, parseNote, type ScaleId } from './theory';
import type { Hand, Song } from './song';

function odeToJoy(): Song {
  const b = new SongBuilder({
    id: 'ode-to-joy',
    title: 'Ode to Joy',
    composer: 'Ludwig van Beethoven',
    credit: 'Theme from Symphony No. 9 (1824). Arrangement: AlterLab.',
    category: 'song',
    stars: 1,
    description: 'Five fingers, one hand position, quarter notes. The band keeps time while you learn where the keys live.',
    bpm: 96,
    meter: { num: 4, den: 4 },
    keyName: 'C major',
  });
  const head: SeqItem[] = [
    ['E4', 1], ['E4', 1], ['F4', 1], ['G4', 1], ['G4', 1], ['F4', 1], ['E4', 1], ['D4', 1],
    ['C4', 1], ['C4', 1], ['D4', 1], ['E4', 1],
  ];
  const endA: SeqItem[] = [['E4', 1.5], ['D4', 0.5], ['D4', 2]];
  const endB: SeqItem[] = [['D4', 1.5], ['C4', 0.5], ['C4', 2]];
  const bridge: SeqItem[] = [
    ['D4', 1], ['D4', 1], ['E4', 1], ['C4', 1],
    ['D4', 1], ['E4', 0.5], ['F4', 0.5], ['E4', 1], ['C4', 1],
    ['D4', 1], ['E4', 0.5], ['F4', 0.5], ['E4', 1], ['D4', 1],
    ['C4', 1], ['D4', 1], ['G3', 2],
  ];
  let q = 0;
  q = b.seq('R', q, [...head, ...endA], { vel: 84 });
  q = b.seq('R', q, [...head, ...endB], { vel: 84 });
  q = b.seq('R', q, bridge, { vel: 82 });
  b.seq('R', q, [...head, ...endB], { vel: 86 });

  const C: SeqItem[] = [['C3', 2], ['G3', 2]];
  const G: SeqItem[] = [['G2', 2], ['D3', 2]];
  const GC: SeqItem[] = [['G2', 2], ['C3', 2]];
  const lhA = [...C, ...G, ...C, ...G];
  const lhA2 = [...C, ...G, ...C, ...GC];
  const lhB: SeqItem[] = [...GC, ...GC, ['G2', 2], ['B2', 2], ['C3', 1], ['G2', 3]];
  b.seq('L', 0, [...lhA, ...lhA2, ...lhB, ...lhA2], { vel: 60, legato: 0.96 });

  b.phrase('Theme', 'A', b.bar(0), b.bar(4))
    .phrase('Theme, closing', 'A2', b.bar(4), b.bar(8))
    .phrase('Bridge', 'B', b.bar(8), b.bar(12))
    .phrase('Theme, closing', 'A2', b.bar(12), b.bar(16));

  const chords: [number, number, string][] = [
    [0, 4, 'C'], [4, 4, 'G'], [8, 4, 'C'], [12, 4, 'G'],
    [16, 4, 'C'], [20, 4, 'G'], [24, 4, 'C'], [28, 2, 'G'], [30, 2, 'C'],
    [32, 2, 'G'], [34, 2, 'C'], [36, 2, 'G'], [38, 2, 'C'], [40, 4, 'G'], [44, 1, 'C'], [45, 3, 'G'],
    [48, 4, 'C'], [52, 4, 'G'], [56, 4, 'C'], [60, 2, 'G'], [62, 2, 'C'],
  ];
  for (const [at, d, s] of chords) b.chord(at, d, s);
  b.backing('pop', { bass: false, bandFromBar: 4, intensity: [[0, 0.22], [4, 0.34], [8, 0.5], [12, 0.42]] });
  return b.build();
}

function preludeInC(): Song {
  const b = new SongBuilder({
    id: 'prelude-in-c',
    title: 'Prelude in C, opening',
    composer: 'Johann Sebastian Bach',
    credit: 'BWV 846, bars 1 to 19 with a closing chord. Public domain composition; data: AlterLab, checked against the Mutopia Project edition.',
    category: 'classical',
    stars: 3,
    description: 'One broken-chord figure, nineteen harmonies. The ladder starts on the top notes of each beat and builds the full figure in both hands.',
    bpm: 66,
    meter: { num: 4, den: 4 },
    keyName: 'C major',
  });
  const bars: [string, string, string, string, string][] = [
    ['C4', 'E4', 'G4', 'C5', 'E5'], ['C4', 'D4', 'A4', 'D5', 'F5'], ['B3', 'D4', 'G4', 'D5', 'F5'], ['C4', 'E4', 'G4', 'C5', 'E5'],
    ['C4', 'E4', 'A4', 'E5', 'A5'], ['C4', 'D4', 'F#4', 'A4', 'D5'], ['B3', 'D4', 'G4', 'D5', 'G5'], ['B3', 'C4', 'E4', 'G4', 'C5'],
    ['A3', 'C4', 'E4', 'G4', 'C5'], ['D3', 'A3', 'D4', 'F#4', 'C5'], ['G3', 'B3', 'D4', 'G4', 'B4'], ['G3', 'Bb3', 'E4', 'G4', 'C#5'],
    ['F3', 'A3', 'D4', 'A4', 'D5'], ['F3', 'Ab3', 'D4', 'F4', 'B4'], ['E3', 'G3', 'C4', 'G4', 'C5'], ['E3', 'F3', 'A3', 'C4', 'F4'],
    ['D3', 'F3', 'A3', 'C4', 'F4'], ['G2', 'D3', 'G3', 'B3', 'F4'], ['C3', 'E3', 'G3', 'C4', 'E4'],
  ];
  bars.forEach((tones, m) => {
    for (let h = 0; h < 2; h++) {
      const base = b.bar(m) + h * 2;
      b.note('L', tones[0], base, 1.96, 58);
      b.note('L', tones[1], base + 0.25, 1.7, 52);
      const fig = [tones[2], tones[3], tones[4], tones[2], tones[3], tones[4]];
      fig.forEach((n, k) => b.note('R', n, base + 0.5 + k * 0.25, 0.24, k % 3 === 2 ? 70 : 62));
    }
  });
  const end = b.bar(bars.length);
  b.note('L', 'C3', end, 3.9, 58).note('L', 'G3', end, 3.9, 50);
  b.note('R', 'C4', end, 3.9, 60).note('R', 'E4', end, 3.9, 60).note('R', 'G4', end, 3.9, 64);
  for (let p = 0; p < 10; p++) {
    const from = p * 2;
    const to = p === 9 ? bars.length + 1 : from + 2;
    b.phrase(`Bars ${from + 1}–${Math.min(to, bars.length)}${p === 9 ? ' + close' : ''}`, `p${p}`, b.bar(from), b.bar(to));
  }
  return b.build();
}

function furElise(): Song {
  const b = new SongBuilder({
    id: 'fur-elise',
    title: 'Für Elise, theme',
    composer: 'Ludwig van Beethoven',
    credit: 'WoO 59, the A section twice. Public domain composition; data: AlterLab, checked against the Mutopia Project edition.',
    category: 'classical',
    stars: 2,
    description: 'The turn on E and D sharp, answered by left-hand arpeggios. Hands alternate, so the timing between them is the lesson.',
    bpm: 68,
    meter: { num: 3, den: 8 },
    keyName: 'A minor',
  });
  const s = 0.25;
  const turn = (q: number) => b.seq('R', q, [['E5', s], ['D#5', s], ['E5', s], ['B4', s], ['D5', s], ['C5', s]], { vel: 74, legato: 0.95 });
  const arp = (q: number, bass: string, mid: string, top: string, hold = false) => {
    b.note('L', bass, q, hold ? 1.5 : 0.75, 56);
    b.note('L', mid, q + s, hold ? 1.25 : 0.5, 50);
    b.note('L', top, q + 2 * s, hold ? 1.0 : 0.25, 50);
  };
  const pass = (o: number, last: boolean) => {
    turn(o + 1.5);
    b.note('R', 'A4', o + 3.0, 0.48, 72); arp(o + 3.0, 'A2', 'E3', 'A3');
    b.seq('R', o + 3.75, [['C4', s], ['E4', s], ['A4', s]], { vel: 62 });
    b.note('R', 'B4', o + 4.5, 0.48, 72); arp(o + 4.5, 'E2', 'E3', 'G#3');
    b.seq('R', o + 5.25, [['E4', s], ['G#4', s], ['B4', s]], { vel: 62 });
    b.note('R', 'C5', o + 6.0, 0.48, 74); arp(o + 6.0, 'A2', 'E3', 'A3');
    b.seq('R', o + 6.75, [['E4', s], ['E5', s], ['D#5', s]], { vel: 66 });
    turn(o + 7.5);
    b.note('R', 'A4', o + 9.0, 0.48, 72); arp(o + 9.0, 'A2', 'E3', 'A3');
    b.seq('R', o + 9.75, [['C4', s], ['E4', s], ['A4', s]], { vel: 62 });
    b.note('R', 'B4', o + 10.5, 0.48, 72); arp(o + 10.5, 'E2', 'E3', 'G#3');
    b.seq('R', o + 11.25, [['E4', s], ['C5', s], ['B4', s]], { vel: 64 });
    if (last) {
      b.note('R', 'A4', o + 12.0, 1.45, 70); arp(o + 12.0, 'A2', 'E3', 'A3', true);
    } else {
      b.note('R', 'A4', o + 12.0, 0.48, 70); arp(o + 12.0, 'A2', 'E3', 'A3');
      b.seq('R', o + 13.0, [['E5', s], ['D#5', s]], { vel: 70 });
    }
  };
  b.seq('R', 1.0, [['E5', s], ['D#5', s]], { vel: 70 });
  pass(0, false);
  pass(12, true);
  b.phrase('Motif', 'motif', 1.0, 7.5).phrase('Answer', 'answer', 7.5, 13.5).phrase('Motif', 'motif', 13.5, 19.5).phrase('Answer', 'answer', 19.5, 25.5);
  return b.build();
}

function amberHour(): Song {
  const b = new SongBuilder({
    id: 'amber-hour',
    title: 'Amber Hour',
    composer: 'AlterLab',
    credit: 'Original piece for Cadenza.',
    category: 'song',
    stars: 2,
    description: 'A pop ballad with the full band: intro, verse, chorus, twice round. Play the melody and the band plays around you.',
    bpm: 92,
    meter: { num: 4, den: 4 },
    keyName: 'A minor',
  });
  const motif: Record<string, string[]> = {
    Am: ['A4', 'E5', 'C5', 'E5', 'A4', 'E5', 'C5', 'E5'],
    F: ['A4', 'F5', 'C5', 'F5', 'A4', 'F5', 'C5', 'F5'],
    C: ['G4', 'E5', 'C5', 'E5', 'G4', 'E5', 'C5', 'E5'],
    G: ['G4', 'D5', 'B4', 'D5', 'G4', 'D5', 'B4', 'D5'],
  };
  const roots: Record<string, [string, string, string]> = {
    Am: ['A2', 'E3', 'A3'], F: ['F2', 'C3', 'F3'], C: ['C3', 'G3', 'C4'], G: ['G2', 'D3', 'G3'],
  };
  const motifBar = (bar: number, ch: string) =>
    b.seq('R', b.bar(bar), motif[ch].map((n, i): SeqItem => [n, 0.5, i % 4 === 0 ? 76 : 64]), { legato: 0.9 });
  const lhVerse = (bar: number, ch: string) => {
    const [r, f, o] = roots[ch];
    b.seq('L', b.bar(bar), [[r, 1], [f, 1], [o, 2]], { vel: 60, legato: 0.95 });
  };
  const lhChorus = (bar: number, ch: string) => {
    const [r, f, o] = roots[ch];
    b.seq('L', b.bar(bar), [[[r, o], 2], [f, 1], [o, 1]], { vel: 68, legato: 0.95 });
  };
  const verseRH: SeqItem[][] = [
    [['A4', 1], ['C5', 1], ['E5', 2]],
    [['D5', 1.5], ['C5', 0.5], ['A4', 2]],
    [['G4', 1], ['C5', 1], ['E5', 1], ['G5', 1]],
    [['D5', 3], ['B4', 1]],
    [['E5', 1], ['D5', 0.5], ['C5', 0.5], ['E5', 1], ['A5', 1]],
    [['A5', 1.5], ['G5', 0.5], ['F5', 1], ['E5', 1]],
    [['E5', 0.5], ['D5', 0.5], ['C5', 1], ['G4', 1], ['C5', 1]],
    [['D5', 3], [null, 1]],
  ];
  const chorusRH = (final: boolean): SeqItem[][] => [
    [['A5', 1], ['A5', 0.5], ['G5', 0.5], ['F5', 1], ['E5', 1]],
    [['E5', 1], ['G5', 1], ['C6', 1], ['B5', 0.5], ['A5', 0.5]],
    [['B5', 2], ['A5', 1], ['G5', 1]],
    [['A5', 3], ['E5', 1]],
    [['A5', 1], ['A5', 0.5], ['G5', 0.5], ['F5', 1], ['A5', 1]],
    [['G5', 1], ['E5', 1], ['C5', 1], ['E5', 1]],
    [['D5', 1], ['G5', 1], ['B5', 1], ['D6', 1]],
    final ? [[['E5', 'A5'], 4]] : [['C6', 1.5], ['B5', 0.5], ['A5', 2]],
  ];
  const verseChords = ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'];
  const chorusChords = ['F', 'C', 'G', 'Am', 'F', 'C', 'G', 'Am'];
  const verse = (at: number) =>
    verseChords.forEach((ch, i) => {
      b.seq('R', b.bar(at + i), verseRH[i], { vel: 80 });
      lhVerse(at + i, ch);
      b.chord(b.bar(at + i), 4, ch);
    });
  const chorus = (at: number, final: boolean) =>
    chorusChords.forEach((ch, i) => {
      b.seq('R', b.bar(at + i), chorusRH(final)[i], { vel: 90 });
      lhChorus(at + i, ch);
      b.chord(b.bar(at + i), 4, ch);
    });

  ['Am', 'F', 'C', 'G'].forEach((ch, i) => {
    motifBar(i, ch);
    b.note('L', roots[ch][0], b.bar(i), 3.9, 58);
    b.chord(b.bar(i), 4, ch);
  });
  verse(4);
  chorus(12, false);
  verse(20);
  chorus(28, true);
  ['Am', 'F', 'G'].forEach((ch, i) => {
    motifBar(36 + i, ch);
    b.note('L', roots[ch][0], b.bar(36 + i), 3.9, 56);
    b.chord(b.bar(36 + i), 4, ch);
  });
  b.seq('R', b.bar(39), [[['A4', 'C5', 'E5'], 4]], { vel: 70, legato: 0.98 });
  b.seq('L', b.bar(39), [[['A2', 'A3'], 4]], { vel: 60, legato: 0.98 });
  b.chord(b.bar(39), 4, 'Am');

  b.phrase('Intro', 'intro', b.bar(0), b.bar(4))
    .phrase('Verse, first half', 'verseA', b.bar(4), b.bar(8))
    .phrase('Verse, second half', 'verseB', b.bar(8), b.bar(12))
    .phrase('Chorus, first half', 'chorusA', b.bar(12), b.bar(16))
    .phrase('Chorus, second half', 'chorusB', b.bar(16), b.bar(20))
    .phrase('Verse, first half', 'verseA', b.bar(20), b.bar(24))
    .phrase('Verse, second half', 'verseB', b.bar(24), b.bar(28))
    .phrase('Chorus, first half', 'chorusA', b.bar(28), b.bar(32))
    .phrase('Chorus, second half', 'chorusB', b.bar(32), b.bar(36))
    .phrase('Outro', 'outro', b.bar(36), b.bar(40));
  b.backing('pop', {
    bandFromBar: 4,
    intensity: [[0, 0.18], [4, 0.42], [12, 0.74], [20, 0.48], [28, 0.88], [36, 0.3]],
  });
  return b.build();
}

const MAJOR = SCALES.major.steps;
const deg = (base: number, d: number): number => base + 12 * Math.floor(d / 7) + MAJOR[((d % 7) + 7) % 7];

function hanon1(): Song {
  const b = new SongBuilder({
    id: 'hanon-1',
    title: 'Hanon No. 1',
    composer: 'Charles-Louis Hanon',
    credit: 'The Virtuoso Pianist, exercise 1 (1873). Public domain; data: AlterLab.',
    category: 'exercise',
    stars: 2,
    description: 'Finger independence, both hands an octave apart, up and back down the C major scale. Use Riff Repeater with the accelerator.',
    bpm: 72,
    meter: { num: 2, den: 4 },
    keyName: 'C major',
  });
  const groups: number[][] = [];
  for (let k = 0; k < 8; k++) groups.push([k, k + 2, k + 3, k + 4, k + 5, k + 4, k + 3, k + 2]);
  for (let s = 11; s >= 4; s--) groups.push([s, s - 2, s - 3, s - 4, s - 5, s - 4, s - 3, s - 2]);
  groups.forEach((g, i) => {
    g.forEach((d, k) => {
      const q = b.bar(i) + k * 0.25;
      b.note('R', deg(60, d), q, 0.23, k === 0 ? 78 : 68);
      b.note('L', deg(48, d), q, 0.23, k === 0 ? 72 : 62);
    });
  });
  b.note('R', 'C4', b.bar(16), 1.9, 72).note('L', 'C3', b.bar(16), 1.9, 66);
  b.phrase('Up, first half', 'up1', b.bar(0), b.bar(4))
    .phrase('Up, second half', 'up2', b.bar(4), b.bar(8))
    .phrase('Down, first half', 'down1', b.bar(8), b.bar(12))
    .phrase('Down, second half', 'down2', b.bar(12), b.bar(17));
  return b.build();
}

/** Scale Runner material: the scale up and back down in eighths, ending on the root. */
export function scaleSong(root: number, scale: ScaleId, octaves: 1 | 2, bpm: number, hand: Hand): Song {
  const steps = SCALES[scale].steps;
  const up: number[] = [];
  for (let o = 0; o < octaves; o++) for (const s of steps) up.push(root + 12 * o + s);
  up.push(root + 12 * octaves);
  const down = [...up].reverse().slice(1);
  const b = new SongBuilder({
    id: `scale-${root}-${scale}-${octaves}-${hand}`,
    title: scaleTitle(root, scale),
    composer: 'Scale Runner',
    credit: 'Generated.',
    category: 'exercise',
    stars: 1,
    description: 'Up and back down, evenly.',
    bpm,
    meter: { num: 4, den: 4 },
    keyName: scaleTitle(root, scale),
  });
  const items: SeqItem[] = [...up, ...down.slice(0, -1)].map((m, i) => [m, 0.5, i % 4 === 0 ? 80 : 68]);
  const end = b.seq(hand, 0, items, { legato: 0.9 });
  const endBar = Math.ceil((end + 1) / b.barQ);
  b.seq(hand, end, [[down[down.length - 1], b.bar(endBar) - end]], { vel: 76 });
  const mid = up.length * 0.5;
  b.phrase('Up', 'up', 0, mid).phrase('Down', 'down', mid, b.bar(endBar));
  return b.build();
}

/** The classical shelf, easiest first. */
export const CLASSICAL = [
  'mozart-minuet-k2', 'schumann-melody', 'schumann-soldiers-march', 'tchaikovsky-old-french', 'bach-minuet-g', 'bach-minuet-gm', 'bach-musette',
  'bach-prelude-939', 'tchaikovsky-morning-prayer', 'burgmuller-candeur', 'burgmuller-innocence', 'fur-elise', 'schumann-happy-farmer',
  'schumann-wild-rider', 'chopin-prelude-7', 'prelude-in-c', 'bach-prelude-c-full', 'satie-gymnopedie-1', 'satie-gymnopedie-3', 'satie-gnossienne-1',
  'burgmuller-arabesque', 'burgmuller-ballade', 'tchaikovsky-wooden-soldiers', 'schumann-foreign-lands', 'clementi-sonatina-36-1',
  'beethoven-op49-2-2', 'chopin-prelude-4', 'chopin-prelude-6', 'chopin-prelude-20', 'schubert-moment-3', 'bach-invention-1', 'bach-invention-8',
  'bach-invention-13', 'fur-elise-full', 'beethoven-moonlight-1', 'schumann-traumerei', 'beethoven-pathetique-2', 'brahms-waltz-15',
  'chopin-prelude-15', 'chopin-nocturne-9-2', 'mozart-k545-1', 'mozart-alla-turca', 'liszt-consolation-3', 'debussy-clair-de-lune', 'rach-prelude-3-2',
];
const RAGS = ['joplin-entertainer', 'joplin-maple-leaf', 'joplin-pineapple', 'joplin-easy-winners'];

let cache: Song[] | null = null;
export function builtinSongs(): Song[] {
  if (!cache) {
    const score = (id: string): Song => {
      const d = SCORES.find((x) => x.id === id);
      if (!d) throw new Error(`Missing score ${id}`);
      return songFromScore(d);
    };
    const tunes = TUNES.map((f) => f());
    cache = [
      odeToJoy(),
      ...tunes.filter((x) => x.stars === 1),
      ...songbook(),
      ...tunes.filter((x) => x.stars > 1),
      amberHour(),
      ...originalSongs().filter((x) => x.category === 'song'),
      ...CLASSICAL.map((id) => (id === 'fur-elise' ? furElise() : id === 'prelude-in-c' ? preludeInC() : score(id))),
      score('rach-prelude-film'),
      ...jazzSongs(),
      ...originalSongs().filter((x) => x.category === 'jazz'),
      ...RAGS.map(score),
      hanon1(),
    ];
  }
  return cache;
}

export const MIDDLE_C = parseNote('C4');
