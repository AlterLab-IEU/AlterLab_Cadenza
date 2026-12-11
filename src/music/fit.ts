import type { Note, Song } from './song';
import { assignTiers, computeChordLabels } from './difficulty';

/** A whole-song octave shift is worth it only when more than this share of the notes lies outside the keyboard. */
const SHIFT_SHARE = 0.15;
/** Notes this close in time on one key are one key press. */
const SAME_ONSET = 0.02;

/**
 * Fit a song to the player's keyboard by octaves, as Rocksmith+ transposes piano arrangements to 25 to 88 keys.
 * A piece that mostly fits stays where it is written and only the notes outside the range are folded in (three low
 * bass notes are no reason to move a whole piece up an octave); a piece that mostly lies outside is shifted as a
 * whole first. A folded note that lands on a key already struck at that moment is dropped: one key cannot be
 * pressed twice at once. Returns the original when it already fits.
 */
export function fitSongToRange(song: Song, lo: number, hi: number): { song: Song; changed: number } {
  if (song.range[0] >= lo && song.range[1] <= hi) return { song, changed: 0 };
  const outAt = (k: number): number => {
    let out = 0;
    for (const n of song.notes) if (n.midi + 12 * k < lo || n.midi + 12 * k > hi) out++;
    return out;
  };
  let best = 0;
  let bestOut = outAt(0);
  if (bestOut > song.notes.length * SHIFT_SHARE) {
    for (let k = -3; k <= 3; k++) {
      const out = outAt(k);
      if (out < bestOut || (out === bestOut && Math.abs(k) < Math.abs(best))) {
        bestOut = out;
        best = k;
      }
    }
  }
  let changed = 0;
  const moved: Note[] = song.notes.map((n) => {
    let m = n.midi + 12 * best;
    while (m < lo) m += 12;
    while (m > hi) m -= 12;
    if (m !== n.midi) {
      changed++;
      // You play the moved key; you hear the written pitch.
      return { ...n, midi: m, sound: n.sound ?? n.midi };
    }
    return { ...n };
  });
  // One key, one onset, one note: keep the note that was written on that key, let it ring as long as the longer.
  const notes: Note[] = [];
  for (const n of moved) {
    let twin: Note | null = null;
    for (let j = notes.length - 1; j >= 0 && notes[j].t > n.t - SAME_ONSET; j--) {
      if (notes[j].midi === n.midi) {
        twin = notes[j];
        break;
      }
    }
    if (!twin) {
      notes.push(n);
      continue;
    }
    twin.dur = Math.max(twin.dur, n.dur);
    twin.vel = Math.max(twin.vel, n.vel);
    if (twin.sound !== undefined && n.sound === undefined) twin.sound = undefined;
  }
  // chord labels and the judge address notes by index
  notes.forEach((n, i) => {
    n.id = i;
  });
  const out: Song = { ...song, notes, range: [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))] };
  assignTiers(out);
  out.chordLabels = computeChordLabels(out);
  return { song: out, changed };
}
