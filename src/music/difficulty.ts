// Dynamic difficulty data, modelled on how Rocksmith arrangements are built: every phrase carries a ladder of
// levels, the lowest showing a sketch of the part (strong-beat melody), each step adding notes until the full
// arrangement. Here the ladder is generated from the notes: tiers are assigned once per song, then compressed
// into per-phrase levels for whichever hands the player chose.

import { detectChord, respell } from './theory';
import { keySpeller, parseKey } from './keys';
import type { HandSel, Note, Song } from './song';
import { barIndexAt, beatLenAt, handOk } from './song';

export const TIER = {
  MELODY_CORE: 0,
  MELODY_MID: 1,
  MELODY_ALL: 2,
  BASS_STRONG: 3,
  BASS_ALL: 4,
  RH_INNER: 5,
  LH_INNER: 6,
} as const;

const ONSET_TOL = 0.035;

/** 4 = downbeat, 3 = strong beat, 2 = beat, 1 = half beat, 0 = anything finer. */
export function metricStrength(song: Song, t: number): number {
  const beats = song.beats;
  if (beats.length === 0) return 0;
  let lo = 0;
  let hi = beats.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (beats[mid].t <= t + ONSET_TOL) lo = mid;
    else hi = mid - 1;
  }
  const b = beats[lo];
  const next = beats[lo + 1];
  const len = next ? next.t - b.t : song.beatDur;
  if (Math.abs(t - b.t) < ONSET_TOL) {
    if (b.bar) return 4;
    const n = song.meter.num;
    if (n >= 4 && n % 2 === 0 && b.beatInBar === n / 2) return 3;
    return 2;
  }
  const frac = (t - b.t) / len;
  if (Math.abs(frac - 0.5) < ONSET_TOL / Math.max(len, 0.05)) return 1;
  return 0;
}

interface Cluster {
  t: number;
  notes: Note[];
}

function clustersOf(notes: Note[]): Cluster[] {
  const out: Cluster[] = [];
  for (const n of notes) {
    const last = out[out.length - 1];
    if (last && Math.abs(n.t - last.t) < ONSET_TOL) last.notes.push(n);
    else out.push({ t: n.t, notes: [n] });
  }
  return out;
}

/** Assign tiers to every note. Notes must be sorted by time and carry phrase indices. */
export function assignTiers(song: Song): void {
  const byPhrase = new Map<number, Note[]>();
  for (const n of song.notes) {
    const list = byPhrase.get(n.phrase) ?? [];
    list.push(n);
    byPhrase.set(n.phrase, list);
  }
  for (const [, notes] of byPhrase) {
    const rh = clustersOf(notes.filter((n) => n.hand === 'R'));
    const lh = clustersOf(notes.filter((n) => n.hand === 'L'));

    // Right hand: the top voice is the melody. Rank its onsets by importance.
    const tops: { note: Note; imp: number; bar: number }[] = [];
    rh.forEach((c, i) => {
      const sorted = [...c.notes].sort((a, b) => b.midi - a.midi);
      const top = sorted[0];
      for (const inner of sorted.slice(1)) inner.tier = TIER.RH_INNER;
      const prev = rh[i - 1]?.notes.reduce((a, b) => (a.midi > b.midi ? a : b));
      const next = rh[i + 1]?.notes.reduce((a, b) => (a.midi > b.midi ? a : b));
      const peak = (!prev || top.midi >= prev.midi) && (!next || top.midi >= next.midi) ? 0.3 : 0;
      const strength = metricStrength(song, top.t);
      const durBeats = Math.min(top.dur / beatLenAt(song, top.t), 2);
      const imp = strength + durBeats * 0.8 + (i === 0 ? 1.5 : 0) + peak;
      const bar = barIndexAt(song, top.t + ONSET_TOL);
      tops.push({ note: top, imp, bar });
    });
    if (tops.length <= 3) {
      for (const t of tops) t.note.tier = TIER.MELODY_CORE;
    } else {
      const ranked = [...tops].sort((a, b) => b.imp - a.imp || a.note.t - b.note.t);
      ranked.forEach((t, r) => {
        const q = r / (ranked.length - 1);
        t.note.tier = q <= 0.38 ? TIER.MELODY_CORE : q <= 0.7 ? TIER.MELODY_MID : TIER.MELODY_ALL;
      });
      // Every bar keeps at least its most important melody note at the lowest level.
      const bestInBar = new Map<number, { note: Note; imp: number }>();
      for (const t of tops) {
        const b = bestInBar.get(t.bar);
        if (!b || t.imp > b.imp) bestInBar.set(t.bar, t);
      }
      for (const [, b] of bestInBar) b.note.tier = TIER.MELODY_CORE;
    }

    // Left hand: the lowest note is the bass; strong-beat bass comes first.
    lh.forEach((c, i) => {
      const sorted = [...c.notes].sort((a, b) => a.midi - b.midi);
      const bass = sorted[0];
      const s = metricStrength(song, bass.t);
      bass.tier = s >= 3 || i === 0 ? TIER.BASS_STRONG : TIER.BASS_ALL;
      for (const inner of sorted.slice(1)) inner.tier = TIER.LH_INNER;
    });
  }
}

export interface LevelMap {
  /** Per note: its level for this hand selection, or -1 when the note belongs to the other hand. */
  level: Int8Array;
  /** Per phrase: the highest level (0 when the phrase has one tier or no notes for these hands). */
  maxLevel: number[];
  /** Per phrase: how many notes the player owns at full difficulty. */
  fullCount: number[];
}

/** Compress tiers into contiguous per-phrase levels for the chosen hands. */
export function computeLevels(song: Song, hands: HandSel): LevelMap {
  const level = new Int8Array(song.notes.length).fill(-1);
  const maxLevel: number[] = [];
  const fullCount: number[] = [];
  const byPhrase: number[][] = song.phrases.map(() => []);
  song.notes.forEach((n, i) => {
    if (handOk(hands, n.hand)) byPhrase[n.phrase]?.push(i);
  });
  byPhrase.forEach((idxs, p) => {
    const tiers = [...new Set(idxs.map((i) => song.notes[i].tier))].sort((a, b) => a - b);
    const map = new Map(tiers.map((t, k) => [t, k]));
    for (const i of idxs) level[i] = map.get(song.notes[i].tier) ?? 0;
    maxLevel[p] = Math.max(0, tiers.length - 1);
    fullCount[p] = idxs.length;
  });
  return { level, maxLevel, fullCount };
}

/** Chord symbols to float over the highway for clusters of three or more pitch classes. */
export function computeChordLabels(song: Song): Song['chordLabels'] {
  const out: Song['chordLabels'] = [];
  const clusters = clustersOf(song.notes);
  // A piece with a written chord chart names its chords from the chart: a jazz left hand plays only the third and
  // the seventh (the bass has the root), and guessing a chord from those two and a melody note gives wrong names.
  const chart = song.backing?.chords ?? song.chart ?? [];
  const charted = (t: number) => {
    for (let i = chart.length - 1; i >= 0; i--) if (chart[i].t <= t + 0.06) return t < chart[i].t + chart[i].dur + 0.06 ? chart[i].chord.name : null;
    return null;
  };
  let lastName = '';
  // chord names spelled in the piece's key: G♯ and D♯ in C♯ minor, not A♭ and E♭
  const key = song.keyName ? parseKey(song.keyName) : null;
  const speller = key ? keySpeller(key) : null;
  let from = 0; // the first note that can still be held under this onset
  for (const c of clusters) {
    let name: string | null = null;
    if (chart.length) {
      if (c.notes.length < 2 || !c.notes.some((n) => n.hand === 'L')) continue;
      name = charted(c.t);
    } else {
      // A bass note struck earlier and still held under this onset belongs to the chord (Satie's left hand plays
      // the bass on one and the chord on two).
      const low = Math.min(...c.notes.map((n) => n.midi));
      while (from < song.notes.length && song.notes[from].t <= c.t - song.barDur) from++;
      let bass: Note | null = null;
      for (let i = from; i < song.notes.length && song.notes[i].t < c.t - 0.02; i++) {
        const n = song.notes[i];
        if (n.t + n.dur > c.t + 0.05 && n.midi < low && (!bass || n.midi < bass.midi)) bass = n;
      }
      const pitches = c.notes.map((n) => n.midi).concat(bass ? [bass.midi] : []);
      if (pitches.length < 3) continue;
      const ch = detectChord(pitches, 4.5);
      name = ch ? (speller ? respell(ch, speller).name : ch.name) : null;
    }
    if (!name) continue;
    if (name === lastName && out.length && c.t - out[out.length - 1].t < song.barDur * 1.01) continue;
    lastName = name;
    out.push({ t: c.t, name, noteIds: c.notes.map((n) => n.id) });
  }
  return out;
}

/**
 * Give repeated phrases the same group so they level together. The signature is the phrase's notes relative to
 * its start, quantized to a 48th of a beat.
 */
export function groupPhrasesBySignature(song: Song): void {
  const sigToGroup = new Map<string, string>();
  for (const p of song.phrases) {
    const notes = song.notes.filter((n) => n.phrase === p.index);
    const q = song.beatDur / 12;
    const sig = notes.map((n) => `${Math.round((n.t - p.start) / q)}:${n.midi}`).join(',');
    const existing = sigToGroup.get(sig);
    if (existing) p.group = existing;
    else sigToGroup.set(sig, p.group);
  }
}
