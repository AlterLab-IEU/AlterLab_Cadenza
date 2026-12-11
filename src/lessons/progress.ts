// Course progress in localStorage: the furthest step reached in each lesson, and which lessons are finished.

import { createStore } from '../core/store';

export interface CourseProgress {
  done: string[];
  at: Record<string, number>;
}

const KEY = 'cadenza.lessons.v1';

function load(): CourseProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<CourseProgress>;
      return { done: Array.isArray(p.done) ? p.done : [], at: p.at && typeof p.at === 'object' ? p.at : {} };
    }
  } catch {
    /* storage unavailable or corrupt */
  }
  return { done: [], at: {} };
}

export const courseProgress = createStore<CourseProgress>(typeof localStorage === 'undefined' ? { done: [], at: {} } : load());

courseProgress.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(courseProgress.get()));
  } catch {
    /* ignore */
  }
});

export function markLesson(id: string, step: number, finished: boolean): void {
  const p = courseProgress.get();
  const at = { ...p.at, [id]: Math.max(p.at[id] ?? 0, step) };
  const done = finished && !p.done.includes(id) ? [...p.done, id] : p.done;
  courseProgress.set({ at, done });
}

export function resetCourse(): void {
  courseProgress.set({ done: [], at: {} });
}

/** Where to open a lesson: from the top when it is finished, otherwise at the furthest step reached. */
export function lessonStart(lesson: { id: string; steps: unknown[] }): number {
  const p = courseProgress.get();
  return p.done.includes(lesson.id) ? 0 : Math.min(p.at[lesson.id] ?? 0, lesson.steps.length - 1);
}
