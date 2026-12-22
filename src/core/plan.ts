// Today's practice, about a quarter of an hour of it: something to warm up on, the next step of the course, the place
// that went worst in the piece you are learning, and a piece due to be played again before it fades. It is worked out
// once a day from what the app already knows (weakest phrases, mastery, dates) and ticked off as it is played.

import type { Song } from '../music/song';
import type { ArcadeId } from '../modes/arcade/common';
import { createStore } from './store';
import { dayKey } from './practice';
import type { SongProgress } from './progress';

export type PlanItem =
  | { key: string; kind: 'warmup'; game: ArcadeId; minutes: number }
  | { key: string; kind: 'lesson'; lessonId: string; minutes: number }
  /** A phrase to loop below tempo: the one the last run was weakest in. */
  | { key: string; kind: 'weak'; songId: string; hands: 'both' | 'R' | 'L'; phrase: number; acc: number | null; minutes: number }
  /** A piece you know that has not been played for a while. */
  | { key: string; kind: 'review'; songId: string; days: number; minutes: number }
  /** Something at your level that you have not tried. */
  | { key: string; kind: 'new'; songId: string; minutes: number };

export interface PlanInput {
  songs: readonly Song[];
  load(id: string, hands: string): SongProgress;
  /** Lessons in order with what is done, and the pieces they teach. */
  lessons: { id: string; done: boolean }[];
  now: Date;
}

const DAY = 86_400_000;
const HANDS = ['both', 'R', 'L'] as const;

/** Days a piece keeps before it is due again: the better it is known, the longer. */
export const keepsFor = (mastery: number): number => (mastery >= 0.95 ? 21 : mastery >= 0.85 ? 10 : mastery >= 0.7 ? 5 : 3);

interface Known {
  song: Song;
  mastery: number;
  plays: number;
  last: number;
  weak: { hands: 'both' | 'R' | 'L'; phrase: number; acc: number | null; at: number } | null;
}

function known(input: PlanInput): Known[] {
  const out: Known[] = [];
  for (const song of input.songs) {
    if (song.hidden) continue;
    let mastery = 0;
    let plays = 0;
    let last = 0;
    let weak: Known['weak'] = null;
    for (const h of HANDS) {
      const p = input.load(song.id, h);
      mastery = Math.max(mastery, p.bestMastery || 0);
      plays += p.plays || 0;
      last = Math.max(last, p.lastPlayed || 0);
      if (p.weakest !== undefined && p.weakest < song.phrases.length && (p.weakestAcc === undefined || p.weakestAcc < 0.95) && (!weak || p.lastPlayed > weak.at)) {
        weak = { hands: h, phrase: p.weakest, acc: p.weakestAcc ?? null, at: p.lastPlayed };
      }
    }
    if (plays > 0) out.push({ song, mastery, plays, last, weak });
  }
  return out.sort((a, b) => b.last - a.last);
}

/** The hardest stars that suit the player: one more than the hardest piece played well, or what the course has reached. */
export function playerLevel(input: PlanInput): number {
  const best = known(input).filter((k) => k.mastery >= 0.7).reduce((m, k) => Math.max(m, k.song.stars), 0);
  const done = input.lessons.filter((l) => l.done).length;
  const course = done >= 24 ? 3 : done >= 12 ? 2 : 1;
  return Math.min(5, Math.max(best, course));
}

/** The easiest listed piece at the player's level that has never been played. */
export function suggestPiece(input: PlanInput, not: ReadonlySet<string> = new Set()): Song | null {
  const played = new Set(known(input).map((k) => k.song.id));
  const level = playerLevel(input);
  const open = input.songs.filter((s) => !s.hidden && s.category !== 'exercise' && s.category !== 'imported' && !played.has(s.id) && !not.has(s.id));
  for (const want of [level, level + 1, level - 1]) {
    const at = open.filter((s) => s.stars === want);
    if (at.length) return at[Math.floor(input.now.getTime() / DAY) % at.length];
  }
  return open[0] ?? null;
}

export function makePlan(input: PlanInput): PlanItem[] {
  const items: PlanItem[] = [];
  const today = Math.floor(input.now.getTime() / DAY);
  const done = input.lessons.filter((l) => l.done).length;
  const mine = known(input);
  // warm-up: finding keys while they are still new; later scales, hands together, touch and the ear by turns
  const games: ArcadeId[] = done < 5 ? ['notehunt'] : done < 14 ? ['notehunt', 'echo'] : ['scalerunner', 'tandem', 'echo', 'updraft', 'chordsiege'];
  const game = games[today % games.length];
  // on the very first day the first lesson is the warm-up
  if (done > 0 || mine.length > 0) items.push({ key: `warmup:${game}`, kind: 'warmup', game, minutes: 3 });
  const lesson = input.lessons.find((l) => !l.done);
  if (lesson) items.push({ key: `lesson:${lesson.id}`, kind: 'lesson', lessonId: lesson.id, minutes: 6 });
  const used = new Set<string>();
  const weak = mine.find((k) => k.weak && k.mastery < 0.98);
  if (weak?.weak) {
    items.push({ key: `weak:${weak.song.id}:${weak.weak.phrase}`, kind: 'weak', songId: weak.song.id, hands: weak.weak.hands, phrase: weak.weak.phrase, acc: weak.weak.acc, minutes: 4 });
    used.add(weak.song.id);
  }
  const due = mine
    .filter((k) => !used.has(k.song.id) && k.mastery >= 0.5)
    .map((k) => ({ k, days: Math.floor((input.now.getTime() - k.last) / DAY), over: (input.now.getTime() - k.last) / DAY / keepsFor(k.mastery) }))
    .filter((x) => x.over >= 1)
    .sort((a, b) => b.over - a.over)[0];
  if (due) {
    items.push({ key: `review:${due.k.song.id}`, kind: 'review', songId: due.k.song.id, days: due.days, minutes: Math.max(1, Math.round(due.k.song.duration / 60)) + 1 });
    used.add(due.k.song.id);
  }
  // room for something new once there is nothing to mend
  if (items.length < 3 && (done >= 5 || mine.length > 0)) {
    const s = suggestPiece(input, used);
    if (s) items.push({ key: `new:${s.id}`, kind: 'new', songId: s.id, minutes: 4 });
  }
  return items;
}

// ---------- the day's plan, kept ----------

export interface DayPlan {
  day: string;
  items: PlanItem[];
  done: string[];
}

const KEY = 'cadenza.plan.v1';

function load(): DayPlan {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<DayPlan>;
      if (typeof p.day === 'string' && Array.isArray(p.items) && Array.isArray(p.done)) return { day: p.day, items: p.items, done: p.done };
    }
  } catch {
    /* storage unavailable or corrupt */
  }
  return { day: '', items: [], done: [] };
}

export const plan = createStore<DayPlan>(typeof localStorage === 'undefined' ? { day: '', items: [], done: [] } : load());

plan.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(plan.get()));
  } catch {
    /* ignore */
  }
});

/** Make today's plan if there is none yet. It stays the same all day, so that what you have done stays ticked. */
export function ensurePlan(input: PlanInput): void {
  const day = dayKey(input.now);
  if (plan.get().day === day && plan.get().items.length) return;
  plan.set({ day, items: makePlan(input), done: [] });
}

/** Something was practised: tick what it covers. A song counts for its review, a loop for its weak phrase. */
export function planDid(what: { kind: 'game'; id: string } | { kind: 'lesson'; id: string } | { kind: 'song'; id: string; phrases?: [number, number] }): void {
  const p = plan.get();
  if (!p.items.length) return;
  const hit = p.items.filter((it) => {
    if (what.kind === 'game') return it.kind === 'warmup' && it.game === what.id;
    if (what.kind === 'lesson') return it.kind === 'lesson' && it.lessonId === what.id;
    if (it.kind === 'weak') return it.songId === what.id && (!what.phrases || (it.phrase >= what.phrases[0] && it.phrase <= what.phrases[1]));
    return (it.kind === 'review' || it.kind === 'new') && it.songId === what.id && !what.phrases;
  }).map((it) => it.key).filter((k) => !p.done.includes(k));
  if (hit.length) plan.set({ done: [...p.done, ...hit] });
}
