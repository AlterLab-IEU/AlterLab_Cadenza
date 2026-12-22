// Lessons: one step at a time, each idea checked at the keyboard. The controller judges the step's task from MIDI
// (or the computer keyboard, or clicks on the drawn keys), marks targets on the 3D keyboard in blue pencil, and
// keeps the free-play ribbon running so whatever you play still streams up the highway.

import type { GameCtx, ModeController } from '../game/context';
import type { NoteEvent } from '../input/hub';
import { createStore } from '../core/store';
import { settings } from '../core/settings';
import { t as tr } from '../core/i18n';
import { TUNING } from '../game/tuning';
import { linRgb } from '../core/math';
import { PALETTE } from '../core/palette';
import { Ribbon } from '../game/ribbon';
import { pc } from '../music/theory';
import { makeKey, spell } from '../music/keys';
import { DYNAMICS } from '../music/theory';
import { COURSE, type Lesson, type Step, type Task } from '../lessons/course';
import { builtinSongs } from '../music/library';
import { handOk } from '../music/song';
import { markLesson } from '../lessons/progress';

export type BeatMark = 'hit' | 'early' | 'late' | 'short' | 'miss' | null;

export interface LessonHud {
  active: boolean;
  lessonId: string;
  step: number;
  done: boolean;
  progress: number;
  total: number;
  /** Keys the player has found for this step (pcs, sequence, read). */
  found: number[];
  /** Last wrong key and a counter so the UI can flash it. */
  wrong: { midi: number; id: number } | null;
  message: string;
  tone: 'neutral' | 'good' | 'bad';
  /** For a reading task: index of the note on the staff now. */
  readIdx: number;
  rhythm: { marks: BeatMark[]; beat: number; running: boolean; countIn: number } | null;
  lastVel: number | null;
}

export const lessonHud = createStore<LessonHud>({
  active: false, lessonId: '', step: 0, done: false, progress: 0, total: 0, found: [], wrong: null, message: '', tone: 'neutral',
  readIdx: 0, rhythm: null, lastVel: null,
});

const C_MAJOR = makeKey(0, 'major');
const nameOf = (m: number) => spell(m, C_MAJOR).name;
const letter = (m: number) => nameOf(m).replace(/-?\d+$/, '');
const levelName = (vel: number) => DYNAMICS.find((d) => vel >= d.lo && vel <= d.hi)?.mark ?? '';

function chordStatus(t: Extract<Task, { kind: 'chord' }>, held: number[]) {
  const pcs = new Set(held.map(pc));
  const missing = t.pcs.filter(p => !pcs.has(p));
  const extra = [...pcs].filter(p => !t.pcs.includes(p));
  const wrongBass = t.bass !== undefined && pc(Math.min(...held)) !== t.bass;
  return { missing, extra, correct: !missing.length && !extra.length && !wrongBass };
}

export class LessonController implements ModeController {
  readonly kind = 'lesson';
  readonly lesson: Lesson;
  private stepIdx = 0;
  private ribbon = new Ribbon();
  private wrongId = 0;
  private seqIdx = 0;
  private wrongHere = 0;
  private foundKeys = new Set<number>();
  private ascLast = -1;
  private count = 0;
  // rhythm
  private t0 = 0;
  private beatSec = 1;
  private expected: number[] = [];
  private judged: BeatMark[] = [];
  private extras = 0;
  /** Keys being held for a long note of the rhythm: key to the index of its note. */
  private holdingBeat = new Map<number, number>();
  private rhythmEnd = 0;
  private countIn = 4;
  private previewClicks = false;

  constructor(
    private ctx: GameCtx,
    lessonId: string,
    step: number,
    private onFinish: (lesson: Lesson) => void,
  ) {
    this.lesson = COURSE.find((l) => l.id === lessonId) ?? COURSE[0];
    ctx.stage.setCameraMode('session');
    ctx.stage.focusAll();
    // Beginners need the names: every white key is labelled while a lesson is open.
    ctx.stage.keyboard.setLabels('all');
    this.setStep(Math.max(0, Math.min(step, this.lesson.steps.length - 1)));
  }

  get step(): Step {
    return this.lesson.steps[this.stepIdx];
  }

  get task(): Task | undefined {
    return this.step.task;
  }

  setStep(i: number): void {
    // a rhythm exercise schedules all its clicks at once: none may tick on over another step
    this.stopClicks();
    this.ctx.piano.allOff('assist', false);
    this.stepIdx = i;
    this.seqIdx = 0;
    this.wrongHere = 0;
    this.chordCheckAt = 0;
    this.foundKeys.clear();
    this.ascLast = -1;
    this.count = 0;
    this.expected = [];
    this.judged = [];
    this.holdingBeat.clear();
    const t = this.task;
    // The count-in is one bar of the exercise's meter.
    this.countIn = t?.kind === 'rhythm' ? t.meter ?? 4 : 4;
    const total = !t ? 0 : t.kind === 'pcs' ? t.count : t.kind === 'sequence' ? t.notes.length : t.kind === 'ascending' ? t.count : t.kind === 'read' ? t.notes.length : t.kind === 'velocity' ? t.count : t.kind === 'rhythm' ? t.pattern.length * t.repeats : 1;
    lessonHud.set({
      active: true, lessonId: this.lesson.id, step: i, done: !t, progress: 0, total, found: [], wrong: null,
      // the task is printed in the card ("Your turn"); the footer line is for what the playing says back
      message: '', tone: 'neutral', readIdx: 0, lastVel: null,
      rhythm: t?.kind === 'rhythm' ? { marks: new Array(t.pattern.length * t.repeats).fill(null), beat: -1, running: false, countIn: this.countIn } : null,
    });
    markLesson(this.lesson.id, i, false);
  }

  next(): void {
    if (this.stepIdx < this.lesson.steps.length - 1) this.setStep(this.stepIdx + 1);
    else {
      markLesson(this.lesson.id, this.stepIdx, true);
      this.onFinish(this.lesson);
    }
  }

  prev(): void {
    if (this.stepIdx > 0) this.setStep(this.stepIdx - 1);
  }

  retry(): void {
    this.setStep(this.stepIdx);
  }

  private stopClicks(): void {
    if (this.previewClicks || lessonHud.get().rhythm?.running) this.ctx.band.stopAll(0.02);
    this.previewClicks = false;
  }

  /** Play the example on the assist piano, with a reference pulse for tap exercises. */
  hear(): void {
    if (lessonHud.get().rhythm?.running) return;
    this.stopClicks();
    this.ctx.piano.allOff('assist');
    const task = this.task;
    if (task?.kind === 'rhythm' && !this.step.demo) {
      const beat = 60 / task.bpm;
      const start = this.ctx.eng.now + 0.08;
      this.previewClicks = true;
      for (let k = 0; k < task.beats; k++) this.ctx.band.click(start + k * beat, k % this.countIn === 0);
      for (const p of task.pattern) this.ctx.piano.noteOn(60, 76, 'assist', start + p * beat, 0.24 * beat);
      return;
    }
    const listen = this.step.listen;
    if (listen) {
      const song = builtinSongs().find((s) => s.id === listen.songId);
      if (!song) return;
      const from = song.phrases[Math.min(listen.phrases[0], song.phrases.length - 1)];
      const to = song.phrases[Math.min(listen.phrases[1], song.phrases.length - 1)];
      const t0 = this.ctx.eng.now + 0.1 - from.start;
      for (const n of song.notes) {
        if (n.t < from.start - 1e-3 || n.t >= to.end - 1e-3 || !handOk(listen.hands ?? 'both', n.hand)) continue;
        this.ctx.piano.noteOn(n.midi, n.vel, 'assist', t0 + n.t, n.dur);
      }
      return;
    }
    const demo = this.step.demo ?? (this.task?.kind === 'sequence' ? this.task.notes.map((m) => [m]) : undefined);
    if (!demo) return;
    const beat = 60 / (this.step.demoBpm ?? 90);
    const at = this.ctx.eng.now + 0.08;
    demo.forEach((chord, i) => {
      for (const m of chord) this.ctx.piano.noteOn(m, 74, 'assist', at + i * beat, beat * 0.95);
    });
  }

  startRhythm(): void {
    const t = this.task;
    if (t?.kind !== 'rhythm' || lessonHud.get().rhythm?.running) return;
    this.stopClicks();
    this.ctx.piano.allOff('assist');
    this.beatSec = 60 / t.bpm;
    this.t0 = this.ctx.eng.now + 0.6;
    const totalBeats = this.countIn + t.beats * t.repeats;
    for (let k = 0; k < totalBeats; k++) this.ctx.band.click(this.t0 + k * this.beatSec, k < this.countIn ? k === 0 : (k - this.countIn) % this.countIn === 0);
    this.expected = [];
    for (let r = 0; r < t.repeats; r++) for (const p of t.pattern) this.expected.push(this.t0 + (this.countIn + r * t.beats + p) * this.beatSec);
    this.judged = this.expected.map(() => null);
    this.extras = 0;
    this.rhythmEnd = this.t0 + totalBeats * this.beatSec + 0.35;
    lessonHud.set({ rhythm: { marks: [...this.judged], beat: -1, running: true, countIn: this.countIn }, message: tr('Listen to the count-in…'), tone: 'neutral', done: false, progress: 0 });
  }

  private complete(message: string): void {
    lessonHud.set({ done: true, message, tone: 'good' });
    this.ctx.sfx?.levelUp();
  }

  private wrong(midi: number, message: string): void {
    this.wrongHere++;
    lessonHud.set({ wrong: { midi, id: ++this.wrongId }, message, tone: 'bad' });
  }

  noteOn(e: NoteEvent): void {
    const s = settings.get();
    this.ribbon.add(e.midi, e.perf, e.vel, linRgb(PALETTE.ink, 1));
    const t = this.task;
    if (!t || lessonHud.get().done) return;
    if (lessonHud.get().wrong) lessonHud.set({ wrong: null });
    switch (t.kind) {
      case 'pcs': {
        if (t.pcs.includes(pc(e.midi))) {
          if (this.foundKeys.has(e.midi)) {
            lessonHud.set({ message: tr('Already found that one. {n} more: a different key.', { n: t.count - this.foundKeys.size }), tone: 'neutral' });
            return;
          }
          this.foundKeys.add(e.midi);
          const n = this.foundKeys.size;
          lessonHud.set({ found: [...this.foundKeys], progress: n, message: tr('{a} of {b}', { a: n, b: t.count }), tone: 'good' });
          if (n >= t.count) this.complete(tr('Found them all.'));
        } else this.wrong(e.midi, `${tr('That was {note}.', { note: nameOf(e.midi) })} ${this.wrongHere >= 1 && this.step.hint ? tr(this.step.hint) : tr('Try another.')}`);
        return;
      }
      case 'sequence': {
        const want = t.notes[this.seqIdx];
        const exact = t.notes.length === 1;
        const ok = exact ? e.midi === want : pc(e.midi) === pc(want);
        if (ok) {
          this.seqIdx++;
          this.wrongHere = 0;
          lessonHud.set({ found: t.notes.slice(0, this.seqIdx), progress: this.seqIdx, message: this.seqIdx < t.notes.length ? `${tr('{a} of {b}', { a: this.seqIdx, b: t.notes.length })}: ${tr(t.fingers ? 'next {note} with finger {f}' : 'next {note}', { note: letter(t.notes[this.seqIdx]), f: t.fingers?.[this.seqIdx] ?? '' })}` : '', tone: 'good' });
          if (this.seqIdx >= t.notes.length) this.complete(tr(t.notes.length > 1 ? 'All in order. Well played.' : 'That is the one.'));
        } else {
          const close = exact && pc(e.midi) === pc(want) ? ` ${tr(e.midi < want ? 'Right letter, wrong octave: higher.' : 'Right letter, wrong octave: lower.')}` : '';
          this.wrong(e.midi, `${tr('That was {note}; looking for {want}.', { note: nameOf(e.midi), want: exact ? nameOf(want) : letter(want) })}${close}`);
        }
        return;
      }
      case 'ascending': {
        if (this.ascLast < 0 || e.midi > this.ascLast) this.count++;
        else {
          this.count = 1;
          this.wrong(e.midi, tr('That one went down. Start again from here and keep going right.'));
        }
        this.ascLast = e.midi;
        lessonHud.set({ progress: this.count, message: tr('{a} of {b}', { a: this.count, b: t.count }), tone: this.count > 1 ? 'good' : lessonHud.get().tone });
        if (this.count >= t.count) this.complete(tr('Higher and higher: that is pitch.'));
        return;
      }
      case 'chord': {
        // Complete the moment the last chord tone lands; hints wait a beat in update() so a chord being placed
        // note by note is not scolded halfway.
        if (chordStatus(t, [...this.ctx.input.held.keys()]).correct) this.complete(`${tr(t.name)}.`);
        else this.chordCheckAt = performance.now() + 180;
        return;
      }
      case 'read': {
        const idx = lessonHud.get().readIdx;
        const want = t.notes[idx];
        if (e.midi === want) {
          const n = idx + 1;
          this.wrongHere = 0;
          lessonHud.set({ readIdx: n, progress: n, found: t.notes.slice(0, n), message: `${nameOf(want)}. ${tr('{a} of {b}', { a: n, b: t.notes.length })}`, tone: 'good' });
          if (n >= t.notes.length) this.complete(tr('You are reading music.'));
        } else {
          const sameLetter = pc(e.midi) === pc(want);
          const msg = sameLetter
            ? tr(e.midi < want ? 'Right letter, wrong octave: higher.' : 'Right letter, wrong octave: lower.')
            : this.wrongHere >= 1
              ? tr('It is {note}: marked on the keyboard below.', { note: nameOf(want) })
              : `${tr('Not quite.')} ${tr(this.step.hint ?? 'Count up from a line you know.')}`;
          this.wrong(e.midi, msg);
        }
        return;
      }
      case 'velocity': {
        const vel = e.vel;
        const lvl = levelName(vel);
        if (vel >= t.lo && vel <= t.hi) {
          this.count++;
          lessonHud.set({ lastVel: vel, progress: this.count, message: `${lvl}. ${tr('{a} of {b}', { a: this.count, b: t.count })}`, tone: 'good' });
          if (this.count >= t.count) this.complete(tr('That is {level}.', { level: t.level }));
        } else {
          lessonHud.set({ lastVel: vel, message: tr(vel < t.lo ? 'That was {level}: a little louder.' : 'That was {level}: softer.', { level: lvl }), tone: 'bad', wrong: { midi: e.midi, id: ++this.wrongId } });
        }
        return;
      }
      case 'rhythm': {
        if (!this.expected.length) return;
        const heard = this.ctx.eng.heardAt(e.perf) - s.calibrationMs / 1000;
        let best = -1;
        let bestOff = Infinity;
        this.expected.forEach((x, k) => {
          const off = heard - x;
          if (this.judged[k] === null && Math.abs(off) < Math.abs(bestOff)) {
            best = k;
            bestOff = off;
          }
        });
        if (best >= 0 && Math.abs(bestOff) <= this.beatSec * 0.35) {
          this.judged[best] = Math.abs(bestOff) <= 0.1 ? 'hit' : bestOff < 0 ? 'early' : 'late';
          if (t.holds?.[best % t.pattern.length]) this.holdingBeat.set(e.midi, best);
          const hits = this.judged.filter((j) => j === 'hit').length;
          lessonHud.set({ rhythm: { ...(lessonHud.get().rhythm as NonNullable<LessonHud['rhythm']>), marks: [...this.judged] }, progress: hits });
        } else this.extras++;
        return;
      }
      case 'song':
        return;
    }
  }

  private chordCheckAt = 0;

  noteOff(e: NoteEvent): void {
    this.ribbon.release(e.midi, e.perf);
    const k = this.holdingBeat.get(e.midi);
    const t = this.task;
    if (k === undefined || t?.kind !== 'rhythm') return;
    this.holdingBeat.delete(e.midi);
    const heard = this.ctx.eng.heardAt(e.perf) - settings.get().calibrationMs / 1000;
    const len = (t.holds?.[k % t.pattern.length] ?? 0) * this.beatSec;
    if (heard < this.expected[k] + len * TUNING.hold.share && lessonHud.get().rhythm?.running) {
      this.judged[k] = 'short';
      lessonHud.set({ rhythm: { ...(lessonHud.get().rhythm as NonNullable<LessonHud['rhythm']>), marks: [...this.judged] }, progress: this.judged.filter((j) => j === 'hit').length });
    }
  }

  pedal(down: boolean): void {
    // The sustain pedal turns the page once a step is done, so hands can stay on the keys.
    if (down && lessonHud.get().done) this.next();
  }

  update(_dt: number, now: number): void {
    const stage = this.ctx.stage;
    this.ribbon.draw(stage, now, 10);
    const blue = linRgb(PALETTE.blue, 1);
    const red = linRgb(PALETTE.red, 1);
    const hud = lessonHud.get();
    const t = this.task;
    // targets in blue pencil on the keys and up their lanes
    if (t && !hud.done) {
      const L = stage.layout;
      const mark = (m: number, a: number) => {
        if (!L.inRange(m)) return;
        stage.keyboard.tint(m, blue[0], blue[1], blue[2], a);
        stage.highway.setLane(m, blue[0], blue[1], blue[2], a * 0.6);
      };
      if (t.kind === 'sequence') {
        const want = t.notes[this.seqIdx];
        if (want !== undefined) mark(want, 0.75);
      } else if (t.kind === 'chord') {
        const figure = this.step.figure;
        if (t.bass !== undefined) {
          if (figure?.kind === 'keys') for (const m of Object.keys(figure.marks ?? {})) mark(+m, 0.5);
        } else {
          for (let m = 48; m <= 72; m++) if (t.pcs.includes(pc(m))) mark(m, 0.3);
        }
      } else if (t.kind === 'read' && this.wrongHere >= 2) {
        mark(t.notes[hud.readIdx], 0.75);
      }
    }
    if (hud.wrong && performance.now() - this.lastWrongShown < 600) stage.keyboard.tint(hud.wrong.midi, red[0], red[1], red[2], 0.7);
    if (hud.wrong && hud.wrong.id !== this.lastWrongId) {
      this.lastWrongId = hud.wrong.id;
      this.lastWrongShown = performance.now();
    }
    for (const [m, vel] of this.ctx.input.held) {
      stage.keyboard.tint(m, blue[0], blue[1], blue[2], 0.45 + vel / 300);
    }
    // a chord is judged a moment after its last note lands
    if (t?.kind === 'chord' && this.chordCheckAt && performance.now() >= this.chordCheckAt && !hud.done) {
      this.chordCheckAt = 0;
      const held = [...this.ctx.input.held.keys()];
      const { correct, missing, extra } = chordStatus(t, held);
      if (correct) this.complete(`${tr(t.name)}.`);
      else if (!missing.length && !extra.length && t.bass !== undefined) lessonHud.set({ message: tr('Right notes. Put {note} at the bottom.', { note: letter(60 + t.bass) }), tone: 'bad' });
      else if (extra.length) lessonHud.set({ message: tr('Not part of {chord}: {notes}.', { chord: tr(t.name), notes: extra.map((p) => letter(60 + p)).join(', ') }), tone: 'bad' });
      else if (held.length >= 2) lessonHud.set({ message: tr('Nearly: add {notes}.', { notes: missing.map((p) => letter(60 + p)).join(', ') }), tone: 'neutral' });
    }
    // rhythm: count-in display and the verdict
    if (t?.kind === 'rhythm' && hud.rhythm?.running) {
      const heard = this.ctx.eng.heardAt(now);
      const k = Math.floor((heard - this.t0) / this.beatSec + 1e-3);
      if (k !== hud.rhythm.beat) {
        lessonHud.set({ rhythm: { ...hud.rhythm, beat: k }, message: k < 0 ? tr('Listen…') : k < this.countIn ? tr('Count-in: {n}', { n: k + 1 }) : tr(t.say) });
        if (k >= 0) stage.beat(k % this.countIn === 0 ? 1 : 0.5);
      }
      // missed beats are marked once they are well past
      let changed = false;
      this.expected.forEach((x, j) => {
        if (this.judged[j] === null && heard > x + this.beatSec * 0.4) {
          this.judged[j] = 'miss';
          changed = true;
        }
      });
      if (changed) lessonHud.set({ rhythm: { ...(lessonHud.get().rhythm as NonNullable<LessonHud['rhythm']>), marks: [...this.judged] } });
      if (heard > this.rhythmEnd) {
        const n = this.judged.length;
        const good = this.judged.filter((j) => j === 'hit' || j === 'early' || j === 'late').length;
        const onBeat = this.judged.filter((j) => j === 'hit').length;
        lessonHud.set({ rhythm: { ...(lessonHud.get().rhythm as NonNullable<LessonHud['rhythm']>), running: false } });
        if (good >= Math.ceil(n * 0.8) && this.extras <= 2 && !this.judged.includes('short')) this.complete(good > onBeat ? tr('{a} of {b} right on the beat, {c} close.', { a: onBeat, b: n, c: good - onBeat }) : tr('{a} of {b} right on the beat.', { a: onBeat, b: n }));
        else {
          const early = this.judged.filter((j) => j === 'early').length;
          const late = this.judged.filter((j) => j === 'late').length;
          const short = this.judged.filter((j) => j === 'short').length;
          const tip = short ? 'Hold the long note down until its last beat.' : this.extras > 2 ? 'Play only on the notes of the rhythm.' : early > late ? 'You were ahead of the click: wait for it.' : late > early ? 'You were behind the click: count out loud.' : 'Count out loud with the clicks.';
          lessonHud.set({ message: `${tr('{a} of {b}', { a: good, b: n })}. ${tr(tip)} ${tr('Try again.')}`, tone: 'bad' });
        }
      }
    }
  }

  private lastWrongId = 0;
  private lastWrongShown = 0;

  dispose(): void {
    this.stopClicks();
    lessonHud.set({ active: false });
    this.ctx.piano.allOff('assist', false);
    this.ctx.stage.keyboard.setLabels(settings.get().labels);
    this.ribbon.clear();
  }
}
