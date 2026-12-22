// Note length, pedalling and takes: what a run knows beyond which keys were struck and when.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { baseCfg, play, start, store, twoBars } from './helpers/harness';
import { settings } from '../src/core/settings';
import { holdNeeds } from '../src/game/judge';
import { pedalReport } from '../src/game/pedal';
import { TakeRecorder, takeMidi, takeSong } from '../src/core/takes';
import { readMidi } from '../src/music/midiImport';
import type { Song } from '../src/music/song';

/** Four half notes at 60 BPM. */
const halves = (): Song => {
  const s = twoBars();
  return { ...s, id: 'halves', notes: [0, 2, 4, 6].map((t, id) => ({ id, midi: 60 + id * 2, t, dur: 1.9, vel: 80, hand: 'R' as const, phrase: t < 4 ? 0 : 1, tier: 0 })) };
};

beforeEach(() => {
  store.clear();
  settings.set({ judgeLength: true });
});
afterAll(() => settings.set({ judgeLength: false }));

describe('note length', () => {
  it('asks for a share of a long note, only up to the hand\'s next note, and nothing of a short one', () => {
    const need = holdNeeds(twoBars().notes);
    expect(need[0]).toBeCloseTo(0.6); // a C of 3.5 s with D one second after it
    expect([...need.slice(1)].every((x) => x === 0)).toBe(true); // half a second each
    expect([...holdNeeds(halves().notes)].map((x) => +x.toFixed(2))).toEqual([1.14, 1.14, 1.14, 1.14]);
  });

  it('counts a half note that is stabbed for half, and one that is held in full', () => {
    const stab = start(baseCfg(halves()));
    play(stab);
    expect(stab.results?.counts.miss).toBe(0);
    expect(stab.results?.short).toBe(4);
    expect(stab.results?.accuracy).toBeCloseTo(0.5, 5);
    expect(stab.results?.mastery).toBeCloseTo(0.5, 5);
    expect(stab.results?.review.shortByBar).toEqual([2, 2]);
    const held = start(baseCfg(halves()));
    play(held, { hold: 0.9 });
    expect(held.results?.short).toBe(0);
    expect(held.results?.accuracy).toBe(1);
    expect(held.results?.score).toBeGreaterThan(stab.results?.score as number);
  });

  it('only reports it in note by note, and not at all when it is turned off', () => {
    const wait = start(baseCfg(halves(), { mode: 'wait' }));
    play(wait);
    expect(wait.results?.accuracy).toBe(1);
    settings.set({ judgeLength: false });
    const off = start(baseCfg(halves()));
    play(off);
    expect(off.results?.short).toBe(0);
    expect(off.results?.accuracy).toBe(1);
  });

  it('takes back the short notes of a phrase that is started again', () => {
    const r = start(baseCfg(halves()));
    let once = false;
    play(r, {
      onFrame: (s) => {
        if (once || s < 3.9) return;
        once = true;
        settings.set({ judgeLength: true });
        r.ctl.restartPhrase();
      },
      hold: 0.2,
    });
    expect(r.results?.short).toBe(4);
    expect(r.results?.accuracy).toBeCloseTo(0.5, 5);
  });
});

describe('the pedal', () => {
  const spans: [number, number][] = [[0, 2], [2, 4], [4, 6]];
  it('is clean when it changes with the harmony', () => {
    const foot: [number, boolean][] = [[0.1, true], [2.02, false], [2.15, true], [3.95, false], [4.2, true], [6, false]];
    expect(pedalReport(spans, foot, 0, 6)).toEqual({ asked: 3, clean: 3, smeared: 0, used: true });
  });
  it('is smeared when it is never lifted, and absent when it is never touched', () => {
    expect(pedalReport(spans, [[0.1, true]], 0, 6)).toEqual({ asked: 3, clean: 1, smeared: 2, used: true });
    expect(pedalReport(spans, [], 0, 6)).toEqual({ asked: 3, clean: 0, smeared: 0, used: false });
  });
});

describe('takes', () => {
  it('keeps what was played, in song time, and plays it back as a piece', () => {
    const r = start(baseCfg(twoBars()));
    play(r, { hold: 0.9 });
    const take = r.results?.take;
    expect(take?.notes).toHaveLength(8);
    expect(take?.notes[0][0]).toBeCloseTo(0, 1);
    const s = takeSong(take!, twoBars());
    expect(s.notes.map((n) => n.midi)).toEqual(twoBars().notes.map((n) => n.midi));
    expect(s.notes.map((n) => n.phrase)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(s.hidden).toBe(true);
    const back = readMidi(takeMidi(take!).buffer as ArrayBuffer);
    expect(back.tracks.flatMap((x) => x.notes)).toHaveLength(8);
  });

  it('starts over with a rewind, and closes a key struck twice', () => {
    const rec = new TakeRecorder();
    rec.noteOn(60, 80, 1);
    rec.noteOn(60, 80, 2);
    rec.noteOn(62, 80, 3);
    rec.rewind(2.5);
    rec.pedal(true, 2.6);
    const ev = rec.events(4);
    expect(ev.notes).toEqual([[1, 1, 60, 80], [2, 0.5, 60, 80]]);
    expect(ev.pedal).toEqual([[2.6, 4]]);
  });

  it('is not made note by note, where the song waited for you', () => {
    const r = start(baseCfg(twoBars(), { mode: 'wait' }));
    play(r);
    expect(r.results?.take).toBeNull();
  });
});
