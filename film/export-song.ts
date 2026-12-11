// Writes a built-in song as the JSON the film tools read: notes, pedal, chords, phrases, beats.
//   npx tsx film/export-song.ts opening-night film/data/opening-night.json
import { writeFileSync } from 'node:fs';
import { builtinSongs } from '../src/music/library';

const [id = 'opening-night', out = `film/data/${id}.json`] = process.argv.slice(2);
const song = builtinSongs().find((s) => s.id === id);
if (!song) throw new Error(`no song ${id}`);
const r = (x: number) => Math.round(x * 1e6) / 1e6;
const data = {
  id: song.id,
  title: song.title,
  bpm: song.bpm,
  duration: r(song.duration),
  beatDur: r(song.beatDur),
  barDur: r(song.barDur),
  notes: song.notes.map((n) => ({ t: r(n.t), midi: n.midi, dur: r(n.dur), vel: n.vel, hand: n.hand })),
  pedal: (song.pedal ?? []).map(([d, u]) => [r(d), r(u)]),
  chords: (song.chart ?? song.backing?.chords ?? []).map((c) => ({ t: r(c.t), dur: r(c.dur), name: c.chord.name })),
  phrases: song.phrases.map((p) => ({ name: p.name, start: r(p.start), end: r(p.end) })),
  beats: song.beats.map((b) => ({ t: r(b.t), bar: b.bar })),
};
writeFileSync(out, JSON.stringify(data));
console.log(`${song.id}: ${data.notes.length} notes, ${data.pedal.length} pedals, ${data.duration} s -> ${out}`);
