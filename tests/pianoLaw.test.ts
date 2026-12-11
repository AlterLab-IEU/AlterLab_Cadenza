import { describe, expect, it } from 'vitest';
import { LAYERS, XFADE, attackRms, dbToGain, hasDamper, keepSeconds, layerOdds, matchGain, pickLayer, softFilterHz, thinSamples, velocityDb } from '../src/audio/pianoLaw';

describe('piano velocity law', () => {
  it('gets louder with every velocity step, and never jumps', () => {
    let prev = velocityDb(1);
    for (let v = 2; v <= 127; v++) {
      const db = velocityDb(v);
      expect(db).toBeGreaterThan(prev);
      expect(db - prev).toBeLessThan(0.8);
      prev = db;
    }
    expect(velocityDb(127)).toBeCloseTo(0, 9);
    expect(velocityDb(1)).toBeLessThan(-30);
  });

  it('picks one layer per strike, and near a boundary either neighbour with odds that follow the velocity', () => {
    for (let v = 1; v <= 127; v++) {
      const o = layerOdds(v);
      expect(o.reduce((s, x) => s + x.p, 0)).toBeCloseTo(1, 9);
      expect(o.length).toBeLessThanOrEqual(2);
      if (o.length === 2) expect(o[1].layer).toBe(o[0].layer + 1);
      expect(pickLayer(v, 0)).toBe(o[0].layer);
      expect(pickLayer(v, 0.999999)).toBe(o[o.length - 1].layer);
    }
  });

  it('moves the colour gradually across each layer boundary', () => {
    for (let i = 0; i < LAYERS.length - 1; i++) {
      const b = LAYERS[i].hi;
      const upper = (v: number) => layerOdds(v).find((x) => x.layer === i + 1)?.p ?? 0;
      expect(upper(b - XFADE)).toBe(0);
      expect(upper(b)).toBeGreaterThan(0.3);
      expect(upper(b)).toBeLessThan(0.7);
      expect(upper(b + XFADE + 1)).toBe(1);
      for (let v = b - XFADE; v <= b + XFADE; v++) expect(upper(v + 1)).toBeGreaterThanOrEqual(upper(v));
    }
  });

  it('uses the right layer in the middle of each range', () => {
    expect(layerOdds(30)).toEqual([{ layer: 0, p: 1 }]);
    expect(layerOdds(76)).toEqual([{ layer: 1, p: 1 }]);
    expect(layerOdds(92)).toEqual([{ layer: 2, p: 1 }]);
    expect(layerOdds(120)).toEqual([{ layer: 3, p: 1 }]);
  });

  it('matches a sample to the reference loudness, within limits', () => {
    const quiet = new Float32Array(4800).fill(0.1);
    const loud = new Float32Array(4800).fill(0.2);
    const a = attackRms([quiet, quiet], 48000);
    const b = attackRms([loud], 48000);
    expect(a).toBeCloseTo(0.1, 6);
    expect(matchGain(a, b)).toBeCloseTo(2, 6);
    expect(matchGain(0.001, 1)).toBe(4);
    expect(matchGain(0, 1)).toBe(1);
  });

  it('darkens only the softest notes, more as they get softer', () => {
    expect(softFilterHz(60)).toBeNull();
    const a = softFilterHz(40) as number;
    const b = softFilterHz(10) as number;
    expect(b).toBeLessThan(a);
    expect(b).toBeGreaterThan(500);
    expect(softFilterHz(8, 96) as number).toBeGreaterThan(3 * 2093 - 1);
    expect(dbToGain(-6)).toBeCloseTo(0.501, 2);
  });
});

describe('piano samples', () => {
  it('thins a dense sample set to gaps of three semitones or less, keeping both ends', () => {
    const dense = [21, 23, 24, 26, 27, 29, 30, 31, 33, 35, 36, 38, 40, 41, 43, 45, 47, 48];
    const thin = thinSamples(dense);
    expect(thin[0]).toBe(21);
    expect(thin[thin.length - 1]).toBe(48);
    for (let i = 1; i < thin.length; i++) expect(thin[i] - thin[i - 1]).toBeLessThanOrEqual(3);
    expect(thin.length).toBeLessThan(dense.length);
    for (const m of thin) expect(dense).toContain(m);
  });

  it('keeps long tails in the bass, short ones in the treble, and no dampers at the top', () => {
    expect(keepSeconds(24)).toBe(8);
    expect(keepSeconds(104)).toBe(3);
    expect(keepSeconds(60)).toBeGreaterThan(keepSeconds(72));
    expect(hasDamper(88)).toBe(true);
    expect(hasDamper(91)).toBe(false);
  });
});
