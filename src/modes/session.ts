// Session Mode: jam with a band that follows you. Pick a key, a scale, a groove and your own instrument; the scale
// is marked on the keys in ink (each key of it ringed with its name or degree, the tonic filled), what you
// play streams away down the highway, and the band listens: your left hand steers the chords, your touch sets how
// hard they play, rests drop them to a breakdown, and a new key moves them with you. The tempo can be nudged while
// you play; it changes at the next bar line.

import type { GameCtx, ModeController } from '../game/context';
import type { NoteEvent } from '../input/hub';
import type { ActionId } from '../core/settings';
import { settings } from '../core/settings';
import { createStore } from '../core/store';
import { linRgb } from '../core/math';
import { PALETTE } from '../core/palette';
import { Ribbon } from '../game/ribbon';
import { SessionBrain, type BandState } from './sessionBrain';
import { GROOVES, type GrooveId } from '../audio/grooves';
import { SCALES, isBlack, pc, respell, type ChordSym, type RootSpeller, type ScaleId } from '../music/theory';
import { keyForScale, keySpeller, scaleTonicName } from '../music/keys';
import { scaleNotes, type MarkMode, type ScaleNote } from '../music/scaleMarks';
import type { KeyMark } from '../stage/keyboard3d';
import { LEAD_NAMES, type LeadId } from '../audio/live';
import type { DrumVoice } from '../audio/band';
import { BASS_NAMES, DEFAULT_VOICES, KEYS_NAMES, KIT_NAMES, type BandVoices } from '../audio/voices';
import { TakeRecorder, type Take } from '../core/takes';
import { pct, t as tr, tn } from '../core/i18n';
import { makeCall, scoreAnswer, type AnswerScore, type CallNote } from './trade';

export interface SessionConfig {
  key: number;
  scale: ScaleId;
  style: GrooveId;
  bpm: number;
  drums: boolean;
  bass: boolean;
  pad: boolean;
  followChords: boolean;
  followKey: boolean;
  followDynamics: boolean;
  /** The band's four slots: kit, bass, keys and a second comping instrument (or none). */
  voices: BandVoices;
  /** Trade with the band: its piano plays two bars, you answer in the next two. */
  trade?: boolean;
  /** The instrument your own keys play (the grand unless chosen). */
  instrument?: LeadId;
  /** How the scale is printed on the keys. */
  marks?: MarkMode;
}

/** Where the setup page keeps the last session's choices. */
export const SESSION_KEY = 'cadenza.session.v2';

/** Remember a choice made during a jam (your instrument, the marks) for the next setup. */
export function rememberSession(p: Partial<SessionConfig>): void {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const was = raw ? (JSON.parse(raw) as Partial<SessionConfig>) : {};
    localStorage.setItem(SESSION_KEY, JSON.stringify({ ...was, ...p }));
  } catch {
    /* storage full or off: the choice lasts for this jam */
  }
}

export const MARK_ORDER: MarkMode[] = ['names', 'degrees', 'wash'];

/** "Colour only": how much blue goes on a white key, on a sharp, and up the lane, by what the note is. */
const WASH = {
  scale: { white: 0.3, black: 0.5, lane: 0.07 },
  chord: { white: 0.54, black: 0.74, lane: 0.13 },
  tonic: { white: 0.84, black: 0.95, lane: 0.2 },
};
/** The same blue, lighter: on an inked sharp the pencil's own blue all but disappears. */
const WASH_BLACK = '#6f97dd';
/** A key you hold, over that wash: past the tonic's blue on a white key, near white on a sharp. */
const WASH_HELD = { white: '#16305e', black: '#d5e2fa' };

export const DEFAULT_SESSION: SessionConfig = {
  key: 9,
  scale: 'minPent',
  style: 'pop',
  bpm: 96,
  drums: true,
  bass: true,
  pad: true,
  followChords: true,
  followKey: false,
  followDynamics: true,
  voices: { ...DEFAULT_VOICES },
  instrument: 'grand',
  marks: 'names',
};

export interface SessionPreset {
  id: string;
  name: string;
  blurb: string;
  cfg: Partial<SessionConfig>;
}

/** One-touch bands, as Rocksmith's Session Mode offers: pick a band, then play. */
export const SESSION_PRESETS: SessionPreset[] = [
  {
    id: 'jazztrio',
    name: 'Jazz trio',
    blurb: 'Brushes, upright bass and electric piano on a ii-V-I in F. Swing it.',
    cfg: { key: 5, scale: 'major', style: 'swing', bpm: 132, drums: true, bass: true, pad: true, voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes', comp: 'none' } },
  },
  {
    id: 'organtrio',
    name: 'Organ trio',
    blurb: 'A B♭ jazz blues: organ through a rotor, archtop guitar on four, sticks on the ride.',
    cfg: { key: 10, scale: 'bebopDom', style: 'swing', bpm: 120, drums: true, bass: true, pad: true, voices: { kit: 'studio', bass: 'upright', keys: 'organ', comp: 'guitar' } },
  },
  {
    id: 'waltz',
    name: 'Jazz waltz',
    blurb: 'Three to the bar in D dorian, vibraphone and brushes.',
    cfg: { key: 2, scale: 'dorian', style: 'jazzwaltz', bpm: 150, drums: true, bass: true, pad: true, voices: { kit: 'brushes', bass: 'upright', keys: 'vibes', comp: 'none' } },
  },
  {
    id: 'bossa',
    name: 'Bossa',
    blurb: 'Cross-stick clave, upright bass, nylon-ish guitar and Rhodes in D dorian.',
    cfg: { key: 2, scale: 'dorian', style: 'bossa', bpm: 128, drums: true, bass: true, pad: true, voices: { kit: 'studio', bass: 'upright', keys: 'rhodes', comp: 'guitar' } },
  },
  {
    id: 'funk',
    name: 'Funk',
    blurb: 'Clavinet and guitar on the sixteenths, a drum machine and synth bass in E dorian.',
    cfg: { key: 4, scale: 'dorian', style: 'funk', bpm: 100, drums: true, bass: true, pad: true, voices: { kit: 'electronic', bass: 'synth', keys: 'clav', comp: 'guitar' } },
  },
  {
    id: 'lofi',
    name: 'Lo-fi',
    blurb: 'A lazy drum machine, upright bass and Wurlitzer in F major. Lay back.',
    cfg: { key: 5, scale: 'major', style: 'lofi', bpm: 78, drums: true, bass: true, pad: true, voices: { kit: 'electronic', bass: 'upright', keys: 'wurli', comp: 'none' } },
  },
  {
    id: 'pop',
    name: 'Pop band',
    blurb: 'Studio kit, electric bass and a synth pad in A minor pentatonic.',
    cfg: { key: 9, scale: 'minPent', style: 'pop', bpm: 96, drums: true, bass: true, pad: true, voices: { ...DEFAULT_VOICES } },
  },
  {
    id: 'trade',
    name: 'Trade with the band',
    blurb: 'A blues in A with brushes at an easy 100. The piano plays two bars, you answer two; each answer is read back.',
    cfg: { key: 9, scale: 'blues', style: 'swing', bpm: 100, drums: true, bass: true, pad: true, trade: true, voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes', comp: 'none' } },
  },
];

export interface SessionHud {
  active: boolean;
  keyName: string;
  scaleName: string;
  chord: string;
  chordSource: 'you' | 'band';
  state: BandState;
  intensity: number;
  bpm: number;
  bar: number;
  beat: number;
  inScale: number;
  style: string;
  muted: boolean;
  /** Beats per bar (3 for the jazz waltz). */
  beats: number;
  /** The band's line-up, for the HUD. */
  lineup: string;
  /** The chord coming next, spelled in the key. */
  next: string;
  /** Trading: whose turn, how many bars of it are left, and the last answer read back. */
  trade: { phase: 'call' | 'answer'; barsLeft: number; last: AnswerScore | null; count: number; avg: number } | null;
  /** The scale from its tonic up, spelled, with its degrees and the notes the band's chord holds now. */
  scale: (ScaleNote & { chord: boolean })[];
  /** A tempo asked for that starts at the next bar line (at the next call when trading). */
  pendingBpm: number | null;
  /** The groove's tempo range. */
  tempoRange: [number, number];
  /** Your instrument. */
  you: string;
  marks: MarkMode;
}

export const sessionHud = createStore<SessionHud>({
  active: false, keyName: '', scaleName: '', chord: '', chordSource: 'band', state: 'waiting', intensity: 0, bpm: 0,
  bar: 0, beat: 0, inScale: 1, style: '', muted: false, beats: 4, lineup: '', next: '', trade: null, scale: [],
  pendingBpm: null, tempoRange: [60, 160], you: '', marks: 'names',
});

/** Tempo steps for the - and = keys during a jam. */
export const TEMPO_STEP = 4;

/** How long a chord name stays on the highway after it sounds. */
const TRAIL_MS = 3200;

const PAD_DRUMS: Record<number, DrumVoice> = {
  36: 'kick', 37: 'rim', 38: 'snare', 39: 'clap', 40: 'snare', 41: 'tomLo', 42: 'hat', 43: 'tomLo', 44: 'hat',
  45: 'tomMid', 46: 'openhat', 47: 'tomMid', 48: 'tomHi', 49: 'crash', 50: 'tomHi', 51: 'ride',
};

export class SessionController implements ModeController {
  readonly kind = 'session';
  private brain: SessionBrain;
  private ribbon = new Ribbon();
  private timer: number;
  private start: number;
  private beatSec: number;
  private nextBeat = 0;
  private beatQueue: { at: number; bar: boolean; beat: number; barIndex: number }[] = [];
  private chordQueue: { at: number; name: string; you: boolean }[] = [];
  private bandQueue: { at: number; part: 'drums' | 'bass' | 'pad'; v: number }[] = [];
  private beatLines: { perf: number; bar: boolean }[] = [];
  private chordTrail: { perf: number; name: string; you: boolean }[] = [];
  private lastChord = '';
  private hudAt = 0;
  private muted = false;
  private recent: { perf: number; midi: number }[] = [];
  private colors: { inScale: [number, number, number]; out: [number, number, number]; root: [number, number, number]; chord: [number, number, number]; scale: [number, number, number]; washBlack: [number, number, number]; heldWhite: [number, number, number]; heldBlack: [number, number, number] };
  private bar = 0;
  private beat = 0;
  private barIndexNow = 0;
  // trading
  private call: { notes: CallNote[]; startAt: number; answerAt: number; endAt: number; endChord: ChordSym } | null = null;
  private answer: { t: number; midi: number }[] = [];
  private trades: AnswerScore[] = [];
  private lastAnswer: AnswerScore | null = null;
  private rnd = (() => {
    let x = 0x9e3779b9;
    return () => {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      return ((x >>> 0) % 100000) / 100000;
    };
  })();
  private bpb: number;
  private lineup: string;
  /** Notes played in this session (a lesson's jam counts once there has been some playing). */
  played = 0;
  /** Of those, the ones in the scale of the moment. */
  private playedInScale = 0;
  private firstNoteAt: number | null = null;
  private lastNoteAt = 0;
  /** The tempo now, and one asked for that starts at the next bar line. */
  bpm: number;
  private pendingBpm: number | null = null;
  private marks: MarkMode;
  /** What you play and the chords under it, in beats from the start: a tempo change does not move them. */
  private rec = new TakeRecorder();
  private chordLog: [number, string][] = [];
  private scaleCache: { id: string; notes: ScaleNote[] } = { id: '', notes: [] };

  constructor(private ctx: GameCtx, private cfg: SessionConfig) {
    this.brain = new SessionBrain({
      key: cfg.key, scale: cfg.scale, followChords: cfg.followChords, followKey: cfg.followKey, followDynamics: cfg.followDynamics, split: 60,
      style: cfg.style, steady: !!cfg.trade,
    });
    this.beatSec = 60 / cfg.bpm;
    this.bpm = cfg.bpm;
    this.marks = cfg.marks ?? 'names';
    this.bpb = GROOVES[cfg.style].beats ?? 4;
    const v = { ...DEFAULT_VOICES, ...cfg.voices };
    ctx.band.setVoices(v);
    this.lineup = [
      cfg.drums ? KIT_NAMES[v.kit] : null,
      cfg.bass ? BASS_NAMES[v.bass] : null,
      cfg.pad ? KEYS_NAMES[v.keys] : null,
      cfg.pad && v.comp !== 'none' ? KEYS_NAMES[v.comp] : null,
    ].filter((x): x is string => !!x).map((x) => tr(x)).join(' · ');
    this.start = ctx.eng.now + 0.25;
    const s = settings.get();
    // On the keys the scale is ink, the tonic filled; what you hold and the band's chord are blue pencil. Red is kept
    // for a mistake, and there are none in a jam: a key outside the scale is graphite.
    this.colors = { inScale: linRgb(s.rightColor, 1), out: linRgb(PALETTE.graphite, 1), root: linRgb(PALETTE.ink, 1), chord: linRgb(PALETTE.blue, 1), scale: linRgb(PALETTE.ink, 1), washBlack: linRgb(WASH_BLACK, 1), heldWhite: linRgb(WASH_HELD.white, 1), heldBlack: linRgb(WASH_HELD.black, 1) };
    ctx.band.onHit = (part, when, v) => this.bandQueue.push({ at: when, part, v });
    ctx.stage.env.showBand(true);
    ctx.stage.setCameraMode('session');
    ctx.stage.focusAll();
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.pushHud();
  }

  private schedule(): void {
    const eng = this.ctx.eng;
    const horizon = eng.now + 0.12;
    for (;;) {
      const idx = this.nextBeat;
      // a new tempo starts on a bar line (on a call's first bar when trading), the grid re-anchored there
      if (idx % this.bpb === 0) this.applyTempo(idx);
      const at = this.start + idx * this.beatSec;
      if (at >= horizon) break;
      this.nextBeat++;
      const barIndex = Math.floor(idx / this.bpb);
      const beatInBar = idx % this.bpb;
      const band = this.ctx.band;
      if (beatInBar === 0 && this.cfg.trade && barIndex % 4 === 0) this.startCall(at, barIndex);
      if (beatInBar === 0) {
        const d = this.brain.decideBar(at, this.beatSec * this.bpb, barIndex);
        if (d.keyChange) {
          this.ctx.toast(tr('The band moves to {key}', { key: d.keyChange.name }));
          this.ctx.sfx.levelUp();
        }
        if (!this.muted) {
          if (d.state === 'playing') {
            band.scheduleBar({ start: at, beatSec: this.beatSec, style: this.cfg.style, intensity: d.intensity, chords: [null, null, null, null], drums: this.cfg.drums, bass: false, pad: false, fill: d.fill, crash: d.crash });
          } else if (d.state === 'breakdown' && this.cfg.drums) {
            band.scheduleBar({ start: at, beatSec: this.beatSec, style: this.cfg.style, intensity: 0.08, chords: [null, null, null, null], drums: true, bass: false, pad: false, fill: false, crash: false });
          } else if (this.cfg.drums) {
            // Waiting: the hi-hat keeps the time (on two and four in swing, every beat otherwise).
            const swing = GROOVES[this.cfg.style].feel === 'swing8';
            for (let k = 0; k < this.bpb; k++) {
              if (swing && k % 2 === 0) continue;
              band.drum('hat', at + k * this.beatSec, k === 0 ? 0.32 : 0.22);
            }
          }
        }
      }
      const chord = this.brain.chordForBeat(at, this.beatSec, barIndex, beatInBar);
      if (!this.muted) {
        const st = this.brain.state;
        band.scheduleBeat({
          start: at, beatSec: this.beatSec, style: this.cfg.style, intensity: this.brain.intensity, chord, beat: beatInBar,
          bass: this.cfg.bass && st === 'playing', pad: this.cfg.pad && st !== 'waiting',
          next: this.brain.peekChord(barIndex, beatInBar),
        });
      }
      this.beatQueue.push({ at, bar: beatInBar === 0, beat: beatInBar, barIndex });
      if (this.chordLog.at(-1)?.[1] !== chord.name) this.chordLog.push([idx, chord.name]);
      const shown = this.inKey(chord);
      if (shown !== this.lastChord) {
        this.lastChord = shown;
        this.chordQueue.push({ at, name: shown, you: this.brain.chordSource === 'you' });
      }
    }
  }

  private applyTempo(idx: number): void {
    if (this.pendingBpm === null) return;
    if (this.cfg.trade && (idx / this.bpb) % 4 !== 0) return;
    const at = this.start + idx * this.beatSec;
    const next = 60 / this.pendingBpm;
    this.start = at - idx * next;
    this.beatSec = next;
    this.bpm = this.pendingBpm;
    this.pendingBpm = null;
  }

  /** Ask for a new tempo (clamped to the groove's range); it starts at the next bar line. */
  setTempo(bpm: number): void {
    const [lo, hi] = GROOVES[this.cfg.style].tempo;
    const b = Math.round(Math.max(lo, Math.min(hi, bpm)));
    this.pendingBpm = b === this.bpm ? null : b;
    this.pushHud();
  }

  nudgeTempo(dir: 1 | -1): void {
    this.setTempo((this.pendingBpm ?? this.bpm) + dir * TEMPO_STEP);
  }

  /** Cycle what the keys show: note names, degrees, the colour alone. */
  cycleMarks(): MarkMode {
    this.marks = MARK_ORDER[(MARK_ORDER.indexOf(this.marks) + 1) % MARK_ORDER.length];
    this.pushHud();
    return this.marks;
  }

  get markMode(): MarkMode {
    return this.marks;
  }

  /** The HUD names your instrument; the game switches the sound itself. */
  setInstrument(id: LeadId): void {
    this.cfg = { ...this.cfg, instrument: id };
    this.pushHud();
  }

  /** The scale of the moment (it moves when the band follows you to a new key), spelled, cached per key and scale. */
  private scaleNow(): ScaleNote[] {
    const id = `${this.brain.cfg.key}:${this.brain.cfg.scale}`;
    if (id !== this.scaleCache.id) this.scaleCache = { id, notes: scaleNotes(this.brain.cfg.key, this.brain.cfg.scale) };
    return this.scaleCache.notes;
  }

  /** Score the last answer, then schedule the band's next two-bar call on the assist piano. */
  private startCall(at: number, barIndex: number): void {
    if (this.call) this.finishAnswer();
    const scale = [...this.brain.scalePcs];
    const keyPc = pc(this.brain.cfg.key);
    const center = 60 + ((keyPc + 12 - 0) % 12) + (keyPc > 5 ? 0 : 12);
    const notes = makeCall({
      chordAt: (bar, beat) => this.brain.progressionChord(barIndex + bar, beat),
      bpb: this.bpb,
      scale,
      center,
      swung: GROOVES[this.cfg.style].feel === 'swing8',
      rnd: this.rnd,
    });
    for (const n of notes) this.ctx.piano.noteOn(n.midi, 84, 'assist', at + n.beat * this.beatSec, n.dur * this.beatSec);
    const barSec = this.bpb * this.beatSec;
    this.call = { notes, startAt: at, answerAt: at + 2 * barSec, endAt: at + 4 * barSec, endChord: this.brain.progressionChord(barIndex + 3, this.bpb - 1) };
    this.answer = [];
  }

  private finishAnswer(): void {
    const c = this.call;
    if (!c) return;
    const scale = [...this.brain.scalePcs];
    const ans = this.answer.map((a) => ({ beat: (a.t - c.answerAt) / this.beatSec, midi: a.midi }));
    const sc = scoreAnswer(c.notes, ans, scale, c.endChord);
    this.lastAnswer = sc;
    if (sc.notes > 0) this.trades.push(sc);
    if (sc.score >= 85) this.ctx.sfx.levelUp();
    this.call = null;
  }

  /**
   * What to say when the session ends: how long you played, how many notes and how many of them in the scale, and
   * the trades answered with their average. Nothing if nothing was played.
   */
  summary(): string | null {
    if (this.cfg.trade && this.call && this.answer.length) this.finishAnswer();
    if (this.played === 0 || this.firstNoteAt === null) return null;
    const secs = Math.max(1, Math.round(this.lastNoteAt - this.firstNoteAt));
    const time = secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : tr('{n} s', { n: secs });
    const parts = [tr('Jammed {time}', { time }), tn(this.played, '{n} note, {pct} in the scale', '{n} notes, {pct} in the scale', { pct: pct(this.playedInScale / this.played) })];
    const n = this.trades.length;
    if (n > 0) {
      const avg = Math.round(this.trades.reduce((a, t) => a + t.score, 0) / n);
      parts.push(tn(n, '{n} answer traded, average {avg} of 100', '{n} answers traded, average {avg} of 100', { avg }));
    }
    return parts.join(' · ');
  }

  private beatAt(perf: number): number {
    return (this.ctx.eng.heardAt(perf) - settings.get().calibrationMs / 1000 - this.start) / this.beatSec;
  }

  /** The jam so far, to hear back with the band. Null when there is too little of it. */
  take(): Take | null {
    if (this.played < 8) return null;
    const beat = 60 / this.bpm;
    const end = Math.ceil(this.nextBeat / this.bpb) * this.bpb;
    const ev = this.rec.events(end);
    const last = Math.min(end, Math.ceil((Math.max(...ev.notes.map(([b, d]) => b + d)) + 1) / this.bpb) * this.bpb);
    const first = Math.max(0, Math.floor(Math.max(0, ev.notes[0][0]) / this.bpb) * this.bpb);
    const at = Date.now();
    const sec = (b: number) => Math.round((b - first) * beat * 1000) / 1000;
    const chords = this.chordLog.map(([b, name], i): [number, number, string] => [b, (this.chordLog[i + 1]?.[0] ?? last) - b, name]).filter(([b, d]) => b + d > first && b < last);
    return {
      id: `take-${at.toString(36)}`, kind: 'session', songId: null, title: `${GROOVES[this.cfg.style].name}, ${scaleTonicName(this.brain.cfg.key, this.brain.cfg.scale)} ${SCALES[this.brain.cfg.scale].name}`,
      hands: 'both', at, speed: 1, bpm: this.bpm, from: 0, to: sec(last), accuracy: null,
      notes: ev.notes.map(([b, d, m, v]) => [Math.max(0, sec(b)), Math.round(d * beat * 1000) / 1000, m, v]),
      pedal: ev.pedal.map(([d, u]) => [Math.max(0, sec(d)), sec(u)]),
      band: {
        beatsPerBar: this.bpb, style: this.cfg.style, voices: this.cfg.voices, key: keyForScale(this.brain.cfg.key, this.brain.cfg.scale).name,
        chords: chords.map(([b, d, name]) => [Math.max(0, sec(b)), Math.round((Math.min(b + d, last) - Math.max(b, first)) * beat * 1000) / 1000, name]),
      },
    };
  }

  pedal(down: boolean, perf: number = performance.now()): void {
    this.rec.pedal(down, this.beatAt(perf));
  }

  noteOn(e: NoteEvent): void {
    this.played++;
    this.rec.noteOn(e.midi, e.vel, this.beatAt(e.perf));
    const t = this.ctx.eng.heardAt(e.perf);
    this.firstNoteAt ??= t;
    this.lastNoteAt = t;
    if (this.brain.scalePcs.has(pc(e.midi))) this.playedInScale++;
    this.brain.noteOn(t, e.midi, e.vel);
    // an answer counts from a little before its first beat to the end of its second bar
    if (this.call && t >= this.call.answerAt - 0.12 && t < this.call.endAt - 0.05) this.answer.push({ t, midi: e.midi });
    const set = this.brain.scalePcs;
    const root = pc(e.midi) === pc(this.brain.cfg.key);
    const c = root ? this.colors.root : set.has(pc(e.midi)) ? this.colors.inScale : this.colors.out;
    this.ribbon.add(e.midi, e.perf, e.vel, c);
    this.recent.push({ perf: e.perf, midi: e.midi });
    if (this.recent.length > 64) this.recent.shift();
    const L = this.ctx.stage.layout;
    if (L.inRange(e.midi)) this.ctx.stage.fx.burst(L.x(e.midi), 0.5, 0.05, c, 8 + Math.round(e.vel / 10), 0.5 + e.vel / 200);
  }

  noteOff(e: NoteEvent): void {
    this.brain.noteOff(e.midi);
    this.rec.noteOff(e.midi, this.beatAt(e.perf));
    this.ribbon.release(e.midi, e.perf);
  }

  pad(p: number, vel: number): void {
    const v = PAD_DRUMS[p];
    if (v) this.ctx.band.drum(v, 0, vel / 127);
  }

  action(a: ActionId, value: number): void {
    if (a === 'bandIntensity') this.brain.manualIntensity = value;
    if (a === 'pause') {
      this.muted = !this.muted;
      if (this.muted) this.ctx.band.stopAll();
      this.pushHud();
    }
  }

  toggleMute(): void {
    this.action('pause', 0);
  }

  private speller: RootSpeller | null = null;
  private spellerFor = '';
  /** A chord's name spelled in the session's key: E♭7 and A♭ in B♭, G♯m and D♯ in E. */
  private inKey(ch: ChordSym): string {
    const id = `${this.brain.cfg.key}:${this.brain.cfg.scale}`;
    if (id !== this.spellerFor || !this.speller) {
      this.speller = keySpeller(keyForScale(this.brain.cfg.key, this.brain.cfg.scale));
      this.spellerFor = id;
    }
    return respell(ch, this.speller).name;
  }

  private pushHud(): void {
    const ch = this.brain.chord;
    sessionHud.set({
      active: true,
      keyName: scaleTonicName(this.brain.cfg.key, this.brain.cfg.scale),
      scaleName: SCALES[this.brain.cfg.scale].name,
      chord: this.inKey(ch),
      chordSource: this.brain.chordSource,
      state: this.brain.state,
      intensity: this.brain.intensity,
      bpm: this.bpm,
      bar: this.bar,
      beat: this.beat,
      inScale: this.brain.inScale(),
      style: GROOVES[this.cfg.style].name,
      muted: this.muted,
      beats: this.bpb,
      lineup: this.lineup,
      next: this.inKey(this.brain.chordSource === 'you' ? this.brain.chord : this.brain.progressionChord(this.barIndexNow + 1, 0)),
      trade: this.cfg.trade ? this.tradeHud() : null,
      scale: this.scaleNow().map((n) => ({ ...n, chord: ch.tones.some((t) => pc(t) === n.pc) })),
      pendingBpm: this.pendingBpm,
      tempoRange: GROOVES[this.cfg.style].tempo,
      you: LEAD_NAMES[this.cfg.instrument ?? 'grand'],
      marks: this.marks,
    });
  }

  private tradeHud(): SessionHud['trade'] {
    const heard = this.ctx.eng.heardAt(performance.now());
    const c = this.call;
    const barSec = this.bpb * this.beatSec;
    let phase: 'call' | 'answer' = 'call';
    let barsLeft = 2;
    if (c) {
      if (heard >= c.answerAt) {
        phase = 'answer';
        barsLeft = Math.max(1, Math.ceil((c.endAt - heard) / barSec - 1e-6));
      } else barsLeft = Math.max(1, Math.ceil((c.answerAt - heard) / barSec - 1e-6));
    }
    const n = this.trades.length;
    return { phase, barsLeft, last: this.lastAnswer, count: n, avg: n ? Math.round(this.trades.reduce((a, t) => a + t.score, 0) / n) : 0 };
  }

  update(dt: number, now: number): void {
    const { stage, eng } = this.ctx;
    eng.refresh();
    const heard = eng.heardAt(now);
    while (this.beatQueue.length && this.beatQueue[0].at <= heard) {
      const b = this.beatQueue.shift()!;
      stage.beat(b.bar ? 1 : 0.5);
      this.beatLines.push({ perf: now, bar: b.bar });
      this.beat = b.beat + 1;
      this.barIndexNow = b.barIndex;
      if (b.bar) this.bar++;
    }
    while (this.chordQueue.length && this.chordQueue[0].at <= heard) {
      const c = this.chordQueue.shift()!;
      this.chordTrail.push({ perf: now, name: c.name, you: c.you });
    }
    this.bandQueue.sort((a, b) => a.at - b.at);
    while (this.bandQueue.length && this.bandQueue[0].at <= heard) {
      const h = this.bandQueue.shift()!;
      stage.env.bandHit(h.part, h.v);
    }

    const speed = settings.get().noteSpeed * 0.85;
    this.ribbon.draw(stage, now, speed);
    this.beatLines = this.beatLines.filter((b) => now - b.perf < 6000);
    for (const b of this.beatLines) stage.highway.pushBeat(-((now - b.perf) / 1000) * speed, b.bar ? 0.85 : 0.3);
    // A chord's name drifts up the page and is gone before it reaches the chord printed at the top of the screen.
    this.chordTrail = this.chordTrail.filter((c) => now - c.perf < TRAIL_MS);
    for (const c of this.chordTrail) {
      const z = -((now - c.perf) / 1000) * speed - 1;
      stage.labels.push(c.name, 0, 3.4, z, 1.6, Math.max(0, 1 - (now - c.perf) / TRAIL_MS), c.you ? PALETTE.blue : PALETTE.ink);
    }

    // The scale lives on the keys and the lanes, in ink: every key of it lightly hatched and ringed
    // with its name or degree, the tonic filled. The band's chord is underlined in blue pencil (the safest places to
    // land) and washes its lanes blue; a key you hold is blue pencil in the scale and graphite outside it. With the
    // names off ("Colour only") the keys of the scale are washed blue instead.
    const L = stage.layout;
    const set = this.brain.scalePcs;
    const rootPc = pc(this.brain.cfg.key);
    const tones = new Set(this.brain.chord.tones.map((t) => pc(t)));
    const mark = this.colors.scale;
    const bl = this.colors.chord;
    const byPc = new Map(this.scaleNow().map((n) => [n.pc, n]));
    const marks: KeyMark[] = [];
    for (const k of L.keys) {
      const p = pc(k.midi);
      const note = byPc.get(p);
      if (tones.has(p)) stage.highway.setLane(k.midi, bl[0], bl[1], bl[2], 0.1);
      if (!note) continue;
      const tonic = p === rootPc;
      if (this.marks === 'wash') {
        // no names: the key itself is coloured. Pale blue for the scale, deeper for the chord of the moment, deepest
        // for the tonic; a sharp needs more of it to show over the ink.
        const depth = tonic ? WASH.tonic : tones.has(p) ? WASH.chord : WASH.scale;
        const c = k.black ? this.colors.washBlack : bl;
        stage.keyboard.tint(k.midi, c[0], c[1], c[2], k.black ? depth.black : depth.white, true);
        stage.highway.setLane(k.midi, bl[0], bl[1], bl[2], depth.lane);
        continue;
      }
      stage.highway.setLane(k.midi, mark[0], mark[1], mark[2], tonic ? 0.12 : 0.05);
      stage.keyboard.tint(k.midi, mark[0], mark[1], mark[2], tonic ? 0.5 : 0.22);
      marks.push({ midi: k.midi, text: this.marks === 'names' ? note.name : note.degree, style: tonic ? 'tonic' : 'scale', inChord: tones.has(p) });
    }
    stage.keyboard.setMarks(marks);
    for (const [m, vel] of this.ctx.input.held) {
      if (!L.inRange(m)) continue;
      const c = set.has(pc(m)) ? bl : this.colors.out;
      if (this.marks === 'wash' && c === bl) {
        const h = isBlack(m) ? this.colors.heldBlack : this.colors.heldWhite;
        stage.keyboard.tint(m, h[0], h[1], h[2], 1, true);
      } else stage.keyboard.tint(m, c[0], c[1], c[2], 1);
      stage.highway.setLane(m, c[0], c[1], c[2], 0.5 + 0.5 * (vel / 127));
    }

    this.recent = this.recent.filter((r) => now - r.perf < 5000);
    if (this.recent.length >= 3) {
      const ms = this.recent.map((r) => r.midi);
      stage.focus(Math.min(...ms) - 4, Math.max(...ms) + 4, 26);
    } else stage.focusAll();
    stage.setEnergy(this.brain.state === 'playing' ? this.brain.intensity : 0.1);

    if (now - this.hudAt > 100) {
      this.hudAt = now;
      this.pushHud();
    }
    void dt;
  }

  dispose(): void {
    window.clearInterval(this.timer);
    this.ctx.band.stopAll();
    this.ctx.band.onHit = null;
    this.ctx.band.setVoices(undefined);
    this.ctx.stage.env.showBand(false);
    this.ctx.stage.keyboard.setMarks(null);
    sessionHud.set({ active: false });
  }
}
