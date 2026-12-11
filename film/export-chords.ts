// Adds the app's chord names (spelled in the key) to a film JSON, for the controller's display on the hero set.
//   npx tsx film/export-chords.ts rach-prelude-film film/data/rach-film.json
import { readFileSync, writeFileSync } from 'node:fs';
import { builtinSongs } from '../src/music/library';
import { computeChordLabels } from '../src/music/difficulty';

const [id = 'rach-prelude-film', path = 'film/data/rach-film.json'] = process.argv.slice(2);
const song = builtinSongs().find((s) => s.id === id);
if (!song) throw new Error(`no song ${id}`);
const labels = computeChordLabels(song) ?? [];
const data = JSON.parse(readFileSync(path, 'utf8'));
data.chords = labels.map((c) => ({ t: Math.round(c.t * 1e6) / 1e6, name: c.name }));
writeFileSync(path, JSON.stringify(data));
console.log(`${id}: ${data.chords.length} chords -> ${path}: ${data.chords.slice(0, 8).map((c: { name: string }) => c.name).join(' ')}`);
