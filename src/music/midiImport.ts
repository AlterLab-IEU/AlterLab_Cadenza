// Turn any Standard MIDI File into a playable Cadenza arrangement: pick the two hands, fit the range of the
// player's keyboard (Rocksmith+ transposes arrangements into the instrument's range the same way), lay the beat
// grid from the file's tempo map, cut phrases and group repeats so they level together.

import { Midi } from '@tonejs/midi';
import { assignTiers, computeChordLabels, groupPhrasesBySignature } from './difficulty';
import type { Beat, Hand, Note, Phrase, Song } from './song';
import { detectKey } from './theory';
import type { HandChoice } from '../core/midiStore';

interface RawNote {
  midi: number;
  t: number;
  dur: number;
  vel: number;
  hand: Hand;
  /** The written pitch of a note folded into the keyboard's range. */
  sound?: number;
}

function fitRange(notes: RawNote[], lo: number, hi: number): { shift: number; folded: number } {
  let bestShift = 0;
  let bestOut = Infinity;
  for (let k = -4; k <= 4; k++) {
    let out = 0;
    for (const n of notes) {
      const m = n.midi + 12 * k;
      if (m < lo || m > hi) out++;
    }
    if (out < bestOut || (out === bestOut && Math.abs(k) < Math.abs(bestShift))) {
      bestOut = out;
      bestShift = k;
    }
  }
  let folded = 0;
  for (const n of notes) {
    n.midi += 12 * bestShift;
    const written = n.midi;
    while (n.midi < lo) n.midi += 12;
    while (n.midi > hi) n.midi -= 12;
    if (n.midi !== written) {
      // you play the moved key, you hear the written pitch (as built-in pieces do)
      n.sound = written;
      folded++;
    }
  }
  return { shift: bestShift, folded };
}

export interface ImportReport {
  tracksUsed: string[];
  shiftOctaves: number;
  foldedNotes: number;
  droppedDuplicates: number;
  /** Pitched tracks in the file that were not used. */
  droppedTracks: number;
  /** Their names. */
  leftOut: string[];
}

export interface TrackInfo {
  /** Place among the file's pitched tracks: what a HandChoice refers to. */
  index: number;
  name: string;
  instrument: string;
  notes: number;
  low: number;
  high: number;
  /** Seconds of music in it. */
  length: number;
}

/** Check imported files and backups with the same parser, without building an arrangement for the backup preview. */
export function readMidi(buf: ArrayBuffer) {
  const midi = new Midi(buf);
  const tracks = midi.tracks.filter((t) => t.notes.length > 0 && t.channel !== 9 && !t.instrument.percussion);
  if (tracks.length === 0) throw new Error('This MIDI file has no pitched notes.');
  return { midi, tracks };
}

const nameOf = (t: { name: string; instrument: { name: string } }, i: number): string => t.name.trim() || `${t.instrument.name || 'Track'} ${i + 1}`;

/** The pitched tracks of a file, and which hand each would play if nobody said otherwise. */
export function midiTracks(buf: ArrayBuffer): { tracks: TrackInfo[]; suggested: HandChoice } {
  const { tracks } = readMidi(buf);
  const info = tracks.map((t, index) => {
    const ms = t.notes.map((n) => n.midi);
    return {
      index, name: nameOf(t, index), instrument: t.instrument.name, notes: ms.length, low: Math.min(...ms), high: Math.max(...ms),
      length: Math.max(...t.notes.map((n) => n.time + n.duration)),
    };
  });
  const order = tracks.map((t, i) => ({ i, piano: t.instrument.family === 'piano' ? 1 : 0, n: t.notes.length, mean: t.notes.reduce((s, x) => s + x.midi, 0) / t.notes.length }))
    .sort((a, b) => b.piano - a.piano || b.n - a.n);
  // two tracks of comparable size are the two hands, the higher one the right; otherwise one track holds both
  if (order.length >= 2 && order[1].n >= order[0].n * 0.15) {
    const [hi, lo] = order[0].mean >= order[1].mean ? [order[0], order[1]] : [order[1], order[0]];
    return { tracks: info, suggested: { right: [hi.i], left: [lo.i] } };
  }
  return { tracks: info, suggested: { right: [order[0].i], left: [order[0].i], split: 60 } };
}

/**
 * Keep the library copy at written pitch. Only callers requesting an explicitly fitted copy pass a range. `hands`
 * says which tracks each hand plays; a track given to both is split at `hands.split`.
 */
export function songFromMidi(buf: ArrayBuffer, fileName: string, range?: [number, number], hands?: HandChoice): { song: Song; report: ImportReport } {
  const { midi, tracks } = readMidi(buf);
  const valid = (c?: HandChoice): c is HandChoice => !!c && [...c.right, ...c.left].some((i) => i >= 0 && i < tracks.length);
  const choice = valid(hands) ? hands : midiTracks(buf).suggested;
  const raw: RawNote[] = [];
  const used: string[] = [];
  tracks.forEach((t, i) => {
    const r = choice.right.includes(i);
    const l = choice.left.includes(i);
    if (!r && !l) return;
    const split = choice.split ?? 60;
    for (const n of t.notes) raw.push({ midi: n.midi, t: n.time, dur: n.duration, vel: Math.round(n.velocity * 127), hand: r && l ? (n.midi >= split ? 'R' : 'L') : r ? 'R' : 'L' });
    used.push(nameOf(t, i));
  });
  raw.sort((a, b) => a.t - b.t || a.midi - b.midi);

  const { shift, folded } = range ? fitRange(raw, range[0], range[1]) : { shift: 0, folded: 0 };

  // Folding can stack two copies of a pitch at one onset: keep one.
  const dedup: RawNote[] = [];
  let dropped = 0;
  for (const n of raw) {
    const dup = dedup.find((d) => d.midi === n.midi && Math.abs(d.t - n.t) < 0.02);
    if (dup) {
      dup.dur = Math.max(dup.dur, n.dur);
      if (dup.sound !== undefined && n.sound === undefined) dup.sound = undefined;
      dropped++;
    } else dedup.push(n);
  }

  const header = midi.header;
  const bpm = header.tempos[0]?.bpm ?? 120;
  const ts = header.timeSignatures[0]?.timeSignature ?? [4, 4];
  const num = ts[0] || 4;
  const den = ts[1] || 4;
  const ppq = header.ppq || 480;
  const beatTicks = (ppq * 4) / den;
  const lastEnd = Math.max(...dedup.map((n) => n.t + n.dur));
  const beats: Beat[] = [];
  for (let k = 0; ; k++) {
    const t = header.ticksToSeconds(k * beatTicks);
    if (t > lastEnd + 2) break;
    beats.push({ t, bar: k % num === 0, barIndex: Math.floor(k / num), beatInBar: k % num });
    if (k > 20000) break;
  }
  const beatDur = beats.length > 1 ? beats[1].t - beats[0].t : 60 / bpm;
  const barDur = beatDur * num;
  const barStarts = beats.filter((b) => b.bar).map((b) => b.t);

  const barsPerPhrase = Math.max(1, Math.min(8, Math.round(8 / barDur)));
  const phrases: Phrase[] = [];
  const firstBar = Math.max(0, barStarts.findIndex((t, i) => (barStarts[i + 1] ?? Infinity) > dedup[0].t));
  for (let i = firstBar; i < barStarts.length - 1; i += barsPerPhrase) {
    const start = barStarts[i];
    if (start > lastEnd) break;
    const end = barStarts[Math.min(i + barsPerPhrase, barStarts.length - 1)];
    const index = phrases.length;
    phrases.push({ index, name: `Bars ${i + 1}–${Math.min(i + barsPerPhrase, barStarts.length - 1)}`, group: `g${index}`, start, end });
  }
  if (phrases.length === 0) phrases.push({ index: 0, name: 'All', group: 'g0', start: 0, end: lastEnd });

  const notes: Note[] = dedup.map((n, id) => {
    let phrase = phrases.length - 1;
    for (let i = 0; i < phrases.length; i++) {
      if (n.t >= phrases[i].start - 0.02 && n.t < phrases[i].end - 0.02) {
        phrase = i;
        break;
      }
    }
    const note: Note = { id, midi: n.midi, t: n.t, dur: Math.max(0.05, n.dur), vel: n.vel, hand: n.hand, phrase, tier: 0 };
    if (n.sound !== undefined) note.sound = n.sound;
    return note;
  });

  const hist = new Array(12).fill(0);
  for (const n of notes) hist[n.midi % 12] += n.dur;
  const key = detectKey(hist);

  const title = fileName.replace(/\.(mid|midi)$/i, '').replace(/[_-]+/g, ' ').trim() || 'Imported piece';
  const song: Song = {
    id: `midi-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${notes.length}`,
    title,
    composer: 'Imported file',
    credit: fileName,
    category: 'imported',
    stars: Math.min(5, Math.max(1, Math.round(notes.length / Math.max(1, lastEnd) / 1.6))),
    description: used.join(' + '),
    bpm: Math.round(bpm),
    meter: { num, den },
    beatDur,
    barDur,
    notes,
    phrases,
    beats,
    duration: lastEnd,
    keyName: key?.name ?? '',
    barBase: 1,
    chordLabels: [],
    range: [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))],
  };
  groupPhrasesBySignature(song);
  assignTiers(song);
  song.chordLabels = computeChordLabels(song);
  return { song, report: { tracksUsed: used, shiftOctaves: shift, foldedNotes: folded, droppedDuplicates: dropped, droppedTracks: tracks.length - used.length, leftOut: tracks.map(nameOf).filter((_, i) => !choice.right.includes(i) && !choice.left.includes(i)) } };
}
