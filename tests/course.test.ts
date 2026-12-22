import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RhythmFigure } from '../src/ui/figures';
import { COURSE, GLOSSARY, lessonForSong, UNLISTED } from '../src/lessons/course';
import { builtinSongs } from '../src/music/library';
import { DYNAMICS } from '../src/music/theory';
import { EDGES, touchLevel } from '../src/music/dynamics';

describe('the course', () => {
  const at = (id: string) => {
    const i = COURSE.findIndex((l) => l.id === id);
    expect(i, id).toBeGreaterThanOrEqual(0);
    return i;
  };
  const playsAt = COURSE.map((l) => l.steps.some((s) => s.task?.kind === 'song'));

  it('puts a tune under the hands in the very first lesson and a real piece in the fourth', () => {
    const first = COURSE[0].steps.at(-1)?.task;
    expect(first?.kind).toBe('sequence');
    if (first?.kind === 'sequence') expect(first.notes.length).toBeGreaterThan(12);
    expect(COURSE[3].id).toBe('first-piece');
    expect(lessonForSong('ode-to-joy')?.id).toBe('first-piece');
    // steps before the first piece from the library
    expect(COURSE.slice(0, 3).reduce((n, l) => n + l.steps.length, 0)).toBeLessThanOrEqual(16);
  });

  it('never goes four lessons without a piece, before the improvising', () => {
    let gap = 0;
    COURSE.forEach((l, i) => {
      if (l.part === 'Improvising') return;
      gap = playsAt[i] ? 0 : gap + 1;
      expect(gap, l.id).toBeLessThanOrEqual(4);
    });
  });

  it('teaches an idea before the piece that uses it', () => {
    for (const [idea, piece] of [
      ['values', 'piece-twinkle'], ['intervals', 'piece-mary-lamb'], ['staff', 'piece-mary-lamb'], ['rests', 'piece-the-saints'], ['accidentals', 'piece-uskudar'],
      ['minor-scales', 'piece-uskudar'], ['chords', 'piece-paper-boats'], ['scales', 'piece-minuet'], ['hands', 'first-piece'], ['two-hands', 'piece-twinkle'],
    ]) expect(at(idea), `${idea} before ${piece}`).toBeLessThan(at(piece));
    for (const id of ['rests', 'intervals', 'minor-scales', 'inversions']) {
      expect(COURSE[at(id)].steps.filter((s) => s.task).length).toBeGreaterThanOrEqual(3);
    }
  });

  it('keeps every part of the course in one place, and lists every lesson written', () => {
    const parts = COURSE.map((l) => l.part).filter((p, i, all) => p !== all[i - 1]);
    expect(parts).toEqual(['First tunes', 'Time and reading', 'Keys and chords', 'Pieces', 'Improvising']);
    expect(UNLISTED).toEqual([]);
  });

  it('asks for the length of a long note where the lesson is about length', () => {
    const t = COURSE[at('values')].steps.map((s) => s.task).find((x) => x?.kind === 'rhythm' && x.holds);
    expect(t?.kind === 'rhythm' && t.holds).toEqual([0, 0, 2]);
  });
  it('distinguishes rests and dotted notes in the rhythm exercise', () => {
    const rests = renderToStaticMarkup(createElement(RhythmFigure, { beats: 4, pattern: [0, 2], rests: [1, 3] }));
    expect(rests.split('\uE4E5')).toHaveLength(3);
    const dotted = renderToStaticMarkup(createElement(RhythmFigure, { beats: 4, pattern: [0, 1.5, 2] }));
    expect(dotted).toContain('\uE1E7');
  });
  it('counts a minuet in two groups of three on the rhythm diagram', () => {
    const markup = renderToStaticMarkup(createElement(RhythmFigure, { beats: 6, meter: 3, pattern: [0, 1, 2, 3, 4, 5] }));
    const counts = [...markup.matchAll(/>(\d)<\/text>/g)].map(m => Number(m[1]));
    expect(counts).toEqual([1, 2, 3, 1, 2, 3]);
  });
  it('has unique lesson ids and every lesson has steps', () => {
    const ids = COURSE.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of COURSE) expect(l.steps.length).toBeGreaterThan(0);
  });

  it('asks only for keys a 61-key keyboard (C2 to C7) has', () => {
    for (const l of COURSE) {
      for (const s of l.steps) {
        const t = s.task;
        if (!t) continue;
        const notes = t.kind === 'sequence' || t.kind === 'read' ? t.notes : [];
        for (const m of notes) {
          expect(m, `${l.id}: ${s.title}`).toBeGreaterThanOrEqual(36);
          expect(m, `${l.id}: ${s.title}`).toBeLessThanOrEqual(96);
        }
        if (t.kind === 'sequence' && t.fingers) expect(t.fingers.length, `${l.id}: ${s.title}`).toBe(t.notes.length);
        if (t.kind === 'pcs' || t.kind === 'chord') for (const p of t.pcs) expect(p >= 0 && p < 12).toBe(true);
        if (t.kind === 'rhythm') for (const p of t.pattern) expect(p).toBeLessThan(t.beats);
      }
    }
  });

  it('reads treble notes from the treble staff range and bass notes from the bass', () => {
    for (const l of COURSE) {
      for (const s of l.steps) {
        const t = s.task;
        if (t?.kind !== 'read') continue;
        for (const m of t.notes) {
          if (t.clef === 'treble') expect(m).toBeGreaterThanOrEqual(60);
          else expect(m).toBeLessThan(60);
        }
      }
    }
  });

  it('opens only songs that exist', () => {
    const ids = new Set(builtinSongs().map((s) => s.id));
    for (const l of COURSE) for (const s of l.steps) if (s.task?.kind === 'song') expect(ids.has(s.task.songId)).toBe(true);
  });

  it('asks for dynamics the touch meter agrees with', () => {
    for (const l of COURSE) {
      for (const s of l.steps) {
        const t = s.task;
        if (t?.kind !== 'velocity') continue;
        const band = DYNAMICS.filter((d) => d.lo >= t.lo && d.hi <= t.hi).map((d) => d.mark);
        expect(band, s.title).toContain(t.level);
      }
    }
  });

  it('defines its words', () => {
    expect(GLOSSARY.length).toBeGreaterThan(20);
    for (const g of GLOSSARY) expect(g.def.length).toBeGreaterThan(10);
  });
});

describe('one dynamics table', () => {
  it('Updraft bands and the touch meter use the same edges', () => {
    DYNAMICS.forEach((d, i) => {
      expect(touchLevel(d.lo)).toBe(i);
      expect(touchLevel(d.hi)).toBe(i);
      if (i > 0) expect(d.lo).toBe(EDGES[i - 1]);
    });
  });
});

describe('piece lessons', () => {
  const songs = builtinSongs();
  const pieces = COURSE.filter((l) => l.id.startsWith('piece-') || l.id === 'two-hands');
  const contains = (hay: number[], needle: number[]) => {
    for (let i = 0; i + needle.length <= hay.length; i++) if (needle.every((m, k) => hay[i + k] === m)) return true;
    return false;
  };

  it('teaches the new pieces with a listening example, a keyboard exercise and a two-hand finish', () => {
    for (const id of ['twinkle', 'frere-jacques', 'amazing-grace', 'the-saints', 'paper-boats', 'night-train',
      'hanon-1', 'amber-hour', 'salt-air', 'opening-night', 'hot-cross-buns', 'mary-lamb', 'uskudar']) {
      const lesson = lessonForSong(id);
      expect(lesson, id).toBeDefined();
      expect(lesson?.steps.some(s => s.listen?.songId === id)).toBe(true);
      expect(lesson?.steps.some(s => s.task?.kind === 'sequence' && s.task.fingers)).toBe(true);
      expect(lesson?.steps.at(-1)?.task).toMatchObject({ kind: 'song', songId: id, hands: 'both' });
    }
  });

  it('ends with improvising, traded with the band', () => {
    expect(pieces.length).toBe(21);
    const improv = COURSE.filter((l) => l.part === 'Improvising');
    expect(improv.map((l) => l.id)).toEqual(['improv-first-solo', 'improv-blues']);
    for (const l of improv) {
      const last = l.steps[l.steps.length - 1].task;
      expect(last?.kind).toBe('session');
      if (last?.kind === 'session') expect(last.preset.trade).toBe(true);
    }
    expect(COURSE.indexOf(improv[0])).toBe(COURSE.length - 2);
  });

  it('points every song step and every listening at a real piece and real phrases', () => {
    for (const l of pieces) {
      for (const st of l.steps) {
        const refs = [st.listen, st.task?.kind === 'song' ? st.task : undefined].filter((x) => x !== undefined);
        for (const r of refs) {
          const song = songs.find((s) => s.id === r.songId);
          expect(song, `${l.id}: ${r.songId}`).toBeDefined();
          if (song && r.phrases) {
            expect(r.phrases[0]).toBeLessThanOrEqual(r.phrases[1]);
            expect(r.phrases[1]).toBeLessThan(song.phrases.length);
          }
        }
      }
    }
  });

  it('teaches note runs that really are in the piece, with a finger for every note', () => {
    for (const l of pieces) {
      const songId = l.steps.map((s) => (s.task?.kind === 'song' ? s.task.songId : s.listen?.songId)).find((x) => x);
      const song = songs.find((s) => s.id === songId);
      expect(song).toBeDefined();
      if (!song) continue;
      const sorted = [...song.notes].sort((a, b) => a.t - b.t || a.midi - b.midi);
      const runs = [sorted.filter((n) => n.hand === 'R'), sorted.filter((n) => n.hand === 'L'), sorted].map((ns) => ns.map((n) => n.midi));
      for (const st of l.steps) {
        const t = st.task;
        if (t?.kind !== 'sequence') continue;
        expect(runs.some((r) => contains(r, t.notes)), `${l.id}: ${st.title}`).toBe(true);
        if (t.fingers) expect(t.fingers.length).toBe(t.notes.length);
      }
    }
  });
});
