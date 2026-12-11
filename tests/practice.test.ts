import { describe, expect, it } from 'vitest';
import { dayKey, streak, week, type PracticeLog } from '../src/core/practice';

const log = (days: Record<string, number>): PracticeLog => ({ days, notes: 0, last: null });
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);

describe('practice log', () => {
  it('keys days by local date', () => {
    expect(dayKey(d(2026, 12, 3))).toBe('2026-12-03');
  });
  it('lists the last seven days, oldest first, in minutes', () => {
    const w = week(log({ '2026-12-11': 600, '2026-12-05': 60 }), d(2026, 12, 11));
    expect(w.map((x) => x.day)).toEqual(['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']);
    expect(w[0].minutes).toBe(1);
    expect(w[6].minutes).toBe(10);
  });
  it('counts a streak through today, or through yesterday when today is empty', () => {
    const l = log({ '2026-12-09': 120, '2026-12-10': 90, '2026-12-11': 61 });
    expect(streak(l, d(2026, 12, 11))).toBe(3);
    expect(streak(log({ '2026-12-09': 120, '2026-12-10': 90 }), d(2026, 12, 11))).toBe(2);
    expect(streak(log({ '2026-12-10': 30 }), d(2026, 12, 11))).toBe(0);
  });
});
