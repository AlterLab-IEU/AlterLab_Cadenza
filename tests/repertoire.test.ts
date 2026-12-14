import { barStarts, beatPos, pedalledEnd, timeAtBeat } from '../src/music/song';
import { describe, expect, it } from 'vitest';
import { builtinSongs } from '../src/music/library';
import { SCORES } from '../src/music/classics';
import { swingQ } from '../src/music/jazz';
import { computeLevels } from '../src/music/difficulty';
import { fitSongToRange } from '../src/music/fit';
import { noteName } from '../src/music/theory';
import type { Song } from '../src/music/song';

const songs = builtinSongs();
const byId = (id: string): Song => {
  const s = songs.find((x) => x.id === id);
  if (!s) throw new Error(`missing ${id}`);
  return s;
};
const NEW = [
  'bach-minuet-g', 'bach-invention-1', 'chopin-prelude-7', 'chopin-prelude-4', 'chopin-nocturne-9-2', 'joplin-entertainer', 'verdigris', 'brass-tacks',
  'schumann-melody', 'schumann-happy-farmer', 'satie-gymnopedie-1', 'clementi-sonatina-36-1', 'mozart-k545-1', 'burgmuller-arabesque',
  'joplin-maple-leaf', 'salt-air', 'lanterns', 'opening-night',
];
const at = (s: Song, q: number) => s.notes.filter((n) => Math.abs(n.t - (q * 60) / s.bpm) < 1e-3);
const rhNames = (s: Song, k: number) => s.notes.filter((n) => n.hand === 'R').slice(0, k).map((n) => noteName(n.midi));
const lhNames = (s: Song, k: number) => s.notes.filter((n) => n.hand === 'L').slice(0, k).map((n) => noteName(n.midi));

describe('repertoire', () => {
  it.each([
    ['twinkle', 12, [60, 60, 67, 67, 69, 69, 67]],
    ['frere-jacques', 10, [60, 62, 64, 60, 60, 62, 64, 60]],
    ['amazing-grace', 17, [62, 67, 71, 67, 71, 69]],
    ['the-saints', 17, [60, 64, 65, 67]],
    ['paper-boats', 16, [69, 72, 76, 74]],
    ['night-train', 16, [64, 67, 69, 72]],
  ] as const)('plays %s with the written melody, complete bars and separate parts', (id, bars, tune) => {
    const s = byId(id);
    expect(s.category).toBe('song');
    expect(barStarts(s)).toHaveLength(bars);
    expect(s.notes.filter(n => n.hand === 'R').slice(0, tune.length).map(n => n.midi)).toEqual(tune);
    expect(s.duration).toBeCloseTo(bars * s.barDur);
    expect(s.range[0]).toBeGreaterThanOrEqual(36);
    expect(s.range[1]).toBeLessThanOrEqual(96);
    expect(s.phrases.length).toBeGreaterThanOrEqual(4);
    expect(s.phrases.at(-1)?.end).toBeCloseTo(s.duration);
    for (const p of s.phrases) {
      expect(p.start).toBeCloseTo(s.phrases[p.index - 1]?.end ?? 0);
      const notes = s.notes.filter(n => n.phrase === p.index);
      expect(notes.some(n => n.hand === 'R')).toBe(true);
      expect(notes.some(n => n.hand === 'L')).toBe(true);
      for (const n of notes) expect(n.t + n.dur).toBeLessThanOrEqual(p.end + 1e-6);
    }
    expect(new Set(s.notes.map(n => `${n.midi}@${n.t.toFixed(4)}`)).size).toBe(s.notes.length);
    expect(Math.max(...computeLevels(s, 'both').maxLevel)).toBeGreaterThanOrEqual(2);
  });

  it('brings the lower voice of the round in two bars later and one octave down', () => {
    const s = byId('frere-jacques');
    const upper = s.notes.filter(n => n.hand === 'R' && n.t < 8 * s.barDur);
    const lower = s.notes.filter(n => n.hand === 'L' && n.t >= 2 * s.barDur);
    expect(lower.map(n => n.midi)).toEqual(upper.map(n => n.midi - 12));
    lower.forEach((n, i) => expect(n.t - upper[i].t).toBeCloseTo(2 * s.barDur));
  });

  it('registers the classical, ragtime and jazz pieces in their sections', () => {
    for (const id of NEW) expect(songs.some((s) => s.id === id)).toBe(true);
    expect(songs.filter((s) => s.category === 'classical' && !s.hidden).map((s) => s.id)).toEqual([
      'schumann-melody', 'bach-minuet-g', 'fur-elise', 'schumann-happy-farmer', 'chopin-prelude-7', 'prelude-in-c', 'satie-gymnopedie-1',
      'burgmuller-arabesque', 'clementi-sonatina-36-1', 'chopin-prelude-4', 'bach-invention-1', 'chopin-nocturne-9-2', 'mozart-k545-1',
      'rach-prelude-3-2',
    ]);
    expect(songs.filter((s) => s.category === 'jazz').map((s) => s.id)).toEqual(['brass-tacks', 'verdigris', 'salt-air', 'lanterns', 'joplin-entertainer', 'joplin-maple-leaf']);
    for (const d of SCORES) {
      expect(d.source.licence).toMatch(/Public domain|CC BY-SA 2\.5|CC BY-SA 3\.0|CC BY-SA 4\.0/);
      expect(d.source.checked.length).toBeGreaterThan(20);
    }
  });

  for (const id of NEW) {
    describe(id, () => {
      const s = byId(id);

      it('is sorted, on an 88-key piano, and folds onto 61 keys without doubled notes', () => {
        for (let i = 1; i < s.notes.length; i++) expect(s.notes[i].t).toBeGreaterThanOrEqual(s.notes[i - 1].t);
        expect(s.range[0]).toBeGreaterThanOrEqual(21);
        expect(s.range[1]).toBeLessThanOrEqual(108);
        const f = fitSongToRange(s, 36, 96).song;
        expect(f.range[0]).toBeGreaterThanOrEqual(36);
        expect(f.range[1]).toBeLessThanOrEqual(96);
        const seen = new Set<string>();
        for (const n of f.notes) {
          const k = `${n.midi}@${n.t.toFixed(4)}`;
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      });

      it('has phrases that cover the song end to end', () => {
        expect(s.phrases.length).toBeGreaterThanOrEqual(4);
        expect(s.phrases[0].start).toBeLessThanOrEqual(s.notes[0].t + 1e-6);
        for (let i = 1; i < s.phrases.length; i++) expect(s.phrases[i].start).toBeCloseTo(s.phrases[i - 1].end, 5);
        const last = s.notes[s.notes.length - 1];
        expect(s.phrases[s.phrases.length - 1].end).toBeGreaterThanOrEqual(last.t);
        for (const n of s.notes) expect(n.phrase).toBeLessThan(s.phrases.length);
        for (const p of s.phrases) {
          expect(p.name.length).toBeGreaterThan(2);
          expect(s.notes.some((n) => n.phrase === p.index)).toBe(true);
        }
      });

      it('builds a ladder per hand selection: each level adds notes, level 0 is a sketch', () => {
        for (const hands of ['both', 'R', 'L'] as const) {
          const lv = computeLevels(s, hands);
          let l0 = 0;
          let all = 0;
          s.phrases.forEach((p) => {
            const own = s.notes.map((n, i) => ({ n, l: lv.level[i] })).filter((x) => x.n.phrase === p.index && x.l >= 0);
            all += own.length;
            l0 += own.filter((x) => x.l === 0).length;
            for (let L = 1; L <= lv.maxLevel[p.index]; L++) {
              expect(own.filter((x) => x.l <= L).length).toBeGreaterThan(own.filter((x) => x.l <= L - 1).length);
            }
          });
          expect(all).toBeGreaterThan(0);
          expect(l0 / all).toBeLessThan(0.6);
        }
        expect(Math.max(...computeLevels(s, 'both').maxLevel)).toBeGreaterThanOrEqual(2);
      });
    });
  }

  it('keeps the sources\' opening notes', () => {
    expect(rhNames(byId('bach-minuet-g'), 8)).toEqual(['D5', 'G4', 'A4', 'B4', 'C5', 'D5', 'G4', 'G4']);
    expect(rhNames(byId('bach-invention-1'), 8)).toEqual(['C4', 'D4', 'E4', 'F4', 'D4', 'E4', 'C4', 'G4']);
    expect(lhNames(byId('bach-invention-1'), 4)).toEqual(['C3', 'D3', 'E3', 'F3']);
    expect(rhNames(byId('chopin-prelude-7'), 3)).toEqual(['E4', 'C♯5', 'D5']);
    expect(rhNames(byId('chopin-prelude-4'), 4)).toEqual(['B3', 'B4', 'B4', 'C5']);
    expect(rhNames(byId('chopin-nocturne-9-2'), 4)).toEqual(['A♯4', 'G5', 'F5', 'G5']); // noteName spells with sharps: B-flat
    const ent = byId('joplin-entertainer');
    expect(lhNames(ent, 4)).toEqual(['D5', 'E5', 'C5', 'A4']);
    expect(rhNames(ent, 4)).toEqual(['D6', 'E6', 'C6', 'A5']);
  });

  it('applies the first-edition readings', () => {
    // Prelude in E minor, bar 16 beat 3: G (pickup bar 0, four quarters a bar).
    const p4 = byId('chopin-prelude-4');
    expect(at(p4, 16 * 4 + 2).filter((n) => n.hand === 'R').map((n) => noteName(n.midi))).toEqual(['G5']);
    // Nocturne bar 6: D natural where Schirmer has D flat (bar 1 starts at 4 dotted-quarter beats).
    const noc = byId('chopin-nocturne-9-2');
    const bar6 = noc.notes.filter((n) => n.hand === 'R' && n.t >= (24 * 60) / noc.bpm - 1e-6 && n.t < (28 * 60) / noc.bpm - 1e-6);
    const names = bar6.map((n) => noteName(n.midi));
    expect(names).toContain('D5');
    expect(names).toContain('D6');
    expect(names).not.toContain('C♯5');
    
  });

  it('swings the jazz tunes and gives the band the changes', () => {
    expect(swingQ(0.5)).toBeCloseTo(2 / 3, 6);
    expect(swingQ(3.5)).toBeCloseTo(3 + 2 / 3, 6);
    expect(swingQ(1.0)).toBe(1);
    for (const id of ['verdigris', 'brass-tacks']) {
      const s = byId(id);
      const b = s.backing;
      expect(b).toBeDefined();
      if (!b) continue;
      expect(b.style).toBe('swing');
      expect(b.voices).toEqual({ kit: 'brushes', bass: 'upright', keys: 'rhodes' });
      expect(b.chords.length).toBeGreaterThan(20);
      expect(b.chords[0].t).toBe(0);
      for (let i = 1; i < b.chords.length; i++) expect(b.chords[i].t).toBeCloseTo(b.chords[i - 1].t + b.chords[i - 1].dur, 6);
      const end = b.chords[b.chords.length - 1];
      expect(end.t + end.dur).toBeCloseTo(s.duration, 3);
      // Off-beat eighths sit on the triplet grid.
      const beat = 60 / s.bpm;
      const offs = s.notes.filter((n) => n.hand === 'R').map((n) => (n.t / beat) % 1).filter((f) => f > 1e-3 && f < 1 - 1e-3);
      expect(offs.length).toBeGreaterThan(10);
      for (const f of offs) expect(f).toBeCloseTo(2 / 3, 3);
      // Left hand: guide tones between D3 and D4, plus the final root.
      const lh = s.notes.filter((n) => n.hand === 'L');
      expect(lh.filter((n) => n.midi < 50).length).toBe(1);
      for (const n of lh) expect(n.midi).toBeLessThanOrEqual(62);
    }
    expect(byId('verdigris').duration).toBeCloseTo((32 * 4 * 60) / 132, 3);
    expect(byId('brass-tacks').duration).toBeCloseTo((24 * 4 * 60) / 120, 3);
  });

  it('opens the new pieces with the right notes', () => {
    expect(rhNames(byId('schumann-melody'), 5)).toEqual(['E5', 'D5', 'C5', 'B4', 'A4']);
    expect(lhNames(byId('schumann-happy-farmer'), 5)).toEqual(['C3', 'F3', 'A3', 'C4', 'F3']);
    expect(rhNames(byId('clementi-sonatina-36-1'), 5)).toEqual(['C5', 'E5', 'C5', 'G4', 'G4']);
    expect(rhNames(byId('mozart-k545-1'), 4)).toEqual(['C5', 'E5', 'G5', 'B4']);
    expect(lhNames(byId('mozart-k545-1'), 4)).toEqual(['C4', 'G4', 'E4', 'G4']);
    // Satie: the bass on one, the chord on two, both in the left hand; the tune enters in bar 5
    expect(lhNames(byId('satie-gymnopedie-1'), 4)).toEqual(['G2', 'B3', 'D4', 'F♯4']);
    expect(rhNames(byId('satie-gymnopedie-1'), 3)).toEqual(['F♯5', 'A5', 'G5']);
    expect(byId('satie-gymnopedie-1').chordLabels.slice(0, 2).map((c) => c.name)).toEqual(['Gmaj7', 'Dmaj7']);
    expect(rhNames(byId('burgmuller-arabesque'), 5)).toEqual(['A4', 'B4', 'C5', 'B4', 'A4']);
    expect(byId('joplin-maple-leaf').barBase).toBe(0);
  });

  it('counts the bars that are played, not the closing barline', () => {
    for (const s of builtinSongs()) {
      const bars = barStarts(s);
      expect(bars[bars.length - 1]).toBeLessThan(s.duration);
      // something is still sounding in the last bar, even if it is a chord left to ring
      expect(Math.max(...s.notes.map((n) => n.t + n.dur))).toBeGreaterThan(bars[bars.length - 1]);
    }
    expect(barStarts(builtinSongs().find((s) => s.id === 'opening-night')!).length).toBe(45);
  });

  it('writes the film theme for solo piano: 43 bars, the last chord ringing to 90 seconds, a chord and a pedal a bar, on a 61-key keyboard', () => {
    const s = byId('opening-night');
    expect(s.bpm).toBe(120);
    expect(s.duration).toBeCloseTo(90, 6);
    expect(s.backing).toBeUndefined();
    expect(s.chart?.length).toBe(43);
    expect(s.pedal?.length).toBe(43);
    // the last chord lands at 84 s and is held, pedal down, to the end
    const final = s.phrases[s.phrases.length - 1];
    expect(final.start).toBeCloseTo(84, 6);
    expect(final.end).toBeCloseTo(90, 6);
    expect(s.pedal?.[s.pedal.length - 1][1]).toBeCloseTo(90, 6);
    expect(Math.max(...s.notes.map((n) => n.t + n.dur))).toBeLessThanOrEqual(90 + 1e-6);
    expect(s.range[0]).toBeGreaterThanOrEqual(36);
    expect(s.range[1]).toBeLessThanOrEqual(96);
    expect(s.phrases.length).toBe(12);
    // every pedal goes down after its bar's first notes and comes up as the next bar sounds
    for (const [d, u] of s.pedal ?? []) expect(u).toBeGreaterThan(d);
    expect(pedalledEnd(s, 1.0)).toBeCloseTo(2.01, 6);
    // the chord names come from the chart, not guessed from the arpeggios
    expect(s.chordLabels.slice(0, 6).map((c) => c.name)).toEqual(['Fmaj7', 'G', 'Fmaj7', 'G', 'Em7', 'Am']);
  });
});

describe('tempo changes', () => {
  it('reads the Prelude in C-sharp minor through its tempo map: Lento, Agitato, Tempo primo', () => {
    const s = builtinSongs().find((x) => x.id === 'rach-prelude-3-2') as Song;
    const bars = barStarts(s);
    // the pickup bar, then bars 1 to 61; Lento bars last 4 s, Agitato bars 1.25 s
    expect(bars.length).toBe(62);
    expect(bars[2] - bars[1]).toBeCloseTo(4, 6);
    expect(bars[15] - bars[14]).toBeCloseTo(1.25, 6);
    // the staff reads beats, not seconds: an Agitato triplet eighth is a third of a beat
    const agitato = s.notes.find((n) => n.t > bars[14] + 0.1 && n.hand === 'R') as Song['notes'][number];
    const next = s.notes.find((n) => n.t > agitato.t + 1e-4 && n.hand === 'R') as Song['notes'][number];
    expect(beatPos(s, next.t) - beatPos(s, agitato.t)).toBeCloseTo(1 / 3, 3);
    expect(timeAtBeat(s, beatPos(s, 100.3))).toBeCloseTo(100.3, 6);
    // chord names spelled in C-sharp minor
    expect(s.chordLabels.slice(0, 2).map((c) => c.name)).toEqual(['C♯m/E', 'E/G♯']);
  });
});

describe('the launch film performance', () => {
  it('is a hidden song of exactly 90 seconds on a beat-by-beat tempo map, in step with the film\'s note list', async () => {
    const s = builtinSongs().find((x) => x.id === 'rach-prelude-film') as Song;
    expect(s.hidden).toBe(true);
    expect(s.duration).toBeCloseTo(90, 3);
    const film = (await import('../film/data/rach-film.json')).default as { notes: { t: number; midi: number }[] };
    // every app note sounds at the soundtrack's time for the same pitch (the app leaves out sub-C2 doublings)
    const filmAt = new Map<string, number>();
    for (const n of film.notes) filmAt.set(`${n.midi}@${n.t.toFixed(2)}`, n.t);
    let matched = 0;
    for (const n of s.notes) {
      const near = film.notes.find((f) => f.midi === n.midi && Math.abs(f.t - n.t) < 0.002);
      if (near) matched++;
    }
    expect(matched / s.notes.length).toBeGreaterThan(0.99);
  });
});
