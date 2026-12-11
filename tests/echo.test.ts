import { describe, expect, it } from 'vitest';
import { echoSpec, makeEchoPhrase } from '../src/modes/arcade/echo';
import { rng } from '../src/core/math';

describe('Echo', () => {
  it('grows from two pentatonic notes to eight in any key', () => {
    expect(echoSpec(1)).toMatchObject({ length: 2, steps: [0, 2, 4, 7, 9] });
    expect(echoSpec(4).steps).toHaveLength(7);
    expect(echoSpec(20).length).toBe(8);
  });

  it('writes phrases from the level notes, starting on the tonic, without big leaps early on', () => {
    const r = rng(11);
    for (let level = 1; level <= 12; level++) {
      const spec = echoSpec(level);
      for (let k = 0; k < 30; k++) {
        const p = makeEchoPhrase(level, 60, r);
        expect(p).toHaveLength(spec.length);
        expect(p[0]).toBe(60);
        for (const m of p) expect(spec.steps).toContain((((m - 60) % 12) + 12) % 12);
        for (let i = 1; i < p.length; i++) expect(Math.abs(p[i] - p[i - 1])).toBeLessThanOrEqual(Math.max(spec.maxLeap, 12));
        if (level <= 2) for (let i = 1; i < p.length; i++) expect(Math.abs(p[i] - p[i - 1])).toBeLessThanOrEqual(4);
      }
    }
  });
});
