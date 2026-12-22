// A stage with no screen and no sound, for driving the real mode controllers in tests: one variable is the audio
// clock and performance.now(), the stage, piano, band and sfx swallow every call, the 25 ms scheduler is called by
// hand each frame, and localStorage is a Map. A bot presses keys at song time, as a careful player would.

import { vi } from 'vitest';
import { store } from './storage';
import type { GameCtx } from '../../src/game/context';
import type { Note, Song } from '../../src/music/song';
import { LearnController, type LearnConfig, type LearnResults } from '../../src/modes/learn';
import { settings } from '../../src/core/settings';

// The bot strikes keys and lets go at once: the tests of note length turn the judging on and hold.
settings.set({ judgeLength: false, lang: 'en' });

/** Seconds, on the audio clock and (times 1000) on performance.now(). */
export const clock = { t: 10 };
export { store };
const timers: (() => void)[] = [];

vi.stubGlobal('window', {
  setInterval: (fn: () => void) => {
    timers.push(fn);
    return timers.length;
  },
  clearInterval: () => {},
  setTimeout: () => 0,
  clearTimeout: () => {},
  addEventListener: () => {},
  devicePixelRatio: 1,
  innerWidth: 1600,
  innerHeight: 900,
});
vi.spyOn(performance, 'now').mockImplementation(() => clock.t * 1000);

/** An object that accepts any call and any property, and is 0 when used as a number. */
export function sink<T>(): T {
  const f = () => p;
  const p: unknown = new Proxy(f, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : p), apply: () => p, set: () => true });
  return p as T;
}

export interface Rig {
  ctx: GameCtx;
  held: Map<number, number>;
  /** Calls the band received, by method name. */
  band: Record<string, number[]>;
}

export function rig(): Rig {
  const held = new Map<number, number>();
  const band: Record<string, number[]> = { click: [], stopAll: [] };
  const bandStub = new Proxy(sink<GameCtx['band']>(), {
    get: (t, k) => {
      if (k === 'click') return (at: number) => void band.click.push(at);
      if (k === 'stopAll') return () => void band.stopAll.push(clock.t);
      return Reflect.get(t, k) as unknown;
    },
  });
  const ctx = {
    eng: {
      get now() {
        return clock.t;
      },
      heardAt: (ms: number) => ms / 1000,
      refresh: () => {},
    },
    piano: sink<GameCtx['piano']>(),
    band: bandStub,
    sfx: sink<GameCtx['sfx']>(),
    stage: sink<GameCtx['stage']>(),
    input: { held, status: { get: () => ({ sustain: false }) } },
    popup: () => {},
    toast: () => {},
  } as unknown as GameCtx;
  return { ctx, held, band };
}

/** The parts of a LearnController the tests read; they are private in the class. */
export interface LearnPeek {
  notes: Note[];
  st: Uint8Array;
  score: number;
  speed: number;
  pass: number;
  paused: boolean;
  holdAt: number | null;
  counts: { perfect: number; great: number; good: number; miss: number };
  wrongs: number;
  songHeard(perf: number): number;
}

export interface Run {
  ctl: LearnController;
  peek: LearnPeek;
  held: Map<number, number>;
  results: LearnResults | null;
  stalls: number;
}

export const baseCfg = (song: Song, over: Partial<LearnConfig> = {}): LearnConfig => ({
  song, hands: 'both', mode: 'fixed', fixedPct: 1, speed: 1, loop: null, accelerator: false, levelUpInLoop: false, metronome: false, ...over,
});

export function start(cfg: LearnConfig): Run {
  timers.length = 0;
  const { ctx, held } = rig();
  const run = { held, results: null, stalls: 0 } as Run;
  run.ctl = new LearnController(ctx, cfg, (r) => {
    run.results = r;
  });
  run.ctl.onStall = () => {
    run.stalls++;
  };
  run.peek = run.ctl as unknown as LearnPeek;
  return run;
}

export const songTime = (r: Run): number => r.peek.songHeard(clock.t * 1000);

export function frame(r: Run, dt = 1 / 60): void {
  clock.t += dt;
  for (const f of timers) f();
  r.ctl.update(dt, clock.t * 1000);
}

export function press(r: Run, midi: number, vel = 80): void {
  r.held.set(midi, vel);
  r.ctl.noteOn({ midi, vel, on: true, perf: clock.t * 1000, source: 'midi' });
}

export function release(r: Run, midi: number): void {
  r.held.delete(midi);
  r.ctl.noteOff({ midi, vel: 0, on: false, perf: clock.t * 1000, source: 'midi' });
}

export function tap(r: Run, midi: number, vel = 80): void {
  press(r, midi, vel);
  release(r, midi);
}

/** Run the clock until the song reaches `s` seconds (or `max` seconds of clock have passed). */
export function runTo(r: Run, s: number, max = 60): void {
  const t0 = clock.t;
  while (songTime(r) < s && clock.t - t0 < max && !r.results) frame(r);
}

const PENDING = 0;
const UNLOCKED = 5;

/**
 * A careful player: at each onset, one press per key that has a note waiting, on time. `wrongs` extra keys (far
 * below the piece) are struck before each one; with `hold` each key stays down for that share of its written length; `onFrame` can pause, restart or stop frames along the way.
 */
export function play(r: Run, opts: { wrongs?: number; maxSeconds?: number; onFrame?: (s: number) => void; hold?: number } = {}): void {
  const notes = r.peek.notes;
  let cursor = 0;
  const t0 = clock.t;
  let lastOnset = -Infinity;
  const pressedAt = new Set<number>();
  const down: { midi: number; until: number }[] = [];
  while (!r.results && clock.t - t0 < (opts.maxSeconds ?? 600)) {
    frame(r);
    const s = songTime(r);
    opts.onFrame?.(s);
    for (let k = down.length - 1; k >= 0; k--) if (s >= down[k].until) release(r, down.splice(k, 1)[0].midi);
    // a loop pass or a rewind takes the player back
    while (cursor > 0 && notes[cursor - 1].t > s + 0.2) cursor--;
    // Wait mode freezes the clock until the player strikes the entire highlighted cluster, including rolled chords.
    const due = r.peek.holdAt === null ? s + 0.001 : r.peek.holdAt + 0.04 - 1e-6;
    while (cursor < notes.length && notes[cursor].t <= due) {
      const i = cursor++;
      const n = notes[i];
      if (Math.abs(n.t - lastOnset) > 0.02) {
        lastOnset = n.t;
        pressedAt.clear();
      }
      const st = r.peek.st[i];
      if (st !== PENDING || pressedAt.has(n.midi)) {
        if (st === UNLOCKED) cursor = i; // not drawn yet: come back next frame
        if (st === UNLOCKED) break;
        continue;
      }
      pressedAt.add(n.midi);
      for (let w = 0; w < (opts.wrongs ?? 0); w++) tap(r, 22 + w);
      if (opts.hold === undefined) tap(r, n.midi);
      else {
        press(r, n.midi);
        down.push({ midi: n.midi, until: n.t + n.dur * opts.hold });
      }
    }
  }
}

/** Two bars at 60 BPM, right hand: a long C under D E F, then G A B C. Eight notes, two phrases. */
export function twoBars(): Song {
  const n = (id: number, midi: number, t: number, dur: number, phrase: number): Note => ({ id, midi, t, dur, vel: 80, hand: 'R', phrase, tier: 0 });
  return {
    id: 'two-bars', title: 'Two bars', composer: '', credit: '', category: 'song', stars: 1, description: '', bpm: 60, meter: { num: 4, den: 4 }, beatDur: 1, barDur: 4,
    notes: [n(0, 60, 0, 3.5, 0), n(1, 62, 1, 0.5, 0), n(2, 64, 2, 0.5, 0), n(3, 65, 3, 0.5, 0), n(4, 67, 4, 0.5, 1), n(5, 69, 5, 0.5, 1), n(6, 71, 6, 0.5, 1), n(7, 72, 7, 0.5, 1)],
    phrases: [{ index: 0, name: 'A', group: 'a', start: 0, end: 4 }, { index: 1, name: 'B', group: 'b', start: 4, end: 8 }],
    beats: Array.from({ length: 9 }, (_, k) => ({ t: k, bar: k % 4 === 0, barIndex: Math.floor(k / 4), beatInBar: k % 4 })),
    duration: 8, keyName: 'C major', barBase: 1, chordLabels: [], range: [60, 72],
  };
}

export const saved = (id: string, hands = 'both'): { bestScore: number; bestMastery: number; plays: number } | null => {
  const raw = store.get(`cadenza.song.${id}.${hands}`);
  return raw ? (JSON.parse(raw) as { bestScore: number; bestMastery: number; plays: number }) : null;
};
