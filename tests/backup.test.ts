import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKUP_FORMAT, makeBackup, parseBackup, restoreBackup } from '../src/core/backup';
import { allMidis, putMidi } from '../src/core/midiStore';
import { notePlayed } from '../src/core/practice';

// Standard MIDI file with one middle C.
const data = 'TVRoZAAAAAYAAQACAeBNVHJrAAAACAD/AwAA/y8ATVRyawAAABQA/wMAAMAAAJA8ZYFwgDwAAP8vAA==';
const midi = { id: 'midi-new-1', name: 'New.mid', added: 456, data };
const original = { id: 'midi-old-1', name: 'Old.mid', added: 123, data: Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer };
const file = (patch: Record<string, unknown> = {}) => JSON.stringify({
  format: BACKUP_FORMAT, version: 1, saved: '2026-12-11T10:00:00.000Z',
  store: { 'cadenza.settings.v3': '{"master":0.4}' }, midis: [midi], ...patch,
});

beforeEach(async () => {
  vi.stubGlobal('indexedDB', new IDBFactory());
  localStorage.clear();
  localStorage.setItem('cadenza.lessons.v1', '{"done":["first"]}');
  localStorage.setItem('other.app', 'untouched');
  await putMidi(original);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function expectOriginal() {
  expect(localStorage.getItem('cadenza.lessons.v1')).toBe('{"done":["first"]}');
  expect(localStorage.getItem('cadenza.settings.v3')).toBeNull();
  expect(localStorage.getItem('other.app')).toBe('untouched');
  expect(await allMidis()).toEqual([original]);
}

it('keeps the choice of hands with an imported file', async () => {
  const hands = { right: [0], left: [0], split: 55 };
  await restoreBackup(file({ midis: [{ ...midi, hands }] }));
  expect((await allMidis())[0].hands).toEqual(hands);
  expect((await makeBackup()).midis[0]).toMatchObject({ hands });
});

describe('backup validation', () => {
  it.each([
    ['unknown version', { version: 2 }],
    ['missing MIDI list', { midis: undefined }],
    ['array in place of settings', { store: [] }],
    ['invalid storage value', { store: { 'cadenza.practice.v1': 12 } }],
    ['broken saved JSON', { store: { 'cadenza.lessons.v1': '{' } }],
    ['missing file name', { midis: [{ ...midi, name: undefined }] }],
    ['missing import date', { midis: [{ ...midi, added: null }] }],
    ['duplicate MIDI id', { midis: [midi, midi] }],
  ])('rejects a backup with %s before confirmation', (_, patch) => {
    expect(() => parseBackup(file(patch))).toThrow();
  });

  it.each(['***', btoa('not a MIDI file')])('preserves both stores when a later MIDI is corrupt (%s)', async (bad) => {
    await expect(restoreBackup(file({ midis: [midi, { ...midi, id: 'midi-bad-1', data: bad }] }))).rejects.toThrow();
    await expectOriginal();
  });
});

describe('backup storage', () => {
  it('includes recent practice and prevents an old pending save from overwriting restored practice', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    notePlayed();
    const backup = await makeBackup();
    expect(backup.store['cadenza.practice.v1']).toContain('"notes":1');
    notePlayed();
    await restoreBackup(JSON.stringify(backup));
    vi.advanceTimersByTime(2000);
    expect(localStorage.getItem('cadenza.practice.v1')).toBe(backup.store['cadenza.practice.v1']);
  });

  it('refuses to save an incomplete backup if the MIDI database is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined);
    await expect(makeBackup()).rejects.toThrow();
  });

  it('replaces the MIDI library and progress, preserving unrelated browser entries', async () => {
    const saved = await makeBackup();
    expect(await restoreBackup(file())).toEqual({ entries: 1, midis: 1 });
    expect(await makeBackup()).toMatchObject({ store: { 'cadenza.settings.v3': '{"master":0.4}' }, midis: [midi] });
    expect(localStorage.getItem('cadenza.lessons.v1')).toBeNull();
    expect(localStorage.getItem('other.app')).toBe('untouched');
    await restoreBackup(JSON.stringify(saved));
    await expectOriginal();
  });

  it('also replaces the library when the backup has no imports', async () => {
    await restoreBackup(file({ midis: [] }));
    expect(await allMidis()).toEqual([]);
  });

  it('leaves progress in place if the database cannot open for restore', async () => {
    const db = indexedDB;
    vi.stubGlobal('indexedDB', undefined);
    await expect(restoreBackup(file())).rejects.toThrow();
    vi.stubGlobal('indexedDB', db);
    await expectOriginal();
  });

  it('rolls back a partial restore when localStorage runs out of space', async () => {
    const set = localStorage.setItem;
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === 'cadenza.arcade.v1') throw new DOMException('Full', 'QuotaExceededError');
      set(key, value);
    });
    const store = { 'cadenza.settings.v3': '{"master":1}', 'cadenza.arcade.v1': '{"echo":44}' };
    await expect(restoreBackup(file({ store }))).rejects.toThrow();
    await expectOriginal();
  });
});
