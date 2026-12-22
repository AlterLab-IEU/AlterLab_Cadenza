// What happens around the playing: games that pause and restart, clicks that stop, the Tab key, a keyboard that is
// unplugged, lessons that are finished by playing, the backup file.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clock, rig, store } from './helpers/harness';
import { Game, app } from '../src/game/game';
import { Echo } from '../src/modes/arcade/echo';
import { NoteHunt } from '../src/modes/arcade/noteHunt';
import { ChordSiege } from '../src/modes/arcade/chordSiege';
import { READY_MS } from '../src/modes/arcade/common';
import { CalibrateController } from '../src/modes/calibrate';
import { LessonController, lessonHud } from '../src/modes/lesson';
import { arcadeHud } from '../src/modes/arcade/common';
import { InputHub } from '../src/input/hub';
import { COURSE } from '../src/lessons/course';
import { courseProgress, resetCourse } from '../src/lessons/progress';
import { arcadeBest, saveSong, songOverall, loadSong } from '../src/core/progress';
import { BACKUP_FORMAT, collect, parseBackup } from '../src/core/backup';

// labels in the 3D scene are drawn on a 2D canvas: a canvas that measures and draws nothing is enough here
vi.stubGlobal('document', {
  createElement: () => ({ width: 0, height: 0, getContext: () => new Proxy({ measureText: () => ({ width: 40 }) } as Record<string, unknown>, { get: (o, k: string) => o[k] ?? (() => {}), set: () => true }) }),
});

beforeEach(() => {
  store.clear();
  resetCourse();
});

type GameSelf = Record<string, unknown>;
const proto = Game.prototype as unknown as Record<string, (this: GameSelf, ...a: unknown[]) => unknown>;

describe('training games', () => {
  it('"Again" restarts every game, Echo included, with the options it was started with', () => {
    for (const [id, opts] of [['echo', {}], ['notehunt', { tier: 'staff' }], ['chordsiege', { hints: true, wave: 2 }], ['updraft', {}]] as const) {
      const started: unknown[][] = [];
      proto.restartArcade.call({ lastArcade: { id, opts }, startArcade: (...a: unknown[]) => void started.push(a) });
      expect(started).toEqual([[id, opts]]);
    }
  });

  it('nothing moves while the start card is up or the game is paused', () => {
    const g = new NoteHunt(rig().ctx, 'names');
    // the wait for the next card runs down only while the game runs
    const peek = g as unknown as { spawnIn: number; readyAt: number };
    const full = peek.spawnIn;
    g.update(0.016, clock.t * 1000);
    expect(peek.spawnIn).toBe(full);
    clock.t += READY_MS / 1000 + 0.1;
    g.update(0.016, clock.t * 1000);
    expect(peek.spawnIn).toBeCloseTo(full - 0.016, 5);
    g.setPaused(true);
    g.update(0.016, clock.t * 1000);
    expect(peek.spawnIn).toBeCloseTo(full - 0.016, 5);
    g.setPaused(false);
    g.update(0.016, clock.t * 1000);
    expect(peek.spawnIn).toBeCloseTo(full - 0.032, 5);
    g.dispose();
  });

  it('Echo does not play its first phrase under the start card, and replays the phrase after a pause', () => {
    const e = new Echo(rig().ctx);
    const peek = e as unknown as { phase: string; phrase: number[] };
    clock.t += 1.5;
    e.update(0.016, clock.t * 1000);
    expect(peek.phrase.length).toBe(0);
    clock.t += READY_MS / 1000;
    e.update(0.016, clock.t * 1000);
    expect(peek.phase).toBe('listen');
    const first = [...peek.phrase];
    e.setPaused(true);
    expect(peek.phase).toBe('pause');
    clock.t += 30;
    e.update(0.016, clock.t * 1000);
    expect(peek.phase).toBe('pause');
    e.setPaused(false);
    clock.t += 1;
    e.update(0.016, clock.t * 1000);
    expect(peek.phase).toBe('listen');
    expect(peek.phrase).toEqual(first);
    e.dispose();
  });

  it('leaving a game that is not over keeps its score if it is a best', () => {
    const g = new NoteHunt(rig().ctx, 'names');
    (g as unknown as { score: number }).score = 420;
    g.quit();
    expect(arcadeBest('notehunt')).toBe(420);
    g.dispose();
  });

  it('Chord Siege shows the wave it is playing', () => {
    const g = new ChordSiege(rig().ctx, false, 1);
    const peek = g as unknown as { level: number; slabs: unknown[]; wave(): number; spawn(): void; destroy(s: unknown): void };
    for (let k = 1; k <= 26; k++) {
      peek.spawn();
      peek.destroy(peek.slabs[0]);
      expect(peek.level, `after ${k} chords`).toBe(peek.wave());
    }
    expect(arcadeHud.get().tally).toBe(0);
    g.update(0.016, clock.t * 1000 + 100);
    expect(arcadeHud.get().tally).toBe(26);
    g.dispose();
  });

  it('a chord card fills in a note head for each of its notes that is down', () => {
    const r = rig();
    const g = new ChordSiege(r.ctx, false, 1);
    const peek = g as unknown as { slabs: { chord: { tones: number[] }; card: { face: { heads: { n: number; done: number } } } }[]; spawn(): void };
    peek.spawn();
    const { chord, card } = peek.slabs[0];
    expect(card.face.heads).toEqual({ n: chord.tones.length, done: 0 });
    const held = r.ctx.input.held as Map<number, unknown>;
    held.set(60 + chord.tones[0], {});
    held.set(72 + chord.tones[0], {});
    held.set(60 + chord.tones[1], {});
    g.update(0.016, clock.t * 1000);
    expect(card.face.heads.done).toBe(2);
    g.dispose();
  });
});

describe('clicks that are scheduled ahead', () => {
  it('leaving Calibrate silences the clicks still to come', () => {
    const r = rig();
    const c = new CalibrateController(r.ctx);
    expect(r.band.click.length).toBe(16);
    clock.t += 3;
    c.dispose();
    expect(r.band.stopAll.length).toBe(1);
  });

  it('leaving a rhythm step in a lesson silences its clicks', () => {
    const lesson = COURSE.find((l) => l.steps.some((s) => s.task?.kind === 'rhythm'));
    if (!lesson) throw new Error('no rhythm lesson');
    const step = lesson.steps.findIndex((s) => s.task?.kind === 'rhythm');
    const r = rig();
    const c = new LessonController(r.ctx, lesson.id, step, () => {});
    c.startRhythm();
    expect(r.band.click.length).toBeGreaterThan(4);
    expect(lessonHud.get().rhythm?.running).toBe(true);
    c.dispose();
    expect(r.band.stopAll.length).toBe(1);
  });
});

describe('the computer keyboard and MIDI devices', () => {
  const keys = (hub: InputHub) => {
    const ls: Record<string, (e: unknown) => void> = {};
    hub.attachKeyboard({ addEventListener: (k: string, f: (e: unknown) => void) => void (ls[k] = f) } as unknown as Window);
    return ls;
  };
  const tab = (prevented: { n: number }) => ({ code: 'Tab', repeat: false, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, target: { tagName: 'BUTTON' }, timeStamp: 0, preventDefault: () => void prevented.n++ });

  it('Tab moves the focus on menus and is the pedal only while playing', () => {
    const hub = new InputHub();
    const ls = keys(hub);
    const pedal: boolean[] = [];
    hub.onPedal((d) => void pedal.push(d));
    const prevented = { n: 0 };
    ls.keydown(tab(prevented));
    ls.keyup(tab(prevented));
    expect(prevented.n).toBe(0);
    expect(pedal).toEqual([]);
    hub.tabPedal = true;
    ls.keydown(tab(prevented));
    expect(prevented.n).toBe(1);
    expect(pedal).toEqual([true]);
    // the pedal comes up when the key does, even if a card opened meanwhile, and when the window loses focus
    hub.tabPedal = false;
    ls.keyup(tab(prevented));
    expect(pedal).toEqual([true, false]);
    hub.tabPedal = true;
    ls.keydown(tab(prevented));
    ls.blur({});
    expect(pedal).toEqual([true, false, true, false]);
  });

  it('Command on a Mac releases what is held, because the key-up never comes', () => {
    const hub = new InputHub();
    const ls = keys(hub);
    const notes: string[] = [];
    hub.onNote((e) => void notes.push(`${e.midi}${e.on ? '+' : '-'}`));
    const key = (code: string, k: string, metaKey = false) => ({ code, key: k, repeat: false, ctrlKey: false, metaKey, shiftKey: false, altKey: false, target: { tagName: 'BODY' }, timeStamp: 0, preventDefault: () => {} });
    ls.keydown(key('KeyA', 'a'));
    ls.keydown(key('MetaLeft', 'Meta', true));
    expect(notes).toEqual(['60+', '60-']);
    ls.keydown(key('KeyD', 'd', true));
    expect(notes).toHaveLength(2);
  });

  it('a keyboard that is unplugged releases its notes and its pedal, and says so', async () => {
    const input = { id: 'ox', name: 'Oxygen 61', manufacturer: 'M-Audio', state: 'connected', onmidimessage: null as ((e: unknown) => void) | null };
    const access = { inputs: new Map([[input.id, input]]), onstatechange: null as (() => void) | null };
    vi.stubGlobal('navigator', { requestMIDIAccess: async () => access });
    const hub = new InputHub();
    await hub.initMidi();
    const lost: string[] = [];
    const notes: { midi: number; on: boolean }[] = [];
    const pedal: boolean[] = [];
    hub.onDeviceLost((n) => void lost.push(n));
    hub.onNote((e) => void notes.push({ midi: e.midi, on: e.on }));
    hub.onPedal((d) => void pedal.push(d));
    input.onmidimessage?.({ data: [0x90, 60, 90], timeStamp: 1 });
    input.onmidimessage?.({ data: [0xb0, 64, 127], timeStamp: 2 });
    expect(hub.held.has(60)).toBe(true);
    input.state = 'disconnected';
    access.onstatechange?.();
    expect(lost).toEqual(['Oxygen 61']);
    expect(hub.held.size).toBe(0);
    expect(notes).toEqual([{ midi: 60, on: true }, { midi: 60, on: false }]);
    expect(pedal).toEqual([true, false]);
  });
});

describe('lessons', () => {
  it('requires the bass of an inversion and accepts the same voicing in another octave', () => {
    const r = rig();
    const c = new LessonController(r.ctx, 'inversions', 1, () => {});
    const hold = (notes: number[]) => {
      r.held.clear();
      for (const midi of notes) {
        r.held.set(midi, 80);
        c.noteOn({ midi, on: true, vel: 80, perf: clock.t * 1000, source: 'keys' });
      }
    };
    hold([60, 64, 67]);
    clock.t += 0.3;
    c.update(0.016, clock.t * 1000);
    expect(lessonHud.get().done).toBe(false);
    expect(lessonHud.get().message).toContain('E');
    hold([60, 55, 52]);
    expect(lessonHud.get().done).toBe(true);
    c.dispose();
  });

  it('plays the written offbeats as a preview and stops the preview for the count-in', () => {
    const r = rig();
    const times: number[] = [];
    const stop = vi.fn();
    r.ctx.piano = { noteOn: (_m: number, _v: number, _ch: string, time: number) => times.push(time), allOff: stop } as unknown as typeof r.ctx.piano;
    const c = new LessonController(r.ctx, 'rests', 2, () => {});
    c.hear();
    expect(times).toHaveLength(4);
    expect(times[0]).toBeCloseTo(clock.t + 0.08 + 0.5);
    expect(times[3] - times[0]).toBeCloseTo(3);
    expect(r.band.click).toHaveLength(4);
    expect(times[0] - r.band.click[0]).toBeCloseTo(0.5);
    expect(lessonHud.get().done).toBe(false);
    stop.mockClear();
    c.startRhythm();
    expect(stop).toHaveBeenCalledWith('assist');
    expect(r.band.stopAll).toHaveLength(1);
    c.hear();
    expect(times).toHaveLength(4);
    c.dispose();
  });

  it('clears the correction as soon as the next right key lands, including a repeated key', () => {
    const c = new LessonController(rig().ctx, 'piece-minuet', 2, () => {});
    const play = (midi: number) => c.noteOn({ midi, on: true, vel: 80, perf: clock.t * 1000, source: 'keys' });
    play(67);
    expect(lessonHud.get().wrong?.midi).toBe(67);
    play(74);
    expect(lessonHud.get().wrong).toBeNull();
    for (const n of [67, 69, 71, 72, 74, 67]) play(n);
    expect(lessonHud.get().done).toBe(false);
    play(67);
    expect(lessonHud.get().done).toBe(true);
    c.dispose();
  });

  it('can demonstrate an unscored five-finger exercise without playing it for the pupil', () => {
    const r = rig();
    const heard: number[] = [];
    r.ctx.piano = { noteOn: (midi: number) => heard.push(midi), allOff: () => {} } as unknown as typeof r.ctx.piano;
    const c = new LessonController(r.ctx, 'hands', 2, () => {});
    c.hear();
    expect(heard).toEqual([60, 62, 64, 65, 67]);
    expect(lessonHud.get().progress).toBe(0);
    c.dispose();
  });

  const last = (id: string) => {
    const l = COURSE.find((x) => x.id === id);
    if (!l) throw new Error(`no ${id}`);
    return { lesson: l, step: l.steps.length - 1 };
  };

  it('opening a lesson on its last step does not finish it', () => {
    const { lesson, step } = last('piece-fur-elise');
    expect(lesson.steps[step].task?.kind).toBe('song');
    const c = new LessonController(rig().ctx, lesson.id, step, () => {});
    expect(courseProgress.get().done).not.toContain(lesson.id);
    c.dispose();
  });

  it('a piece that was a lesson\'s last step finishes the lesson when its results come back', () => {
    const { lesson, step } = last('piece-fur-elise');
    app.set({ fromLesson: lesson.id, lessonResume: null, lessonStep: step });
    const went: unknown[] = [];
    const toasts: unknown[] = [];
    proto.completeLessonStep.call({ go: (s: unknown) => void went.push(s), toast: (t: unknown) => void toasts.push(t), startLesson: () => { throw new Error('should not reopen the lesson'); } });
    expect(courseProgress.get().done).toContain(lesson.id);
    expect(went).toEqual(['lessons']);
    expect(toasts).toEqual([`Lesson done: ${lesson.title}`]);
    expect(app.get().fromLesson).toBeNull();
  });

  it('a piece in the middle of a lesson leads on to the next step', () => {
    app.set({ fromLesson: 'piece-fur-elise', lessonResume: 4, lessonStep: 3 });
    const opened: unknown[][] = [];
    proto.completeLessonStep.call({ startLesson: (...a: unknown[]) => void opened.push(a), go: () => {}, toast: () => {} });
    expect(opened).toEqual([['piece-fur-elise', 4]]);
    expect(courseProgress.get().done).not.toContain('piece-fur-elise');
  });
});

describe('records and backup', () => {
  it('a piece\'s record counts every hand choice', () => {
    saveSong('x', 'R', { ...loadSong('x', 'R'), bestMastery: 0.6, plays: 2, lastPlayed: 500 });
    saveSong('x', 'both', { ...loadSong('x', 'both'), bestMastery: 0.3, plays: 1, lastPlayed: 200 });
    expect(songOverall('x')).toEqual({ bestMastery: 0.6, plays: 3, lastPlayed: 500 });
  });

  it('a backup carries Cadenza\'s entries and nothing else', () => {
    store.clear(); // the course reset before each test leaves its own entry
    store.set('cadenza.settings.v3', '{"master":0.5}');
    store.set('cadenza.song.x.both', '{"plays":3}');
    store.set('other.app', 'secret');
    const kept = collect(localStorage);
    expect(Object.keys(kept).sort()).toEqual(['cadenza.settings.v3', 'cadenza.song.x.both']);
    const text = JSON.stringify({ format: BACKUP_FORMAT, version: 1, saved: '2026-12-11T10:00:00.000Z', store: { ...kept, 'evil.key': 'x' }, midis: [] });
    const b = parseBackup(text);
    expect(Object.keys(b.store).sort()).toEqual(['cadenza.settings.v3', 'cadenza.song.x.both']);
    expect(() => parseBackup('{"format":"something else"}')).toThrow();
    expect(() => parseBackup('not json')).toThrow();
  });
});
