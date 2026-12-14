// Build a self-contained static site. Do not copy unused piano banks, local recordings or demo helpers.
import { build } from 'vite';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'dist-release');
const pub = join(root, 'public');
const text = path => readFileSync(path, 'utf8');

function pianoBank(id, directory, notice) {
  const base = join('samples', directory);
  const source = join(pub, base);
  const layers = JSON.parse(text(join(source, 'layers.json')));
  const files = new Set();
  for (const name of ['PP', 'MP', 'MF', 'FF']) {
    const samples = layers.find(l => l.name === name)?.samples;
    if (!samples?.length || samples[0][0] > 23 || samples.at(-1)[0] < 108) throw Error(`${id}: incomplete ${name} layer`);
    for (const [, file] of samples) {
      if (basename(file) !== file || /[/\\]/.test(file)) throw Error('Unexpected sample name');
      files.add(`${file}.ogg`);
    }
  }
  for (const file of files) {
    const path = join(source, file);
    if (!existsSync(path)) return;
    const data = readFileSync(path);
    if (data.length < 4096 || data.toString('ascii', 0, 4) !== 'OggS') return;
  }
  return { id, base, files: [...files, 'layers.json', notice], credit: text(join(source, notice)) };
}

// Include runtime dependencies' own licence files, including nested packages in a pnpm installation.
const notices = new Map();
function collectNotices(dir) {
  const manifest = join(dir, 'package.json');
  const pkg = JSON.parse(text(manifest));
  const key = `${pkg.name} ${pkg.version}`;
  if (notices.has(key)) return;
  const licence = readdirSync(dir).find(name => /^licen[sc]e(\.(md|txt))?$/i.test(name));
  if (!licence) throw Error(`Missing licence for ${key}`);
  notices.set(key, text(join(dir, licence)));
  const require = createRequire(manifest);
  for (const dep of Object.keys(pkg.dependencies ?? {})) collectNotices(dirname(require.resolve(`${dep}/package.json`)));
}

const piano = pianoBank('salamander', 'salamander', 'CREDITS.txt') ?? pianoBank('splendid', 'piano', 'LICENCE.txt');
if (!piano) throw Error('No complete piano recordings. Run pnpm run setup and check the sample files before releasing.');
for (const dep of Object.keys(JSON.parse(text(join(root, 'package.json'))).dependencies)) {
  collectNotices(realpathSync(join(root, 'node_modules', dep)));
}
const credits = text(join(root, 'README.md')).split('## Credits and licences')[1]?.trim();
if (!credits?.includes('Mutopia')) throw Error('Missing score credits');
const noticesText = [...notices].map(([name, licence]) => `${name}\n${licence}`).join('\n\n');

await build({
  root, mode: 'release', base: './',
  define: { 'import.meta.env.CADENZA_PIANO': JSON.stringify(piano.id) },
  build: { outDir: out, copyPublicDir: false },
});
function copy(file) {
  const target = join(out, file);
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(join(pub, file), target);
}
copy('favicon.svg');
copy('art/manifest.json');
for (const entry of Object.values(JSON.parse(text(join(pub, 'art/manifest.json'))))) {
  if (basename(entry.src) !== entry.src) throw Error('Unexpected art name');
  copy(join('art', entry.src));
}
for (const file of piano.files) copy(join(piano.base, file));
writeFileSync(join(out, 'CREDITS.txt'), `Cadenza by AlterLab\n\nPiano in this build\n${piano.credit}\n\n${credits}\n\nSoftware and fonts\n\n${noticesText}\n`);
for (const file of readdirSync(join(out, 'assets')).filter(f => f.endsWith('.js'))) {
  if (/window\.cadenza\b|cadenzaAudioProbe|cadenzaRenderSong/.test(text(join(out, 'assets', file)))) {
    throw Error('Demo helpers found in the release');
  }
}
console.log(`Public build in dist-release. Piano: ${piano.id}. Included ${notices.size} package notices.`);
