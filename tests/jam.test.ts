// The jam (Session mode): the scale spelled and marked on the keys, the tempo moved while playing, the summary at
// the end, and the soloist's instruments' touch law. The controller runs on the no-screen rig of the other tests.

import { describe, expect, it } from 'vitest';
import { clock, rig, sink } from './helpers/harness';
import { scaleNotes } from '../src/music/scaleMarks';
import { DEFAULT_SESSION, SESSION_PRESETS, SessionController, sessionHud, type SessionConfig } from '../src/modes/session';
import { touch, LEAD_ORDER, LEAD_NAMES } from '../src/audio/live';
import { BASS_NAMES, KEYS_NAMES, KIT_NAMES } from '../src/audio/voices';
import { GROOVES } from '../src/audio/grooves';
import type { KeyMark } from '../src/stage/keyboard3d';
import type { GameCtx } from '../src/game/context';

const names = (root: number, scale: Parameters<typeof scaleNotes>[1]) => scaleNotes(root, scale).map((n) => n.name).join(' ');
const degrees = (root: number, scale: Parameters<typeof scaleNotes>[1]) => scaleNotes(root, scale).map((n) => n.degree).join(' ');

describe('the scale, spelled by degree', () => {
  it('names every note from the tonic up, in the key the scale is written in', () => {
    expect(names(9, 'minPent')).toBe('A C D E G');
    expect(degrees(9, 'minPent')).toBe('1 ♭3 4 5 ♭7');
    expect(names(3, 'major')).toBe('E♭ F G A♭ B♭ C D');
    expect(names(6, 'major')).toBe('F♯ G♯ A♯ B C♯ D♯ E♯');
    expect(names(2, 'dorian')).toBe('D E F G A B C');
    expect(names(1, 'harmMinor')).toBe('C♯ D♯ E F♯ G♯ A B♯');
    expect(scaleNotes(9, 'minPent').filter((n) => n.tonic).map((n) => n.name)).toEqual(['A']);
  });

  it('calls the tritone a flat fifth in the blues and a sharp fourth in lydian, and spells it so', () => {
    expect(names(4, 'blues')).toBe('E G A B♭ B D');
    expect(degrees(4, 'blues')).toBe('1 ♭3 4 ♭5 5 ♭7');
    expect(names(5, 'lydian')).toBe('F G A B C D E');
    expect(degrees(5, 'lydian')).toBe('1 2 3 ♯4 5 6 7');
    // bebop dominant: the flat seventh and the passing major seventh, both
    expect(names(7, 'bebopDom')).toBe('G A B C D E F F♯');
    expect(degrees(7, 'bebopDom')).toBe('1 2 3 4 5 6 ♭7 7');
  });
});

/** A stage that records the marks it is given, with two octaves of keys from C3. */
function jamRig() {
  const r = rig();
  const marks: (KeyMark[] | null)[] = [];
  const tints = new Map<number, number>();
  const washes = new Map<number, string>();
  const keys = Array.from({ length: 25 }, (_, i) => ({ midi: 48 + i, black: [1, 3, 6, 8, 10].includes((48 + i) % 12), x: i }));
  const layout = { keys, inRange: () => true, x: () => 0, laneWidth: () => 1, width: 25 };
  const keyboard = {
    tint: (m: number, r: number, _g: number, b: number, a: number, wash = false) => {
      tints.set(m, Math.max(tints.get(m) ?? 0, a));
      if (wash) washes.set(m, b > r * 2 ? 'blue' : 'other');
    },
    setMarks: (l: KeyMark[] | null) => void marks.push(l),
  };
  const stage = new Proxy(sink<GameCtx['stage']>(), {
    get: (t, k) => (k === 'layout' ? layout : k === 'keyboard' ? keyboard : (Reflect.get(t, k) as unknown)),
  });
  const beats: number[] = [];
  const band = new Proxy(r.ctx.band, {
    get: (t, k) => (k === 'scheduleBeat' ? (p: { start: number }) => void beats.push(p.start) : (Reflect.get(t, k) as unknown)),
  });
  const ctx = { ...r.ctx, stage, band } as GameCtx;
  return { ctx, held: r.held, marks, tints, washes, beats };
}

type Peek = { schedule(): void };

function jam(cfg: Partial<SessionConfig> = {}) {
  const j = jamRig();
  const ctl = new SessionController(j.ctx, { ...DEFAULT_SESSION, ...cfg, voices: { ...DEFAULT_SESSION.voices, ...(cfg.voices ?? {}) } });
  const run = (seconds: number) => {
    const end = clock.t + seconds;
    while (clock.t < end) {
      clock.t += 1 / 60;
      (ctl as unknown as Peek).schedule();
      ctl.update(1 / 60, clock.t * 1000);
    }
  };
  const tap = (midi: number) => {
    ctl.noteOn({ midi, vel: 90, on: true, perf: clock.t * 1000, source: 'midi' });
    ctl.noteOff({ midi, vel: 0, on: false, perf: clock.t * 1000, source: 'midi' });
  };
  return { ...j, ctl, run, tap };
}

describe('the scale on the keys', () => {
  it('rings every key of A minor pentatonic with its name, fills the tonic and underlines the chord', () => {
    const j = jam();
    j.run(0.2);
    const last = j.marks[j.marks.length - 1] ?? [];
    expect(last.map((m) => m.text)).toEqual(['C', 'D', 'E', 'G', 'A', 'C', 'D', 'E', 'G', 'A', 'C']);
    expect(last.filter((m) => m.style === 'tonic').map((m) => m.midi)).toEqual([57, 69]);
    // the band opens on Am: A, C and E are underlined, D and G are not
    expect(last.filter((m) => m.inChord).map((m) => m.text)).toEqual(['C', 'E', 'A', 'C', 'E', 'A', 'C']);
    // every key of the scale is shaded, a black tonic most; keys outside it not at all
    expect(j.tints.get(57)).toBeGreaterThan(j.tints.get(60) ?? 0);
    expect(j.tints.has(49)).toBe(false);
    j.ctl.dispose();
    expect(j.marks[j.marks.length - 1]).toBeNull();
  });

  it('shows degrees, then the colour alone, as the marks are cycled', () => {
    const j = jam({ key: 4, scale: 'blues', style: 'swing', bpm: 120 });
    j.run(0.1);
    expect(j.ctl.cycleMarks()).toBe('degrees');
    j.run(0.1);
    const deg = j.marks[j.marks.length - 1] ?? [];
    expect(deg.filter((m) => m.midi >= 52 && m.midi < 64).map((m) => m.text)).toEqual(['1', '♭3', '4', '♭5', '5', '♭7']);
    expect(j.ctl.cycleMarks()).toBe('wash');
    j.run(0.1);
    expect(j.marks[j.marks.length - 1]).toEqual([]);
    expect(j.tints.get(52)).toBeGreaterThan(0);
    expect(j.ctl.cycleMarks()).toBe('names');
    j.ctl.dispose();
  });

  it('with the names off, washes the scale blue: the chord deeper, the tonic deepest, a held key over them', () => {
    const j = jam({ marks: 'wash' });
    j.run(0.2);
    // A minor pentatonic over Am: D is only in the scale, C is in the chord, A is the tonic
    expect([...j.washes.keys()].sort((a, b) => a - b)).toEqual([48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72]);
    expect(new Set(j.washes.values())).toEqual(new Set(['blue']));
    const [scale, chord, tonic] = [50, 60, 57].map((m) => j.tints.get(m) ?? 0);
    expect(scale).toBeGreaterThan(0.2);
    expect(chord).toBeGreaterThan(scale + 0.15);
    expect(tonic).toBeGreaterThan(chord + 0.15);
    j.ctl.dispose();
    const sharps = jam({ marks: 'wash', key: 6, scale: 'major' });
    sharps.held.set(66, 100);
    sharps.run(0.2);
    // a tonic on a sharp still leaves room for the key to darken when it is held
    expect(sharps.tints.get(54)).toBeLessThan(1);
    expect(sharps.tints.get(66)).toBe(1);
    sharps.ctl.dispose();
  });

  it('marks a held key in blue pencil in the scale and in graphite outside it, over the scale shading', () => {
    const j = jam();
    j.held.set(57, 100);
    j.held.set(54, 100);
    j.run(0.1);
    expect(j.tints.get(57)).toBe(1);
    expect(j.tints.get(54)).toBe(1);
    j.ctl.dispose();
  });
});

describe('tempo during a jam', () => {
  it('moves at the next bar line, with no gap or overlap in the beat grid', () => {
    const j = jam({ bpm: 96 });
    j.run(2.1);
    j.ctl.nudgeTempo(1);
    j.ctl.nudgeTempo(1);
    expect(sessionHud.get().pendingBpm).toBe(104);
    j.run(6);
    expect(j.ctl.bpm).toBe(104);
    expect(sessionHud.get().pendingBpm).toBeNull();
    const gaps = j.beats.slice(1).map((t, i) => t - j.beats[i]);
    const old = 60 / 96;
    const now = 60 / 104;
    const first = gaps.findIndex((g) => Math.abs(g - now) < 1e-6);
    expect(first).toBeGreaterThan(0);
    for (let i = 0; i < gaps.length; i++) expect(gaps[i]).toBeCloseTo(i < first ? old : now, 6);
    // the first beat at the new tempo is a downbeat
    expect(first % 4).toBe(0);
    j.ctl.dispose();
  });

  it('keeps to the groove\'s range and waits for the next call when trading', () => {
    const j = jam({ bpm: 96 });
    j.ctl.setTempo(999);
    expect(sessionHud.get().pendingBpm).toBe(GROOVES.pop.tempo[1]);
    j.ctl.setTempo(96);
    expect(sessionHud.get().pendingBpm).toBeNull();
    j.ctl.dispose();

    const t = jam({ key: 9, scale: 'blues', style: 'swing', bpm: 100, trade: true });
    t.run(0.5);
    t.ctl.setTempo(120);
    // a call lasts four bars of 2.4 s: the tempo cannot change inside it
    t.run(8);
    expect(t.ctl.bpm).toBe(100);
    t.run(2.5);
    expect(t.ctl.bpm).toBe(120);
    t.ctl.dispose();
  });
});

describe('the end of a jam', () => {
  it('says how long, how many notes and how many in the scale; nothing if nothing was played', () => {
    const quiet = jam();
    quiet.run(1);
    expect(quiet.ctl.summary()).toBeNull();
    quiet.ctl.dispose();

    const j = jam();
    j.run(0.5);
    for (const m of [69, 72, 74, 66]) {
      j.tap(m);
      j.run(2);
    }
    expect(j.ctl.summary()).toBe('Jammed 6 s · 4 notes, 75% in the scale');
    j.ctl.dispose();
  });
});

describe('instruments', () => {
  it('play your touch on one law: 24 dB from the softest key to the hardest, louder all the way', () => {
    expect(touch(127)).toBeCloseTo(1, 6);
    expect(20 * Math.log10(touch(0))).toBeCloseTo(-24, 6);
    for (let v = 1; v <= 127; v++) expect(touch(v)).toBeGreaterThan(touch(v - 1));
    expect(LEAD_ORDER).toHaveLength(7);
    for (const id of LEAD_ORDER) expect(LEAD_NAMES[id]).toBeTruthy();
  });

  it('gives the band three kits, three basses and eight keys, and every preset names voices that exist', () => {
    expect(Object.keys(KIT_NAMES)).toEqual(['studio', 'brushes', 'electronic']);
    expect(Object.keys(BASS_NAMES)).toEqual(['electric', 'upright', 'synth']);
    expect(Object.keys(KEYS_NAMES)).toHaveLength(8);
    for (const p of SESSION_PRESETS) {
      const v = p.cfg.voices;
      if (!v) continue;
      expect(KIT_NAMES[v.kit]).toBeTruthy();
      expect(BASS_NAMES[v.bass]).toBeTruthy();
      expect(KEYS_NAMES[v.keys]).toBeTruthy();
      if (v.comp !== 'none') expect(KEYS_NAMES[v.comp]).toBeTruthy();
      expect(GROOVES[p.cfg.style ?? 'pop'].tempo[0]).toBeLessThanOrEqual(p.cfg.bpm ?? 0);
    }
  });
});
