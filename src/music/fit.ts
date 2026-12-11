import type { Song } from './song';
import { assignTiers, computeChordLabels } from './difficulty';

/**
 * Fold a song into the player's key range by octaves (whole-song shift first, then per note), as Rocksmith+
 * transposes piano arrangements to fit 25 to 88 keys. Returns the original when it already fits.
 */
export function fitSongToRange(song: Song, lo: number, hi: number): { song: Song; changed: number } {
  if (song.range[0] >= lo && song.range[1] <= hi) return { song, changed: 0 };
  let best = 0;
  let bestOut = Infinity;
  for (let k = -3; k <= 3; k++) {
    let out = 0;
    for (const n of song.notes) if (n.midi + 12 * k < lo || n.midi + 12 * k > hi) out++;
    if (out < bestOut || (out === bestOut && Math.abs(k) < Math.abs(best))) {
      bestOut = out;
      best = k;
    }
  }
  let changed = 0;
  const notes = song.notes.map((n) => {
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
  const out: Song = { ...song, notes, range: [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))] };
  assignTiers(out);
  out.chordLabels = computeChordLabels(out);
  return { song: out, changed };
}
