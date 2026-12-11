// The orchestrator: owns the engine, instruments, input and stage; routes input to the active mode; runs free
// play (the piano is always live, and what you play streams down the highway) on every menu.

import * as THREE from 'three';
import { AudioEngine } from '../audio/engine';
import { PIANO_SOURCES, Piano, type PianoSource } from '../audio/piano';
import { notePlayed, practised } from '../core/practice';
import { Band } from '../audio/band';
import { Sfx } from '../audio/sfx';
import { InputHub, type NoteEvent } from '../input/hub';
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
import type { ArcadeId } from '../modes/arcade/common';
import { Echo } from '../modes/arcade/echo';
import { NoteHunt, type HuntTier } from '../modes/arcade/noteHunt';
import { ChordSiege } from '../modes/arcade/chordSiege';
import { Updraft } from '../modes/arcade/updraft';
import type { ScaleId } from '../music/theory';
import { CalibrateController, calibHud } from '../modes/calibrate';
import { LessonController } from '../modes/lesson';
import type { HandSel } from '../music/song';
import type { Hand } from '../music/song';

export type Screen = 'boot' | 'home' | 'lessons' | 'lesson' | 'songs' | 'play' | 'results' | 'sessionSetup' | 'session' | 'arcade' | 'arcadePlay' | 'calibrate' | 'settings';

export interface AppState {
  screen: Screen;
  booting: boolean;
  samples: { done: number; total: number; ready: boolean; failed: boolean; source?: PianoSource };
  songs: Song[];
  selected: string | null;
  results: LearnResults | null;
  lastConfig: LearnConfig | null;
  overlay: 'none' | 'pause' | 'riff';
  toast: { text: string; id: number } | null;
  arcade: ArcadeId | null;
  scaleRun: { bestBpm: number; record: boolean } | null;
  /** The lesson a piece was opened from, so its results lead back to the course. */
  fromLesson: string | null;
  /** The lesson step to come back to after the piece, when there is one. */
  lessonResume: number | null;
}

export const app = createStore<AppState>({
  screen: 'boot',
  booting: false,
  samples: { done: 0, total: 0, ready: false, failed: false },
  songs: [],
  selected: null,
  results: null,
  lastConfig: null,
  overlay: 'none',
  toast: null,
  arcade: null,
  scaleRun: null,
  fromLesson: null,
  lessonResume: null,
});

let toastId = 0;

export class Game implements GameCtx {
  eng!: AudioEngine;
  piano!: Piano;
  band!: Band;
  sfx!: Sfx;
  readonly input = new InputHub();
  readonly stage: Stage;
  private controller: ModeController | null = null;
  private ribbon = new Ribbon();
  private fxLayer: HTMLElement;
  private started = false;
  private popCount = 0;

  constructor(canvas: HTMLCanvasElement, fxLayer: HTMLElement) {
    const s = settings.get();
    this.fxLayer = fxLayer;
    this.stage = new Stage(canvas, s.lowNote, s.highNote, s.quality);
    this.stage.keyboard.setLabels(s.labels);
    this.stage.reduceMotion = s.reduceMotion;
    this.stage.setCameraMode('orbit');
    this.stage.start((dt, now) => this.frame(dt, now));
    app.set({ songs: [...builtinSongs()] });
    let prev = s;
    settings.subscribe(() => {
      const n = settings.get();
      if (n.lowNote !== prev.lowNote || n.highNote !== prev.highNote) this.stage.setRange(n.lowNote, n.highNote);
      if (n.quality !== prev.quality) this.stage.setQuality(n.quality);
      if (n.labels !== prev.labels) this.stage.keyboard.setLabels(n.labels);
      if (n.midiInput !== prev.midiInput) this.input.reattach();
      this.stage.reduceMotion = n.reduceMotion;
      if (this.eng) this.eng.setVolumes(n);
      prev = n;
    });
    this.input.attachKeyboard(window);
    this.input.onNote((e) => this.onNote(e));
    this.input.onPedal((down, perf) => {
      this.piano?.setSustain(down, 'player');
      this.controller?.pedal?.(down, perf);
    });
    this.input.onAction((a, v) => this.onAction(a, v));
    this.input.onPad((p, vel, perf) => this.controller?.pad?.(p, vel, perf));
  }

  /** First user gesture: audio, MIDI permission, samples. */
  async boot(): Promise<void> {
    if (this.started) return;
    this.started = true;
    app.set({ booting: true });
    this.eng = new AudioEngine();
    await this.eng.resume();
    this.eng.setVolumes(settings.get());
    this.piano = new Piano(this.eng);
    this.band = new Band(this.eng);
    this.sfx = new Sfx(this.eng);
    void this.input.initMidi();
    void this.loadImported();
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
    const s = settings.get();
    const songs: Song[] = [];
    for (const m of stored) {
      try {
        const { song } = songFromMidi(m.data, m.name, [s.lowNote, s.highNote]);
        song.id = m.id;
        songs.push(song);
      } catch {
        /* skip unreadable */
      }
    }
    if (songs.length) app.set((st) => ({ songs: [...st.songs.filter((x) => x.category !== 'imported'), ...songs] }));
  }

  async importMidi(file: File): Promise<void> {
    const data = await file.arrayBuffer();
    const s = settings.get();
    try {
      const { song, report } = songFromMidi(data, file.name, [s.lowNote, s.highNote]);
      await putMidi({ id: song.id, name: file.name, data, added: Date.now() });
      app.set((st) => ({ songs: [...st.songs.filter((x) => x.id !== song.id), song], selected: song.id }));
      const notes = [
        `${song.notes.length} notes`,
        report.shiftOctaves ? `moved ${report.shiftOctaves > 0 ? 'up' : 'down'} ${Math.abs(report.shiftOctaves)} octave${Math.abs(report.shiftOctaves) > 1 ? 's' : ''}` : '',
        report.foldedNotes ? `${report.foldedNotes} notes folded into your range` : '',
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
    if (this.piano) {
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
    else if (a === 'riff' && this.controller instanceof LearnController) {
      if (app.get().overlay === 'riff') app.set({ overlay: learnHud.get().paused ? 'pause' : 'none' });
      else {
        if (!learnHud.get().paused) this.controller.togglePause();
        app.set({ overlay: 'riff' });
      }
    }
    else if (a === 'pause' && this.controller instanceof LearnController) this.pauseToggle();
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
    this.controller?.dispose();
    this.controller = c;
    this.ribbon.clear();
    for (const el of [...this.fxLayer.children]) el.remove();
    this.popCount = 0;
  }

  go(screen: Screen): void {
    if (screen !== 'play' && screen !== 'session' && screen !== 'arcadePlay' && screen !== 'lesson' && this.controller) this.setController(null);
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

  playSong(cfg: LearnConfig): void {
    const prepared = { ...cfg, song: this.prepare(cfg.song) };
    // The song's band (a jazz tune brings its brushes, upright and electric piano); the groove's own otherwise.
    this.band.setVoices(prepared.song.backing?.voices);
    this.sfx?.select();
    this.setController(new LearnController(this, prepared, (r) => this.onResults(r)));
    if (cfg.song.category !== 'exercise' && !cfg.song.hidden) practised('song', cfg.song.id);
    app.set({ screen: 'play', overlay: 'none', lastConfig: cfg, results: null, scaleRun: null, fromLesson: null, lessonResume: null });
  }

  private onResults(r: LearnResults): void {
    // The last notes ring for a moment before the results. If the player has left (or started another piece) in that
    // moment, the results of a song that is no longer on stage must not pull them back.
    const from = this.controller;
    window.setTimeout(() => {
      if (this.controller !== from || app.get().screen !== 'play') return;
      this.setController(null);
      app.set({ screen: 'results', results: r, overlay: 'none' });
      this.stage.setCameraMode('orbit');
    }, 1200);
  }

  quitSong(): void {
    if (this.controller instanceof LearnController && app.get().lastConfig?.scaleRun) {
      const r = this.controller.scaleRunResult();
      this.setController(null);
      app.set({ scaleRun: r, screen: 'arcade', overlay: 'none' });
      return;
    }
    this.go(app.get().lastConfig?.scaleRun ? 'arcade' : app.get().fromLesson ? 'lessons' : 'songs');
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
    app.set({ screen: 'lesson', overlay: 'none' });
  }

  lesson(): LessonController | null {
    return this.controller instanceof LessonController ? this.controller : null;
  }

  /**
   * Open a piece from a lesson in Wait mode, so every note waits for the player. With `phrases` it loops just those
   * phrases until `passes` clean passes, then shows the results, which lead back to step `resume` of the lesson.
   */
  playFromLesson(lessonId: string, songId: string, hands: HandSel, speed: number, opts: { phrases?: [number, number]; passes?: number; resume?: number | null } = {}): void {
    const song = app.get().songs.find((x) => x.id === songId);
    if (!song) return;
    const last = song.phrases.length - 1;
    const loop = opts.phrases ? { from: Math.min(opts.phrases[0], last), to: Math.min(opts.phrases[1], last) } : null;
    this.playSong({ song, hands, mode: 'wait', fixedPct: 1, speed, loop, accelerator: false, levelUpInLoop: false, metronome: false, lessonPasses: loop ? (opts.passes ?? 2) : undefined });
    app.set({ fromLesson: lessonId, lessonResume: opts.resume ?? null });
  }

  learn(): LearnController | null {
    return this.controller instanceof LearnController ? this.controller : null;
  }

  startSession(cfg: SessionConfig): void {
    this.sfx?.select();
    this.setController(new SessionController(this, cfg));
    app.set({ screen: 'session', overlay: 'none', fromLesson: null, lessonResume: null });
  }

  /** A jam from a lesson; Esc leads back to step `resume` of the lesson. */
  sessionFromLesson(lessonId: string, cfg: Partial<SessionConfig>, resume: number | null): void {
    this.startSession({ ...DEFAULT_SESSION, ...cfg, voices: { ...DEFAULT_VOICES, ...(cfg.voices ?? {}) } });
    app.set({ fromLesson: lessonId, lessonResume: resume });
  }

  /** Leave a session: back to the lesson it came from, or to the session setup. */
  endSession(): void {
    const { fromLesson, lessonResume } = app.get();
    if (fromLesson && lessonResume !== null) this.startLesson(fromLesson, lessonResume);
    else this.go(fromLesson ? 'lessons' : 'sessionSetup');
  }

  session(): SessionController | null {
    return this.controller instanceof SessionController ? this.controller : null;
  }

  startArcade(id: ArcadeId, opts: { tier?: HuntTier; hints?: boolean; wave?: number; root?: number; scale?: ScaleId; hand?: Hand }): void {
    this.sfx?.select();
    if (id === 'scalerunner') {
      const song = scaleSong(opts.root ?? 60, opts.scale ?? 'major', 1, 84, opts.hand ?? 'R');
      const last = song.phrases.length - 1;
      this.playSong({ song, hands: opts.hand ?? 'R', mode: 'fixed', fixedPct: 1, speed: 1, loop: { from: 0, to: last }, accelerator: false, levelUpInLoop: false, metronome: true, scaleRun: true });
      app.set({ arcade: id });
      return;
    }
    const c = id === 'notehunt' ? new NoteHunt(this, opts.tier ?? 'names') : id === 'chordsiege' ? new ChordSiege(this, opts.hints ?? false, opts.wave ?? 1) : id === 'echo' ? new Echo(this) : new Updraft(this);
    this.setController(c);
    app.set({ screen: 'arcadePlay', arcade: id, overlay: 'none' });
  }

  restartArcade(): void {
    const id = app.get().arcade;
    if (!id) return;
    const c = this.controller;
    if (c instanceof NoteHunt || c instanceof ChordSiege || c instanceof Updraft) {
      const tier = (c as unknown as { tier?: HuntTier }).tier;
      const hints = (c as unknown as { hints?: boolean }).hints;
      const wave = (c as unknown as { startWave?: number }).startWave;
      this.startArcade(id, { tier, hints, wave });
    }
  }

  /** Lowest and highest keys pressed since boot, for range detection in Settings. */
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
