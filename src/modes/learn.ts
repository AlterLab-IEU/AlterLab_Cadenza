// Song mode: the note highway with Rocksmith's learning loop.
// - Dynamic difficulty: every phrase plays at its own level; clean phrases level up, rough ones level down, and
//   repeated phrases share a level. Notes above your level are played for you by the assist piano.
// - Riff Repeater: loop any span of phrases with speed, fixed or adaptive level, accelerator and level-up.
// - Note by note (wait mode): the song waits for the right keys.
// - Listen: everything is played for you, keys move on their own.

import * as THREE from 'three';
import type { GameCtx, ModeController } from '../game/context';
import type { NoteEvent } from '../input/hub';
import type { Hand, HandSel, Song } from '../music/song';
import { barNumber, barStarts, chordAt, handOk, intensityAt, pedalledEnd } from '../music/song';
import { computeLevels, type LevelMap } from '../music/difficulty';
import { findMatch, holdNeeds, levelChange, multiplier, POINTS, rate, WINDOW, type Rating } from '../game/judge';
import { pedalReport, type PedalReport } from '../game/pedal';
import { TakeRecorder, type Take } from '../core/takes';
import { pct, t, tn } from '../core/i18n';
import { TUNING } from '../game/tuning';
import { createStore } from '../core/store';
import { settings, type ActionId } from '../core/settings';
import { loadSong, saveSong, arcadeRecord } from '../core/progress';
import { planDid } from '../core/plan';
import { linRgb, lowerBound } from '../core/math';
import { HIGHWAY_LEN, NOTE_STATE } from '../stage/highway';
import { BLACK_TOP, WHITE_TOP } from '../stage/keyboard3d';
import { isBlack } from '../music/theory';
import { PALETTE } from '../core/palette';
import { scoreStrip, type StripState } from '../ui/scoreStrip';
import { dynamicMarks, evenness, hasDynamics, touchLevel } from '../music/dynamics';

export type LearnMode = 'dd' | 'fixed' | 'wait' | 'listen';

export interface LearnConfig {
  song: Song;
  hands: HandSel;
  mode: LearnMode;
  fixedPct: number;
  speed: number;
  loop: { from: number; to: number } | null;
  accelerator: boolean;
  levelUpInLoop: boolean;
  metronome: boolean;
  scaleRun?: boolean;
  /** From a lesson: the loop ends, with results, after this many clean passes (85% or better). */
  lessonPasses?: number;
  /** A coach for a looped stretch: after every pass it is given the pass and says how the next one is played. */
  coach?: (pass: PassStats) => CoachMove;
  /** The loop belongs to Tandem (the hands-together trainer): its own card, ladder and way out. */
  tandem?: boolean;
  /** Play only this stretch of song time (a take that covers part of a piece). */
  span?: [number, number];
  /** Played back from a results page or a list of takes: where to go when it ends, and whether it is your own playing. */
  replay?: { back: { results: LearnResults; config: LearnConfig } | 'songs' | 'sessionSetup'; own: boolean };
}

/** One pass of a loop, as a coach sees it. Times are in seconds as played, whatever the speed. */
export interface PassStats {
  pass: number;
  speed: number;
  mode: LearnMode;
  hands: HandSel;
  loop: { from: number; to: number };
  /** Hits over hits, misses and wrong keys. */
  acc: number;
  hits: number;
  misses: number;
  wrong: number;
  /** The wrong keys themselves, so a coach can tell which hand strayed. */
  wrongKeys: number[];
  /** Per hand: notes hit and missed, and how late the hits were on average (negative: early; null without timing). */
  byHand: Record<Hand, { hits: number; misses: number; lag: number | null }>;
  /**
   * Where both hands had a note at the same moment and both were hit: the mean distance between the two hands.
   * It compares two key presses, so the audio delay and its calibration cancel out. Null when there was none.
   */
  spread: number | null;
}

/** What a coach changes between two passes; anything left out stays as it is. */
export interface CoachMove {
  speed?: number;
  hands?: HandSel;
  mode?: LearnMode;
  metronome?: boolean;
  loop?: { from: number; to: number };
  banner?: { text: string; sub: string; kind: 'up' | 'down' | 'clean' | 'info' };
  /** End the run, with results. */
  finish?: boolean;
}

export interface PhraseCell {
  start: number;
  end: number;
  level: number;
  max: number;
  acc: number | null;
  mark: 'none' | 'up' | 'down' | 'clean';
}

export interface LearnHud {
  active: boolean;
  title: string;
  subtitle: string;
  section: string;
  score: number;
  streak: number;
  bestStreak: number;
  mult: number;
  acc: number;
  progress: number;
  speed: number;
  mode: LearnMode;
  hands: HandSel;
  phrases: PhraseCell[];
  current: number;
  banner: { text: string; sub: string; kind: 'up' | 'down' | 'clean' | 'info'; id: number } | null;
  countdown: number | null;
  paused: boolean;
  waiting: boolean;
  loop: { pass: number; from: number; to: number; lastAcc: number | null } | null;
  bpm: number;
  chord: string | null;
  /** The last note's touch: your velocity and, when the piece has dynamics, the one asked for. */
  touch: { vel: number; target: number | null; id: number } | null;
}

export interface LearnResults {
  songId: string;
  title: string;
  hands: HandSel;
  mode: LearnMode;
  score: number;
  accuracy: number;
  mastery: number;
  bestStreak: number;
  counts: Record<Rating | 'miss', number>;
  /** Keys pressed that were no note of the piece at that moment. */
  wrong: number;
  /** Long notes let go of too soon (each counted for half, except note by note, where it is only reported). */
  short: number;
  /** Your pedalling against the score's, when the score has any and you used the pedal or could have. */
  pedal: PedalReport | null;
  /** What you played, to hear back (not note by note, where the song waited for you). */
  take: Take | null;
  /** False for a run that is practice only (note by note, or a looped stretch): no mastery, no bests from it. */
  counted: boolean;
  /** The share of full tempo the run was played at when it ended (1 at or above tempo). */
  tempo: number;
  phrases: PhraseCell[];
  levelUps: number;
  newBest: boolean;
  weakest: number | null;
  scaleRun?: { bestBpm: number; record: boolean };
  /** Per-note outcome for the review page: 1 hit, 2 miss, 0 not yours this run. */
  review: { bars: number[]; missesByBar: number[]; shortByBar: number[]; phraseOfBar: number[]; touch: { asked: number | null; played: number }[]; dynamics: boolean; touchScore: number | null; evenness: number | null };
}

export const learnHud = createStore<LearnHud>({
  active: false, title: '', subtitle: '', section: '', score: 0, streak: 0, bestStreak: 0, mult: 1, acc: 1, progress: 0,
  speed: 1, mode: 'dd', hands: 'both', phrases: [], current: 0, banner: null, countdown: null, paused: false, waiting: false,
  loop: null, bpm: 0, chord: null, touch: null,
});

const S = { unlocked: 5, pending: 0, hit: 1, miss: 2, auto: 3, ghost: 4 } as const;
/** Seconds of wall time a note stays claimable after its window, for a press already stamped but not yet delivered. */
const MISS_GRACE = 0.04;
/** A gap this long between frames (a hidden tab, a stalled window) pauses the song where the last frame left it. */
const STALL_MS = 700;
/** A right key struck this far outside its window is mistimed, not wrong: the miss it leads to is the one error. */
const MISTIMED = 0.4;
const RAT = { none: 0, perfect: 1, great: 2, good: 3, miss: 4 } as const;
/** SMuFL pedal marks (Bravura): "Ped." and the release star. */
const PEDAL_DOWN = '\uE650';
const PEDAL_UP = '\uE655';
const RED: [number, number, number] = linRgb(PALETTE.red, 1);
const BLUE: [number, number, number] = linRgb(PALETTE.blue, 1);

export class LearnController implements ModeController {
  readonly kind = 'learn';
  private song: Song;
  private notes: Song['notes'];
  private levels: LevelMap;
  private st: Uint8Array;
  private sched: Uint8Array;
  private holding: number[] = [];
  private locked: Int16Array;
  private evaluated: Uint8Array;
  private pHits: Int32Array;
  private pMiss: Int32Array;
  private pWrong: Int32Array;
  /** Points credited to each note (the hit, its chord bonus, its sustain) and how it was judged, for roll-back. */
  private pts: Float32Array;
  private rat: Uint8Array;
  /** How far from its time each note was hit, in song seconds (late is positive). */
  private dlt: Float32Array;
  /** How long each note has to be held (0: not judged), which of them were let go early, and the ones still down. */
  private need: Float32Array;
  private short: Uint8Array;
  private open: number[] = [];
  private shorts = 0;
  private passShort = 0;
  private pShort: Int32Array;
  private rec = new TakeRecorder();
  /** A loop's last full pass (the recorder starts over with each one). */
  private lastPass: Pick<Take, 'notes' | 'pedal'> | null = null;
  private lastPassAcc = 0;
  /** The wrong keys of this pass and when they were struck. */
  private passKeys: { midi: number; s: number }[] = [];
  private wrongs = 0;
  private passWrong = 0;
  private lastUpdate = 0;
  private ended = false;
  /** Called when the song pauses itself because frames stopped arriving. */
  onStall: (() => void) | null = null;
  private cells: PhraseCell[];
  private groupLevel = new Map<string, number>();
  private groupFails = new Map<string, number>();
  private running = false;
  private paused = false;
  private pausedAt = 0;
  private anchorCtx = 0;
  private anchorSong = 0;
  private speed: number;
  private holdAt: number | null = null;
  private wrongUntil = new Map<number, number>();
  /**
   * Notes already judged that a rewind (resume, phrase restart) brings back above the hit line. They are the run-up:
   * drawn in graphite like notes played for you, never red again, and playing along with them is not a wrong key.
   */
  private runUp = new Set<number>();
  private schedIdx = 0;
  private clickIdx = 0;
  private barIdx = 0;
  private missIdx = 0;
  private clicks: { t: number; bar: boolean }[] = [];
  private bars: number[] = [];
  /** Wrong keys by bar, for the review page (this pass of a loop, like the misses). */
  private barWrong = new Int32Array(1);
  private beatQueue: { at: number; s: number }[] = [];
  private bandQueue: { at: number; part: 'drums' | 'bass' | 'pad'; v: number }[] = [];
  private timer: number;
  private playStart = 0;
  private playEnd = 0;
  private countInUntil = 0;
  private lastChord: string | null = null;
  private loopStart = 0;
  private loopEnd = 0;
  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private counts: Record<Rating | 'miss', number> = { perfect: 0, great: 0, good: 0, miss: 0 };
  private levelUps = 0;
  private pass = 1;
  private cleanPasses = 0;
  private passHits = 0;
  private passMiss = 0;
  private masteryHits = 0;
  private finished = false;
  private hudAt = 0;
  private bannerId = 0;
  private emberAt = 0;
  private colors: { L: [number, number, number]; R: [number, number, number] };
  private tmp = new THREE.Vector3();
  private chordIdx = 0;
  private bestRunBpm = 0;
  private lastFocus = 0;
  private played: Uint8Array;
  private fingers: number[];
  private dyn: boolean;
  private dynMarks: { t: number; glyph: string }[];
  private touchId = 0;
  private stripState = (i: number): StripState => {
    const st = this.st[i];
    return st === S.hit ? 'hit' : st === S.miss ? 'miss' : st === S.ghost ? 'ghost' : st === S.auto ? 'auto' : 'pending';
  };

  private stripShort = (i: number): boolean => this.short[i] === 1;

  constructor(private ctx: GameCtx, private cfg: LearnConfig, private onFinish: (r: LearnResults) => void) {
    this.song = cfg.song;
    this.notes = this.song.notes;
    this.speed = cfg.speed;
    this.levels = computeLevels(this.song, cfg.hands);
    const n = this.notes.length;
    const np = this.song.phrases.length;
    this.st = new Uint8Array(n).fill(S.unlocked);
    this.played = new Uint8Array(n);
    this.fingers = this.notes.map((x) => x.finger ?? 0);
    this.dyn = hasDynamics(this.notes);
    this.dynMarks = this.dyn ? dynamicMarks(this.song, cfg.hands) : [];
    this.sched = new Uint8Array(n);
    this.locked = new Int16Array(np).fill(-1);
    this.evaluated = new Uint8Array(np);
    this.pHits = new Int32Array(np);
    this.pMiss = new Int32Array(np);
    this.pWrong = new Int32Array(np);
    this.pts = new Float32Array(n);
    this.rat = new Uint8Array(n);
    this.dlt = new Float32Array(n);
    const judged = settings.get().judgeLength && !cfg.tandem && !cfg.scaleRun && cfg.mode !== 'listen';
    this.need = judged ? holdNeeds(this.notes) : new Float32Array(n);
    this.short = new Uint8Array(n);
    this.pShort = new Int32Array(np);
    const prog = loadSong(this.song.id, cfg.hands);
    for (const [g, l] of Object.entries(prog.levels)) this.groupLevel.set(g, l);
    this.cells = this.song.phrases.map((p) => ({
      start: p.start, end: p.end, level: this.levelFor(p.index), max: this.levels.maxLevel[p.index] ?? 0, acc: null, mark: 'none' as const,
    }));
    const s = settings.get();
    this.colors = { L: linRgb(s.leftColor, 1), R: linRgb(s.rightColor, 1) };

    const beatDur = this.song.beatDur;
    this.loopStart = cfg.loop ? this.song.phrases[cfg.loop.from].start : 0;
    this.loopEnd = cfg.loop ? this.song.phrases[cfg.loop.to].end : this.song.duration;
    const firstNote = this.notes.length ? this.notes[0].t : 0;
    this.playStart = cfg.loop ? this.loopStart : cfg.span ? cfg.span[0] : Math.min(0, firstNote);
    this.playEnd = cfg.span ? cfg.span[1] : this.song.duration;
    const preroll = this.preroll();
    const num = this.song.meter.num;
    const neg: { t: number; bar: boolean }[] = [];
    const nNeg = Math.ceil(preroll / beatDur) + num * 2;
    for (let k = nNeg; k >= 1; k--) neg.push({ t: -k * beatDur, bar: k % num === 0 });
    this.clicks = [...neg, ...this.song.beats.map((b) => ({ t: b.t, bar: b.bar }))];
    this.bars = barStarts(this.song);
    this.barWrong = new Int32Array(Math.max(1, this.bars.length));

    ctx.band.onHit = (part, when, v) => this.bandQueue.push({ at: when, part, v });
    ctx.stage.env.showBand(!!this.song.backing && cfg.mode !== 'wait');
    ctx.stage.setCameraMode('highway');
    learnHud.set({
      active: true,
      title: t(this.song.title),
      subtitle: cfg.replay?.own ? t('Your take') : t(this.song.composer),
      section: t(this.song.phrases[cfg.loop?.from ?? 0].name),
      score: 0, streak: 0, bestStreak: 0, mult: 1, acc: 1, progress: this.loopStart / this.song.duration,
      speed: this.speed, mode: cfg.mode, hands: cfg.hands, phrases: this.cells.map((c) => ({ ...c })), current: cfg.loop?.from ?? 0,
      banner: null, countdown: null, paused: false, waiting: false,
      loop: cfg.loop ? { pass: 1, from: cfg.loop.from, to: cfg.loop.to, lastAcc: null } : null,
      bpm: Math.round(this.song.bpm * this.speed), chord: null, touch: null,
    });
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.begin(this.playStart - preroll, this.playStart);
  }

  /** A take is heard at your own volume; notes the piano plays for you at the assist's. */
  private get bus(): 'player' | 'assist' {
    return this.cfg.replay ? 'player' : 'assist';
  }

  private get win(): number {
    return settings.get().relaxedTiming ? TUNING.relaxedScale : 1;
  }

  /** Score and mastery count at the share of full tempo being played; note by note has no tempo to scale by. */
  private get tempo(): number {
    return this.cfg.mode === 'wait' ? 1 : Math.min(1, this.speed);
  }

  /** Inside the looped stretch (always true without a loop). */
  private inSpan(i: number): boolean {
    if (!this.cfg.loop) return true;
    const t = this.notes[i].t;
    return t >= this.loopStart - 1e-3 && t < this.loopEnd - 1e-3;
  }

  private preroll(): number {
    const bar = this.song.barDur;
    return bar < 1.6 ? bar * 2 : bar;
  }

  private levelFor(p: number): number {
    const max = this.levels.maxLevel[p] ?? 0;
    const m = this.cfg.mode;
    if (m === 'listen') return max;
    if (m === 'fixed' || m === 'wait') return Math.round(this.cfg.fixedPct * max);
    const g = this.song.phrases[p].group;
    return Math.max(0, Math.min(max, this.groupLevel.get(g) ?? 0));
  }

  // ---------- clock ----------

  private songAtCtx(c: number): number {
    if (!this.running) return this.pausedAt;
    let s = this.anchorSong + (c - this.anchorCtx) * this.speed;
    if (this.holdAt !== null) s = Math.min(s, this.holdAt);
    return s;
  }

  private ctxAtSong(s: number): number {
    return this.anchorCtx + (s - this.anchorSong) / this.speed;
  }

  private songHeard(perf: number): number {
    return this.songAtCtx(this.ctx.eng.heardAt(perf));
  }

  private begin(from: number, until: number): void {
    this.countInUntil = until;
    this.anchorCtx = this.ctx.eng.now + 0.12;
    this.anchorSong = from;
    this.running = true;
    this.paused = false;
    this.holdAt = null;
    this.schedIdx = lowerBound(this.notes, from - 0.001, (n) => n.t);
    for (let i = this.schedIdx; i < this.notes.length; i++) this.sched[i] = 0;
    this.clickIdx = lowerBound(this.clicks, from - 0.001, (c) => c.t);
    this.barIdx = lowerBound(this.bars, from - 0.001, (t) => t);
    this.missIdx = lowerBound(this.notes, from - 1, (n) => n.t);
    this.runUp.clear();
    for (let i = this.schedIdx; i < this.notes.length; i++) if (this.st[i] === S.hit || this.st[i] === S.miss) this.runUp.add(i);
    this.beatQueue = [];
    this.bandQueue = [];
  }

  // ---------- phrase levels ----------

  private lock(p: number): void {
    if (this.locked[p] >= 0) return;
    const level = this.levelFor(p);
    this.locked[p] = level;
    this.cells[p].level = level;
    const listen = this.cfg.mode === 'listen';
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.phrase !== p || this.st[i] !== S.unlocked) continue;
      const own = this.levels.level[i];
      if (listen) this.st[i] = S.auto;
      else if (!handOk(this.cfg.hands, n.hand)) this.st[i] = S.ghost;
      else this.st[i] = own >= 0 && own <= level ? S.pending : S.auto;
    }
  }

  private lockAhead(s: number): void {
    const horizon = s + HIGHWAY_LEN / settings.get().noteSpeed + 0.8;
    for (const p of this.song.phrases) {
      if (p.start > horizon) break;
      if (this.locked[p.index] < 0 && p.end > s - 2) this.lock(p.index);
    }
  }

  // ---------- scheduling (audio clock) ----------

  private schedule(): void {
    if (!this.running || this.finished) return;
    const eng = this.ctx.eng;
    const now = eng.now;
    const s0 = this.songAtCtx(now);
    let s1 = this.songAtCtx(now + 0.2);
    if (this.cfg.loop) s1 = Math.min(s1, this.loopEnd);
    if (this.cfg.mode === 'wait') {
      const next = this.nextPending(this.missIdx);
      if (next >= 0) s1 = Math.min(s1, this.notes[next].t - 0.001);
    }
    const assistVel = 0.92;
    while (this.schedIdx < this.notes.length && this.notes[this.schedIdx].t < s1) {
      const i = this.schedIdx++;
      const n = this.notes[i];
      if (this.sched[i] || n.t < s0 - 0.06) continue;
      if (this.cfg.loop && n.t < this.loopStart - 1e-3) continue;
      if (this.locked[n.phrase] < 0) this.lock(n.phrase);
      const st = this.st[i];
      if (st === S.auto || st === S.ghost) {
        this.sched[i] = 1;
        // the piece's own pedalling: a note under the pedal rings until the pedal comes up
        const end = pedalledEnd(this.song, n.t + n.dur * 1.03);
        this.ctx.piano.noteOn(n.sound ?? n.midi, this.cfg.replay ? n.vel : Math.round(n.vel * assistVel), this.bus, this.ctxAtSong(n.t), (end - n.t) / this.speed);
      }
    }
    const metro = this.cfg.metronome && this.cfg.mode !== 'listen';
    while (this.clickIdx < this.clicks.length && this.clicks[this.clickIdx].t < s1) {
      const c = this.clicks[this.clickIdx++];
      if (c.t < s0 - 0.05) continue;
      const at = this.ctxAtSong(c.t);
      if (metro || c.t < this.countInUntil - 1e-3) this.ctx.band.click(at, c.bar);
      this.beatQueue.push({ at, s: c.bar ? 1 : 0.55 });
    }
    const b = this.song.backing;
    if (b && this.cfg.mode !== 'wait') {
      while (this.barIdx < this.bars.length && this.bars[this.barIdx] < s1 + 0.02) {
        const t = this.bars[this.barIdx++];
        if (t < s0 - 0.05 || t < this.countInUntil - 1e-3) continue;
        if (this.cfg.loop && t >= this.loopEnd - 1e-3) continue;
        const beat = this.song.beatDur;
        const iv = intensityAt(b, t);
        const ivNext = intensityAt(b, t + this.song.barDur);
        const ivPrev = intensityAt(b, t - this.song.barDur);
        const resting = (x: number) => (b.rests ?? []).some(([a, z]) => x >= a - 1e-3 && x < z - 1e-3);
        const bandOn = t >= b.bandFrom - 1e-3 && !resting(t);
        const backIn = (b.rests ?? []).some(([, z]) => Math.abs(t - z) < 1e-3);
        this.ctx.band.scheduleBar({
          start: this.ctxAtSong(t),
          beatSec: beat / this.speed,
          style: b.style,
          intensity: iv,
          chords: [0, 1, 2, 3].map((k) => chordAt(b, t + k * beat)),
          next: chordAt(b, t + this.song.barDur),
          drums: b.drums && bandOn,
          bass: b.bass && bandOn,
          // In swing the player's left hand is the comping: the band's keys step out instead of doubling it.
          pad: b.pad && !((b.style === 'swing' || b.style === 'jazzwaltz') && this.cfg.hands !== 'R'),
          fill: bandOn && (ivNext > iv + 0.12 || resting(t + this.song.barDur)),
          crash: bandOn && (Math.abs(t - b.bandFrom) < 1e-3 || backIn || iv > ivPrev + 0.15),
        });
      }
    }
  }

  /**
   * The next note the player owes, from index `from`. In a looped stretch only notes inside it count: note by note
   * used to wait at the end of a loop for the first note of the next phrase, which is neither drawn nor asked for.
   */
  private nextPending(from: number): number {
    for (let i = Math.max(0, from); i < this.notes.length; i++) {
      if (this.cfg.loop && this.notes[i].t >= this.loopEnd - 1e-3) return -1;
      if (!this.inSpan(i)) continue;
      if (this.st[i] === S.pending) return i;
      if (this.st[i] === S.unlocked) {
        this.lock(this.notes[i].phrase);
        if (this.st[i] === S.pending) return i;
      }
    }
    return -1;
  }

  // ---------- input ----------

  noteOn(e: NoteEvent): void {
    if (!this.running || this.paused || this.finished || this.cfg.mode === 'listen') return;
    const calib = settings.get().calibrationMs / 1000;
    const s = this.songHeard(e.perf) - calib;
    if (s >= this.countInUntil - 0.15) this.rec.noteOn(e.midi, e.vel, s);
    let i: number;
    const mine = (k: number) => this.st[k] === S.pending && this.inSpan(k);
    if (this.cfg.mode === 'wait') {
      i = findMatch(this.notes, mine, e.midi, this.holdAt ?? s, this.holdAt !== null ? 0.05 : WINDOW.good * this.win);
    } else {
      i = findMatch(this.notes, mine, e.midi, s, WINDOW.good * this.win);
    }
    if (i >= 0) {
      this.played[i] = Math.max(1, Math.min(127, e.vel));
      this.hit(i, this.cfg.mode === 'wait' ? 0.06 : s - this.notes[i].t);
      learnHud.set({ touch: { vel: e.vel, target: this.dyn ? this.notes[i].vel : null, id: ++this.touchId } });
    } else if (findMatch(this.notes, (k) => this.st[k] === S.auto || this.st[k] === S.ghost || this.runUp.has(k) || (this.st[k] === S.pending && !this.inSpan(k)), e.midi, s, WINDOW.good * this.win) >= 0) {
      // A note of the piece that is not yours this pass (above your level, the other hand, or just past the end of
      // a looped stretch): playing it is playing the music, so it is neither credited nor marked wrong.
    } else {
      // Red pencil on a wrong key, held for a moment (tints are asked for every frame, so a one-frame request
      // only flickered).
      this.wrongUntil.set(e.midi, performance.now() + 450);
      const L = this.ctx.stage.layout;
      if (L.inRange(e.midi)) this.ctx.stage.fx.mark('dash', L.x(e.midi), (isBlack(e.midi) ? BLACK_TOP : WHITE_TOP) + 0.35, 2.4, 0.7, PALETTE.red, 0.7);
      // It counts as a wrong key unless it is the right key badly timed (the miss that follows is the one error), a
      // second strike of a note just played, or the count-in.
      const mistimed = findMatch(this.notes, mine, e.midi, s, MISTIMED) >= 0;
      const again = findMatch(this.notes, (k) => this.st[k] === S.hit, e.midi, s, 0.12) >= 0;
      if (!mistimed && !again && s >= this.countInUntil - 0.02) this.wrongKey(s, e.midi);
    }
  }

  private wrongKey(s: number, midi: number): void {
    this.passKeys.push({ midi, s });
    this.wrongs++;
    this.pWrong[this.phraseAt(s)]++;
    this.barWrong[Math.max(0, lowerBound(this.bars, s + 1e-3, (t) => t) - 1)]++;
    this.passWrong++;
    this.streak = 0;
  }

  /** The pitch a key should sound: the written pitch of a folded note near the playhead, else the key itself. */
  soundFor(midi: number, perf: number): number {
    if (!this.running) return midi;
    const s = this.songHeard(perf);
    const from = lowerBound(this.notes, s - 0.4, (n) => n.t);
    for (let i = from; i < this.notes.length && this.notes[i].t < s + 0.4; i++) {
      const n = this.notes[i];
      if (n.midi === midi && n.sound !== undefined) return n.sound;
    }
    return midi;
  }

  noteOff(e: NoteEvent): void {
    const s = this.songHeard(e.perf) - settings.get().calibrationMs / 1000;
    if (this.running && !this.paused) this.rec.noteOff(e.midi, s);
    if (this.ctx.input.status.get().sustain) return;
    this.holding = this.holding.filter((i) => this.notes[i].midi !== e.midi);
    this.letGo((midi) => midi === e.midi, s);
  }

  pedal(down: boolean, perf: number = performance.now()): void {
    const s = this.songHeard(perf) - settings.get().calibrationMs / 1000;
    if (this.running && !this.paused && s >= this.countInUntil - 0.6) this.rec.pedal(down, s);
    if (down) return;
    const held = this.ctx.input.held;
    this.holding = this.holding.filter((i) => held.has(this.notes[i].midi));
    this.letGo((midi) => !held.has(midi), s);
  }

  /** Keys came up (and no pedal holds them): a long note that had not had its length yet is marked short. */
  private letGo(gone: (midi: number) => boolean, s: number): void {
    if (!this.running || this.paused || this.finished || !this.open.length) return;
    const keep: number[] = [];
    for (const i of this.open) {
      const n = this.notes[i];
      if (!gone(n.midi)) {
        keep.push(i);
        continue;
      }
      // while the song waits its clock stands still: the note has been held as long as it could be
      if (this.holdAt !== null || s >= n.t + this.need[i]) continue;
      this.short[i] = 1;
      this.shorts++;
      this.passShort++;
      this.pShort[n.phrase]++;
      if (this.cfg.mode !== 'wait') {
        const back = this.pts[i] * (1 - TUNING.hold.credit);
        this.score -= back;
        this.pts[i] -= back;
      }
      const L = this.ctx.stage.layout;
      this.ctx.popup(t('let go early'), this.tmp.set(L.x(n.midi), (isBlack(n.midi) ? BLACK_TOP : WHITE_TOP) + 1.4, 0.2), 'short');
    }
    this.open = keep;
  }

  /** Hits, with a long note cut short counted for its share (all of it in note by note, which has no clock). */
  private earned(hits: number, short: number): number {
    return this.cfg.mode === 'wait' ? hits : hits - short * (1 - TUNING.hold.credit);
  }

  private hit(i: number, delta: number): void {
    const n = this.notes[i];
    const r = rate(delta, this.win) ?? 'good';
    this.st[i] = S.hit;
    this.dlt[i] = delta;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    const mult = multiplier(this.streak);
    const base = POINTS[r] * mult * this.tempo;
    this.score += base;
    this.pts[i] += base;
    this.rat[i] = RAT[r];
    this.counts[r]++;
    this.pHits[n.phrase]++;
    this.passHits++;
    if (n.dur / this.speed > TUNING.sustainMin) this.holding.push(i);
    if (this.need[i] > 0) this.open.push(i);
    const c = this.colors[n.hand];
    const L = this.ctx.stage.layout;
    const y = isBlack(n.midi) ? BLACK_TOP : WHITE_TOP;
    void c;
    // A clean note gets a blue tick over the key; a good-but-loose one a short graphite dash.
    if (r === 'good') this.ctx.stage.fx.mark('dash', L.x(n.midi), y + 0.9, -0.2, 0.6, PALETTE.graphite, 0.6);
    else this.ctx.stage.fx.mark('tick', L.x(n.midi), y + 1.05, -0.2, r === 'perfect' ? 1.25 : 1.0, PALETTE.blue, 0.75);
    const tag = t(r === 'perfect' ? 'perfect' : r === 'great' ? 'great' : 'good');
    const timing = this.cfg.mode === 'wait' || r === 'perfect' ? '' : ` · ${t(delta < 0 ? 'early' : 'late')}`;
    this.ctx.popup(tag + timing, this.tmp.set(L.x(n.midi), y + 1.4, 0.2), r);
    // chord completion bonus
    const cluster: number[] = [];
    for (let k = i - 6; k <= i + 6; k++) {
      if (k < 0 || k >= this.notes.length) continue;
      const m = this.notes[k];
      if (Math.abs(m.t - n.t) < 0.035 && handOk(this.cfg.hands, m.hand) && (this.st[k] === S.hit || this.st[k] === S.pending)) cluster.push(k);
    }
    if (cluster.length >= 3 && cluster.every((k) => this.st[k] === S.hit)) {
      const bonus = TUNING.points.chordBonus * mult * this.tempo;
      this.score += bonus;
      this.pts[i] += bonus;
      this.ctx.stage.kick(0.25);
    }
    if (this.streak > 0 && this.streak % 50 === 0) {
      this.banner(t('{n} in a row', { n: this.streak }), t('Keep it going'), 'info');
      this.ctx.stage.kick(0.5);
    }
  }

  private miss(i: number): void {
    const n = this.notes[i];
    this.st[i] = S.miss;
    this.rat[i] = RAT.miss;
    const L = this.ctx.stage.layout;
    // Red pencil: the key that should have sounded is circled where you can see it, on the key's front.
    if (L.inRange(n.midi)) this.ctx.stage.fx.mark('circle', L.x(n.midi), (isBlack(n.midi) ? BLACK_TOP : WHITE_TOP) + 0.3, 2.6, 1.25, PALETTE.red, 1.1);
    this.streak = 0;
    this.counts.miss++;
    this.pMiss[n.phrase]++;
    this.passMiss++;
  }

  action(a: ActionId): void {
    if (a === 'pause') this.togglePause();
    else if (a === 'restart') this.restartPhrase();
    else if (a === 'slower') this.setSpeed(this.speed - 0.05);
    else if (a === 'faster') this.setSpeed(this.speed + 0.05);
  }

  // ---------- transport ----------

  togglePause(): void {
    if (this.finished) return;
    if (!this.paused) this.pause();
    else {
      learnHud.set({ paused: false });
      this.begin(this.pausedAt - this.song.barDur, this.pausedAt);
    }
  }

  /** Stop the song where it was at `atPerf` (now, or the last frame drawn when frames stopped arriving). */
  pause(atPerf: number = performance.now()): void {
    if (this.finished || this.paused) return;
    this.pausedAt = this.songHeard(atPerf);
    this.running = false;
    this.paused = true;
    this.ctx.band.stopAll();
    this.ctx.piano.allOff(this.bus);
    this.open = [];
    learnHud.set({ paused: true, waiting: false });
  }

  setSpeed(v: number): void {
    const sp = Math.max(0.25, Math.min(1.5, Math.round(v * 100) / 100));
    if (this.running) {
      const now = this.ctx.eng.now;
      const s = this.songAtCtx(now);
      this.anchorCtx = now;
      this.anchorSong = s;
      this.ctx.band.stopAll(0.02);
      this.barIdx = lowerBound(this.bars, s + 0.01, (t) => t);
    }
    this.speed = sp;
    learnHud.set({ speed: sp, bpm: Math.round(this.song.bpm * sp) });
  }

  restartPhrase(): void {
    const s = this.running ? this.songHeard(performance.now()) : this.pausedAt;
    const p = this.phraseAt(s);
    this.seek(p, true);
  }

  /**
   * Go back to the start of phrase `p`. With `rollback` (a phrase restart) what the abandoned attempt earned and lost
   * is taken back, so starting over cannot add to a score; a loop pass keeps its running totals.
   */
  private seek(p: number, rollback = false): void {
    const ph = this.song.phrases[p];
    this.ctx.band.stopAll();
    this.ctx.piano.allOff(this.bus);
    for (let i = 0; i < this.notes.length; i++) {
      if (this.notes[i].t >= ph.start - 1e-3) {
        if (rollback) {
          this.score -= this.pts[i];
          const r = this.rat[i];
          if (r === RAT.perfect) this.counts.perfect--;
          else if (r === RAT.great) this.counts.great--;
          else if (r === RAT.good) this.counts.good--;
          else if (r === RAT.miss) this.counts.miss--;
          if (r === RAT.miss) this.passMiss--;
          else if (r !== RAT.none) this.passHits--;
          if (this.short[i]) {
            this.shorts--;
            this.passShort--;
          }
        }
        this.short[i] = 0;
        this.pts[i] = 0;
        this.rat[i] = RAT.none;
        this.st[i] = S.unlocked;
        this.sched[i] = 0;
      }
    }
    for (let b = 0; b < this.bars.length; b++) if (this.bars[b] >= ph.start - 1e-3) this.barWrong[b] = 0;
    for (const q of this.song.phrases) {
      if (q.index >= p) {
        if (rollback) {
          this.wrongs -= this.pWrong[q.index];
          this.passWrong -= this.pWrong[q.index];
        }
        this.locked[q.index] = -1;
        this.evaluated[q.index] = 0;
        this.pHits[q.index] = 0;
        this.pMiss[q.index] = 0;
        this.pWrong[q.index] = 0;
        this.pShort[q.index] = 0;
      }
    }
    if (rollback) {
      this.passKeys = this.passKeys.filter((k) => k.s < ph.start - 1e-3);
      this.streak = 0;
      this.score = Math.max(0, this.score);
      this.passHits = Math.max(0, this.passHits);
      this.passMiss = Math.max(0, this.passMiss);
      this.passWrong = Math.max(0, this.passWrong);
    }
    this.holding = [];
    this.open = [];
    this.rec.rewind(ph.start - 0.15);
    learnHud.set({ paused: false });
    this.begin(ph.start - this.preroll(), ph.start);
  }

  private phraseAt(s: number): number {
    // During a count-in, the clock runs through the previous phrase. Restart and the HUD refer to the target.
    const ps = this.song.phrases;
    const first = this.cfg.loop?.from ?? 0;
    const at = Math.max(s, this.countInUntil);
    for (let i = this.cfg.loop?.to ?? ps.length - 1; i > first; i--) if (at >= ps[i].start - 1e-3) return i;
    return first;
  }

  private banner(text: string, sub: string, kind: 'up' | 'down' | 'clean' | 'info'): void {
    learnHud.set({ banner: { text, sub, kind, id: ++this.bannerId } });
  }

  // ---------- per-phrase difficulty ----------

  private evaluate(p: number): void {
    this.evaluated[p] = 1;
    const hits = this.pHits[p];
    const total = hits + this.pMiss[p] + this.pWrong[p];
    if (total === 0) return;
    const credit = this.earned(hits, this.pShort[p]);
    const acc = credit / total;
    const cell = this.cells[p];
    cell.acc = acc;
    // Mastery is the piece played in time: nothing from a loop or from note by note, and a slower run counts for less.
    if (!this.cfg.loop && this.cfg.mode !== 'wait') this.masteryHits += credit * this.tempo;
    const adaptive = this.cfg.mode === 'dd' && (!this.cfg.loop || this.cfg.levelUpInLoop);
    if (!adaptive) {
      cell.mark = acc >= 0.95 ? 'clean' : 'none';
      return;
    }
    const level = this.locked[p];
    const max = this.levels.maxLevel[p] ?? 0;
    const g = this.song.phrases[p].group;
    const res = levelChange(acc, level, max, this.groupFails.get(g) ?? 0);
    this.groupFails.set(g, res.fails);
    const ch = res.change;
    if (ch !== 0) {
      this.groupLevel.set(g, level + ch);
      for (const q of this.song.phrases) if (q.group === g && this.locked[q.index] < 0) this.cells[q.index].level = this.levelFor(q.index);
      this.persistLevels();
    }
    if (ch > 0) {
      cell.mark = 'up';
      this.levelUps++;
      this.banner(t('Level up'), `${t(this.song.phrases[p].name)} · ${t('{a} of {b}', { a: level + 1, b: max })}`, 'up');
      this.ctx.sfx.levelUp();
      this.ctx.stage.kick(0.7);
    } else if (ch < 0) {
      cell.mark = 'down';
      this.banner(t('Easing off'), t('{phrase} drops to level {n}', { phrase: t(this.song.phrases[p].name), n: level - 1 }), 'down');
      this.ctx.sfx.levelDown();
    } else if (acc >= 0.99 && level === max && max > 0) {
      cell.mark = 'clean';
      this.banner(t('Phrase mastered'), t(this.song.phrases[p].name), 'clean');
    } else cell.mark = 'none';
  }

  private persistLevels(): void {
    const prog = loadSong(this.song.id, this.cfg.hands);
    prog.levels = Object.fromEntries(this.groupLevel);
    saveSong(this.song.id, this.cfg.hands, prog);
  }

  // ---------- loop / end ----------

  private endLoopPass(): void {
    const tried = this.passHits + this.passMiss + this.passWrong;
    const acc = tried > 0 ? this.earned(this.passHits, this.passShort) / tried : 0;
    this.lastPass = this.rec.events(this.loopEnd);
    this.lastPassAcc = acc;
    const L = this.cfg.loop;
    if (!L) return;
    if (this.cfg.coach) {
      const move = this.cfg.coach(this.passStats(acc));
      if (move.banner) {
        this.banner(move.banner.text, move.banner.sub, move.banner.kind);
        if (move.banner.kind === 'up' || move.banner.kind === 'clean') this.ctx.sfx.levelUp();
        else if (move.banner.kind === 'down') this.ctx.sfx.levelDown();
      }
      if (move.finish) {
        this.finish();
        return;
      }
      this.applyMove(move);
      const next = this.cfg.loop ?? L;
      this.pass++;
      this.passHits = 0;
      this.passMiss = 0;
      this.passWrong = 0;
      this.passShort = 0;
      this.passKeys = [];
      learnHud.set({
        loop: { pass: this.pass, from: next.from, to: next.to, lastAcc: acc }, speed: this.speed, bpm: Math.round(this.song.bpm * this.speed),
        mode: this.cfg.mode, hands: this.cfg.hands,
      });
      this.seek(next.from);
      return;
    }
    if (this.cfg.lessonPasses) {
      const need = this.cfg.lessonPasses;
      if (acc >= 0.85) {
        this.cleanPasses++;
        if (this.cleanPasses >= need) {
          this.banner(t('Got it'), tn(need, '{n} clean pass', '{n} clean passes'), 'clean');
          this.ctx.sfx.levelUp();
          this.finish();
          return;
        }
        this.banner(t('Clean pass {a} of {b}', { a: this.cleanPasses, b: need }), t('{pct}. Once more.', { pct: pct(acc) }), 'up');
      } else this.banner(t('Again'), t('{pct}. Take it slower; every note waits for you.', { pct: pct(acc) }), 'info');
    } else if (this.cfg.scaleRun) {
      if (acc >= 0.9) {
        this.bestRunBpm = Math.max(this.bestRunBpm, Math.round(this.song.bpm * this.speed));
        this.speed = Math.min(2.4, this.speed * 1.06);
        this.banner(`${Math.round(this.song.bpm * this.speed)} BPM`, t('Clean run at {pct}. Faster.', { pct: pct(acc) }), 'up');
        this.ctx.sfx.levelUp();
      } else if (acc < 0.6) {
        this.speed = Math.max(0.5, this.speed * 0.95);
        this.banner(`${Math.round(this.song.bpm * this.speed)} BPM`, t('Easing the tempo'), 'down');
      } else this.banner(t('Again'), t('{pct}. Even it out.', { pct: pct(acc) }), 'info');
    } else if (this.cfg.accelerator && acc >= TUNING.accelerator.pass && this.speed < 1) {
      this.speed = Math.min(1, this.speed + TUNING.accelerator.step);
      this.banner(t('Speed {pct}', { pct: pct(this.speed) }), t('Clean pass at {pct}', { pct: pct(acc) }), 'up');
      this.ctx.sfx.levelUp();
    }
    this.pass++;
    this.passHits = 0;
    this.passMiss = 0;
    this.passWrong = 0;
    this.passShort = 0;
    this.passKeys = [];
    learnHud.set({ loop: { pass: this.pass, from: L.from, to: L.to, lastAcc: acc }, speed: this.speed, bpm: Math.round(this.song.bpm * this.speed) });
    this.seek(L.from);
  }

  /** The pass that has just ended, hand by hand, for a coach. Called before the loop is rewound. */
  private passStats(acc: number): PassStats {
    const byHand: PassStats['byHand'] = { L: { hits: 0, misses: 0, lag: null }, R: { hits: 0, misses: 0, lag: null } };
    const late: Record<Hand, number> = { L: 0, R: 0 };
    const timed = this.cfg.mode !== 'wait';
    let apart = 0;
    let pairs = 0;
    let i = lowerBound(this.notes, this.loopStart - 1e-3, (n) => n.t);
    while (i < this.notes.length && this.notes[i].t < this.loopEnd - 1e-3) {
      // one onset: every note within 35 ms of the first
      const sum: Record<Hand, number> = { L: 0, R: 0 };
      const cnt: Record<Hand, number> = { L: 0, R: 0 };
      let j = i;
      for (; j < this.notes.length && this.notes[j].t - this.notes[i].t < 0.035; j++) {
        const n = this.notes[j];
        if (this.st[j] === S.hit) {
          byHand[n.hand].hits++;
          late[n.hand] += this.dlt[j];
          sum[n.hand] += this.dlt[j];
          cnt[n.hand]++;
        } else if (this.st[j] === S.miss) byHand[n.hand].misses++;
      }
      if (timed && cnt.L && cnt.R) {
        apart += Math.abs(sum.L / cnt.L - sum.R / cnt.R);
        pairs++;
      }
      i = j;
    }
    if (timed) for (const h of ['L', 'R'] as const) if (byHand[h].hits) byHand[h].lag = late[h] / byHand[h].hits / this.speed;
    const loop = this.cfg.loop ?? { from: 0, to: this.song.phrases.length - 1 };
    return {
      pass: this.pass, speed: this.speed, mode: this.cfg.mode, hands: this.cfg.hands, loop: { ...loop }, acc,
      hits: this.passHits, misses: this.passMiss, wrong: this.passWrong, wrongKeys: this.passKeys.map((k) => k.midi),
      byHand, spread: pairs ? apart / pairs / this.speed : null,
    };
  }

  /** A coach's decision between two passes: tempo, hands, the way of playing, the stretch that is looped. */
  private applyMove(m: CoachMove): void {
    if (m.speed !== undefined) this.speed = Math.max(0.25, Math.min(2.4, m.speed));
    if (m.mode !== undefined) this.cfg.mode = m.mode;
    if (m.metronome !== undefined) this.cfg.metronome = m.metronome;
    if (m.hands !== undefined && m.hands !== this.cfg.hands) {
      this.cfg.hands = m.hands;
      this.levels = computeLevels(this.song, m.hands);
      this.dynMarks = this.dyn ? dynamicMarks(this.song, m.hands) : [];
      this.cells.forEach((c, k) => {
        c.max = this.levels.maxLevel[k] ?? 0;
      });
    }
    if (m.loop) {
      const last = this.song.phrases.length - 1;
      const from = Math.max(0, Math.min(last, m.loop.from));
      const to = Math.max(from, Math.min(last, m.loop.to));
      this.cfg.loop = { from, to };
      this.loopStart = this.song.phrases[from].start;
      this.loopEnd = this.song.phrases[to].end;
    }
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.ended = true;
    this.running = false;
    const hits = this.counts.perfect + this.counts.great + this.counts.good;
    const total = hits + this.counts.miss + this.wrongs;
    const accuracy = total ? this.earned(hits, this.shorts) / total : 0;
    const full = this.levels.fullCount.reduce((a, b) => a + (b || 0), 0);
    const mastery = full ? Math.min(1, this.masteryHits / full) : 0;
    const prog = loadSong(this.song.id, this.cfg.hands);
    // A looped stretch (a lesson's phrase practice) is not a performance of the piece, and note by note has no
    // timing to judge: both are practice, and no mastery or best comes from them.
    const partial = this.cfg.loop !== null;
    const counted = !partial && this.cfg.mode !== 'wait' && this.cfg.mode !== 'listen';
    const newBest = counted && Math.round(this.score) > prog.bestScore;
    let weakest: number | null = null;
    let weakAcc = 2;
    this.cells.forEach((c, i) => {
      if (c.acc !== null && c.acc < weakAcc) {
        weakAcc = c.acc;
        weakest = i;
      }
    });
    if (this.cfg.mode !== 'listen') {
      prog.plays++;
      prog.lastPlayed = Date.now();
      if (counted) {
        prog.bestScore = Math.max(prog.bestScore, Math.round(this.score));
        prog.bestMastery = Math.max(prog.bestMastery, mastery);
        prog.bestAccuracy = Math.max(prog.bestAccuracy, accuracy);
        prog.levels = Object.fromEntries(this.groupLevel);
      }
      if (!partial && weakest !== null) {
        prog.weakest = weakest;
        prog.weakestAcc = weakAcc;
      }
      saveSong(this.song.id, this.cfg.hands, prog);
      planDid({ kind: 'song', id: this.song.id, ...(this.cfg.loop ? { phrases: [this.cfg.loop.from, this.cfg.loop.to] as [number, number] } : {}) });
    }
    this.ctx.sfx.fanfare();
    this.onFinish({
      songId: this.song.id,
      title: this.song.title,
      hands: this.cfg.hands,
      mode: this.cfg.mode,
      score: Math.round(this.score),
      accuracy,
      mastery,
      bestStreak: this.bestStreak,
      counts: { ...this.counts },
      wrong: this.wrongs,
      short: this.shorts,
      pedal: this.pedalling(),
      take: this.take(accuracy),
      counted,
      tempo: this.tempo,
      phrases: this.cells.map((c) => ({ ...c })),
      levelUps: this.levelUps,
      newBest,
      weakest,
      review: this.review(),
    });
  }

  /** Your pedal against the score's: nothing to say when the score has no pedalling, or in note by note. */
  private pedalling(): PedalReport | null {
    if (!this.song.pedal?.length || this.cfg.mode === 'wait' || this.cfg.mode === 'listen') return null;
    const rep = pedalReport(this.song.pedal, this.rec.pedalEvents, this.loopStart, this.loopEnd, this.speed);
    return rep.asked ? rep : null;
  }

  /** The run so far, or a loop's last pass. */
  currentTake(): Take | null {
    const hits = this.counts.perfect + this.counts.great + this.counts.good;
    const total = hits + this.counts.miss + this.wrongs;
    return this.take(this.cfg.loop ? this.lastPassAcc : total ? this.earned(hits, this.shorts) / total : 0);
  }

  /** What was played, for hearing back. */
  private take(accuracy: number): Take | null {
    if (this.cfg.mode === 'wait' || this.cfg.mode === 'listen' || this.cfg.tandem || this.cfg.scaleRun) return null;
    const ev = this.cfg.loop && this.lastPass && !this.finished ? this.lastPass : this.rec.events(this.loopEnd);
    if (ev.notes.length < 4) return null;
    const at = Date.now();
    return {
      id: `take-${at.toString(36)}`, kind: 'song', songId: this.song.id, title: this.song.title, hands: this.cfg.hands, at, speed: this.speed, bpm: this.song.bpm,
      from: this.loopStart, to: this.loopEnd, accuracy, notes: ev.notes, pedal: ev.pedal,
    };
  }

  /** What the review page needs: marks per bar (misses and wrong keys), and the touch of every note you played against the one asked for. */
  private review(): LearnResults['review'] {
    const bars = this.bars.length ? this.bars : [0];
    const missesByBar = new Array<number>(bars.length).fill(0);
    const shortByBar = new Array<number>(bars.length).fill(0);
    const phraseOfBar = bars.map((t) => {
      const p = this.song.phrases.find((q) => t >= q.start - 1e-3 && t < q.end - 1e-3);
      return p ? p.index : -1;
    });
    const touch: { asked: number | null; played: number }[] = [];
    let inTouch = 0;
    let asked = 0;
    const playedR: number[] = [];
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (this.st[i] === S.miss) missesByBar[Math.max(0, lowerBound(bars, n.t + 1e-3, (x) => x) - 1)]++;
      if (this.short[i]) shortByBar[Math.max(0, lowerBound(bars, n.t + 1e-3, (x) => x) - 1)]++;
      if (this.played[i]) {
        touch.push({ asked: this.dyn ? n.vel : null, played: this.played[i] });
        if (n.hand === 'R') playedR.push(this.played[i]);
        if (this.dyn) {
          asked++;
          if (Math.abs(touchLevel(this.played[i]) - touchLevel(n.vel)) <= 1) inTouch++;
        }
      }
    }
    // a key that was not in the music marks its bar like a missed note does
    for (let b = 0; b < missesByBar.length; b++) missesByBar[b] += this.barWrong[b] ?? 0;
    return {
      bars,
      missesByBar,
      shortByBar,
      phraseOfBar,
      touch: touch.slice(-400),
      dynamics: this.dyn,
      touchScore: this.dyn && asked ? inTouch / asked : null,
      evenness: evenness(playedR.length >= 6 ? playedR : touch.map((x) => x.played)),
    };
  }

  /** Scale Runner ends on Esc: report the best clean tempo. */
  scaleRunResult(): { bestBpm: number; record: boolean } {
    const record = arcadeRecord(`scale-${this.song.id}`, this.bestRunBpm);
    // the Training list reads the game's best from this key: the fastest clean run over every scale
    arcadeRecord('scalerunner', this.bestRunBpm);
    return { bestBpm: this.bestRunBpm, record };
  }

  // ---------- frame ----------

  update(dt: number, now: number): void {
    const { stage } = this.ctx;
    // Frames stopped arriving (a hidden tab, a stalled window) while the song ran on: pause where the last frame
    // left it, so coming back is not a wall of misses.
    if (this.running && !this.finished && this.lastUpdate > 0 && now - this.lastUpdate > STALL_MS) {
      this.pause(this.lastUpdate);
      this.onStall?.();
    }
    this.lastUpdate = now;
    this.ctx.eng.refresh();
    const s = this.songHeard(now);
    if (!this.finished) this.lockAhead(s);

    // visual beat pulses and band pillars on the heard clock
    const heard = this.ctx.eng.heardAt(now);
    while (this.beatQueue.length && this.beatQueue[0].at <= heard) stage.beat(this.beatQueue.shift()!.s);
    this.bandQueue.sort((a, b) => a.at - b.at);
    while (this.bandQueue.length && this.bandQueue[0].at <= heard) {
      const h = this.bandQueue.shift()!;
      stage.env.bandHit(h.part, h.v);
    }

    if (this.running && !this.finished) {
      // misses: on the judged clock (key presses are judged at their heard time minus the calibration), and only
      // once a press stamped inside the window could no longer be on its way (MIDI events reach us a few ms late)
      const judged = s - settings.get().calibrationMs / 1000 - MISS_GRACE * this.speed;
      if (this.cfg.mode !== 'wait') {
        while (this.missIdx < this.notes.length && this.notes[this.missIdx].t + WINDOW.good * this.win < judged) {
          const i = this.missIdx++;
          if (this.cfg.loop && (this.notes[i].t >= this.loopEnd - 1e-3 || this.notes[i].t < this.loopStart - 1e-3)) continue;
          if (this.st[i] === S.unlocked) this.lock(this.notes[i].phrase);
          if (this.st[i] === S.pending) this.miss(i);
        }
      } else {
        const next = this.nextPending(this.missIdx);
        if (next >= 0) {
          this.missIdx = next;
          const t = this.notes[next].t;
          if (this.holdAt === null && s >= t - 0.002) {
            this.holdAt = t;
            learnHud.set({ waiting: true });
          }
        } else this.missIdx = this.notes.length;
        if (this.holdAt !== null) {
          let open = false;
          for (let k = Math.max(0, next - 8); k < this.notes.length && this.notes[k].t < this.holdAt + 0.04; k++) {
            if (Math.abs(this.notes[k].t - this.holdAt) < 0.04 && this.st[k] === S.pending) open = true;
          }
          if (!open) {
            const resumeAt = this.holdAt;
            this.holdAt = null;
            this.anchorCtx = this.ctx.eng.heardAt(now) + 0.02;
            this.anchorSong = resumeAt;
            learnHud.set({ waiting: false });
          }
        }
      }

      // sustains
      if (this.holding.length) {
        const mult = multiplier(this.streak);
        this.emberAt -= dt;
        const keep: number[] = [];
        for (const i of this.holding) {
          const n = this.notes[i];
          if (s < n.t + n.dur - 0.04) {
            keep.push(i);
            // the clock is stopped while the song waits for a key: a held note earns nothing then
            if (this.holdAt !== null) continue;
            const add = TUNING.points.sustainPerSecond * mult * dt * this.speed * this.tempo;
            this.score += add;
            this.pts[i] += add;
            if (this.emberAt <= 0) stage.fx.ember(stage.layout.x(n.midi), (isBlack(n.midi) ? BLACK_TOP : WHITE_TOP) + 0.1, 0, this.colors[n.hand]);
          }
        }
        if (this.emberAt <= 0) this.emberAt = 0.035;
        this.holding = keep;
      }
      if (this.open.length) this.open = this.open.filter((i) => s < this.notes[i].t + this.need[i]);

      // phrase evaluation
      for (const p of this.song.phrases) {
        if (this.evaluated[p.index] || this.locked[p.index] < 0) continue;
        if (judged > p.end + WINDOW.good * this.win + 0.05) this.evaluate(p.index);
      }

      // loop and end
      if (this.cfg.loop && judged >= this.loopEnd + WINDOW.good * this.win + 0.08) this.endLoopPass();
      else if (!this.cfg.loop && s > this.playEnd + 1.2) this.finish();
    }

    this.draw(s, now);
    this.hud(s, now);
  }

  private draw(s: number, now: number): void {
    const { stage } = this.ctx;
    const L = stage.layout;
    const v = settings.get().noteSpeed;
    const look = HIGHWAY_LEN / v;
    const listen = this.cfg.mode === 'listen';
    const showFingers = settings.get().fingering;
    let lo = 200;
    let hi = -1;
    const start = lowerBound(this.notes, s - 2.5, (n) => n.t);
    for (let i = start; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t > s + look) break;
      if (this.cfg.loop && n.t >= this.loopEnd - 1e-3) break;
      if (this.cfg.loop && n.t < this.loopStart - 1e-3) continue;
      if (!L.inRange(n.midi)) continue;
      let st = this.st[i];
      if (st === S.unlocked) {
        this.lock(n.phrase);
        st = this.st[i];
      }
      const end = n.t + n.dur;
      const sounding = s >= n.t && s < end;
      const black = isBlack(n.midi);
      const x = L.x(n.midi);
      const w = L.laneWidth(n.midi) * (black ? 0.96 : 0.9);
      const y = black ? BLACK_TOP - 0.5 : 0.12;
      const c = this.colors[n.hand];
      const k = black ? 0.82 : 1;
      if (n.t > s && n.t < s + 2.6 && (st === S.pending || listen)) {
        lo = Math.min(lo, n.midi);
        hi = Math.max(hi, n.midi);
      }
      if (this.runUp.has(i)) {
        if (end < s) {
          this.runUp.delete(i);
          continue;
        }
        const zf = Math.min(0, -(n.t - s) * v);
        const zb = -(end - s) * v;
        stage.highway.pushNote(x, w, zf, zb, y, 0.18, c[0] * k, c[1] * k, c[2] * k, NOTE_STATE.ghost, 1, n.hand === 'L' ? 1 : 0);
        continue;
      }
      if ((st === S.auto && listen) || st === S.ghost) {
        if (sounding) {
          stage.keyboard.setPressed(n.midi, true);
          stage.keyboard.tint(n.midi, c[0], c[1], c[2], listen ? 0.8 : 0.3);
        }
        if (end < s) continue;
        const zf = Math.min(0, -(n.t - s) * v);
        const zb = -(end - s) * v;
        const open = n.hand === 'L' ? 1 : 0;
        stage.highway.pushNote(x, w, zf, zb, y, 0.18, c[0] * k, c[1] * k, c[2] * k, listen ? (sounding ? NOTE_STATE.held : NOTE_STATE.normal) : NOTE_STATE.ghost, 1, open);
        if (listen && sounding) stage.highway.setLane(n.midi, BLUE[0], BLUE[1], BLUE[2], 0.9);
        continue;
      }
      if (st === S.auto) continue;
      if (st === S.pending) {
        const zf = -(n.t - s) * v;
        const zb = -(end - s) * v;
        const late = zf > 0;
        const open = n.hand === 'L' ? 1 : 0;
        // A late note waits at the hit line, shortening into it: nothing is drawn past the double barline, where
        // it would run under the keys and show through a pressed one.
        const zfd = Math.min(0, zf);
        stage.highway.pushNote(x, w, zfd, Math.min(zb, zfd - 0.12), y, 0.2, c[0] * k, c[1] * k, c[2] * k, NOTE_STATE.normal, late ? Math.max(0.3, 1 - zf) : 1, open);
        if (showFingers && n.finger && zf > -46 && zf < 0.2) {
          // Fingering beside the head: right of a right-hand note, left of a left-hand one.
          const side = n.hand === 'R' ? 1 : -1;
          stage.fingers.push(String(n.finger), x + side * (w * 0.5 + 0.5), 0.35, zf - 0.35, 0.95, Math.min(1, (46 + zf) / 10));
        }
        const ahead = n.t - s;
        if (ahead < 1.2 && ahead > -0.1) stage.highway.setLane(n.midi, c[0], c[1], c[2], 0.95 * (1 - Math.max(0, ahead) / 1.2));
        if (ahead < 0.3 && ahead > -0.1) stage.keyboard.tint(n.midi, c[0], c[1], c[2], 0.22);
        if (this.holdAt !== null && Math.abs(n.t - this.holdAt) < 0.04) stage.keyboard.tint(n.midi, c[0], c[1], c[2], 0.55 + 0.25 * Math.sin(now / 90));
      } else if (st === S.hit) {
        const held = this.holding.includes(i);
        if (held && end > s) {
          const zb = -(end - s) * v;
          stage.highway.pushNote(x, w, 0, zb, y, 0.2, c[0] * k, c[1] * k, c[2] * k, NOTE_STATE.held, 1, n.hand === 'L' ? 1 : 0, false);
          stage.highway.setLane(n.midi, BLUE[0], BLUE[1], BLUE[2], 1);
        }
        // let go too soon: what was left of the note runs on in red
        if (this.short[i] && end > s) stage.highway.pushNote(x, w, 0, -(end - s) * v, y, 0.18, c[0], c[1], c[2], NOTE_STATE.missed, 0.85, 1);
        if (this.ctx.input.held.has(n.midi) && s < end + 0.1) stage.keyboard.tint(n.midi, c[0], c[1], c[2], 1);
      } else if (st === S.miss) {
        // A miss turns red at the hit line and runs into it, fading; it never travels on under the keys.
        const zf = -(n.t - s) * v;
        const zb = -(end - s) * v;
        const fade = Math.max(0, 1 - Math.max(0, zf) / 2.5);
        if (zb > -0.05 || fade <= 0) continue;
        stage.highway.pushNote(x, w, Math.min(0, zf), zb, y, 0.18, c[0], c[1], c[2], NOTE_STATE.missed, fade, 1);
      }
    }

    for (const [m, until] of this.wrongUntil) {
      if (now > until) this.wrongUntil.delete(m);
      else stage.keyboard.tint(m, RED[0], RED[1], RED[2], 0.7);
    }

    // pressed keys light their lanes
    for (const [m, vel] of this.ctx.input.held) {
      if (!L.inRange(m)) continue;
      stage.highway.setLane(m, BLUE[0], BLUE[1], BLUE[2], 0.35 + 0.4 * (vel / 127));
    }

    // beat lines (bars brighter)
    const bstart = lowerBound(this.clicks, s - 0.3, (c) => c.t);
    for (let i = bstart; i < this.clicks.length; i++) {
      const c = this.clicks[i];
      if (c.t > s + look) break;
      const z = -(c.t - s) * v;
      stage.highway.pushBeat(z, c.bar ? 0.9 : 0.32);
      if (c.bar && c.t >= -1e-3 && z < 0.3) {
        // Bar numbers in the left margin, as an edition prints them at each system.
        const bar = barNumber(this.song, lowerBound(this.bars, c.t - 1e-3, (t) => t));
        if (bar > 0) {
          // When the camera closes in on a few octaves the margin slides out of frame: a number half cut by the
          // screen edge, or drifting behind the title, is left out.
          const p = stage.project(this.tmp.set(L.startX - 0.75, 0.3, z - 0.2));
          const clear = p.x > 18 && !(p.x < window.innerWidth * 0.26 && p.y < window.innerHeight * 0.4);
          if (clear) stage.margin.push(String(bar), L.startX - 0.75, 0.3, z - 0.2, 0.85, Math.min(1, (look * v + z) / 10));
        }
      }
    }
    // Dynamics engraved in the margin where the piece changes level.
    for (const d of this.dynMarks) {
      if (d.t < s - 0.5 || d.t > s + look * 0.9) continue;
      const z = -(d.t - s) * v;
      stage.marks.push(d.glyph, L.startX - 1.6, 0.45, z, 1.7, Math.min(1, (look * v * 0.9 + z) / 10));
    }

    // The piece's pedalling in the right margin: Ped. where the foot goes down, the star where it comes up.
    for (const [d, u] of this.song.pedal ?? []) {
      if (u < s - 0.4) continue;
      if (d > s + look * 0.9) continue;
      const x = L.startX + L.width + 1.5;
      if (d > s - 0.4) stage.marks.push(PEDAL_DOWN, x, 0.45, -(d - s) * v, 1.5, Math.min(1, (look * v * 0.9 - (d - s) * v) / 10));
      if (u < s + look * 0.9) stage.marks.push(PEDAL_UP, x, 0.45, -(u - s) * v, 1.2, Math.min(1, (look * v * 0.9 - (u - s) * v) / 10));
    }

    // Chord names, over the notes and beside the title, where a player reads by them: over a band, from a chart, or
    // with the staff off. Elsewhere they are a guess from the notes, and a passing note can make it wrong.
    const symbols = !!this.song.backing || !!this.song.chart || !settings.get().staff;
    const labels = this.song.chordLabels;
    this.chordIdx = lowerBound(labels, s - 0.5, (l) => l.t);
    let shown = 0;
    let current: string | null = null;
    for (let i = this.chordIdx; i < labels.length && shown < 6; i++) {
      const lab = labels[i];
      if (lab.t > s + look * 0.8) break;
      const own = lab.noteIds.filter((id) => this.st[id] === S.pending || this.st[id] === S.hit).length;
      if (own < 2 && !listen) continue;
      const ids = lab.noteIds;
      let sx = 0;
      for (const id of ids) sx += L.x(this.notes[id].midi);
      const z = -(lab.t - s) * v;
      if (z > 0.5) continue;
      const fade = Math.min(1, (look * v * 0.8 + z) / 8);
      if (symbols) stage.labels.push(lab.name, sx / ids.length, 2.0, z, 1.0, fade);
      if (symbols && current === null && lab.t >= s - 0.3) current = lab.name;
      shown++;
    }

    // camera follows the part of the keyboard in use, as Rocksmith zooms the fretboard
    if (now - this.lastFocus > 120) {
      this.lastFocus = now;
      if (hi >= 0) stage.focus(lo, hi, 18);
    }
    stage.setEnergy(Math.min(1, this.streak / 40));
    if (scoreStrip.attached && settings.get().staff) {
      scoreStrip.draw({ song: this.song, s, state: this.stripState, short: this.stripShort, fingers: showFingers ? this.fingers : null, dynamics: this.dynMarks });
    }
    if (current !== this.lastChord) {
      this.lastChord = current;
      learnHud.set({ chord: current });
    }
  }

  private hud(s: number, now: number): void {
    if (now - this.hudAt < 66) return;
    this.hudAt = now;
    const hits = this.counts.perfect + this.counts.great + this.counts.good;
    const total = hits + this.counts.miss + this.wrongs;
    const cur = this.phraseAt(s);
    const countdown = this.running && s < this.countInUntil - 1e-3 ? Math.ceil((this.countInUntil - s) / this.song.beatDur - 1e-3) : null;
    learnHud.set({
      score: Math.round(this.score),
      streak: this.streak,
      bestStreak: this.bestStreak,
      mult: multiplier(this.streak),
      acc: total ? this.earned(hits, this.shorts) / total : 1,
      progress: Math.max(this.loopStart, Math.min(this.loopEnd, s)) / this.song.duration,
      current: cur,
      section: t(this.song.phrases[cur]?.name ?? ''),
      phrases: this.cells.map((c) => ({ ...c })),
      countdown,
    });
  }

  dispose(): void {
    window.clearInterval(this.timer);
    // A Riff Repeater loop has no end of its own: leaving it after at least one pass records the practice.
    if (!this.ended && this.cfg.loop && this.pass > 1 && !this.cfg.scaleRun && !this.cfg.coach && this.cfg.mode !== 'listen') {
      const prog = loadSong(this.song.id, this.cfg.hands);
      prog.plays++;
      prog.lastPlayed = Date.now();
      // the weak phrase, looped until it is clean at tempo, is no longer the one to mend
      const L = this.cfg.loop;
      if (prog.weakest !== undefined && L.from <= prog.weakest && L.to >= prog.weakest && this.lastPassAcc >= 0.95 && this.speed >= 0.99) prog.weakestAcc = this.lastPassAcc;
      saveSong(this.song.id, this.cfg.hands, prog);
      planDid({ kind: 'song', id: this.song.id, phrases: [L.from, L.to] });
    }
    this.running = false;
    this.finished = true;
    this.ctx.band.stopAll();
    this.ctx.band.onHit = null;
    this.ctx.piano.allOff(this.bus);
    this.ctx.stage.env.showBand(false);
    learnHud.set({ active: false, paused: false, banner: null, countdown: null, waiting: false });
  }
}
