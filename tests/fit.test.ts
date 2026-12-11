// Fitting a piece to the player's keyboard: what moves, what stays, and that the result can be played.
import { describe, expect, it } from 'vitest';
import { baseCfg, play, start } from './helpers/harness';
import { builtinSongs } from '../src/music/library';
import { fitSongToRange } from '../src/music/fit';
import { RANGE_PRESETS } from '../src/core/settings';

const song = (id: string) => {
  const s = builtinSongs().find((x) => x.id === id);
  if (!s) throw new Error(`no ${id}`);
  return s;
};

describe('fitting a piece to the keyboard', () => {
  it('folds three low notes of the Gymnopédie on 61 keys instead of moving the whole piece', () => {
    const src = song('satie-gymnopedie-1');
    const { song: fit, changed } = fitSongToRange(src, 36, 96);
    expect(src.notes.filter((n) => n.midi < 36).length).toBe(3);
    expect(changed).toBe(3);
    // every other note is where Satie wrote it
    const moved = fit.notes.filter((n) => n.sound !== undefined);
    expect(moved.length).toBeLessThanOrEqual(3);
    for (const n of moved) expect(n.midi - (n.sound as number)).toBe(12);
  });

  it('still moves a whole piece when most of it lies outside', () => {
    const src = song('satie-gymnopedie-1');
    const { song: fit } = fitSongToRange(src, 60, 96);
    expect(fit.range[0]).toBeGreaterThanOrEqual(60);
    expect(fit.range[1]).toBeLessThanOrEqual(96);
  });

  it('never leaves two notes on one key at one moment, on any keyboard size', () => {
    for (const p of RANGE_PRESETS) {
      for (const s of builtinSongs()) {
        const { song: fit } = fitSongToRange(s, p.lo, p.hi);
        const seen = new Set<string>();
        for (const n of fit.notes) {
          const key = `${n.midi}:${Math.round(n.t / 0.02)}`;
          expect(seen.has(key), `${s.id} on ${p.label}: two notes on key ${n.midi} at ${n.t.toFixed(2)} s`).toBe(false);
          seen.add(key);
        }
      }
    }
  });

  it('keeps notes addressed by index, as the chord labels and the judge expect', () => {
    for (const p of RANGE_PRESETS) {
      const { song: fit } = fitSongToRange(song('rach-prelude-3-2'), p.lo, p.hi);
      fit.notes.forEach((n, i) => expect(n.id).toBe(i));
      for (const lab of fit.chordLabels) for (const id of lab.noteIds) expect(fit.notes[id]).toBeDefined();
    }
  });

  it('a folded piece can be played clean: The Entertainer on 49 keys', () => {
    const { song: fit } = fitSongToRange(song('joplin-entertainer'), 36, 84);
    const r = start(baseCfg(fit));
    play(r);
    expect(r.results?.counts.miss).toBe(0);
    expect(r.results?.accuracy).toBe(1);
  });
});
