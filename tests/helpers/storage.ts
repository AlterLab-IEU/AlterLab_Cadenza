import { vi } from 'vitest';

/** Browser storage for the Node tests, installed before any app module reads it. */
export const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  get length() {
    return store.size;
  },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
});

// Node reports the language of the machine it runs on, and the app starts in it: the tests read English on any machine.
Object.defineProperty(globalThis, 'navigator', { value: { language: 'en-GB' }, configurable: true, writable: true });
