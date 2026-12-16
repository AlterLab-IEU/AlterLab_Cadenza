// The orchestrator: owns the engine, instruments, input and stage; routes input to the active mode; runs free
// play (the piano is always live, and what you play streams down the highway) on every menu.

import * as THREE from 'three';
import { AudioEngine } from '../audio/engine';
import { PIANO_SOURCES, Piano, type PianoSource } from '../audio/piano';
import { notePlayed, practised } from '../core/practice';
import { Band } from '../audio/band';
import { LiveInstrument, type LeadId } from '../audio/live';
import { Sfx } from '../audio/sfx';
import { InputHub, type NoteEvent } from '../input/hub';
import { followKeyboard } from '../input/range';
import { Stage } from '../stage/stage';
import { createStore } from '../core/store';
import { settings, type ActionId } from '../core/settings';
import { linRgb } from '../core/math';
import { Ribbon } from './ribbon';
import type { GameCtx, ModeController } from './context';
import { builtinSongs, scaleSong } from '../music/library';
import { fitSongToRange } from '../music/fit';
import { fingerNotes } from '../music/fingering';
import { PALETTE } from '../core/palette';
import { songFromMidi } from '../music/midiImport';
import { allMidis, putMidi, deleteMidi } from '../core/midiStore';
import type { Song } from '../music/song';
import { LearnController, learnHud, type LearnConfig, type LearnResults } from '../modes/learn';
import { DEFAULT_SESSION, SessionController, type SessionConfig } from '../modes/session';
import { DEFAULT_VOICES } from '../audio/voices';
import { ArcadeBase, type ArcadeId } from '../modes/arcade/common';
import { Echo } from '../modes/arcade/echo';
import { NoteHunt, type HuntTier } from '../modes/arcade/noteHunt';
import { ChordSiege } from '../modes/arcade/chordSiege';
import { Updraft } from '../modes/arcade/updraft';
import { TandemSession, tandemNext, type TandemSummary } from '../modes/tandem';
import { tandemSong } from '../music/tandem';
import type { ScaleId } from '../music/theory';
import { CalibrateController, calibHud } from '../modes/calibrate';
import { LessonController } from '../modes/lesson';
import { COURSE } from '../lessons/course';
import { markLesson } from '../lessons/progress';
import type { HandSel } from '../music/song';
import type { Hand } from '../music/song';

export interface ArcadeOpts {
  tier?: HuntTier;
  hints?: boolean;
  wave?: number;
  root?: number;
  scale?: ScaleId;
  hand?: Hand;
  /** Tandem: the rung to start on. */
  rung?: number;
}

export type Screen = 'boot' | 'home' | 'lessons' | 'lesson' | 'songs' | 'play' | 'results' | 'sessionSetup' | 'session' | 'arcade' | 'arcadePlay' | 'calibrate' | 'settings';

export interface AppState {
  screen: Screen;
  booting: boolean;
  audioFailed: boolean;
  samples: { done: number; total: number; ready: boolean; failed: boolean; source?: PianoSource };
  songs: Song[];
  selected: string | null;
  results: LearnResults | null;
  lastConfig: LearnConfig | null;
  overlay: 'none' | 'pause' | 'riff';
  toast: { text: string; id: number } | null;
  arcade: ArcadeId | null;
  scaleRun: { bestBpm: number; record: boolean } | null;
  /** The last sitting on the Tandem ladder, for the Training page. */
  tandemRun: TandemSummary | null;
  /** The lesson a piece was opened from, so its results lead back to the course. */
  fromLesson: string | null;
  /** The lesson step to go on to once the piece or the jam is done (null when it was the lesson's last step). */
  lessonResume: number | null;
  /** The lesson step that opened the piece or the jam: where leaving early leads back to. */
  lessonStep: number | null;
}

export const app = createStore<AppState>({
  screen: 'boot',
  booting: false,
  audioFailed: false,
  samples: { done: 0, total: 0, ready: false, failed: false },
  songs: [],
  selected: null,
  results: null,
  lastConfig: null,
  overlay: 'none',
  toast: null,
  arcade: null,
  scaleRun: null,
  tandemRun: null,
  fromLesson: null,
  lessonResume: null,
  lessonStep: null,
});

let toastId = 0;
/** Notes to play in a lesson's jam before it counts as done. */
const SESSION_STEP_NOTES = 12;

export class Game implements GameCtx {
  eng!: AudioEngine;
  piano!: Piano;
  band!: Band;
  /** The soloist's other instruments in a jam (the grand is the piano). */
  lead: LiveInstrument | null = null;
  /** What your own keys sound as: the grand everywhere, your choice in a session and on its setup page. */
  playerVoice: LeadId = 'grand';
  sfx!: Sfx;
  readonly input = new InputHub();
  private syncRange = followKeyboard(this.input, () => !this.controller);
  readonly stage: Stage;
  private controller: ModeController | null = null;
  private ribbon = new Ribbon();
  private fxLayer: HTMLElement;
  private started = false;
  private popCount = 0;
  private lastArcade: { id: ArcadeId; opts: ArcadeOpts } | null = null;
  /** The coach of the Tandem ladder while it is being climbed. */
  private tandem: TandemSession | null = null;
  private wake: WakeLockSentinel | null = null;

  constructor(canvas: HTMLCanvasElement, fxLayer: HTMLElement) {
    const s = settings.get();
    this.fxLayer = fxLayer;
    this.stage = new Stage(canvas, s.lowNote, s.highNote, s.quality);
    this.stage.keyboard.setLabels(s.labels);
    this.stage.reduceMotion = s.reduceMotion;
    this.stage.lockCamera = s.lockCamera;
    this.stage.setCameraMode('orbit');
    this.stage.start((dt, now) => this.frame(dt, now));
    app.set({ songs: [...builtinSongs()] });
    let prev = s;
    settings.subscribe(() => {
      const n = settings.get();
      if (n.lowNote !== prev.lowNote || n.highNote !== prev.highNote) {
        this.stage.setRange(n.lowNote, n.highNote);
        this.stage.focusAll();
        // samples for the keys the new range adds
        void this.piano?.ensureRange(Math.max(21, n.lowNote - 15), Math.min(108, n.highNote + 15));
      }
      if (n.quality !== prev.quality) this.stage.setQuality(n.quality);
      if (n.labels !== prev.labels) this.stage.keyboard.setLabels(n.labels);
      const changedInput = n.midiInput !== prev.midiInput;
      this.stage.reduceMotion = n.reduceMotion;
      this.stage.lockCamera = n.lockCamera;
      if (this.eng) this.eng.setVolumes(n);
      prev = n;
      if (changedInput) this.input.reattach();
    });
    this.input.attachKeyboard(window);
    this.input.onNote((e) => this.onNote(e));
    this.input.onPedal((down, perf) => {
      this.piano?.setSustain(down, 'player');
      this.lead?.setSustain(down);
      this.controller?.pedal?.(down, perf);
    });
    this.input.onAction((a, v) => this.onAction(a, v));
    this.input.onPad((p, vel, perf) => this.controller?.pad?.(p, vel, perf));
    this.input.onDeviceLost((name) => {
      if (this.autoPause()) this.toast(`${name || 'The keyboard'} was disconnected: paused`);
    });
    // Tab is the computer keyboard's sustain pedal only while playing; on menus and cards it moves the focus.
    app.subscribe(() => {
      const s = app.get();
      this.input.tabPedal = (s.screen === 'play' || s.screen === 'session' || s.screen === 'arcadePlay') && s.overlay === 'none';
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.autoPause();
        void this.syncWake();
      });
    }
  }

  /**
   * Pause what is running because nobody can be playing it (the window is hidden, the keyboard was unplugged).
   * True when something was paused.
   */
  private autoPause(): boolean {
    const c = this.controller;
    if (c instanceof LearnController) {
      if (learnHud.get().paused) return false;
      c.pause();
      if (!learnHud.get().paused) return false;
      if (app.get().overlay === 'none') app.set({ overlay: 'pause' });
      return true;
    }
    if (c instanceof ArcadeBase && !c.paused && !c.isOver) {
      c.setPaused(true);
      app.set({ overlay: 'pause' });
      return true;
    }
    return false;
  }

  /** Keep the display awake while something is being played: MIDI is not input the system counts. */
  private async syncWake(): Promise<void> {
    if (typeof navigator === 'undefined' || typeof document === 'undefined' || !('wakeLock' in navigator)) return;
    const want = this.controller !== null && document.visibilityState === 'visible';
    try {
      if (want && !this.wake) {
        const w = await navigator.wakeLock.request('screen');
        w.addEventListener('release', () => {
          if (this.wake === w) this.wake = null;
        });
        this.wake = w;
      } else if (!want && this.wake) {
        const w = this.wake;
        this.wake = null;
        await w.release();
      }
    } catch {
      /* not allowed here (no user gesture yet, battery saver): the display follows the system's timer */
    }
  }

  /** First user gesture: audio, MIDI permission, samples. */
  async boot(requestMidi = true): Promise<void> {
    if (this.started) return;
    this.started = true;
    app.set({ booting: true, audioFailed: false });
    let engine: AudioEngine | undefined;
    try {
      engine = new AudioEngine();
      await engine.resume();
    } catch {
      void engine?.ctx.close().catch(() => {});
      this.started = false;
      app.set({ booting: false, audioFailed: true });
      return;
    }
    this.eng = engine;
    this.eng.setVolumes(settings.get());
    this.piano = new Piano(this.eng);
    this.band = new Band(this.eng);
    this.lead = new LiveInstrument(this.eng);
    this.sfx = new Sfx(this.eng);
    if (requestMidi) void this.input.initMidi();
    void this.loadImported().catch(() => this.toast('Could not load your imported MIDI files'));
    const s = settings.get();
    // An octave beyond the keyboard each way: notes folded into range still sound at their written pitch.
    const piano = this.piano;
    const ok = (async () => {
      for (const src of PIANO_SOURCES) {
        const loaded = await piano.load(src.base, Math.max(21, s.lowNote - 15), Math.min(108, s.highNote + 15), (done, total) => {
          app.set({ samples: { done, total, ready: piano.ready, failed: false, source: src.id } });
        });
        if (loaded) return true;
      }
      return false;
    })();
    this.stage.warmUp();
    app.set({ booting: false, screen: 'home' });
    this.stage.setCameraMode('orbit');
    const loaded = await ok;
    app.set((st) => ({ samples: { ...st.samples, ready: loaded, failed: !loaded } }));
  }

  private async loadImported(): Promise<void> {
    const stored = await allMidis();
    const songs: Song[] = [];
    for (const m of stored) {
      try {
        const { song } = songFromMidi(m.data, m.name);
        song.id = m.id;
        songs.push(song);
      } catch {
        /* skip unreadable */
      }
    }
    if (songs.length) app.set((st) => ({ songs: [...st.songs.filter((x) => x.category !== 'imported'), ...songs] }));
  }

  async importMidi(file: File): Promise<void> {
    try {
      const data = await file.arrayBuffer();
      const { song, report } = songFromMidi(data, file.name);
      await putMidi({ id: song.id, name: file.name, data, added: Date.now() });
      app.set((st) => ({ songs: [...st.songs.filter((x) => x.id !== song.id), song], selected: song.id }));
      const notes = [
        `${song.notes.length} notes`,
        report.droppedTracks ? `${report.droppedTracks} other track${report.droppedTracks > 1 ? 's' : ''} left out` : '',
      ].filter(Boolean);
      this.toast(`Imported ${song.title}: ${notes.join(', ')}`);
    } catch (err) {
      this.toast(`Could not read ${file.name}: ${(err as Error).message}`);
    }
  }

  async removeImported(id: string): Promise<void> {
    await deleteMidi(id);
    app.set((st) => ({ songs: st.songs.filter((s) => s.id !== id), selected: st.selected === id ? null : st.selected }));
  }

  // ---------- GameCtx ----------

  private lastPop: { el: HTMLElement; t: number; x: number; n: number; cls: string } | null = null;

  /** One judgement per onset: notes struck together (a chord) share a single popup showing the weakest rating. */
  popup(text: string, at: THREE.Vector3, cls = ''): void {
    const p = this.stage.project(at);
    if (!p.visible) return;
    const now = performance.now();
    const rank = (c: string) => (c === 'perfect' ? 3 : c === 'great' ? 2 : c === 'good' ? 1 : 0);
    const last = this.lastPop;
    if (last && now - last.t < 70 && last.el.isConnected) {
      last.n++;
      last.x += (p.x - last.x) / last.n;
      last.el.style.left = `${last.x}px`;
      if (rank(cls) < rank(last.cls)) {
        last.cls = cls;
        last.el.className = `pop ${cls}`;
        last.el.textContent = text;
      }
      return;
    }
    if (this.popCount > 6) return;
    const el = document.createElement('div');
    this.lastPop = { el, t: now, x: p.x, n: 1, cls };
    el.className = `pop ${cls}`;
    el.textContent = text;
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
    this.fxLayer.appendChild(el);
    this.popCount++;
    window.setTimeout(() => {
      el.remove();
      this.popCount--;
    }, 820);
  }

  toast(text: string): void {
    app.set({ toast: { text, id: ++toastId } });
  }

  // ---------- input routing ----------

  private curve(v: number): number {
    const c = settings.get().velocityCurve;
    return Math.max(1, Math.min(127, Math.round(127 * Math.pow(v / 127, c))));
  }

  /** Pitch each held key is sounding at (a key pressed for a folded note sounds at the written pitch). */
  private sounding = new Map<number, number>();

  private onNote(e: NoteEvent): void {
    const ev = { ...e, vel: e.on ? this.curve(e.vel) : 0 };
    if (ev.on) notePlayed();
    if (this.lead && this.playerVoice !== 'grand') {
      if (ev.on) this.lead.noteOn(ev.midi, ev.vel);
      else this.lead.noteOff(ev.midi);
    } else if (this.piano) {
      if (ev.on) {
        const snd = this.controller instanceof LearnController ? this.controller.soundFor(ev.midi, ev.perf) : ev.midi;
        const prev = this.sounding.get(ev.midi);
        if (prev !== undefined && prev !== snd) this.piano.noteOff(prev, 'player');
        this.sounding.set(ev.midi, snd);
        this.piano.noteOn(snd, ev.vel, 'player');
      } else {
        this.piano.noteOff(this.sounding.get(ev.midi) ?? ev.midi, 'player');
        this.sounding.delete(ev.midi);
      }
    }
    if (this.controller) {
      // a paused game hears nothing: the piano still sounds, the targets do not move
      if (this.controller instanceof ArcadeBase && this.controller.paused) return;
      if (ev.on) this.controller.noteOn(ev);
      else this.controller.noteOff(ev);
    } else {
      const s = settings.get();
      if (ev.on) {
        const c = linRgb(ev.midi >= 60 ? s.rightColor : s.leftColor, 1.3);
        this.ribbon.add(ev.midi, ev.perf, ev.vel, c);
        const L = this.stage.layout;
        if (L.inRange(ev.midi)) this.stage.fx.burst(L.x(ev.midi), 0.5, 0.05, c, 10, 0.6 + ev.vel / 254);
      } else this.ribbon.release(ev.midi, ev.perf);
    }
  }

  private onAction(a: ActionId, v: number): void {
    if (a === 'masterVolume') settings.set({ master: v });
    else if (a === 'bandVolume') settings.set({ band: v });
    else if (a === 'assistVolume') settings.set({ assist: v });
    else if (a === 'riff' && this.controller instanceof LearnController && !app.get().lastConfig?.tandem) {
      if (app.get().overlay === 'riff') app.set({ overlay: learnHud.get().paused ? 'pause' : 'none' });
      else {
        if (!learnHud.get().paused) this.controller.togglePause();
        app.set({ overlay: 'riff' });
      }
    }
    else if (a === 'pause' && this.controller instanceof LearnController) this.pauseToggle();
    else if (a === 'pause' && this.controller instanceof ArcadeBase) this.arcadePauseToggle();
    else this.controller?.action?.(a, v);
  }

  // ---------- frame ----------

  private frame(dt: number, now: number): void {
    const kb = this.stage.keyboard;
    for (const m of this.input.held.keys()) kb.setPressed(m, true);
    if (this.controller) this.controller.update(dt, now);
    else {
      this.ribbon.draw(this.stage, now, 10);
      const s = settings.get();
      const blue = linRgb(PALETTE.blue, 1);
      for (const [m, vel] of this.input.held) {
        void s;
        // Free play: what you hold is hatched in blue pencil on the key and washed up its lane.
        kb.tint(m, blue[0], blue[1], blue[2], 0.5 + vel / 254);
        this.stage.highway.setLane(m, blue[0], blue[1], blue[2], 0.5 + vel / 254);
      }
      if (this.eng) this.stage.setEnergy(this.eng.level() * 0.8);
    }
  }

  // ---------- navigation ----------

  private setController(c: ModeController | null): void {
    // leaving a game that is not over keeps its score if it is a best
    if (this.controller instanceof ArcadeBase) this.controller.quit();
    this.controller?.dispose();
    this.tandem?.close();
    this.tandem = null;
    this.controller = c;
    if (!c) this.syncRange();
    this.ribbon.clear();
    for (const el of [...this.fxLayer.children]) el.remove();
    this.popCount = 0;
    void this.syncWake();
  }

  go(screen: Screen): void {
    if (screen !== 'play' && screen !== 'session' && screen !== 'arcadePlay' && screen !== 'lesson' && this.controller) this.setController(null);
    // your chosen sound belongs to the jam and its setup page; everywhere else the keys are the grand
    if (screen !== 'session' && screen !== 'sessionSetup') this.setPlayerVoice('grand');
    if (screen === 'calibrate') calibHud.set({ active: false, done: false, beat: -1, hits: [], resultMs: null, spreadMs: null });
    const orbit = screen === 'home' || screen === 'boot';
    this.stage.setCameraMode(orbit ? 'orbit' : 'highway');
    if (!orbit) this.stage.focusAll();
    app.set({ screen, overlay: 'none' });
  }

  private prepare(song: Song): Song {
    const s = settings.get();
    const { song: fitted, changed } = fitSongToRange(song, s.lowNote, s.highNote);
    if (changed) this.toast(`${changed} notes moved by octaves to fit your ${s.highNote - s.lowNote + 1}-key range; they still sound where they are written`);
    // Fingering for the keys you will actually press.
    const fingers = fingerNotes(fitted.notes);
    return { ...fitted, notes: fitted.notes.map((n, i) => ({ ...n, finger: fingers[i] || undefined })) };
  }

  /**
   * Start a piece. `keepLesson` keeps the way back to the lesson that opened it (a restart, another pass, a Riff
   * Repeater loop on the same piece); a piece opened from anywhere else starts with none.
   */
  playSong(cfg: LearnConfig, keepLesson = false): void {
    // Tandem is written for the five keys under each hand, with their fingers: it is fitted like any piece only on a
    // keyboard too small to hold it as written.
    const range = settings.get();
    const asWritten = !!cfg.tandem && cfg.song.range[0] >= range.lowNote && cfg.song.range[1] <= range.highNote;
    const prepared = { ...cfg, song: asWritten ? cfg.song : this.prepare(cfg.song) };
    // The song's band (a jazz tune brings its brushes, upright and electric piano); the groove's own otherwise.
    this.band.setVoices(prepared.song.backing?.voices);
    this.sfx?.select();
    const c = new LearnController(this, prepared, (r) => this.onResults(r));
    c.onStall = () => {
      if (app.get().overlay === 'none') app.set({ overlay: 'pause' });
      this.toast('Paused while you were away');
    };
    this.setController(c);
    if (cfg.song.category !== 'exercise' && !cfg.song.hidden) practised('song', cfg.song.id);
    const st = app.get();
    app.set({
      screen: 'play', overlay: 'none', lastConfig: cfg, results: null, scaleRun: null, tandemRun: null,
      fromLesson: keepLesson ? st.fromLesson : null, lessonResume: keepLesson ? st.lessonResume : null, lessonStep: keepLesson ? st.lessonStep : null,
    });
  }

  private onResults(r: LearnResults): void {
    // The last notes ring for a moment before the results. If the player has left (or started another piece) in that
    // moment, the results of a song that is no longer on stage must not pull them back.
    const from = this.controller;
    window.setTimeout(() => {
      if (this.controller !== from || app.get().screen !== 'play') return;
      // the top of the Tandem ladder leads back to Training, not to a piece's results
      if (this.tandem) {
        this.leaveTandem();
        return;
      }
      this.setController(null);
      app.set({ screen: 'results', results: r, overlay: 'none' });
      this.stage.setCameraMode('orbit');
    }, 1200);
  }

  /** End a sitting on the Tandem ladder: back to Training with what was cleared. */
  private leaveTandem(): void {
    const summary = this.tandem?.summary() ?? null;
    this.go('arcade');
    app.set({ tandemRun: summary });
  }

  quitSong(): void {
    if (this.tandem) {
      this.leaveTandem();
      return;
    }
    if (this.controller instanceof LearnController && app.get().lastConfig?.scaleRun) {
      const r = this.controller.scaleRunResult();
      this.setController(null);
      app.set({ scaleRun: r, screen: 'arcade', overlay: 'none' });
      return;
    }
    // Leaving a lesson's piece early leads back to the step that opened it, which is still to do.
    const { fromLesson, lessonStep } = app.get();
    if (fromLesson && lessonStep !== null) this.startLesson(fromLesson, lessonStep);
    else this.go(app.get().lastConfig?.scaleRun ? 'arcade' : fromLesson ? 'lessons' : 'songs');
  }

  pauseToggle(): void {
    if (this.controller instanceof LearnController) {
      this.controller.togglePause();
      // The card follows the transport: a finished song cannot pause, so no card over its last bars.
      app.set({ overlay: learnHud.get().paused ? 'pause' : 'none' });
    }
  }

  // ---------- lessons ----------

  startLesson(id: string, step = 0): void {
    this.sfx?.select();
    practised('lesson', id);
    this.setController(new LessonController(this, id, step, (lesson) => {
      this.toast(`Lesson done: ${lesson.title}`);
      this.go('lessons');
    }));
    app.set({ screen: 'lesson', overlay: 'none', fromLesson: null, lessonResume: null, lessonStep: null });
  }

  lesson(): LessonController | null {
    return this.controller instanceof LessonController ? this.controller : null;
  }

  /**
   * Open a piece from a lesson note by note, so every note waits for the player. With `phrases` it loops just those
   * phrases until `passes` clean passes, then shows the results, which lead back to step `resume` of the lesson.
   */
  playFromLesson(lessonId: string, songId: string, hands: HandSel, speed: number, opts: { phrases?: [number, number]; passes?: number; resume?: number | null; step?: number | null } = {}): void {
    const song = app.get().songs.find((x) => x.id === songId);
    if (!song) return;
    const last = song.phrases.length - 1;
    const loop = opts.phrases ? { from: Math.min(opts.phrases[0], last), to: Math.min(opts.phrases[1], last) } : null;
    this.playSong({ song, hands, mode: 'wait', fixedPct: 1, speed, loop, accelerator: false, levelUpInLoop: false, metronome: false, lessonPasses: loop ? (opts.passes ?? 2) : undefined });
    app.set({ fromLesson: lessonId, lessonResume: opts.resume ?? null, lessonStep: opts.step ?? null });
  }

  /**
   * The piece or the jam a lesson step asked for is done: on to the next step, or, when that step was the last, the
   * lesson is finished. The step counts when its results come back, not on the click that opened it.
   */
  completeLessonStep(): void {
    const { fromLesson, lessonResume, lessonStep } = app.get();
    if (!fromLesson) return;
    if (lessonResume !== null) {
      this.startLesson(fromLesson, lessonResume);
      return;
    }
    const lesson = COURSE.find((l) => l.id === fromLesson);
    markLesson(fromLesson, lessonStep ?? (lesson ? lesson.steps.length - 1 : 0), true);
    this.go('lessons');
    app.set({ fromLesson: null, lessonResume: null, lessonStep: null });
    if (lesson) this.toast(`Lesson done: ${lesson.title}`);
  }

  learn(): LearnController | null {
    return this.controller instanceof LearnController ? this.controller : null;
  }

  /** Change what your keys sound as; notes still sounding on the old instrument are let go. */
  setPlayerVoice(id: LeadId): void {
    if (id === this.playerVoice) return;
    if (this.playerVoice === 'grand') {
      this.piano?.allOff('player', false);
      this.sounding.clear();
    } else this.lead?.allOff();
    this.playerVoice = id;
    this.lead?.setVoice(id);
  }

  /** Let the player hear an instrument on the setup page: it becomes the keys' sound there, and plays a phrase. */
  previewVoice(id: LeadId): void {
    this.setPlayerVoice(id);
    if (id !== 'grand') {
      this.lead?.preview(id);
      return;
    }
    const piano = this.piano;
    if (!piano || !this.eng) return;
    const t = this.eng.now + 0.03;
    [60, 64, 67, 72].forEach((m, i) => piano.noteOn(m, 84, 'player', t + i * 0.16, 0.15));
    for (const m of [48, 60, 64, 67, 72]) piano.noteOn(m, 92, 'player', t + 0.64, 1.1);
  }

  startSession(cfg: SessionConfig): void {
    this.sfx?.select();
    this.setPlayerVoice(cfg.instrument ?? 'grand');
    this.setController(new SessionController(this, cfg));
    app.set({ screen: 'session', overlay: 'none', fromLesson: null, lessonResume: null, lessonStep: null });
  }

  /** A jam from a lesson; ending it leads on to step `resume` once something has been played, else back to `step`. */
  sessionFromLesson(lessonId: string, cfg: Partial<SessionConfig>, resume: number | null, step: number | null = null): void {
    this.startSession({ ...DEFAULT_SESSION, ...cfg, voices: { ...DEFAULT_VOICES, ...(cfg.voices ?? {}) } });
    app.set({ fromLesson: lessonId, lessonResume: resume, lessonStep: step });
  }

  /** Leave a session: on in the lesson it came from, or back to the session setup. */
  endSession(): void {
    const c = this.session();
    const summary = c?.summary() ?? null;
    const { fromLesson, lessonStep } = app.get();
    if (fromLesson) {
      // a lesson's jam counts once there has been some playing in it
      if (!c || c.played >= SESSION_STEP_NOTES || lessonStep === null) this.completeLessonStep();
      else {
        this.startLesson(fromLesson, lessonStep);
        this.toast('Play with the band for a little before you move on');
      }
      return;
    }
    this.go('sessionSetup');
    if (summary) this.toast(summary);
  }

  session(): SessionController | null {
    return this.controller instanceof SessionController ? this.controller : null;
  }

  startArcade(id: ArcadeId, opts: ArcadeOpts): void {
    this.lastArcade = { id, opts };
    this.sfx?.select();
    if (id === 'scalerunner') {
      const song = scaleSong(opts.root ?? 60, opts.scale ?? 'major', 1, 84, opts.hand ?? 'R');
      const last = song.phrases.length - 1;
      this.playSong({ song, hands: opts.hand ?? 'R', mode: 'fixed', fixedPct: 1, speed: 1, loop: { from: 0, to: last }, accelerator: false, levelUpInLoop: false, metronome: true, scaleRun: true });
      app.set({ arcade: id });
      return;
    }
    if (id === 'tandem') {
      // a sitting already under way ends here, before the new one says where it stands
      this.tandem?.close();
      this.tandem = null;
      const session = new TandemSession(opts.rung ?? tandemNext());
      // the coach decides every pass: which hands, in time or note by note, how fast, and when the rung is cleared
      this.playSong({ song: tandemSong(), fixedPct: 1, accelerator: false, levelUpInLoop: false, ...session.shape(), tandem: true, coach: (pass) => session.next(pass) });
      this.tandem = session;
      app.set({ arcade: id });
      return;
    }
    const c = id === 'notehunt' ? new NoteHunt(this, opts.tier ?? 'names') : id === 'chordsiege' ? new ChordSiege(this, opts.hints ?? false, opts.wave ?? 1) : id === 'echo' ? new Echo(this) : new Updraft(this);
    this.setController(c);
    app.set({ screen: 'arcadePlay', arcade: id, overlay: 'none' });
  }

  /** The same game again, with the options it was started with. */
  restartArcade(): void {
    const a = this.lastArcade;
    if (a) this.startArcade(a.id, a.opts);
  }

  /** Tandem: the rung being played, from its first step. */
  restartRung(): void {
    if (this.tandem) this.startArcade('tandem', { rung: this.tandem.index });
  }

  arcade(): ArcadeBase | null {
    return this.controller instanceof ArcadeBase ? this.controller : null;
  }

  /** Pause or resume a training game (Esc, Space, the pause pad). A game that is over has nothing to pause. */
  arcadePauseToggle(): void {
    const c = this.arcade();
    if (!c || c.isOver) return;
    c.setPaused(!c.paused);
    app.set({ overlay: c.paused ? 'pause' : 'none' });
  }

  /** Lowest and highest notes measured on the current MIDI input. */
  seenRange(): [number, number] | null {
    const st = this.input.status.get();
    return st.seenLo === null || st.seenHi === null ? null : [st.seenLo, st.seenHi];
  }

  startCalibration(): void {
    this.setController(new CalibrateController(this));
    app.set({ screen: 'calibrate', overlay: 'none' });
  }

  /** Test hook: play a note as if from the keyboard (used by the smoke test and for demos without hardware). */
  inject(midi: number, vel: number, on: boolean): void {
    this.input.emitNote(midi, on ? vel : 0, performance.now(), 'keys', 'test');
  }

  describe(): Record<string, unknown> {
    return { screen: app.get().screen, controller: this.controller?.kind ?? null, samples: app.get().samples, voices: this.piano?.activeVoices ?? 0, midi: this.input.status.get() };
  }
}
