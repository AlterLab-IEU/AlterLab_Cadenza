// Original jazz pieces for Cadenza (AlterLab). Written as straight eighths and swung on the way in: an eighth on
// the off-beat lands two thirds of the way through the beat, the triplet feel the swing band plays.
// The left hand comps guide tones (the third and seventh of each chord, voice-led) in a Charleston rhythm while
// the upright bass takes the roots, the way a pianist comps with a bassist.

import { SongBuilder, type SeqItem } from './builder';
import { CHORD_DEFS, parseChord } from './theory';
import type { Hand, Song } from './song';

/** An off-beat eighth moves to the last third of the beat. */
export const swingQ = (q: number): number => {
  const beat = Math.floor(q + 1e-9);
  const f = q - beat;
  return Math.abs(f - 0.5) < 1e-6 ? beat + 2 / 3 : q;
};

/** Lay one bar per entry, swung; throws if a bar does not fill the meter. */
export function swungBars(b: SongBuilder, hand: Hand, firstBar: number, bars: SeqItem[][], vel = 80, legato = 0.9): void {
  bars.forEach((items, i) => {
    const total = items.reduce((a, [, d]) => a + d, 0);
    if (Math.abs(total - b.barQ) > 1e-6) throw new Error(`${b.meta.id}: bar ${firstBar + i + 1} has ${total} quarters`);
    let q = b.bar(firstBar + i);
    for (const [p, d, v] of items) {
      if (p !== null) {
        const s = swingQ(q);
        const e = swingQ(q + d);
        const list = Array.isArray(p) ? p : [p];
        for (const x of list) b.note(hand, x, s, Math.max(0.12, (e - s) * legato), v ?? vel);
      }
      q += d;
    }
  });
}

/** The chord's third and seventh (sixth on 6 chords, diminished seventh on dim7). */
export function guideTones(sym: string): [number, number] {
  const c = parseChord(sym);
  const iv = CHORD_DEFS[c.quality].iv;
  const third = iv[1];
  const seventh = iv.length > 3 ? iv[3] : iv[2];
  return [(c.root + third) % 12, (c.root + seventh) % 12];
}

/** Place a pair of pitch classes between D3 and D4, moving as little as possible from the last voicing. */
export function voice(pcs: [number, number], prev: [number, number]): [number, number] {
  const LO = 50;
  const HI = 62;
  const cands = (p: number): number[] => {
    const out: number[] = [];
    for (let m = LO; m <= HI; m++) if (m % 12 === p) out.push(m);
    return out;
  };
  let best: [number, number] = [cands(pcs[0])[0], cands(pcs[1])[0]];
  let cost = Infinity;
  for (const a of cands(pcs[0])) {
    for (const b of cands(pcs[1])) {
      if (a === b) continue;
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const c = Math.abs(lo - prev[0]) + Math.abs(hi - prev[1]);
      if (c < cost) {
        cost = c;
        best = [lo, hi];
      }
    }
  }
  return best;
}

/**
 * Comp a chord chart (one or two chords per bar) with guide tones: a single chord gets the Charleston (on one,
 * and on the and of two), two chords get one hit each. The last bar holds root and guide tones.
 */
export function comp(b: SongBuilder, firstBar: number, chart: string[][], rootOctave = 2, vel = 60): void {
  let prev: [number, number] = [53, 58];
  chart.forEach((bar, i) => {
    const at = b.bar(firstBar + i);
    const last = i === chart.length - 1;
    const hits: [string, number, number][] = bar.length === 1
      ? last
        ? [[bar[0], 0, 3.8]]
        : [[bar[0], 0, 1.4], [bar[0], 1.5, 1.9]]
      : [[bar[0], 0, 1.7], [bar[1], 2, 1.7]];
    for (const [sym, off, dur] of hits) {
      const v = voice(guideTones(sym), prev);
      prev = v;
      const s = swingQ(at + off);
      const d = swingQ(at + off + dur) - s;
      b.note('L', v[0], s, d, vel).note('L', v[1], s, d, vel - 4);
      if (last) b.note('L', parseChord(sym).root + 12 * (rootOctave + 1), s, d, vel);
    }
  });
}

export function chart(b: SongBuilder, firstBar: number, bars: string[][]): void {
  bars.forEach((bar, i) => {
    const at = b.bar(firstBar + i);
    const len = b.barQ / bar.length;
    bar.forEach((sym, k) => b.chord(at + k * len, len, sym));
  });
}

function verdigris(): Song {
  const b = new SongBuilder({
    id: 'verdigris',
    title: 'Verdigris',
    composer: 'AlterLab',
    credit: 'Original for Cadenza. A 32-bar AABA swing tune.',
    category: 'jazz',
    stars: 3,
    description:
      'Medium swing in F with a bridge in B-flat. The right hand sings the tune, the left hand comps thirds and sevenths '
      + 'while the upright bass walks. Feel the off-beats late: the highway is already swung.',
    bpm: 132,
    meter: { num: 4, den: 4 },
    keyName: 'F major',
  });
  const aHead: SeqItem[][] = [
    [['A4', 0.5], ['C5', 0.5], ['E5', 1.5], ['D5', 0.5], ['C5', 1]],
    [['A4', 1], ['F#4', 0.5], ['A4', 0.5], ['Eb5', 1.5], ['D5', 0.5]],
    [['D5', 1], ['Bb4', 0.5], ['G4', 0.5], ['F4', 1], ['G4', 0.5], ['A4', 0.5]],
    [['Bb4', 1.5], ['A4', 0.5], ['G4', 0.5], ['E4', 0.5], ['C4', 1]],
    [['C5', 0.5], ['E5', 0.5], ['G5', 1], ['F#5', 0.5], ['E5', 0.5], ['C5', 1]],
    [['Bb4', 0.5], ['D5', 0.5], ['F5', 1], ['E5', 0.5], ['D5', 0.5], ['Bb4', 1]],
  ];
  const a1End: SeqItem[][] = [
    [['A4', 1.5], ['C5', 0.5], ['A4', 2]],
    [[null, 2], ['C5', 0.5], ['Bb4', 0.5], ['G4', 0.5], ['G#4', 0.5]],
  ];
  const a2End: SeqItem[][] = [
    [['F5', 1.5], ['E5', 0.5], ['C5', 1], ['A4', 1]],
    [['F4', 2], [null, 1], ['F4', 0.5], ['F#4', 0.5]],
  ];
  const bridge: SeqItem[][] = [
    [['G4', 0.5], ['Bb4', 0.5], ['Eb5', 1.5], ['D5', 0.5], ['C5', 1]],
    [['A4', 1], ['C5', 0.5], ['Eb5', 0.5], ['D5', 1], ['C5', 1]],
    [['D5', 1.5], ['F5', 0.5], ['A5', 1.5], ['G5', 0.5]],
    [['F5', 1], ['Db5', 1], ['Bb4', 0.5], ['G4', 0.5], ['Db5', 1]],
    [['C5', 1.5], ['E5', 0.5], ['G5', 1], ['E5', 1]],
    [['F#5', 1], ['D5', 0.5], ['C5', 0.5], ['A4', 1], ['F#4', 1]],
    [['G4', 0.5], ['Bb4', 0.5], ['D5', 0.5], ['F5', 0.5], ['A5', 1], ['G5', 1]],
    [['E5', 1], ['Db5', 0.5], ['Bb4', 0.5], ['G4', 0.5], ['E4', 0.5], [null, 0.5], ['G#4', 0.5]],
  ];
  const a3End: SeqItem[][] = [
    [['A4', 1.5], ['G4', 0.5], ['F4', 2]],
    [[null, 0.5], ['D5', 0.5], ['C5', 0.5], ['A4', 0.5], ['F4', 2]],
  ];
  swungBars(b, 'R', 0, [...aHead, ...a1End, ...aHead, ...a2End, ...bridge, ...aHead, ...a3End], 82);

  const aChart = [['Fmaj7'], ['D7'], ['Gm7'], ['C7'], ['Am7', 'D7'], ['Gm7', 'C7']];
  const changes = [
    ...aChart, ['Fmaj7'], ['Gm7', 'C7'],
    ...aChart, ['Fmaj7'], ['F6'],
    ['Cm7'], ['F7'], ['Bbmaj7'], ['Bbm7', 'Eb7'], ['Am7'], ['D7'], ['Gm7'], ['C7'],
    ...aChart, ['Fmaj7'], ['F6'],
  ];
  comp(b, 0, changes);
  chart(b, 0, changes);

  b.phrase('A, call', 'a-call', b.bar(0), b.bar(4))
    .phrase('A, turnaround', 'a-turn', b.bar(4), b.bar(8))
    .phrase('A, call', 'a-call', b.bar(8), b.bar(12))
    .phrase('A, to the bridge', 'a-bridge', b.bar(12), b.bar(16))
    .phrase('Bridge, up to B-flat', 'b-up', b.bar(16), b.bar(20))
    .phrase('Bridge, back down', 'b-down', b.bar(20), b.bar(24))
    .phrase('A, call', 'a-call', b.bar(24), b.bar(28))
    .phrase('A, ending', 'a-end', b.bar(28), b.bar(32));
  b.backing('swing', {
    voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes' },
    intensity: [[0, 0.34], [8, 0.46], [16, 0.62], [24, 0.5], [31, 0.28]],
  });
  return b.build();
}

function brassTacks(): Song {
  const b = new SongBuilder({
    id: 'brass-tacks',
    title: 'Brass Tacks',
    composer: 'AlterLab',
    credit: 'Original for Cadenza. A 12-bar jazz blues head, played twice.',
    category: 'jazz',
    stars: 2,
    description:
      'A riff blues in F: the same figure on the one chord and up a fourth on the four chord, then a ii-V turnaround. '
      + 'Twelve bars, twice, with a tag at the end.',
    bpm: 120,
    meter: { num: 4, den: 4 },
    keyName: 'F major',
  });
  const riff: SeqItem[] = [[null, 0.5], ['C5', 0.5], ['D5', 0.5], ['F5', 0.5], ['Eb5', 1], ['C5', 1]];
  const head: SeqItem[][] = [
    riff,
    [['D5', 0.5], ['Db5', 0.5], ['C5', 0.5], ['Ab4', 0.5], ['F4', 2]],
    riff,
    [['Bb4', 1], ['C5', 0.5], ['Eb5', 0.5], ['D5', 0.5], ['C5', 0.5], ['A4', 1]],
    [[null, 0.5], ['F5', 0.5], ['G5', 0.5], ['Bb5', 0.5], ['Ab5', 1], ['F5', 1]],
    [['Ab5', 0.5], ['F5', 0.5], ['D5', 0.5], ['B4', 0.5], ['Ab4', 2]],
    [['A4', 0.5], ['C5', 0.5], ['F5', 1], [null, 0.5], ['Eb5', 0.5], ['C5', 1]],
    [['F#4', 1.5], ['A4', 0.5], ['C5', 1], ['D5', 1]],
    [['Bb4', 1], ['D5', 0.5], ['F5', 0.5], ['A5', 1], ['G5', 1]],
    [['E5', 0.5], ['G5', 0.5], ['Bb5', 1], ['A5', 0.5], ['G5', 0.5], ['E5', 1]],
  ];
  const turn: SeqItem[][] = [
    [['F5', 1.5], ['C5', 0.5], ['F#5', 1], ['D5', 1]],
    [['D5', 1], ['Bb4', 0.5], ['G4', 0.5], ['E4', 0.5], ['G4', 0.5], ['Bb4', 0.5], ['C5', 0.5]],
  ];
  const tag: SeqItem[][] = [
    [['F5', 1.5], ['C5', 0.5], ['Eb5', 1], ['C5', 1]],
    [['C5', 0.5], ['A4', 0.5], ['F4', 3]],
  ];
  swungBars(b, 'R', 0, [...head, ...turn, ...head, ...tag], 84);

  const blues = [['F7'], ['Bb7'], ['F7'], ['Cm7', 'F7'], ['Bb7'], ['Bdim7'], ['F7'], ['D7'], ['Gm7'], ['C7']];
  const changes = [...blues, ['F7', 'D7'], ['Gm7', 'C7'], ...blues, ['F7'], ['F7']];
  comp(b, 0, changes);
  chart(b, 0, changes);

  b.phrase('Riff', 'riff', b.bar(0), b.bar(4))
    .phrase('Riff, up a fourth', 'riff4', b.bar(4), b.bar(8))
    .phrase('Turnaround', 'turn', b.bar(8), b.bar(12))
    .phrase('Riff', 'riff', b.bar(12), b.bar(16))
    .phrase('Riff, up a fourth', 'riff4', b.bar(16), b.bar(20))
    .phrase('Tag', 'tag', b.bar(20), b.bar(24));
  b.backing('swing', {
    voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes' },
    intensity: [[0, 0.44], [12, 0.66], [23, 0.4]],
  });
  return b.build();
}

export const jazzSongs = (): Song[] => [brassTacks(), verdigris()];
