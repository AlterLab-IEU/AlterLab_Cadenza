import { describe, expect, it, vi } from 'vitest';
import { trouble } from '../src/ui/Results';
import { tempoKey } from '../src/ui/App';

describe('speed keys', () => {
  it('go by the sign printed on the key, so a Turkish Q keyboard is not backwards', () => {
    // on Turkish Q, "-" is on the key a US keyboard prints "=" on, and "*" on the key it prints "-" on
    expect(tempoKey({ key: '-', code: 'Equal' } as KeyboardEvent)).toBe(-1);
    expect(tempoKey({ key: '*', code: 'Minus' } as KeyboardEvent)).toBe(0);
    expect(tempoKey({ key: '=', code: 'Equal' } as KeyboardEvent)).toBe(1);
    expect(tempoKey({ key: '+' })).toBe(1);
    expect(tempoKey({ key: 'ArrowDown' })).toBe(-1);
    expect(tempoKey({ key: 'ArrowUp' })).toBe(1);
    expect(tempoKey({ key: 'a' })).toBe(0);
  });
});

describe('where the mistakes are', () => {
  it('says "most" only of bars that hold at least half', () => {
    expect(trouble([0, 6, 1, 1])).toEqual({ kind: 'most', bars: [1] });
    expect(trouble([4, 0, 3, 1, 1])).toEqual({ kind: 'most', bars: [0, 2] });
    // 4 of 30 is the worst bar, not most of the mistakes
    expect(trouble([4, ...Array<number>(13).fill(2)])).toEqual({ kind: 'worst', bar: 0, marks: 4, total: 30 });
  });

  it('calls no bar the worst when none is', () => {
    expect(trouble([1, 1, 1, 1])).toEqual({ kind: 'spread', total: 4 });
    expect(trouble([0, 0])).toBeNull();
  });
});

describe('saved settings', () => {
  const load = async (saved: object) => {
    vi.resetModules();
    localStorage.clear();
    localStorage.setItem('cadenza.settings.v3', JSON.stringify(saved));
    return (await import('../src/core/settings')).settings.get();
  };

  it('replace the old left-hand brown, and leave a colour of your own alone', async () => {
    expect((await load({ leftColor: '#5a3e2b' })).leftColor).toBe('#24584A');
    expect((await load({ leftColor: '#123456' })).leftColor).toBe('#123456');
  });

  it('from before a setting existed get its default', async () => {
    const s = await load({ master: 0.4 });
    expect(s.master).toBe(0.4);
    expect(s.judgeLength).toBe(true);
    expect(s.lang).toBe('en');
  });

  it('start in Turkish where the browser is Turkish, until the player says otherwise', async () => {
    vi.stubGlobal('navigator', { language: 'tr-TR' });
    expect((await load({})).lang).toBe('tr');
    expect((await load({ lang: 'en' })).lang).toBe('en');
    vi.stubGlobal('navigator', { language: 'en-GB' });
    expect((await load({})).lang).toBe('en');
  });
});
