// Backup and restore. Cadenza keeps its state in the browser: settings, calibration, phrase levels and bests, the
// course, the practice log and plan (localStorage) and imported MIDI files with your choice of tracks (IndexedDB). Takes are
// not in it: they are for listening back this week, and can each be saved as a MIDI file. All of it belongs to one address
// (localhost:5230) in one browser profile, so one file carries it to another machine, browser or port.

import { readMidi } from '../music/midiImport';
import { flushPractice } from './practice';
import { allMidis, replaceMidis, type HandChoice, type StoredMidi } from './midiStore';

export const BACKUP_FORMAT = 'cadenza-backup';
const PREFIX = 'cadenza.';

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: 1;
  saved: string;
  /** Every localStorage entry whose key starts with "cadenza.". */
  store: Record<string, string>;
  midis: { id: string; name: string; added: number; data: string; hands?: HandChoice }[];
}

export type ParsedBackup = Omit<Backup, 'midis'> & { midis: StoredMidi[] };

const isTracks = (x: unknown): x is number[] => Array.isArray(x) && x.every((i) => Number.isInteger(i) && i >= 0);
/** The choice of tracks saved with a file; anything unreadable falls back to the importer's own choice. */
const handsOf = (h: HandChoice | undefined): { hands?: HandChoice } =>
  h && isTracks(h.right) && isTracks(h.left) ? { hands: { right: h.right, left: h.left, ...(Number.isInteger(h.split) ? { split: h.split } : {}) } } : {};

const toBase64 = (buf: ArrayBuffer): string => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

const fromBase64 = (b64: string): ArrayBuffer => {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
};

/** The entries of a key-value store that are Cadenza's. */
export function collect(store: Pick<Storage, 'length' | 'key' | 'getItem'>): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (!k || !k.startsWith(PREFIX)) continue;
    const v = store.getItem(k);
    if (v !== null) out[k] = v;
  }
  return out;
}

/** Decode every file before asking the player to replace anything. Never silently drop a bad record. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('not a Cadenza backup (it is not JSON)');
  }
  const b = raw as Partial<Backup> | null;
  if (!b || b.format !== BACKUP_FORMAT) throw new Error('not a Cadenza backup');
  if (b.version !== 1) throw new Error('unsupported backup version');
  if (!b.store || typeof b.store !== 'object' || Array.isArray(b.store) || !Array.isArray(b.midis)) {
    throw new Error('incomplete backup');
  }
  const store: Record<string, string> = {};
  for (const [k, v] of Object.entries(b.store)) {
    if (!k.startsWith(PREFIX)) continue;
    try {
      const entry = typeof v === 'string' && JSON.parse(v);
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error();
    } catch {
      throw new Error(`invalid saved data for ${k}`);
    }
    store[k] = v;
  }
  const ids = new Set<string>();
  const midis = b.midis.map((m): StoredMidi => {
    if (!m || typeof m.id !== 'string' || !m.id.startsWith('midi-') || ids.has(m.id)
      || typeof m.name !== 'string' || !m.name || !Number.isFinite(m.added) || typeof m.data !== 'string') {
      throw new Error('invalid or duplicate MIDI entry');
    }
    ids.add(m.id);
    try {
      const data = fromBase64(m.data);
      readMidi(data);
      return { id: m.id, name: m.name, added: m.added, data, ...handsOf(m.hands) };
    } catch {
      throw new Error(`cannot read ${m.name} in this backup`);
    }
  });
  return { format: BACKUP_FORMAT, version: 1, saved: typeof b.saved === 'string' ? b.saved : '', store, midis };
}

export async function makeBackup(): Promise<Backup> {
  const midis = await allMidis();
  flushPractice();
  return {
    format: BACKUP_FORMAT,
    version: 1,
    saved: new Date().toISOString(),
    store: collect(localStorage),
    midis: midis.map((m) => ({ id: m.id, name: m.name, added: m.added, data: toBase64(m.data), ...handsOf(m.hands) })),
  };
}

/** Save the backup as a file through the browser's download. */
export async function downloadBackup(): Promise<{ entries: number; midis: number }> {
  const b = await makeBackup();
  const blob = new Blob([JSON.stringify(b)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cadenza-backup-${b.saved.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return { entries: Object.keys(b.store).length, midis: b.midis.length };
}

function replaceEntries(entries: Record<string, string>): void {
  for (const k of Object.keys(collect(localStorage))) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v);
}

/**
 * Replace what the app keeps with a backup's contents. The page has to reload afterwards: the stores in memory
 * still hold the old values and would write them back.
 */
export async function restoreBackup(input: string | ParsedBackup): Promise<{ entries: number; midis: number }> {
  const b = typeof input === 'string' ? parseBackup(input) : input;
  // localStorage cannot join the IndexedDB transaction. Roll it back on a quota error or a failed commit.
  let previous: Record<string, string> | undefined;
  try {
    await replaceMidis(b.midis, () => {
      flushPractice();
      previous = collect(localStorage);
      replaceEntries(b.store);
    });
  } catch (err) {
    if (previous) replaceEntries(previous);
    throw err;
  }
  return { entries: Object.keys(b.store).length, midis: b.midis.length };
}
