import { describe, expect, it } from 'vitest';
import { makeCall, scoreAnswer } from '../src/modes/trade';
import { makeChord, pc } from '../src/music/theory';

const rng = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const A_BLUES = [9, 0, 2, 3, 4, 7];
const A7 = makeChord(9, '7');
const D7 = makeChord(2, '7');

describe('trading with the band', () => {
  it('writes two-bar calls in the scale that end on a chord tone', () => {
    for (let seed = 1; seed < 60; seed++) {
      const call = makeCall({ chordAt: (bar) => (bar === 0 ? A7 : D7), bpb: 4, scale: A_BLUES, center: 69, swung: seed % 2 === 0, rnd: rng(seed) });
      expect(call.length).toBeGreaterThanOrEqual(5);
      for (const n of call) {
        expect(A_BLUES).toContain(pc(n.midi));
        expect(n.beat).toBeGreaterThanOrEqual(0);
        expect(n.beat).toBeLessThan(8);
        expect(n.midi).toBeGreaterThanOrEqual(55);
        expect(n.midi).toBeLessThanOrEqual(84);
      }
      for (let i = 1; i < call.length; i++) expect(call[i].beat).toBeGreaterThan(call[i - 1].beat);
      expect(D7.tones.map((t) => t % 12)).toContain(pc(call[call.length - 1].midi));
    }
  });

  it('writes calls in three for a waltz', () => {
    const call = makeCall({ chordAt: () => D7, bpb: 3, scale: [2, 4, 5, 7, 9, 11, 0], center: 74, swung: true, rnd: rng(7) });
    for (const n of call) expect(n.beat).toBeLessThan(6);
  });

  it('reads an answer back', () => {
    const call = makeCall({ chordAt: () => D7, bpb: 4, scale: A_BLUES, center: 69, swung: false, rnd: rng(3) });
    const echo = call.map((n) => ({ beat: n.beat, midi: n.midi }));
    const good = scoreAnswer(call, echo, A_BLUES, D7);
    expect(good.inScale).toBe(1);
    expect(good.landed).toBe(true);
    expect(good.rhythm).toBe(1);
    expect(good.score).toBe(100);
    const off = scoreAnswer(call, [{ beat: 0.25, midi: 61 }, { beat: 3.25, midi: 66 }], A_BLUES, D7);
    expect(off.inScale).toBe(0);
    expect(off.score).toBeLessThan(40);
    expect(off.text).toMatch(/0% in the scale/);
    expect(scoreAnswer(call, [], A_BLUES, D7).score).toBe(0);
    expect(scoreAnswer(call, [{ beat: 0, midi: 66 }], A_BLUES, D7).text).toMatch(/third of D7/);
  });
});
