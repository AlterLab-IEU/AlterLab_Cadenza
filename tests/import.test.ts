import { Midi } from '@tonejs/midi';
import { describe, expect, it } from 'vitest';
import { midiTracks, songFromMidi } from '../src/music/midiImport';

type T = { name: string; program: number; notes: [midi: number, at: number, dur: number][] };

function file(tracks: T[]): ArrayBuffer {
  const m = new Midi();
  for (const t of tracks) {
    const k = m.addTrack();
    k.name = t.name;
    k.instrument.number = t.program;
    for (const [midi, time, duration] of t.notes) k.addNote({ midi, time, duration, velocity: 0.7 });
  }
  return m.toArray().buffer as ArrayBuffer;
}

const run = (from: number, n: number): [number, number, number][] => Array.from({ length: n }, (_, i) => [from + (i % 5), i * 0.5, 0.45]);

describe('choosing the hands of an import', () => {
  const band = file([
    { name: 'Melody', program: 0, notes: run(72, 24) },
    { name: 'Strings', program: 48, notes: run(60, 12) },
    { name: 'Bass', program: 32, notes: run(36, 12) },
  ]);

  it('lists every pitched track with its range, and suggests two of them', () => {
    const { tracks, suggested } = midiTracks(band);
    expect(tracks.map((t) => [t.name, t.notes, t.low, t.high])).toEqual([['Melody', 24, 72, 76], ['Strings', 12, 60, 64], ['Bass', 12, 36, 40]]);
    expect(suggested.right).toEqual([0]);
    expect(suggested.left).toHaveLength(1);
  });

  it('plays the tracks the player gives each hand, several to a hand if they like', () => {
    const { song, report } = songFromMidi(band, 'band.mid', undefined, { right: [0, 1], left: [2] });
    expect(song.notes.filter((n) => n.hand === 'R')).toHaveLength(36);
    expect(song.notes.filter((n) => n.hand === 'L').every((n) => n.midi <= 40)).toBe(true);
    expect(report.leftOut).toEqual([]);
  });

  it('says by name which tracks were left out', () => {
    expect(songFromMidi(band, 'band.mid', undefined, { right: [0], left: [2] }).report.leftOut).toEqual(['Strings']);
  });

  it('splits one track where the player says', () => {
    const one = file([{ name: 'Piano', program: 0, notes: [[50, 0, 0.4], [57, 0.5, 0.4], [60, 1, 0.4], [67, 1.5, 0.4]] }]);
    expect(midiTracks(one).suggested).toEqual({ right: [0], left: [0], split: 60 });
    const hands = songFromMidi(one, 'one.mid', undefined, { right: [0], left: [0], split: 55 }).song.notes.map((n) => n.hand);
    expect(hands).toEqual(['L', 'R', 'R', 'R']);
  });

  it('falls back to its own suggestion when a saved choice points at tracks the file does not have', () => {
    const { song } = songFromMidi(band, 'band.mid', undefined, { right: [9], left: [] });
    expect(song.notes.length).toBeGreaterThan(24);
  });
});
