// Practice time, kept by day in localStorage: the minutes you actually played (time between notes, gaps longer than
// ten seconds left out), the notes played, the days in a row. The home screen's week and streak read it.

import { createStore } from './store';

export interface PracticeLog {
  /** Seconds played per local date, "YYYY-MM-DD". */
  days: Record<string, number>;
  notes: number;
  /** What was last practised, for "Continue". */
  last: { kind: 'song' | 'lesson'; id: string; at: number } | null;
}

const KEY = 'cadenza.practice.v1';
const GAP = 10;

export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function load(): PracticeLog {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<PracticeLog>;
      return { days: p.days && typeof p.days === 'object' ? p.days : {}, notes: typeof p.notes === 'number' ? p.notes : 0, last: p.last ?? null };
    }
  } catch {
    /* storage unavailable or corrupt */
  }
  return { days: {}, notes: 0, last: null };
}

export const practice = createStore<PracticeLog>(typeof localStorage === 'undefined' ? { days: {}, notes: 0, last: null } : load());

let saveTimer: number | undefined;
export function flushPractice(): void {
  if (saveTimer === undefined) return;
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  localStorage.setItem(KEY, JSON.stringify(practice.get()));
}

practice.subscribe(() => {
  if (typeof window === 'undefined' || saveTimer !== undefined) return;
  saveTimer = window.setTimeout(() => {
    try {
      flushPractice();
    } catch {
      /* ignore */
    }
  }, 1500);
});

let lastNoteAt = 0;

/** A note was played (any screen). `now` in milliseconds. */
export function notePlayed(now: number = Date.now()): void {
  const p = practice.get();
  const gap = (now - lastNoteAt) / 1000;
  lastNoteAt = now;
  const add = gap > 0 && gap <= GAP ? gap : 1;
  const k = dayKey(new Date(now));
  practice.set({ ...p, notes: p.notes + 1, days: { ...p.days, [k]: (p.days[k] ?? 0) + add } });
}

export function practised(kind: 'song' | 'lesson', id: string): void {
  practice.set({ ...practice.get(), last: { kind, id, at: Date.now() } });
}

/** Minutes for the last seven days, oldest first, ending today. */
export function week(log: PracticeLog, today: Date = new Date()): { day: string; label: string; minutes: number }[] {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    out.push({ day: dayKey(d), label: 'SMTWTFS'[d.getDay()], minutes: (log.days[dayKey(d)] ?? 0) / 60 });
  }
  return out;
}

/** Days in a row with at least a minute played, counting today if it has one, else from yesterday. */
export function streak(log: PracticeLog, today: Date = new Date()): number {
  const played = (d: Date) => (log.days[dayKey(d)] ?? 0) >= 60;
  let n = 0;
  const d = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (!played(d)) d.setDate(d.getDate() - 1);
  while (played(d)) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}
