// Backup and restore. Cadenza keeps its state in the browser: settings, calibration, phrase levels and bests, the
// course, the practice log (localStorage) and imported MIDI files (IndexedDB). All of it belongs to one address
// (localhost:5230) in one browser profile, so one file carries it to another machine, browser or port.

import { allMidis, putMidi, type StoredMidi } from './midiStore';

export const BACKUP_FORMAT = 'cadenza-backup';
const PREFIX = 'cadenza.';

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: 1;
  saved: string;
  /** Every localStorage entry whose key starts with "cadenza.". */
  store: Record<string, string>;
  midis: { id: string; name: string; added: number; data: string }[];
}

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

/** Check a parsed file and return it as a backup, or say why it is not one. */
export function parseBackup(text: string): Backup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('not a Cadenza backup (it is not JSON)');
  }
  const b = raw as Partial<Backup> | null;
  if (!b || b.format !== BACKUP_FORMAT || typeof b.store !== 'object' || b.store === null) throw new Error('not a Cadenza backup');
  const store: Record<string, string> = {};
  for (const [k, v] of Object.entries(b.store)) if (k.startsWith(PREFIX) && typeof v === 'string') store[k] = v;
  const midis = Array.isArray(b.midis) ? b.midis.filter((m) => m && typeof m.id === 'string' && typeof m.data === 'string') : [];
  return { format: BACKUP_FORMAT, version: 1, saved: typeof b.saved === 'string' ? b.saved : '', store, midis };
}

export async function makeBackup(): Promise<Backup> {
  const midis = await allMidis();
  return {
    format: BACKUP_FORMAT,
    version: 1,
    saved: new Date().toISOString(),
    store: collect(localStorage),
    midis: midis.map((m) => ({ id: m.id, name: m.name, added: m.added, data: toBase64(m.data) })),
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

/**
 * Replace what the app keeps with a backup's contents. The page has to reload afterwards: the stores in memory
 * still hold the old values and would write them back.
 */
export async function restoreBackup(text: string): Promise<{ entries: number; midis: number }> {
  const b = parseBackup(text);
  for (const k of Object.keys(collect(localStorage))) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(b.store)) localStorage.setItem(k, v);
  for (const m of b.midis) {
    const rec: StoredMidi = { id: m.id, name: m.name, added: m.added, data: fromBase64(m.data) };
    await putMidi(rec);
  }
  return { entries: Object.keys(b.store).length, midis: b.midis.length };
}
