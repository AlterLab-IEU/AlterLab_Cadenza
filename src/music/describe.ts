// Plain-language facts about a piece for the song page: what the key signature and time signature mean, and the
// range of notes it uses, spelled in its key.

import { t } from '../core/i18n';
import type { Song } from './song';
import { LETTERS, ACC, makeKey, parseKey, signatureLetters, spell } from './keys';

const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
const VALUE: Record<number, string> = { 1: 'whole-note', 2: 'half-note', 4: 'quarter-note', 8: 'eighth-note', 16: 'sixteenth-note' };

export function keyFact(song: Song): string | null {
  const key = parseKey(song.keyName);
  if (!key) return null;
  const sig = signatureLetters(key);
  const n = sig.length;
  const kind = sig.length && sig[0].alter > 0 ? 'sharp' : 'flat';
  const list = sig.map((s) => `${LETTERS[s.letter]}${ACC(s.alter)}`).join(' ');
  const name = t(song.keyName);
  if (n === 0) return t('{key}: no sharps or flats.', { key: name });
  const one = kind === 'sharp' ? '{key}: one sharp in the key signature, {list}.' : '{key}: one flat in the key signature, {list}.';
  const many = kind === 'sharp' ? '{key}: {n} sharps in the key signature, {list}.' : '{key}: {n} flats in the key signature, {list}.';
  return t(n === 1 ? one : many, { key: name, n: t(NUM[n]), list });
}

export function meterFact(song: Song): string {
  const m = song.writtenMeter ?? song.meter;
  const sig = `${m.num}/${m.den}`;
  if (m.den === 8 && m.num % 3 === 0 && m.num > 3) {
    const beats = m.num / 3;
    return t('{sig}: {n} beats in each bar, each a dotted quarter (three eighth notes).', { sig, n: t(NUM[beats] ?? String(beats)) });
  }
  return t('{sig}: {n} {value} beats in each bar.', { sig, n: t(NUM[m.num] ?? String(m.num)), value: t(VALUE[m.den] ?? '') });
}

export function rangeFact(song: Song): string | null {
  if (!song.notes.length) return null;
  const key = parseKey(song.keyName) ?? makeKey(0, 'major');
  let lo = song.notes[0];
  let hi = song.notes[0];
  for (const n of song.notes) {
    if (n.midi < lo.midi) lo = n;
    if (n.midi > hi.midi) hi = n;
  }
  return t('Lowest note {lo}, highest {hi}.', { lo: spell(lo.midi, key).name, hi: spell(hi.midi, key).name });
}
