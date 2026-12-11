import { describe, expect, it } from 'vitest';
import { Midi } from '@tonejs/midi';
import { chordSatisfied, detectChord, detectKey, parseChord, parseNote, progressionFor, voiceChord, noteName } from '../src/music/theory';
import { findMatch, levelChange, multiplier, rate } from '../src/game/judge';
import { TUNING } from '../src/game/tuning';
import { builtinSongs, scaleSong } from '../src/music/library';
import { computeLevels, metricStrength } from '../src/music/difficulty';
import { songFromMidi } from '../src/music/midiImport';
import { fitSongToRange } from '../src/music/fit';
import { SessionBrain } from '../src/modes/sessionBrain';

describe('theory', () => {
  it('parses note names', () => {
    expect(parseNote('C4')).toBe(60);
    expect(parseNote('A0')).toBe(21);
    expect(parseNote('F#3')).toBe(54);
    expect(parseNote('Bb2')).toBe(46);
    expect(parseNote('C♯5')).toBe(73);
    expect(noteName(61)).toBe('C♯4');
  });

  it('names chords in any inversion', () => {
    expect(detectChord([60, 64, 67])?.name).toBe('C');
    expect(detectChord([64, 67, 72])?.name).toBe('C/E');
    expect(detectChord([57, 60, 64])?.name).toBe('Am');
    expect(detectChord([55, 59, 62, 65])?.name).toBe('G7');
    expect(detectChord([53, 57, 60, 64])?.name).toBe('Fmaj7');
    expect(detectChord([45, 52])?.name).toBe('A5');
    expect(detectChord([60])).toBeNull();
  });

  it('checks chord satisfaction without extras', () => {
    const c = parseChord('Dm7');
    expect(chordSatisfied([50, 53, 57, 60], c)).toBe(true);
    expect(chordSatisfied([62, 65, 69, 72, 74], c)).toBe(true);
    expect(chordSatisfied([50, 53, 57], c)).toBe(false);
    expect(chordSatisfied([50, 53, 57, 60, 61], c)).toBe(false);
  });

  it('finds keys and builds progressions', () => {
    const hist = new Array(12).fill(0);
    for (const p of [0, 2, 4, 5, 7, 9, 11]) hist[p] = p === 0 || p === 7 ? 3 : 1;
    expect(detectKey(hist)?.name).toBe('C major');
    expect(progressionFor(9, 'minor').map((c) => c.name)).toEqual(['Am', 'F', 'C', 'G']);
    expect(progressionFor(0, 'major').map((c) => c.name)).toEqual(['C', 'G', 'Am', 'F']);
  });

  it('voices chords inside the range with small motion', () => {
    const a = voiceChord(parseChord('C'), null, 55, 74);
    const b = voiceChord(parseChord('F'), a, 55, 74);
    for (const v of [a, b]) for (const n of v) expect(n >= 55 && n <= 74).toBe(true);
    const move = b.reduce((s, n, i) => s + Math.abs(n - a[i]), 0);
    expect(move).toBeLessThanOrEqual(5);
  });
});

describe('judge', () => {
  it('rates at the window edges (pinned by tuning)', () => {
    expect(rate(0.044)).toBe('perfect');
    expect(rate(-0.046)).toBe('great');
    expect(rate(0.089)).toBe('great');
    expect(rate(0.091)).toBe('good');
    expect(rate(0.141)).toBeNull();
    expect(rate(0.2, TUNING.relaxedScale)).toBe('good');
  });

  it('a late press claims the earlier of two repeated notes, not the next one', () => {
    // E then E 200 ms later (a fast repeat): pressing 120 ms late for the first must not steal the second
    const notes = [{ midi: 64, t: 1.0 }, { midi: 64, t: 1.2 }];
    const pending = new Set([0, 1]);
    expect(findMatch(notes, (i) => pending.has(i), 64, 1.12)).toBe(0);
    pending.delete(0);
    expect(findMatch(notes, (i) => pending.has(i), 64, 1.21)).toBe(1);
    // and with the first gone, an early press for the second still lands on it
    expect(findMatch(notes, (i) => pending.has(i), 64, 1.09)).toBe(1);
  });

  it('matches a pending note of the same pitch inside the window', () => {
    const notes = [{ midi: 60, t: 1.0 }, { midi: 62, t: 1.0 }, { midi: 60, t: 1.2 }, { midi: 60, t: 2.0 }];
    const pending = new Set([0, 1, 2, 3]);
    expect(findMatch(notes, (i) => pending.has(i), 60, 1.05)).toBe(0);
    expect(findMatch(notes, (i) => pending.has(i), 60, 1.16)).toBe(2);
    pending.delete(0);
    expect(findMatch(notes, (i) => pending.has(i), 60, 1.05)).toBe(-1);
    expect(findMatch(notes, (i) => pending.has(i), 60, 1.08)).toBe(2);
    expect(findMatch(notes, (i) => pending.has(i), 64, 1.0)).toBe(-1);
    expect(findMatch(notes, (i) => pending.has(i), 60, 1.6)).toBe(-1);
  });

  it('levels up at once, down only after repeated rough passes', () => {
    expect(levelChange(0.9, 1, 3, 0)).toEqual({ change: 1, fails: 0 });
    expect(levelChange(0.9, 3, 3, 0)).toEqual({ change: 0, fails: 0 });
    expect(levelChange(0.4, 2, 3, 0)).toEqual({ change: 0, fails: 1 });
    expect(levelChange(0.4, 2, 3, 1)).toEqual({ change: -1, fails: 0 });
    expect(levelChange(0.7, 2, 3, 1)).toEqual({ change: 0, fails: 0 });
    expect(multiplier(0)).toBe(1);
    expect(multiplier(12)).toBe(2);
    expect(multiplier(500)).toBe(4);
  });
});

describe('songs and difficulty ladders', () => {
  const songs = builtinSongs();

  it('builds every built-in song inside 61 keys (folded where the score goes lower), sorted, with phrases', () => {
    expect(songs.length).toBeGreaterThanOrEqual(5);
    for (const s of songs) {
      expect(s.notes.length).toBeGreaterThan(20);
      const fitted = fitSongToRange(s, 36, 96).song;
      expect(fitted.range[0]).toBeGreaterThanOrEqual(36);
      expect(fitted.range[1]).toBeLessThanOrEqual(96);
      for (let i = 1; i < s.notes.length; i++) expect(s.notes[i].t).toBeGreaterThanOrEqual(s.notes[i - 1].t);
      for (const n of s.notes) expect(n.phrase).toBeLessThan(s.phrases.length);
    }
  });

  it('writes the opening of Für Elise correctly', () => {
    const fe = songs.find((s) => s.id === 'fur-elise')!;
    const rh = fe.notes.filter((n) => n.hand === 'R').slice(0, 8).map((n) => noteName(n.midi));
    expect(rh).toEqual(['E5', 'D♯5', 'E5', 'D♯5', 'E5', 'B4', 'D5', 'C5']);
  });

  it('gives each phrase a ladder where every level adds notes', () => {
    for (const s of songs) {
      for (const hands of ['both', 'R', 'L'] as const) {
        const lv = computeLevels(s, hands);
        s.phrases.forEach((p) => {
          const own = s.notes.map((n, i) => ({ n, l: lv.level[i] })).filter((x) => x.n.phrase === p.index && x.l >= 0);
          if (own.length === 0) return; // this hand rests through the phrase (Satie's right hand in bars 1 to 4)
          for (let L = 0; L <= lv.maxLevel[p.index]; L++) {
            const count = own.filter((x) => x.l <= L).length;
            const prev = own.filter((x) => x.l <= L - 1).length;
            expect(count).toBeGreaterThan(prev);
          }
        });
      }
      const both = computeLevels(s, 'both');
      expect(Math.max(...both.maxLevel)).toBeGreaterThan(0);
    }
  });

  it('starts the Prelude on the top notes of the beats', () => {
    const pr = songs.find((s) => s.id === 'prelude-in-c')!;
    const lv = computeLevels(pr, 'both');
    const level0 = pr.notes.filter((n, i) => n.phrase === 0 && lv.level[i] === 0);
    expect(level0.every((n) => n.hand === 'R')).toBe(true);
    expect(level0.length).toBeLessThan(pr.notes.filter((n) => n.phrase === 0).length / 3);
  });

  it('knows downbeats from offbeats', () => {
    const ode = songs.find((s) => s.id === 'ode-to-joy')!;
    expect(metricStrength(ode, 0)).toBe(4);
    expect(metricStrength(ode, ode.beatDur * 2)).toBe(3);
    expect(metricStrength(ode, ode.beatDur)).toBe(2);
    expect(metricStrength(ode, ode.beatDur * 1.5)).toBe(1);
  });

  it('folds songs into a smaller keyboard', () => {
    const amber = songs.find((s) => s.id === 'amber-hour')!;
    const { song, changed } = fitSongToRange(amber, 48, 84);
    expect(changed).toBeGreaterThan(0);
    expect(song.range[0]).toBeGreaterThanOrEqual(48);
    expect(song.range[1]).toBeLessThanOrEqual(84);
  });

  it('generates scale runs', () => {
    const s = scaleSong(60, 'major', 1, 84, 'R');
    expect(s.notes.map((n) => n.midi).slice(0, 8)).toEqual([60, 62, 64, 65, 67, 69, 71, 72]);
    expect(s.notes[s.notes.length - 1].midi).toBe(60);
  });
});

describe('MIDI import', () => {
  it('splits two tracks into hands and fits the range', () => {
    const m = new Midi();
    m.header.setTempo(100);
    const rh = m.addTrack();
    const lh = m.addTrack();
    for (let i = 0; i < 32; i++) {
      rh.addNote({ midi: 84 + (i % 8), time: i * 0.3, duration: 0.28, velocity: 0.8 });
      if (i % 2 === 0) lh.addNote({ midi: 36 + (i % 5), time: i * 0.3, duration: 0.55, velocity: 0.6 });
    }
    const bytes = m.toArray();
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const { song } = songFromMidi(buf, 'test_piece.mid', [48, 84]);
    expect(song.title).toBe('test piece');
    expect(song.notes.filter((n) => n.hand === 'R').length).toBe(32);
    expect(song.notes.filter((n) => n.hand === 'L').length).toBe(16);
    expect(song.range[0]).toBeGreaterThanOrEqual(48);
    expect(song.range[1]).toBeLessThanOrEqual(84);
    expect(song.phrases.length).toBeGreaterThan(0);
    expect(computeLevels(song, 'both').maxLevel.some((x) => x > 0)).toBe(true);
  });
});

describe('session brain', () => {
  it('follows the left-hand chord and builds with loud playing', () => {
    const b = new SessionBrain({ key: 0, scale: 'major', followChords: true, followKey: false, followDynamics: true, split: 60 });
    const beat = 0.6;
    b.noteOn(0.0, 45, 100);
    b.noteOn(0.0, 48, 100);
    b.noteOn(0.0, 52, 100);
    expect(b.chordForBeat(0.05, beat, 0, 0).name).toBe('Am');
    for (let i = 0; i < 20; i++) b.noteOn(0.1 + i * 0.1, 72 + (i % 5), 120);
    const d = b.decideBar(2.4, beat * 4, 1);
    expect(d.state).toBe('playing');
    expect(d.intensity).toBeGreaterThan(0.5);
    const rest = b.decideBar(2.4 + beat * 4 * 3, beat * 4, 4);
    expect(rest.state).toBe('breakdown');
  });

  it('turns a single bass note into the diatonic chord', () => {
    const b = new SessionBrain({ key: 0, scale: 'major', followChords: true, followKey: false, followDynamics: true, split: 60 });
    b.noteOn(0, 50, 90);
    expect(b.chordForBeat(0.05, 0.5, 0, 0).name).toBe('Dm');
  });
});
