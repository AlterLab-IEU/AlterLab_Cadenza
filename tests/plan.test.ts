import { beforeEach, describe, expect, it } from 'vitest';
import { ensurePlan, keepsFor, makePlan, plan, planDid, playerLevel, suggestPiece, type PlanInput } from '../src/core/plan';
import type { SongProgress } from '../src/core/progress';
import { builtinSongs } from '../src/music/library';

const songs = builtinSongs();
const DAY = 86_400_000;
const now = new Date('2026-12-22T18:00:00');
const blank: SongProgress = { levels: {}, bestScore: 0, bestMastery: 0, bestAccuracy: 0, plays: 0, lastPlayed: 0 };
const lessons = (done: number) => Array.from({ length: 38 }, (_, i) => ({ id: `l${i}`, done: i < done }));

function input(done: number, saved: Record<string, Partial<SongProgress>> = {}, at = now): PlanInput {
  return { songs, lessons: lessons(done), now: at, load: (id, hands) => ({ ...blank, ...(saved[`${id}.${hands}`] ?? {}) }) };
}

beforeEach(() => {
  localStorage.clear();
  plan.set({ day: '', items: [], done: [] });
});

describe("today's practice", () => {
  it('is the first lesson and nothing else on the first day', () => {
    expect(makePlan(input(0)).map((x) => x.kind)).toEqual(['lesson']);
  });

  it('warms up, goes on with the course, and mends the phrase that went worst in the latest piece', () => {
    const items = makePlan(input(6, {
      'ode-to-joy.R': { plays: 3, bestMastery: 0.8, weakest: 2, weakestAcc: 0.61, lastPlayed: now.getTime() - DAY },
      'hot-cross-buns.both': { plays: 1, bestMastery: 0.6, weakest: 0, weakestAcc: 0.5, lastPlayed: now.getTime() - 2 * DAY },
    }));
    expect(items.slice(0, 3).map((x) => x.kind)).toEqual(['warmup', 'lesson', 'weak']);
    expect(items[1]).toMatchObject({ lessonId: 'l6' });
    expect(items[2]).toMatchObject({ songId: 'ode-to-joy', hands: 'R', phrase: 2, acc: 0.61 });
  });

  it('does not mend what already went well', () => {
    const items = makePlan(input(6, { 'ode-to-joy.both': { plays: 3, bestMastery: 0.9, weakest: 1, weakestAcc: 0.97, lastPlayed: now.getTime() } }));
    expect(items.some((x) => x.kind === 'weak')).toBe(false);
  });

  it('brings a known piece back when it is due, the better known the later', () => {
    expect(keepsFor(0.96)).toBeGreaterThan(keepsFor(0.86));
    expect(keepsFor(0.86)).toBeGreaterThan(keepsFor(0.72));
    const played = (days: number) => makePlan(input(20, { 'ode-to-joy.both': { plays: 5, bestMastery: 0.9, lastPlayed: now.getTime() - days * DAY } }));
    expect(played(4).some((x) => x.kind === 'review')).toBe(false);
    expect(played(11).find((x) => x.kind === 'review')).toMatchObject({ songId: 'ode-to-joy', days: 11 });
  });

  it('offers a beginner a beginner piece, and never one that has been played', () => {
    expect(playerLevel(input(0))).toBe(1);
    expect(suggestPiece(input(0))?.stars).toBe(1);
    const all = Object.fromEntries(songs.filter((s) => s.stars === 1).map((s) => [`${s.id}.both`, { plays: 1, bestMastery: 0.4, lastPlayed: 1 }]));
    expect(suggestPiece(input(0, all))?.stars).toBe(2);
    // a hard piece played well raises the level
    const hard = songs.filter((s) => s.stars === 3 && !s.hidden)[0];
    expect(playerLevel(input(4, { [`${hard.id}.both`]: { plays: 2, bestMastery: 0.8, lastPlayed: 1 } }))).toBe(3);
  });

  it('stays the same all day, ticks off what is played, and starts again tomorrow', () => {
    const saved = { 'ode-to-joy.R': { plays: 3, bestMastery: 0.8, weakest: 2, weakestAcc: 0.61, lastPlayed: now.getTime() - DAY } };
    ensurePlan(input(6, saved));
    const items = plan.get().items;
    ensurePlan(input(9, saved, new Date(now.getTime() + 3_600_000)));
    expect(plan.get().items).toEqual(items);
    planDid({ kind: 'song', id: 'ode-to-joy', phrases: [0, 1] });
    expect(plan.get().done).toEqual([]);
    planDid({ kind: 'song', id: 'ode-to-joy', phrases: [2, 2] });
    planDid({ kind: 'lesson', id: 'l6' });
    planDid({ kind: 'lesson', id: 'l6' });
    expect(plan.get().done).toEqual(['weak:ode-to-joy:2', 'lesson:l6']);
    ensurePlan(input(7, saved, new Date(now.getTime() + DAY)));
    expect(plan.get().done).toEqual([]);
  });
});
