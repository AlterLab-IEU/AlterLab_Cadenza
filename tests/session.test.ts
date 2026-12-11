import { describe, expect, it } from 'vitest';
import { newWalk, parseComp, walkBar } from '../src/audio/walking';
import { GROOVES, stepTime, stepsOf, swingRatio } from '../src/audio/grooves';
import { DEFAULT_VOICES, resolveVoices } from '../src/audio/voices';
import { jazzProgression, jazzVoicing, makeChord, parseChord, pc } from '../src/music/theory';
import { SessionBrain } from '../src/modes/sessionBrain';
import { rng } from '../src/core/math';

const approaches = (note: number, targetRoot: number): boolean => {
  const d = (pc(note) - targetRoot + 12) % 12;
  return d === 1 || d === 11 || d === 7 || d === 5;
};

describe('walking bass', () => {
  it('lands on chord tones on 1 and 3 and approaches the next root on 4', () => {
    const changes = ['Dm7', 'G7', 'Cmaj7', 'A7', 'Dm7', 'G7', 'Cmaj7', 'Cmaj7'].map(parseChord);
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = rng(seed);
      const s = newWalk();
      for (const tier of [1, 2, 3]) {
        changes.forEach((ch, i) => {
          const next = changes[(i + 1) % changes.length];
          const bar = walkBar(s, [ch, ch, ch, ch], next, tier, r).filter((n) => !n.ghost);
          expect(bar.map((n) => n.beat)).toEqual([0, 1, 2, 3]);
          expect(pc(bar[0].midi)).toBe(ch.root);
          expect(ch.tones).toContain(pc(bar[2].midi));
          expect(approaches(bar[3].midi, next.root)).toBe(true);
          for (const n of bar) {
            expect(n.midi).toBeGreaterThanOrEqual(31);
            expect(n.midi).toBeLessThanOrEqual(50);
          }
        });
      }
    }
  });

  it('plays a two-feel at the lowest intensity and walks to a mid-bar change', () => {
    const r = rng(9);
    const two = walkBar(newWalk(), Array(4).fill(parseChord('F7')), parseChord('Bb7'), 0, r);
    expect(two.map((n) => n.beat)).toEqual([0, 2]);
    // ii-V in one bar: the root of G7 arrives on beat 3, approached on beat 2.
    const dm = parseChord('Dm7');
    const g7 = parseChord('G7');
    const bar = walkBar(newWalk(), [dm, dm, g7, g7], parseChord('Cmaj7'), 2, r).filter((n) => !n.ghost);
    expect(pc(bar[2].midi)).toBe(g7.root);
    expect(approaches(bar[1].midi, g7.root)).toBe(true);
  });

  it('adds ghosted skip notes before the beat at the top tier', () => {
    const r = rng(3);
    const s = newWalk();
    let ghosts = 0;
    for (let i = 0; i < 16; i++) ghosts += walkBar(s, Array(4).fill(parseChord('C7')), parseChord('F7'), 3, r).filter((n) => n.ghost && n.offset < 0).length;
    expect(ghosts).toBeGreaterThan(2);
  });
});

describe('band voices', () => {
  it('resolves explicit choices over the groove over the defaults', () => {
    expect(resolveVoices(undefined, undefined, GROOVES.pop.voices)).toEqual(DEFAULT_VOICES);
    expect(resolveVoices(undefined, undefined, GROOVES.swing.voices)).toEqual({ kit: 'brushes', bass: 'upright', keys: 'rhodes', comp: 'none' });
    expect(resolveVoices({ keys: 'organ' }, { kit: 'studio', comp: 'guitar' }, GROOVES.swing.voices)).toEqual({ kit: 'studio', bass: 'upright', keys: 'organ', comp: 'guitar' });
  });
});

describe('swing timing', () => {
  it('swings the off-beat eighths and straightens them as the tempo rises', () => {
    const g = GROOVES.swing;
    const slow = 60 / 100;
    expect(stepTime(g, 4, slow)).toBeCloseTo(slow, 6);
    const r = swingRatio(g, slow);
    expect(r).toBeGreaterThan(0.6);
    expect(stepTime(g, 6, slow)).toBeCloseTo(slow * (1 + r), 6);
    const fast = 60 / 240;
    expect(swingRatio(g, fast)).toBeLessThan(r);
    expect(swingRatio(g, fast)).toBeGreaterThan(0.5);
    // Straight grooves keep their sixteenth swing on odd steps only.
    const pop = GROOVES.pop;
    expect(stepTime(pop, 2, 0.5)).toBeCloseTo(0.25, 6);
    expect(stepsOf(GROOVES.jazzwaltz)).toBe(12);
    for (const t of GROOVES.jazzwaltz.tiers) for (const lane of Object.values(t)) expect(lane.length).toBe(12);
    for (const t of GROOVES.swing.tiers) for (const lane of Object.values(t)) expect(lane.length).toBe(16);
  });

  it('parses comping figures with holds', () => {
    expect(parseComp('x-----o-........')).toEqual([{ step: 0, len: 6, accent: true }, { step: 6, len: 2, accent: false }]);
    for (const g of Object.values(GROOVES)) for (const tier of g.comp) for (const fig of tier) expect(fig.length).toBe(stepsOf(g));
  });
});

describe('jazz harmony', () => {
  it('voices chords rootless with the guide tones', () => {
    const g7 = makeChord(7, '7');
    const v = jazzVoicing(g7, null);
    expect(v).toHaveLength(4);
    const pcs = v.map(pc);
    expect(pcs).toContain(11); // B, the third
    expect(pcs).toContain(5); // F, the seventh
    expect(pc(v[0])).not.toBe(7);
    // Voice leading: the next voicing moves little.
    const c = jazzVoicing(makeChord(0, 'maj7'), v);
    const move = c.reduce((s, n, i) => s + Math.abs(n - v[i]), 0);
    expect(move).toBeLessThan(12);
  });

  it('plays ii-V-I-VI in a major key and a jazz blues for blues scales', () => {
    const b = new SessionBrain({ key: 0, scale: 'major', followChords: true, followKey: false, followDynamics: true, split: 60, style: 'swing' });
    const names = [0, 1, 2, 3].map((bar) => b.chordForBeat(bar * 2, 0.5, bar, 0).name);
    expect(names).toEqual(['Dm7', 'G7', 'Cmaj7', 'A7']);
    expect(b.peekChord(0, 3).name).toBe('G7');

    const blues = new SessionBrain({ key: 5, scale: 'blues', followChords: true, followKey: false, followDynamics: true, split: 60, style: 'swing' });
    const bar3 = [0, 1, 2, 3].map((k) => blues.chordForBeat(10 + k * 0.5, 0.5, 3, k).name);
    expect(bar3).toEqual(['Cm7', 'Cm7', 'F7', 'F7']);
    expect(jazzProgression(5, 'blues')).toHaveLength(12);
    expect(blues.progressionChord(5, 0).name).toBe('Bdim7');

    // Pop grooves keep their one-chord-per-bar progression.
    const pop = new SessionBrain({ key: 0, scale: 'major', followChords: true, followKey: false, followDynamics: true, split: 60, style: 'pop' });
    expect(pop.chordForBeat(0, 0.5, 0, 0).name).toBe('C');
  });

  it('follows your left hand over the jazz changes', () => {
    const b = new SessionBrain({ key: 0, scale: 'major', followChords: true, followKey: false, followDynamics: true, split: 60, style: 'swing' });
    b.noteOn(0, 41, 90);
    b.noteOn(0, 45, 90);
    b.noteOn(0, 48, 90);
    b.noteOn(0, 52, 90);
    expect(b.chordForBeat(0.05, 0.5, 0, 0).name).toBe('Fmaj7');
    expect(b.peekChord(0, 3).name).toBe('Fmaj7');
  });

  it('handles 3/4 bars in the jazz waltz', () => {
    const b = new SessionBrain({ key: 2, scale: 'dorian', followChords: true, followKey: false, followDynamics: true, split: 60, style: 'jazzwaltz' });
    expect(b.beatsPerBar).toBe(3);
    expect(b.chordForBeat(0, 0.4, 0, 0).name).toBe('Dm7');
    expect(b.peekChord(0, 2).name).toBe('G7');
  });
});
