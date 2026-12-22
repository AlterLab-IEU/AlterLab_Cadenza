// Every English sentence the interface can show, collected from the code itself: the keys of t(), tn() and tr() calls,
// the string tables that are looked up at the render site, and the text in the lessons, the pieces and the glossary.

import { parseSync } from 'vite';
import { GROOVES } from '../../src/audio/grooves';
import { LEAD_NAMES, LEAD_NOTES } from '../../src/audio/live';
import { BASS_NAMES, KEYS_NAMES, KIT_NAMES } from '../../src/audio/voices';
import { ACTION_LABELS } from '../../src/core/settings';
import { COURSE, GLOSSARY } from '../../src/lessons/course';
import { ARCADE_INFO } from '../../src/modes/arcade/common';
import { SESSION_PRESETS } from '../../src/modes/session';
import { builtinSongs } from '../../src/music/library';
import { MARK_NAMES } from '../../src/music/scaleMarks';
import { RUNGS } from '../../src/music/tandem';
import { SCALES } from '../../src/music/theory';

type Node = { type: string; [k: string]: unknown };

const SOURCES = import.meta.glob<string>('../../src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });

function walk(n: unknown, visit: (n: Node) => void): void {
  if (Array.isArray(n)) for (const x of n) walk(x, visit);
  else if (n && typeof n === 'object') {
    const node = n as Node;
    if (typeof node.type === 'string') visit(node);
    for (const k in node) if (k !== 'type') walk(node[k], visit);
  }
}

/** The strings an argument can evaluate to: a literal, or either side of a condition. */
function literals(n: Node | undefined): string[] {
  if (!n) return [];
  if (n.type === 'Literal') return typeof n.value === 'string' ? [n.value] : [];
  if (n.type === 'TemplateLiteral') {
    const q = n.quasis as { value: { cooked: string } }[];
    return q.length === 1 ? [q[0].value.cooked] : [];
  }
  if (n.type === 'ConditionalExpression') return [...literals(n.consequent as Node), ...literals(n.alternate as Node)];
  if (n.type === 'LogicalExpression') return [...literals(n.left as Node), ...literals(n.right as Node)];
  return [];
}

/** Tables of words that live next to the code that looks them up. */
const TABLES: Record<string, string[]> = {
  'src/ui/Songs.tsx': ['FILTERS', 'LEVEL'],
  'src/ui/Takes.tsx': ['HANDS'],
  'src/ui/Tandem.tsx': ['STAGE'],
  'src/ui/Home.tsx': ['ITEMS', 'HAND_LABEL'],
  'src/ui/figures.tsx': ['rows', 'levels'],
  'src/music/tandem.ts': ['WORD'],
  'src/music/describe.ts': ['NUM', 'VALUE'],
  'src/modes/trade.ts': ['NAMES'],
};
/** In those tables, the properties that hold words (the rest are ids, art names and glyphs). */
const WORDS = new Set(['t', 'd', 'name', 'beats', 'en']);

function fromCode(): Map<string, string> {
  const out = new Map<string, string>();
  for (const [file, code] of Object.entries(SOURCES)) {
    const path = file.replace('../../', '');
    if (path.includes('i18n')) continue;
    walk(parseSync(path, code).program, (n) => {
      if (n.type === 'CallExpression') {
        const callee = (n.callee as Node).name as string | undefined;
        const args = n.arguments as Node[];
        if (callee === 't' || callee === 'tr') for (const s of literals(args[0])) out.set(s, path);
        if (callee === 'tn') for (const s of [...literals(args[1]), ...literals(args[2])]) out.set(s, path);
      }
      // what went wrong with a file, shown as it was thrown
      if (n.type === 'NewExpression' && (n.callee as Node).name === 'Error' && /backup|midiImport/.test(path)) for (const s of literals((n.arguments as Node[])[0])) out.set(s, path);
      if (n.type === 'VariableDeclarator' && TABLES[path]?.includes((n.id as Node).name as string)) {
        walk(n.init, (m) => {
          if (m.type === 'ArrayExpression') {
            const el = m.elements as Node[];
            // a list of words, or of [id, word] pairs
            const pair = el.length === 2 && el.every((e) => e.type === 'Literal') && (n.id as Node).name === 'FILTERS';
            for (const e of pair ? el.slice(1) : el) for (const s of literals(e)) out.set(s, path);
          }
          if (m.type === 'Property') {
            const table = (n.id as Node).name as string;
            const key = ((m.key as Node).name ?? (m.key as Node).value) as string;
            if (!['ITEMS', 'rows', 'levels'].includes(table) || WORDS.has(key)) for (const s of literals(m.value as Node)) out.set(s, path);
          }
        });
      }
    });
  }
  out.delete('');
  return out;
}

function fromData(): Map<string, string> {
  const out = new Map<string, string>();
  const add = (from: string, ...xs: (string | undefined | null)[]) => xs.forEach((x) => x && out.set(x, from));
  for (const l of COURSE) {
    add(`lesson ${l.id}`, l.title, l.blurb, l.part);
    for (const s of l.steps) {
      add(`lesson ${l.id}`, s.title, ...s.body, s.hint, s.task?.say);
      const f = s.figure;
      if (f && 'caption' in f) add(`lesson ${l.id}`, f.caption);
      if (f?.kind === 'keys' && f.labels && typeof f.labels === 'object') add(`lesson ${l.id}`, ...Object.values(f.labels).filter((x) => /[a-z]{2}/.test(x)));
      if (f?.kind === 'keys') f.steps?.forEach(([, , lab]) => add(`lesson ${l.id}`, String(lab)));
    }
  }
  for (const g of GLOSSARY) add('glossary', g.term, g.def);
  for (const s of builtinSongs()) {
    add(`song ${s.id}`, s.title, s.composer, s.description, s.keyName);
    for (const p of s.phrases) add(`phrase ${s.id}`, p.name);
  }
  add('import', 'Imported file', 'All');
  for (const a of Object.values(ARCADE_INFO)) add('training', a.title, a.skill, a.blurb, ...a.does);
  for (const r of RUNGS) add('tandem', r.title, r.say, r.cue);
  for (const g of Object.values(GROOVES)) add('groove', g.name, g.blurb);
  for (const p of SESSION_PRESETS) add('band', p.name, p.blurb);
  for (const t of [LEAD_NAMES, LEAD_NOTES, KIT_NAMES, BASS_NAMES, KEYS_NAMES, MARK_NAMES]) add('sounds', ...Object.values(t));
  for (const s of Object.values(SCALES)) add('scale', s.name);
  for (const a of Object.values(ACTION_LABELS)) add('controls', a.label);
  return out;
}

/** English sentence -> where it comes from. Credits and licences are not in it: they keep the wording of their source. */
export const allStrings = (): Map<string, string> => new Map([...fromData(), ...fromCode()]);
