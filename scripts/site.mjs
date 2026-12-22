// The website with the game in it: docs/ as the front page and the release build under play/, in dist-site/. Any static
// host over HTTPS will do (GitHub Pages included); every address in both is relative. Run `pnpm build:release` first,
// or use `pnpm build:site`, which does. It publishes nothing.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const [docs, game, out] = ['docs', 'dist-release', 'dist-site'].map((d) => join(root, d));
if (!existsSync(join(game, 'index.html'))) throw Error('No release build. Run pnpm build:release first.');

rmSync(out, { recursive: true, force: true });
cpSync(docs, out, { recursive: true });
cpSync(game, join(out, 'play'), { recursive: true });
writeFileSync(join(out, '.nojekyll'), '');

// docs/ on its own has no game in it, so its page shows how to run it instead of "Play in the browser"; here it is the other way round
const page = join(out, 'index.html');
const html = readFileSync(page, 'utf8');
const on = html.replaceAll(' data-play hidden', '').replace(/<a [^>]*data-local>.*?<\/a>/g, '');
if (on === html) throw Error('docs/index.html has no links marked data-play.');
writeFileSync(page, on);

const files = readdirSync(out, { recursive: true }).map((f) => statSync(join(out, f))).filter((s) => s.isFile());
console.log(`dist-site/: ${files.length} files, ${(files.reduce((n, s) => n + s.size, 0) / 1e6).toFixed(1)} MB. Try it: pnpm preview:site`);
