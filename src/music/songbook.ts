// Short piano arrangements for the first few weeks of the course.
import { SongBuilder, type SeqItem } from './builder';
import { groupPhrasesBySignature } from './difficulty';
import type { Song } from './song';

const quarters = (...keys: string[]): SeqItem[] => keys.map(k => [k, 1]);
const traditional = { category: 'song', composer: 'Traditional', credit: 'Traditional melody, arranged for Cadenza.' } as const;
const original = { category: 'song', composer: 'AlterLab', credit: 'Original piece for Cadenza.' } as const;

// The first phrase can include a pickup bar. Exact repeats share their difficulty.
function finish(b: SongBuilder, bars: number, names: string[], pickup = false): Song {
  let start = 0;
  names.forEach((name, i) => {
    const end = b.bar((i + 1) * bars + (pickup ? 1 : 0));
    b.phrase(name, String(i), start, end);
    start = end;
  });
  const song = b.build();
  groupPhrasesBySignature(song);
  return song;
}

function twinkle(): Song {
  const b = new SongBuilder({
    ...traditional, id: 'twinkle', title: 'Twinkle, Twinkle, Little Star',
    description: 'Open with a leap from C to G. The left hand moves once for every two beats of the tune.',
    keyName: 'C major', meter: { num: 4, den: 4 }, bpm: 84, stars: 1,
  });
  const leap: SeqItem[] = [...quarters('C4', 'C4', 'G4', 'G4', 'A4', 'A4'), ['G4', 2]];
  const down: SeqItem[] = [...quarters('F4', 'F4', 'E4', 'E4', 'D4', 'D4'), ['C4', 2]];
  const middle: SeqItem[] = [...quarters('G4', 'G4', 'F4', 'F4', 'E4', 'E4'), ['D4', 2]];
  const bass = ['C3', 'E3', 'F3', 'E3', 'F3', 'E3', 'G3', 'C3'];
  const answer = ['E3', 'F3', 'E3', 'G3'];
  b.seq('R', 0, [...leap, ...down, ...middle, ...middle, ...leap, ...down], { vel: 76 });
  b.seq('L', 0, [...bass, ...answer, ...answer, ...bass].map(k => [k, 2]), { vel: 53, legato: 0.96 });
  return finish(b, 2, ['The leap', 'Down to C', 'Question', 'Question again', 'The leap', 'Home']);
}

function frereJacques(): Song {
  const b = new SongBuilder({
    ...traditional, id: 'frere-jacques', title: 'Frère Jacques',
    description: 'Play a round by yourself. The left hand takes up the same tune two bars later, an octave below.',
    keyName: 'C major', meter: { num: 4, den: 4 }, bpm: 92, stars: 2,
  });
  const calls: [number, number][][] = [
    [[60, 1], [62, 1], [64, 1], [60, 1]],
    [[64, 1], [65, 1], [67, 2]],
    [[67, 0.5], [69, 0.5], [67, 0.5], [65, 0.5], [64, 1], [60, 1]],
    // Ring the upper G so the left hand can play its own G3 at the same instant.
    [[60, 1], [67, 1], [60, 2]],
  ];
  b.seq('L', 0, [['C3', 4], ['G2', 4]], { vel: 48 });
  calls.forEach((call, i) => {
    const twice = [...call, ...call];
    b.seq('R', b.bar(2 * i), twice, { vel: i === 2 ? 83 : 74 });
    b.seq('L', b.bar(2 * i + 2), twice.map(([m, d]) => [m - 12, d]), { vel: 62 });
  });
  b.seq('R', b.bar(8), [['E4', 2], ['G4', 2], [['C4', 'E4'], 4]], { vel: 58 });
  return finish(b, 2, ['The call', 'Second voice', 'Morning bells', 'Low bells', 'Last echo']);
}

function amazingGrace(): Song {
  const b = new SongBuilder({
    ...traditional, id: 'amazing-grace', title: 'Amazing Grace',
    description: 'A quiet pickup leads into a hymn in three. Sing the long line over a soft, steady bass.',
    keyName: 'G major', meter: { num: 3, den: 4 }, bpm: 76, stars: 2,
  });
  const opening: SeqItem[] = [
    ['G4', 2], ['B4', 0.5], ['G4', 0.5], ['B4', 2], ['A4', 1],
    ['G4', 2], ['E4', 1], ['D4', 2], ['D4', 1],
  ];
  b.seq('R', 2, [['D4', 1, 57], ...opening]);
  b.seq('R', b.bar(5), [
    ['G4', 2], ['B4', 0.5], ['G4', 0.5], ['B4', 2], ['A4', 1],
    ['D5', 5], ['B4', 1],
  ]);
  b.seq('R', b.bar(9), [
    ['D5', 2], ['B4', 0.5], ['D5', 0.5], ['B4', 2], ['G4', 1],
    ['E4', 2], ['G4', 1], ['D4', 2], ['D4', 1],
  ], { vel: 83 });
  b.seq('R', b.bar(13), [
    ['G4', 2], ['B4', 0.5], ['G4', 0.5], ['B4', 2], ['A4', 1], ['G4', 6],
  ], { vel: 70 });
  const bass = { G: ['G2', 'D3'], C: ['C3', 'G3'], D: ['D3', 'A3'], Em: ['E3', 'B3'] };
  const chords = ['G', 'G', 'C', 'G', 'G', 'Em', 'D', 'D', 'G', 'G', 'C', 'G', 'Em', 'D', 'G', 'G'] as const;
  chords.forEach((ch, i) => {
    const [root, fifth] = bass[ch];
    const q = b.bar(i + 1);
    b.chord(q, 3, ch);
    b.seq('L', q, i === 15 ? [[[root, fifth], 3]] : [[root, 1], [fifth, 2]], { vel: 51 });
  });
  return finish(b, 4, ['Pickup', 'Up to D', 'High answer', 'Home to G'], true);
}

function saints(): Song {
  const b = new SongBuilder({
    ...traditional, id: 'the-saints', title: 'When the Saints Go Marching In',
    description: 'Leave space between the calls. Start with three pickup notes, then let the band carry the march.',
    keyName: 'C major', meter: { num: 4, den: 4 }, bpm: 112, stars: 2,
  });
  const call: SeqItem[] = [['C4', 1], ['E4', 0.5], ['F4', 0.5]];
  b.seq('R', 2, [...call, ['G4', 4], [null, 2], ...call, ['G4', 4], [null, 2], ...call]);
  b.seq('R', b.bar(5), [
    ['G4', 2], ['E4', 2], ['C4', 2], ['E4', 2], ['D4', 5], [null, 1], ['E4', 1], ['E4', 1],
  ]);
  b.seq('R', b.bar(9), [
    ['D4', 2], ['C4', 2], ['C4', 2], ['E4', 2], ['G4', 2], ['G4', 2], ['F4', 2], ['E4', 1], ['F4', 1],
  ], { vel: 87 });
  b.seq('R', b.bar(13), [['G4', 2], ['E4', 2], ['C4', 2], ['D4', 2], ['C4', 4], [['C4', 'E4', 'G4'], 4]]);
  const pairs = { C: ['C3', 'G3'], G7: ['G2', 'D3'], F: ['F2', 'C3'], C7: ['C3', 'G3'] };
  b.chord(0, 4, 'C');
  const chords = ['C', 'C', 'C', 'C', 'C', 'C', 'G7', 'G7', 'G7', 'C', 'C7', 'F', 'C', 'G7', 'C', 'C'] as const;
  chords.forEach((ch, i) => {
    const q = b.bar(i + 1);
    const [root, fifth] = pairs[ch];
    b.chord(q, 4, ch);
    b.seq('L', q, i === 15 ? [[root, 4]] : [[root, 2], [fifth, 2]], { vel: 63, legato: 0.62 });
  });
  b.backing('pop', { bass: false, bandFromBar: 1, intensity: [[0, 0.28], [5, 0.46], [9, 0.68], [16, 0.24]] });
  return finish(b, 4, ['Two calls', 'The march', 'Answer', 'Last call'], true);
}

function paperBoats(): Song {
  const b = new SongBuilder({
    ...original, id: 'paper-boats', title: 'Paper Boats',
    description: 'A miniature waltz in A minor. Keep the left hand light on beats two and three as the tune climbs.',
    keyName: 'A minor', meter: { num: 3, den: 4 }, bpm: 88, stars: 2,
  });
  const first: SeqItem[] = [
    ...quarters('A4', 'C5', 'E5'), ['D5', 2], ['C5', 1],
    ['B4', 1.5], ['C5', 0.5], ['D5', 1], ['E5', 3],
  ];
  b.seq('R', 0, first, { vel: 70 });
  b.seq('R', 12, [
    ...quarters('C5', 'A4', 'F4'), ['G4', 2], ['A4', 1],
    ['B4', 1], ['A4', 0.5], ['G4', 0.5], ['F4', 1], ['E4', 3],
  ], { vel: 64 });
  b.seq('R', 24, [
    ...quarters('F4', 'A4', 'D5', 'E5', 'C5', 'A4'),
    ['B4', 1.5], ['C5', 0.5], ['D5', 1], ['B4', 2], ['G#4', 1],
  ], { vel: 80 });
  b.seq('R', 36, [...first.slice(0, 5), ...quarters('B4', 'G#4', 'B4'), ['A4', 3]], { vel: 68 });
  const voicings = {
    Am: ['A2', 'E3', 'C4'], Dm: ['D3', 'F3', 'A3'], G: ['G2', 'D3', 'B3'],
    C: ['C3', 'G3', 'E4'], F: ['F2', 'C3', 'A3'], E7: ['E3', 'G#3', 'D4'],
  };
  const chords = ['Am', 'Dm', 'G', 'C', 'F', 'C', 'Dm', 'E7', 'Dm', 'Am', 'G', 'E7', 'Am', 'Dm', 'E7', 'Am'] as const;
  chords.forEach((ch, i) => {
    const [bass, mid, high] = voicings[ch];
    const q = b.bar(i);
    b.chord(q, 3, ch);
    b.seq('L', q, i === 15 ? [[bass, 1], [[mid, high], 2]] : [[bass, 1, 56], [mid, 1], [high, 1]], { vel: 48 });
    b.pedal(q + 0.08, q + 2.98);
  });
  return finish(b, 4, ['Launch', 'Downstream', 'The bend', 'Returning']);
}

function nightTrain(): Song {
  const b = new SongBuilder({
    ...original, id: 'night-train', title: 'Night Train',
    description: 'A funk riff in A minor. Short bass notes land on the beat while the right hand slips between them.',
    keyName: 'A minor', meter: { num: 4, den: 4 }, bpm: 104, stars: 3,
  });
  const riff: SeqItem[] = [
    [null, 0.5], ['E4', 0.5], ['G4', 0.5], ['A4', 1], ['C5', 0.5], ['A4', 1],
    [null, 0.5], ['D5', 1], ['C5', 0.5], ['A4', 1.5], ['G4', 0.5],
    ['A4', 0.5], [null, 0.5], ['C5', 0.5], ['E5', 1], ['C5', 0.5], ['A4', 1],
    ['G4', 1], ['E4', 0.5], ['D4', 1], ['E4', 1.5],
  ];
  b.seq('R', 0, riff, { legato: 0.72 });
  b.seq('R', 16, riff, { legato: 0.72, vel: 88 });
  b.seq('R', 32, [
    ['C5', 1.5], ['A4', 0.5], ['G4', 1], ['A4', 1],
    ['B4', 1.5], ['G4', 0.5], ['D5', 1.5], ['E5', 0.5],
    ['F5', 1], ['E5', 0.5], ['D5', 1], ['C5', 1.5],
    ['B4', 0.5], [null, 0.5], ['G#4', 1.5], ['B4', 0.5], ['E5', 1],
  ], { vel: 89 });
  b.seq('R', 48, [...riff.slice(0, -4), [['A4', 'C5', 'E5'], 4]], { legato: 0.77, vel: 90 });
  const bass = { Am7: ['A2', 'E3'], Dm7: ['D3', 'A3'], Em7: ['E3', 'B3'], Fmaj7: ['F2', 'C3'], G: ['G2', 'D3'], E7: ['E3', 'B3'] };
  const vamp = ['Am7', 'Dm7', 'Am7', 'Em7'] as const;
  const chords = [...vamp, ...vamp, 'Fmaj7', 'G', 'Dm7', 'E7', 'Am7', 'Dm7', 'Am7', 'Am7'] as const;
  chords.forEach((ch, i) => {
    const q = b.bar(i);
    const [root, fifth] = bass[ch];
    b.chord(q, 4, ch);
    b.seq('L', q, i === 15 ? [[root, 4]] : [[root, 1], [null, 1], [fifth, 1], [root, 1]], { vel: 70, legato: 0.6 });
  });
  b.backing('funk', { bass: false, intensity: [[0, 0.32], [4, 0.52], [8, 0.72], [12, 0.85]], restBars: [[15, 16]] });
  return finish(b, 4, ['The riff', 'With the band', 'Bridge', 'Last stop']);
}

export function songbook(): Song[] {
  return [twinkle(), frereJacques(), amazingGrace(), saints(), paperBoats(), nightTrain()];
}
