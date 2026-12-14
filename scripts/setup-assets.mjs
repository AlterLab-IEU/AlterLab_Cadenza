// Cadenza assets: the grand piano samples.
// The piano is the Salamander Grand Piano V3 (Yamaha C5, Alexander Holm, CC BY 3.0) in public/samples/salamander,
// built by scripts/build-piano.py from a clone of github.com/sfzinstruments/SalamanderGrandPiano in
// art-src/SalamanderGrandPiano. If those files are there, check and stop; if the clone is there, build them.
// The fallback is the Splendid Grand in public/samples/piano, the piano Cadenza shipped with:
// 1. If they are already there, check and stop.
// 2. Otherwise copy them from Podium's self-hosted copy (..\Podium\experiments\v53-ux\public\samples\piano), ogg only.
// 3. Otherwise download the ogg files from smpldsnds (the same files Podium copied), a few at a time.
// Never fails a dev start: without samples the game plays a synth piano and says so on the home screen.
//
// Splendid Grand Piano, a Steinway sampled by Akai and released into the public domain (2000); SFZ mapping by kinwie
// (github.com/sfzinstruments/SplendidGrandPiano); ogg conversion by smpldsnds.

import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const sal = join(root, 'public', 'samples', 'salamander');
const salFiles = () => JSON.parse(readFileSync(join(sal, 'layers.json'), 'utf8')).flatMap((l) => l.samples.map(([, n]) => `${n}.ogg`));
const salMissing = () => salFiles().filter((f) => !existsSync(join(sal, f)));
if (salMissing().length) {
  const clone = join(root, 'art-src', 'SalamanderGrandPiano');
  if (existsSync(join(clone, 'Samples'))) {
    console.log('cadenza: building the Salamander piano from art-src');
    for (const py of ['python', 'py', 'python3']) {
      const r = spawnSync(py, [join(root, 'scripts', 'build-piano.py'), clone], { stdio: 'inherit' });
      if (!r.error) break;
    }
  } else {
    console.log('cadenza: no Salamander piano yet. To build it: git clone --depth 1 https://github.com/sfzinstruments/SalamanderGrandPiano art-src/SalamanderGrandPiano, then pnpm run setup');
  }
}
if (salMissing().length === 0) {
  console.log(`cadenza: Salamander piano ready (${salFiles().length} files)`);
  process.exit(0);
}
const out = join(root, 'public', 'samples', 'piano');
const layers = JSON.parse(readFileSync(join(out, 'layers.json'), 'utf8'));
const wanted = [...new Set(layers.filter((l) => ['PP', 'MP', 'MF', 'FF'].includes(l.name)).flatMap((l) => l.samples.map(([, n]) => `${n}.ogg`)))];
mkdirSync(out, { recursive: true });

const missing = () => wanted.filter((f) => !existsSync(join(out, f)));
let need = missing();
if (need.length === 0) {
  console.log(`cadenza: piano samples ready (${wanted.length} files)`);
  process.exit(0);
}

const podium = join(root, '..', 'Podium', 'experiments', 'v53-ux', 'public', 'samples', 'piano');
if (existsSync(podium)) {
  const have = new Set(readdirSync(podium));
  let n = 0;
  for (const f of need) if (have.has(f)) {
    copyFileSync(join(podium, f), join(out, f));
    n++;
  }
  console.log(`cadenza: copied ${n} piano samples from Podium`);
  need = missing();
}

if (need.length > 0) {
  const base = 'https://smpldsnds.github.io/sfzinstruments-splendid-grand-piano/samples';
  console.log(`cadenza: downloading ${need.length} piano samples`);
  let got = 0;
  for (let i = 0; i < need.length; i += 6) {
    await Promise.all(need.slice(i, i + 6).map(async (f) => {
      try {
        const res = await fetch(`${base}/${f}`.replace(/#/g, '%23').replace(/ /g, '%20'));
        if (!res.ok) throw new Error(String(res.status));
        writeFileSync(join(out, f), Buffer.from(await res.arrayBuffer()));
        got++;
      } catch (e) {
        console.log(`cadenza: could not fetch ${f}: ${e.message}`);
      }
    }));
  }
  console.log(`cadenza: downloaded ${got}`);
  need = missing();
}

console.log(need.length ? `cadenza: ${need.length} piano samples still missing; the synth piano covers until they are there` : 'cadenza: piano samples ready');
