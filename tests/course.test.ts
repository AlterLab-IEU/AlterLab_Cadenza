import { describe, expect, it } from 'vitest';
import { COURSE, GLOSSARY } from '../src/lessons/course';
import { builtinSongs } from '../src/music/library';
import { DYNAMICS } from '../src/music/theory';
import { EDGES, touchLevel } from '../src/music/dynamics';

describe('the course', () => {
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
  const pieces = COURSE.filter((l) => l.part === 'Pieces');
  const contains = (hay: number[], needle: number[]) => {
    for (let i = 0; i + needle.length <= hay.length; i++) if (needle.every((m, k) => hay[i + k] === m)) return true;
    return false;
  };

  it('has eight pieces after the basics, then improvising', () => {
    expect(pieces.length).toBe(8);
    const improv = COURSE.filter((l) => l.part === 'Improvising');
    expect(improv.map((l) => l.id)).toEqual(['improv-first-solo', 'improv-blues']);
    for (const l of improv) {
      const last = l.steps[l.steps.length - 1].task;
      expect(last?.kind).toBe('session');
      if (last?.kind === 'session') expect(last.preset.trade).toBe(true);
    }
    expect(COURSE.indexOf(pieces[0])).toBeGreaterThan(COURSE.findIndex((l) => l.id === 'first-piece'));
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
