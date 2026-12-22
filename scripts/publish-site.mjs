// Put dist-site/ online: one commit on the gh-pages branch, which GitHub Pages serves at
// https://alterlab-ieu.github.io/AlterLab_Cadenza/. The branch is written straight from the folder, through an index of
// its own, so your working copy, your branch and anything you have staged are not touched.
// Use `pnpm publish:site`, which builds dist-site/ first. Everything in it becomes public.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const site = join(root, 'dist-site');
if (!existsSync(join(site, 'index.html')) || !existsSync(join(site, 'play', 'index.html'))) throw Error('No site to publish. Run pnpm build:site first.');

const tmp = mkdtempSync(join(tmpdir(), 'cadenza-pages-'));
const env = { ...process.env, GIT_INDEX_FILE: join(tmp, 'index') };
const git = (...a) => execFileSync('git', a, { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 26 }).trim();
try {
  const from = git('rev-parse', '--short', 'HEAD');
  const old = git('ls-remote', 'origin', 'refs/heads/gh-pages').split(/\s/)[0];
  if (old) git('fetch', '-q', '--depth=1', 'origin', 'gh-pages');
  git('-c', 'core.autocrlf=false', `--work-tree=${site}`, 'add', '-A', '-f', '.');
  const tree = git('write-tree');
  if (old && git('rev-parse', `${old}^{tree}`) === tree) console.log('gh-pages already has exactly this site.');
  else {
    const commit = git('commit-tree', tree, ...(old ? ['-p', old] : []), '-m', `Site from ${from}`);
    git('push', 'origin', `${commit}:refs/heads/gh-pages`);
    console.log(`Published ${commit.slice(0, 7)} (from ${from}) to gh-pages. GitHub takes a minute or two to serve it.`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
