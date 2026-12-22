// The song mode itself, played by a bot on a fake clock: what counts, what does not, and what a pause, a restart or
// a hidden window may and may not do to a run.
import { beforeEach, describe, expect, it } from 'vitest';
import { baseCfg, clock, frame, play, press, runTo, saved, songTime, start, store, tap, twoBars } from './helpers/harness';
import { SONGBOOK_LESSONS } from '../src/lessons/songbook';
import { builtinSongs } from '../src/music/library';
import { learnHud } from '../src/modes/learn';

beforeEach(() => store.clear());

describe('a clean run', () => {
  it('scores every note, at full mastery, and saves the best', () => {
    const r = start(baseCfg(twoBars()));
    play(r);
    expect(r.results?.counts).toEqual({ perfect: 8, great: 0, good: 0, miss: 0 });
    expect(r.results?.wrong).toBe(0);
    expect(r.results?.accuracy).toBe(1);
    expect(r.results?.mastery).toBe(1);
    expect(r.results?.counted).toBe(true);
    expect(r.results?.newBest).toBe(true);
    expect(saved('two-bars')?.bestMastery).toBe(1);
  });

  it('keeps the count straight through a pause and resume', () => {
    const r = start(baseCfg(twoBars()));
    let paused = false;
    play(r, {
      onFrame: (s) => {
        if (paused || s < 2.5) return;
        paused = true;
        r.ctl.togglePause();
        for (let k = 0; k < 120; k++) frame(r);
        r.ctl.togglePause();
      },
    });
    expect(r.results?.counts).toEqual({ perfect: 8, great: 0, good: 0, miss: 0 });
    expect(r.results?.score).toBe(800);
  });
});

describe('wrong keys', () => {
  it('count against accuracy and break the streak in a timed run', () => {
    const r = start(baseCfg(twoBars()));
    play(r, { wrongs: 2 });
    expect(r.results?.wrong).toBe(16);
    expect(r.results?.review.missesByBar).toEqual([8, 8]); // the review circles the bars they fell in
    expect(r.results?.accuracy).toBeCloseTo(8 / 24, 5);
    expect(r.results?.bestStreak).toBe(1);
  });

  it('do not count during the count-in', () => {
    const r = start(baseCfg(twoBars()));
    runTo(r, -1.5);
    tap(r, 30);
    tap(r, 31);
    play(r);
    expect(r.results?.wrong).toBe(0);
    expect(r.results?.accuracy).toBe(1);
  });

  it('a right key struck too early is mistimed, not wrong: the miss is the one error', () => {
    const r = start(baseCfg(twoBars()));
    runTo(r, 0.75); // D is due at 1.0: a quarter of a second early is outside the window
    tap(r, 62);
    expect(r.peek.wrongs).toBe(0);
    runTo(r, 1.6);
    expect(r.peek.counts.miss).toBeGreaterThanOrEqual(1);
  });
});

describe('note by note', () => {
  it('shows and restarts the selected phrase throughout its count-in', () => {
    const r = start(baseCfg(twoBars(), { mode: 'wait', loop: { from: 1, to: 1 } }));
    frame(r);
    const startTime = songTime(r);
    expect(learnHud.get().countdown).toBeGreaterThan(0);
    expect.soft(learnHud.get().current).toBe(1);
    expect.soft(learnHud.get().section).toBe('B');
    r.ctl.restartPhrase();
    frame(r);
    expect(songTime(r)).toBeCloseTo(startTime);
    r.ctl.dispose();
  });
  it.each(SONGBOOK_LESSONS)('can finish the practice loop and the full arrangement of $title', (lesson) => {
    for (const { task } of lesson.steps) {
      if (task?.kind !== 'song') continue;
      const song = builtinSongs().find(s => s.id === task.songId)!;
      const loop = task.phrases ? { from: task.phrases[0], to: task.phrases[1] } : null;
      const run = start(baseCfg(song, { mode: 'wait', hands: task.hands, speed: task.speed, loop, lessonPasses: task.passes }));
      play(run);
      expect(run.results?.accuracy, task.say).toBe(1);
      expect(run.results?.counted).toBe(false);
      run.ctl.dispose();
    }
  });

  it('counts wrong keys, and is practice: no mastery and no best from it', () => {
    const r = start(baseCfg(twoBars(), { mode: 'wait' }));
    play(r, { wrongs: 5 });
    expect(r.results?.counts.miss).toBe(0);
    expect(r.results?.wrong).toBe(40);
    expect(r.results?.accuracy).toBeCloseTo(8 / 48, 5);
    expect(r.results?.counted).toBe(false);
    expect(r.results?.mastery).toBe(0);
    expect(r.results?.newBest).toBe(false);
    expect(saved('two-bars')?.bestMastery).toBe(0);
    expect(saved('two-bars')?.bestScore).toBe(0);
    expect(saved('two-bars')?.plays).toBe(1);
  });

  it('a held note earns nothing while the song waits', () => {
    const r = start(baseCfg(twoBars(), { mode: 'wait' }));
    runTo(r, -0.01);
    while (r.peek.holdAt === null) frame(r);
    press(r, 60); // the long C, held; D is never played
    for (let k = 0; k < 120; k++) frame(r);
    expect(r.peek.holdAt).toBe(1);
    const after2 = r.peek.score;
    for (let k = 0; k < 60 * 60; k++) frame(r);
    expect(r.peek.score).toBe(after2);
  });

  it('a loop ends on its own last note: it does not wait for the next phrase', () => {
    const r = start(baseCfg(twoBars(), { mode: 'wait', loop: { from: 0, to: 0 } }));
    play(r, { maxSeconds: 20 });
    expect(r.peek.pass).toBeGreaterThan(1);
    expect(r.peek.st[4]).not.toBe(1);
  });

  it('a lesson loop passes clean playing and does not pass a search for the keys', () => {
    const clean = start(baseCfg(twoBars(), { mode: 'wait', loop: { from: 0, to: 0 }, lessonPasses: 2 }));
    play(clean, { maxSeconds: 60 });
    expect(clean.results).not.toBeNull();
    const groping = start(baseCfg(twoBars(), { mode: 'wait', loop: { from: 0, to: 0 }, lessonPasses: 2 }));
    play(groping, { wrongs: 3, maxSeconds: 60 });
    expect(groping.results).toBeNull();
    expect(groping.peek.pass).toBeGreaterThan(2);
  });
});

describe('tempo', () => {
  it('a slower run counts for its share of the tempo', () => {
    const r = start(baseCfg(twoBars(), { speed: 0.4 }));
    play(r);
    expect(r.results?.accuracy).toBe(1);
    expect(r.results?.tempo).toBeCloseTo(0.4, 5);
    expect(r.results?.score).toBe(320);
    expect(r.results?.mastery).toBeCloseTo(0.4, 5);
    expect(saved('two-bars')?.bestMastery).toBeCloseTo(0.4, 5);
  });

  it('faster than written earns no more than written', () => {
    const r = start(baseCfg(twoBars(), { speed: 1.2 }));
    play(r);
    expect(r.results?.mastery).toBe(1);
    expect(r.results?.score).toBe(800);
  });
});

describe('restarting a phrase', () => {
  it('takes back what the abandoned attempt earned', () => {
    const r = start(baseCfg(twoBars()));
    for (let rep = 0; rep < 10; rep++) {
      const notes = r.peek.notes;
      const hit = new Set<number>();
      const t0 = clock.t;
      while (songTime(r) < 3.3 && clock.t - t0 < 30) {
        frame(r);
        const s = songTime(r);
        for (let i = 0; i < 4; i++) {
          if (!hit.has(i) && notes[i].t <= s && r.peek.st[i] === 0) {
            tap(r, notes[i].midi);
            hit.add(i);
          }
        }
      }
      expect(r.peek.score).toBeGreaterThan(0);
      r.ctl.restartPhrase();
      expect(r.peek.score).toBe(0);
      expect(r.peek.counts).toEqual({ perfect: 0, great: 0, good: 0, miss: 0 });
    }
    play(r);
    expect(r.results?.counts).toEqual({ perfect: 8, great: 0, good: 0, miss: 0 });
    expect(r.results?.score).toBe(800);
  });

  it('takes back its misses and wrong keys too', () => {
    const r = start(baseCfg(twoBars()));
    runTo(r, 0.5);
    tap(r, 30); // a wrong key; the first note is left to be missed
    runTo(r, 1.5);
    expect(r.peek.wrongs).toBe(1);
    expect(r.peek.counts.miss).toBeGreaterThanOrEqual(1);
    r.ctl.restartPhrase();
    expect(r.peek.wrongs).toBe(0);
    expect(r.peek.counts.miss).toBe(0);
  });
});

describe('when nobody is there', () => {
  it('a gap in the frames pauses the song where the last frame left it', () => {
    const r = start(baseCfg(twoBars()));
    runTo(r, 0.5);
    const at = songTime(r);
    const missed = r.peek.counts.miss; // the first note went by unplayed before the gap
    clock.t += 6; // the window was hidden: no frames, and the audio clock ran on
    frame(r);
    expect(r.peek.paused).toBe(true);
    expect(r.stalls).toBe(1);
    expect(r.peek.counts.miss).toBe(missed);
    expect(songTime(r)).toBeCloseTo(at, 1);
  });

  it('an ordinary slow frame does not pause', () => {
    const r = start(baseCfg(twoBars()));
    runTo(r, 0.5);
    frame(r, 0.3);
    expect(r.peek.paused).toBe(false);
    expect(r.stalls).toBe(0);
  });
});

describe('a looped stretch', () => {
  it('does not judge notes past its end', () => {
    const r = start(baseCfg(twoBars(), { loop: { from: 0, to: 0 } }));
    runTo(r, 3.95);
    tap(r, 67); // G opens the next phrase at 4.0, outside the loop
    expect(r.peek.st[4]).not.toBe(1);
  });

  it('speeds up after clean passes with the accelerator', () => {
    const r = start(baseCfg(twoBars(), { loop: { from: 0, to: 0 }, speed: 0.7, accelerator: true }));
    play(r, { maxSeconds: 40 });
    expect(r.peek.speed).toBeGreaterThan(0.8);
    expect(r.peek.speed).toBeLessThanOrEqual(1);
  });

  it('writes no best, and counts as a play once a pass is done', () => {
    const r = start(baseCfg(twoBars(), { loop: { from: 0, to: 0 } }));
    play(r, { maxSeconds: 12 });
    r.ctl.dispose();
    expect(saved('two-bars')?.bestScore).toBe(0);
    expect(saved('two-bars')?.plays).toBe(1);
  });
});

describe('Scale Runner', () => {
  it('records its best clean tempo where the Training list reads it', async () => {
    const { scaleSong } = await import('../src/music/library');
    const { arcadeBest } = await import('../src/core/progress');
    const song = scaleSong(60, 'major', 1, 84, 'R');
    const last = song.phrases.length - 1;
    const r = start(baseCfg(song, { hands: 'R', loop: { from: 0, to: last }, metronome: true, scaleRun: true }));
    play(r, { maxSeconds: 30 });
    const res = r.ctl.scaleRunResult();
    expect(res.bestBpm).toBeGreaterThanOrEqual(84);
    expect(arcadeBest('scalerunner')).toBe(res.bestBpm);
  });
});

describe('chord names', () => {
  const heard = (id: string, until: number): Set<string> => {
    const names = new Set<string>();
    const r = start(baseCfg(builtinSongs().find((s) => s.id === id)!));
    play(r, { maxSeconds: until, onFrame: () => { const c = learnHud.get().chord; if (c) names.add(c); } });
    return names;
  };

  it('are shown for a piece that has a chord chart, and never guessed for one that has not', () => {
    expect(heard('ode-to-joy', 12)).toContain('C');
    expect(heard('mozart-alla-turca', 12).size).toBe(0);
  });
});
