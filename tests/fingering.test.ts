import { describe, expect, it } from 'vitest';
import { fingerNotes, stepCost } from '../src/music/fingering';
import type { Note } from '../src/music/song';

const seq = (midis: number[], hand: 'L' | 'R', dt = 0.25, t0 = 0): Note[] =>
  midis.map((midi, i) => ({ id: i, midi, t: t0 + i * dt, dur: dt * 0.9, vel: 80, hand, phrase: 0, tier: 0 }));

describe('fingering', () => {
  it('fingers the C major scale up the right hand 1 2 3 1 2 3 4 5', () => {
    expect(fingerNotes(seq([60, 62, 64, 65, 67, 69, 71, 72], 'R'))).toEqual([1, 2, 3, 1, 2, 3, 4, 5]);
  });
  it('fingers the C major scale up the left hand 5 4 3 2 1 3 2 1', () => {
    expect(fingerNotes(seq([48, 50, 52, 53, 55, 57, 59, 60], 'L'))).toEqual([5, 4, 3, 2, 1, 3, 2, 1]);
  });
  it('keeps a five-finger position for C D E F G', () => {
    expect(fingerNotes(seq([60, 62, 64, 65, 67], 'R'))).toEqual([1, 2, 3, 4, 5]);
  });
  it('gives a C major triad 1 3 5 in the right hand and 5 3 1 in the left', () => {
    const r: Note[] = [60, 64, 67].map((midi, i) => ({ id: i, midi, t: 0, dur: 1, vel: 80, hand: 'R', phrase: 0, tier: 0 }));
    const l: Note[] = [48, 52, 55].map((midi, i) => ({ id: i, midi, t: 0, dur: 1, vel: 80, hand: 'L', phrase: 0, tier: 0 }));
    expect(fingerNotes(r)).toEqual([1, 3, 5]);
    expect(fingerNotes(l)).toEqual([5, 3, 1]);
  });
  it('prefers the thumb passing under to a finger sliding', () => {
    expect(stepCost(3, 64, 1, 65)).toBeLessThan(stepCost(3, 64, 3, 65));
  });
  it('gives every note a finger from 1 to 5', () => {
    const notes = seq([60, 67, 64, 72, 71, 69, 67, 65, 64, 62, 60, 59, 60], 'R', 0.2);
    for (const f of fingerNotes(notes)) expect(f).toBeGreaterThanOrEqual(1);
  });
});

import { dynamicMarks, evenness, hasDynamics, touchLevel } from '../src/music/dynamics';
import { fitSongToRange } from '../src/music/fit';
import { builtinSongs } from '../src/music/library';

describe('dynamics', () => {
  it('treats one velocity for every note as no dynamics', () => {
    expect(hasDynamics(seq([60, 62, 64, 65, 67, 69, 71, 72, 74, 76], 'R'))).toBe(false);
  });
  it('finds dynamics when velocities spread across levels and marks the changes', () => {
    const n = seq([60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79], 'R');
    n.forEach((x, i) => { x.vel = i < 6 ? 40 : 105; x.phrase = i < 6 ? 0 : 1; });
    expect(hasDynamics(n)).toBe(true);
    const song = { ...builtinSongs()[0], notes: n, phrases: [{ index: 0, name: 'a', group: 'a', start: 0, end: 1.5 }, { index: 1, name: 'b', group: 'b', start: 1.5, end: 3 }] };
    expect(dynamicMarks(song, 'both').map((m) => m.t)).toEqual([0, 1.5]);
  });
  it('maps velocity to pp..ff and scores evenness', () => {
    expect(touchLevel(20)).toBe(0);
    expect(touchLevel(127)).toBe(5);
    expect(evenness([80, 80, 80, 80, 80, 80])).toBe(1);
  });
});

describe('fitting to a small keyboard', () => {
  it('keeps the written pitch of every note it moves', () => {
    const song = builtinSongs().find((s) => s.id === 'chopin-prelude-4')!;
    const { song: fit, changed } = fitSongToRange(song, 48, 72);
    expect(changed).toBeGreaterThan(0);
    for (let i = 0; i < fit.notes.length; i++) {
      const n = fit.notes[i];
      expect(n.midi).toBeGreaterThanOrEqual(48);
      expect(n.midi).toBeLessThanOrEqual(72);
      if (n.midi !== song.notes[i].midi) expect(n.sound).toBe(song.notes[i].midi);
    }
  });
});
