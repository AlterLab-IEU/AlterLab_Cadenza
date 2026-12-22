// Trading with the band, the way jazz players trade fours: the band's piano plays a two-bar phrase (the call), you
// answer in the next two bars, and the answer is read back to you: how much of it sat in the scale, whether it
// landed on a note of the chord, and how close its rhythm came to the call's. Pure functions, tested.

import { pct, t as tr, tn } from '../core/i18n';
import type { ChordSym } from '../music/theory';
import { pc } from '../music/theory';

export interface CallNote {
  /** Beats from the start of the call. */
  beat: number;
  midi: number;
  /** Length in beats. */
  dur: number;
}

/** Rhythms for one bar of a call, in beats (4/4); the last list of each pair ends a phrase on a longer note. */
const OPEN_4 = [[0, 1, 1.5, 2.5], [0.5, 1, 2, 3], [0, 0.5, 1, 1.5, 2], [0, 2, 2.5, 3], [1, 1.5, 2, 3]];
const CLOSE_4 = [[0, 1, 2], [0.5, 1.5, 2.5], [0, 0.5, 1, 2], [0, 1.5, 2]];
const OPEN_3 = [[0, 1, 1.5, 2], [0.5, 1, 2], [0, 0.5, 1, 1.5]];
const CLOSE_3 = [[0, 1], [0, 0.5, 1], [0.5, 1.5]];

/** An off-beat eighth moves late in swing (two thirds of the way through the beat). */
const swing = (b: number): number => (Math.abs(b - Math.floor(b) - 0.5) < 1e-6 ? Math.floor(b) + 2 / 3 : b);

/**
 * A two-bar call: rhythm from the lists above, pitches that step through the scale from a chord tone near `center`
 * and end on the nearest tone of the chord sounding at the last note.
 */
export function makeCall(o: {
  chordAt: (bar: number, beat: number) => ChordSym;
  bpb: number;
  scale: number[];
  center: number;
  swung: boolean;
  rnd: () => number;
}): CallNote[] {
  const pick = <T,>(xs: T[]): T => xs[Math.floor(o.rnd() * xs.length) % xs.length];
  const open = o.bpb === 3 ? OPEN_3 : OPEN_4;
  const close = o.bpb === 3 ? CLOSE_3 : CLOSE_4;
  const beats = [...pick(open), ...pick(close).map((b) => b + o.bpb)];
  // the scale's notes across the playing range, sorted
  const pcs = new Set(o.scale.map((p) => ((p % 12) + 12) % 12));
  const ladder: number[] = [];
  for (let m = o.center - 14; m <= o.center + 14; m++) if (pcs.has(pc(m))) ladder.push(m);
  const nearestIdx = (m: number) => ladder.reduce((best, x, i) => (Math.abs(x - m) < Math.abs(ladder[best] - m) ? i : best), 0);
  const first = o.chordAt(0, 0);
  const tones = (c: ChordSym) => new Set(c.tones.map((t) => ((t % 12) + 12) % 12));
  // start on a chord tone near the centre
  let idx = nearestIdx(o.center);
  for (let k = 0; k < 4; k++) {
    if (tones(first).has(pc(ladder[idx]))) break;
    idx = Math.min(ladder.length - 1, idx + 1);
  }
  let dir = o.rnd() < 0.5 ? 1 : -1;
  const out: CallNote[] = [];
  beats.forEach((b, i) => {
    if (i > 0) {
      const step = o.rnd() < 0.75 ? 1 : 2;
      if (o.rnd() < 0.25) dir = -dir;
      idx += dir * step;
      if (idx < 2 || idx > ladder.length - 3) {
        dir = -dir;
        idx = Math.max(0, Math.min(ladder.length - 1, idx + 2 * dir * step));
      }
    }
    if (i === beats.length - 1) {
      // land on the chord: the nearest chord tone in the scale ladder
      const bar = Math.floor(b / o.bpb);
      const ch = tones(o.chordAt(bar, Math.floor(b - bar * o.bpb)));
      let best = idx;
      for (let d = 0; d <= 4; d++) {
        if (idx + d < ladder.length && ch.has(pc(ladder[idx + d]))) { best = idx + d; break; }
        if (idx - d >= 0 && ch.has(pc(ladder[idx - d]))) { best = idx - d; break; }
      }
      idx = best;
    }
    const next = beats[i + 1] ?? o.bpb * 2;
    out.push({ beat: o.swung ? swing(b) : b, midi: ladder[idx], dur: Math.max(0.3, Math.min(1.5, (o.swung ? swing(next) : next) - (o.swung ? swing(b) : b)) * 0.9) });
  });
  return out;
}

export interface AnswerScore {
  notes: number;
  inScale: number;
  /** The answer's last note is a tone of the chord under it. */
  landed: boolean;
  /** 0..1: how many of the call's eighth-note slots the answer also played on. */
  rhythm: number;
  score: number;
  text: string;
}

const NAMES = ['root', 'minor second', 'ninth', 'third', 'third', 'fourth', 'flat fifth', 'fifth', 'sixth', 'sixth', 'seventh', 'seventh'];

/** Read an answer back. `answer` beats are measured from the start of the answer, like the call's from its start. */
export function scoreAnswer(call: CallNote[], answer: { beat: number; midi: number }[], scale: number[], endChord: ChordSym): AnswerScore {
  const n = answer.length;
  if (n === 0) return { notes: 0, inScale: 0, landed: false, rhythm: 0, score: 0, text: tr('No answer that time. Play anything back, even one note.') };
  const pcs = new Set(scale.map((p) => ((p % 12) + 12) % 12));
  const inScale = answer.filter((a) => pcs.has(pc(a.midi))).length / n;
  const last = answer[answer.length - 1];
  const tones = new Set(endChord.tones.map((t) => ((t % 12) + 12) % 12));
  const landed = tones.has(pc(last.midi));
  const slot = (b: number) => Math.round(b * 2);
  const callSlots = new Set(call.map((c) => slot(c.beat)));
  const ansSlots = new Set(answer.map((a) => slot(a.beat)));
  let both = 0;
  for (const s of ansSlots) if (callSlots.has(s)) both++;
  const rhythm = both / Math.max(callSlots.size, ansSlots.size);
  const score = Math.round(100 * (0.45 * inScale + 0.3 * (landed ? 1 : 0) + 0.25 * rhythm));
  const interval = ((pc(last.midi) - endChord.root) % 12 + 12) % 12;
  const parts: string[] = [];
  parts.push(inScale === 1 ? tr('all in the scale') : tr('{pct} in the scale', { pct: pct(inScale) }));
  parts.push(landed ? tr('ended on the {degree} of {chord}', { degree: tr(NAMES[interval]), chord: endChord.name }) : tr('ended off the chord (try a note of {chord})', { chord: endChord.name }));
  parts.push(tr(rhythm >= 0.6 ? 'the rhythm echoed the call' : rhythm >= 0.3 ? 'some of the call’s rhythm' : 'a rhythm of your own'));
  return { notes: n, inScale, landed, rhythm, score, text: `${tn(n, '{n} note', '{n} notes')}: ${parts.join(', ')}.` };
}
