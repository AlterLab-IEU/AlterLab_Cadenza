import type { ChordSym } from './theory';
import type { GrooveId } from '../audio/grooves';
import type { BandVoices } from '../audio/voices';

export type Hand = 'L' | 'R';
export type HandSel = 'both' | 'R' | 'L';

export interface Note {
  id: number;
  midi: number;
  /** Onset in seconds at 100% speed. */
  t: number;
  dur: number;
  vel: number;
  hand: Hand;
  phrase: number;
  /** Difficulty tier (0 = most essential). Levels are derived from tiers per hand selection. */
  tier: number;
  /** Suggested finger, 1 (thumb) to 5, from the fingering engine. */
  finger?: number;
  /** The written pitch when the note was moved by octaves to fit the player's keyboard; it sounds at this pitch. */
  sound?: number;
}

export interface Phrase {
  index: number;
  name: string;
  /** Phrases that share a group level up and down together, as repeated sections do in Rocksmith. */
  group: string;
  start: number;
  end: number;
}

export interface Meter {
  num: number;
  den: number;
}

export interface Beat {
  t: number;
  bar: boolean;
  barIndex: number;
  beatInBar: number;
}

/** A slur as printed: play the notes from the onset at `from` to the onset at `to` as one line. */
export interface Slur {
  hand: Hand;
  from: number;
  to: number;
}

export interface ChordMark {
  t: number;
  dur: number;
  chord: ChordSym;
}

export interface ChordLabel {
  t: number;
  name: string;
  noteIds: number[];
}

export interface Backing {
  style: GrooveId;
  chords: ChordMark[];
  drums: boolean;
  bass: boolean;
  pad: boolean;
  /** Seconds at which drums and bass enter (the pad plays from the top). */
  bandFrom: number;
  /** Stretches [from, to) in seconds where drums and bass rest: a breakdown. */
  rests?: [number, number][];
  /** Intensity envelope over song time, 0..1. */
  intensity: { t: number; v: number }[];
  /** Which instruments play the band parts (defaults: studio kit, electric bass, pad). */
  voices?: Partial<BandVoices>;
}

export interface Song {
  id: string;
  title: string;
  composer: string;
  credit: string;
  category: 'song' | 'classical' | 'jazz' | 'exercise' | 'imported';
  stars: number;
  description: string;
  bpm: number;
  meter: Meter;
  beatDur: number;
  barDur: number;
  notes: Note[];
  phrases: Phrase[];
  beats: Beat[];
  duration: number;
  keyName: string;
  /** Number of the first bar: 0 when the piece opens with a pickup (anacrusis), 1 otherwise. */
  barBase: number;
  /** The time signature as printed, when the notes are counted in another (a 12/8 piece counted in four beats). */
  writtenMeter?: Meter;
  /** Built in but not listed in the library. */
  hidden?: boolean;
  /** Bar numbers start again every this many bars (a set of exercises in one song); a bar that comes out as 0 has none. */
  barCycle?: number;
  /** Notes a third of two, one or half a beat long are engraved as triplets, with a 3 (a swung piece leaves this off). */
  tuplets?: boolean;
  backing?: Backing;
  /** A written chord chart for a piece without a band (the band's chart lives in `backing`). */
  chart?: Backing['chords'];
  /** Sustain pedal, [down, up] in seconds: notes the piano plays for you ring on until the pedal comes up. */
  pedal?: [number, number][];
  /** Slurs printed in the score, by time. */
  slurs?: Slur[];
  chordLabels: ChordLabel[];
  range: [number, number];
}

export const handOk = (sel: HandSel, h: Hand): boolean => sel === 'both' || sel === h;

/** When a note written to end at `end` stops sounding: at `end`, or when the pedal that holds it comes up. */
export function pedalledEnd(song: Pick<Song, 'pedal'>, end: number): number {
  for (const [d, u] of song.pedal ?? []) if (end > d && end < u) return u;
  return end;
}

/** Start times of the bars that are played: the closing barline at the end of the song is a beat, not a bar. */
/**
 * Where t falls on the beat grid, in beats from the first beat (fractional). The score's own clock: it advances one per
 * beat however the tempo changes, so spacing on a staff and note values can be read from it.
 */
export function beatPos(song: Pick<Song, 'beats' | 'beatDur'>, t: number): number {
  const b = song.beats;
  if (b.length === 0) return t / song.beatDur;
  if (t <= b[0].t) return (t - b[0].t) / (b.length > 1 ? b[1].t - b[0].t : song.beatDur);
  let lo = 0;
  let hi = b.length - 1;
  if (t >= b[hi].t) return hi + (t - b[hi].t) / (hi > 0 ? b[hi].t - b[hi - 1].t : song.beatDur);
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (b[mid].t <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - b[lo].t) / (b[hi].t - b[lo].t);
}

/** The time at beat position p (the inverse of beatPos). */
export function timeAtBeat(song: Pick<Song, 'beats' | 'beatDur'>, p: number): number {
  const b = song.beats;
  if (b.length < 2) return p * song.beatDur;
  if (p <= 0) return b[0].t + p * (b[1].t - b[0].t);
  const n = b.length - 1;
  if (p >= n) return b[n].t + (p - n) * (b[n].t - b[n - 1].t);
  const i = Math.floor(p);
  return b[i].t + (p - i) * (b[i + 1].t - b[i].t);
}

/** Seconds per beat at t (the song's beat length where the tempo never changes). */
export function beatLenAt(song: Pick<Song, 'beats' | 'beatDur'>, t: number): number {
  const p = Math.floor(beatPos(song, t));
  const b = song.beats;
  if (p >= 0 && p + 1 < b.length) return b[p + 1].t - b[p].t;
  return song.beatDur;
}

/** The index of the bar that t falls in (0 for the first bar, or the pickup). */
export function barIndexAt(song: Pick<Song, 'beats'>, t: number): number {
  let bar = 0;
  for (const b of song.beats) {
    if (b.t > t) break;
    if (b.bar) bar = b.barIndex;
  }
  return bar;
}

export function barStarts(song: Pick<Song, 'beats' | 'duration'>): number[] {
  return song.beats.filter((b) => b.bar && b.t < song.duration - 1e-3).map((b) => b.t);
}

export function intensityAt(b: Backing, t: number): number {
  const env = b.intensity;
  if (env.length === 0) return 0.5;
  let v = env[0].v;
  for (const p of env) {
    if (p.t <= t) v = p.v;
    else break;
  }
  return v;
}

export function chordAt(b: Backing, t: number): ChordSym | null {
  for (const c of b.chords) if (t >= c.t - 1e-6 && t < c.t + c.dur - 1e-6) return c.chord;
  return null;
}

/** The number printed over bar `index` (0-based in the beat grid). */
export const barNumber = (song: Pick<Song, 'barBase' | 'barCycle'>, index: number): number =>
  song.barCycle ? (index + song.barBase) % song.barCycle : index + song.barBase;
