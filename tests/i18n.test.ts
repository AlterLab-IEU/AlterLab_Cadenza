import { describe, expect, it } from 'vitest';
import { SAME, TR } from '../src/i18n/tr';
import { settings } from '../src/core/settings';
import { pct, t, tn } from '../src/core/i18n';
import { allStrings } from './helpers/strings';

const holes = (s: string): string[] => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

describe('the Turkish book', () => {
  const all = allStrings();

  it('finds the sentences of the interface', () => {
    expect(all.size).toBeGreaterThan(1500);
    for (const s of ['Play again', 'Your first piece', 'Note Hunt', 'Für Elise, theme', 'Waiting for you', 'Jazz & ragtime']) expect(all.has(s), s).toBe(true);
  });

  it('has an entry for every one of them', () => {
    const missing = [...all].filter(([s]) => !(s in TR) && !SAME.has(s)).map(([s, from]) => `${from}: ${s}`);
    expect(missing).toEqual([]);
  });

  it('has no entry that nothing uses', () => {
    expect([...Object.keys(TR), ...SAME].filter((s) => !all.has(s))).toEqual([]);
  });

  it('keeps every placeholder', () => {
    for (const [en, tr] of Object.entries(TR)) expect(holes(tr), en).toEqual(holes(en));
  });

  it('names the same notes as the English', () => {
    // C D E, chord names and accidentals: a note lost or changed in translation would teach the wrong key
    const notes = (s: string) => (s.match(/(?<![A-Za-zÀ-ž’'])[A-G][♯♭]?\d?(?![A-Za-zÀ-ž])/g) ?? []).sort().join(' ');
    for (const [s, from] of all) {
      if (!from.startsWith('lesson') || !TR[s] || !/·|, then |fingers/.test(s) || s.length > 90) continue;
      expect(notes(TR[s]), s).toBe(notes(s));
    }
  });
});

describe('t', () => {
  it('translates, fills in and falls back to the English', () => {
    settings.set({ lang: 'tr' });
    expect(t('Play again')).toBe('Yeniden çal');
    expect(t('Bar {n}', { n: 12 })).toBe('12. ölçü');
    expect(tn(1, '{n} mistake', '{n} mistakes')).toBe('1 hata');
    expect(pct(0.853)).toBe('%85');
    expect(t('Bars 21–24')).toBe('21-24. ölçüler');
    expect(t('Not in any book')).toBe('Not in any book');
    settings.set({ lang: 'en' });
    expect(t('Bar {n}', { n: 12 })).toBe('Bar 12');
    expect(pct(0.853)).toBe('85%');
  });
});
