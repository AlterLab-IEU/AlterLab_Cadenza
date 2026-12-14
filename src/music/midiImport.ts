// Turn any Standard MIDI File into a playable Cadenza arrangement: pick the two hands, fit the range of the
// player's keyboard (Rocksmith+ transposes arrangements into the instrument's range the same way), lay the beat
// grid from the file's tempo map, cut phrases and group repeats so they level together.

import { Midi } from '@tonejs/midi';
import { assignTiers, computeChordLabels, groupPhrasesBySignature } from './difficulty';
import type { Beat, Hand, Note, Phrase, Song } from './song';
import { detectKey } from './theory';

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
  /** Pitched tracks in the file that were not used (two tracks become the two hands). */
  droppedTracks: number;
}

/** Check imported files and backups with the same parser, without building an arrangement for the backup preview. */
export function readMidi(buf: ArrayBuffer) {
  const midi = new Midi(buf);
  const tracks = midi.tracks.filter((t) => t.notes.length > 0 && t.channel !== 9 && !t.instrument.percussion);
  if (tracks.length === 0) throw new Error('This MIDI file has no pitched notes.');
  return { midi, tracks };
}

/** Keep the library copy at written pitch. Only callers requesting an explicitly fitted copy pass a range. */
export function songFromMidi(buf: ArrayBuffer, fileName: string, range?: [number, number]): { song: Song; report: ImportReport } {
  const { midi, tracks } = readMidi(buf);
  const ranked = [...tracks].sort((a, b) => {
    const pa = a.instrument.family === 'piano' ? 1 : 0;
    const pb = b.instrument.family === 'piano' ? 1 : 0;
    return pb - pa || b.notes.length - a.notes.length;
  });
  const raw: RawNote[] = [];
  const used: string[] = [];
  const avg = (t: (typeof tracks)[number]) => t.notes.reduce((s, n) => s + n.midi, 0) / t.notes.length;
  if (ranked.length >= 2 && ranked[1].notes.length >= ranked[0].notes.length * 0.15) {
    const [a, b] = [ranked[0], ranked[1]];
    const [hiT, loT] = avg(a) >= avg(b) ? [a, b] : [b, a];
    for (const n of hiT.notes) raw.push({ midi: n.midi, t: n.time, dur: n.duration, vel: Math.round(n.velocity * 127), hand: 'R' });
    for (const n of loT.notes) raw.push({ midi: n.midi, t: n.time, dur: n.duration, vel: Math.round(n.velocity * 127), hand: 'L' });
    used.push(hiT.name || 'Track (right hand)', loT.name || 'Track (left hand)');
  } else {
    const t = ranked[0];
    for (const n of t.notes) {
      raw.push({ midi: n.midi, t: n.time, dur: n.duration, vel: Math.round(n.velocity * 127), hand: n.midi >= 60 ? 'R' : 'L' });
    }
    used.push(t.name || 'Track 1 (split at middle C)');
  }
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
    composer: 'Imported MIDI',
    credit: `From ${fileName}.`,
    category: 'imported',
    stars: Math.min(5, Math.max(1, Math.round(notes.length / Math.max(1, lastEnd) / 1.6))),
    description: `${notes.length} notes, ${Math.round(lastEnd)} s. ${used.join(' + ')}.`,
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
  return { song, report: { tracksUsed: used, shiftOctaves: shift, foldedNotes: folded, droppedDuplicates: dropped, droppedTracks: tracks.length - used.length } };
}
