import { describe, expect, it } from 'vitest';
import { builtinSongs } from '../src/music/library';
import { notate, type Piece } from '../src/music/notation';
import type { Song } from '../src/music/song';

const songs = builtinSongs();
const byId = (id: string) => songs.find((s) => s.id === id) as Song;
const len = (p: Piece, per: number) => (p.end - p.p) / per;

describe('written rhythm', () => {
  it('fills every bar of both hands exactly, and writes every note once', () => {
    for (const s of songs) {
      const n = notate(s);
      for (const hand of ['R', 'L'] as const) {
        const own = n.pieces.filter((p) => p.hand === hand);
        const bars = new Map<number, number>();
        for (const p of own) if (!p.second) bars.set(p.bar, (bars.get(p.bar) ?? 0) + len(p, n.beatsPerTick));
        const last = Math.max(...bars.keys());
        for (const [bar, sum] of bars) {
          if (bar === 0 && s.barBase === 0) continue; // a pickup bar starts where it starts
          expect(Math.abs(sum - n.barTicks), `${s.id} ${hand} bar ${bar} of ${last}: ${sum} of ${n.barTicks}`).toBeLessThan(1.5);
        }
        const written = own.filter((p) => p.notes.length && !p.tieIn).flatMap((p) => p.notes);
        expect(new Set(written).size).toBe(written.length);
        expect(written.length).toBe(s.notes.filter((x) => x.hand === hand).length);
      }
      for (const b of n.beams) {
        expect(b.length).toBeGreaterThanOrEqual(2);
        for (const i of b) expect(n.pieces[i].flags).toBeGreaterThan(0);
        expect(new Set(b.map((i) => n.pieces[i].bar)).size).toBe(1);
      }
    }
  });

  it('writes Ode to Joy as it is printed: a dotted quarter, an eighth and a half note', () => {
    const s = byId('ode-to-joy');
    const n = notate(s);
    const bar4 = n.pieces.filter((p) => p.hand === 'R' && p.bar === 3);
    expect(bar4.map((p) => [p.value, p.dots, p.flags])).toEqual([[72, 1, 0], [24, 0, 1], [96, 0, 0]]);
    expect(n.pieces.some((p) => !p.notes.length)).toBe(false);
  });

  it('beams sixteenths by the beat and eighths by the half bar', () => {
    const inv = notate(byId('bach-prelude-c-full'));
    const bar = inv.pieces.filter((p) => p.hand === 'R' && p.bar === 0 && p.beam >= 0);
    expect(new Set(bar.map((p) => p.beam)).size).toBe(4);
    const cand = notate(byId('burgmuller-candeur'));
    const first = cand.pieces.filter((p) => p.hand === 'R' && p.bar === 0);
    expect(first.map((p) => p.value)).toEqual(Array(8).fill(24));
    expect(new Set(first.map((p) => p.beam)).size).toBe(2);
  });

  it('writes triplets with their number, and swing as plain eighths', () => {
    const moon = notate(byId('beethoven-moonlight-1'));
    const bar = moon.pieces.filter((p) => p.hand === 'R' && p.bar === 0);
    expect(bar).toHaveLength(12);
    expect(bar.every((p) => p.value === 24 && p.tuplet >= 0)).toBe(true);
    expect(moon.tuplets.every((t) => t.n === 3)).toBe(true);
    // the dotted call in bar 5 is a second voice over the triplets
    expect(moon.pieces.some((p) => p.second && p.bar === 4 && p.flags === 2)).toBe(true);
    const swing = notate(byId('verdigris'));
    expect(swing.tuplets).toHaveLength(0);
    expect(swing.pieces.some((p) => p.flags === 1)).toBe(true);
  });

  it('ties a note across the bar line and rests where nothing sounds', () => {
    const s = byId('amazing-grace');
    const n = notate(s);
    const tied = n.pieces.filter((p) => p.tieOut);
    expect(tied.length).toBeGreaterThan(0);
    for (const p of tied) {
      const next = n.pieces[n.pieces.indexOf(p) + 1];
      expect(next.tieIn).toBe(true);
      expect(next.notes).toEqual(p.notes);
    }
    // the left hand waits out the pickup: nothing is printed before the first note of the piece
    expect(n.pieces.filter((p) => p.bar === 0 && p.hand === 'L').every((p) => !p.notes.length && p.tick >= 96)).toBe(true);
  });

  it('moves the left hand to the treble clef where it lives there', () => {
    const n = notate(byId('mozart-k545-1'));
    expect(n.clefs.L[0]).toBe('treble');
    expect(new Set(n.clefs.L).size).toBe(2);
    expect(new Set(notate(byId('ode-to-joy')).clefs.L)).toEqual(new Set(['bass']));
  });
});
