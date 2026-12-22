// Per-song and per-game progress in localStorage: phrase levels persist between sessions, as Rocksmith keeps the
// note density you reached and starts there next time.

export interface SongProgress {
  levels: Record<string, number>;
  bestScore: number;
  bestMastery: number;
  bestAccuracy: number;
  plays: number;
  lastPlayed: number;
  weakest?: number;
  /** How well that phrase went, 0..1. */
  weakestAcc?: number;
}

const songKey = (id: string, hands: string) => `cadenza.song.${id}.${hands}`;

export function loadSong(id: string, hands: string): SongProgress {
  try {
    const raw = localStorage.getItem(songKey(id, hands));
    if (raw) return JSON.parse(raw) as SongProgress;
  } catch {
    /* ignore */
  }
  return { levels: {}, bestScore: 0, bestMastery: 0, bestAccuracy: 0, plays: 0, lastPlayed: 0 };
}

export function saveSong(id: string, hands: string, p: SongProgress): void {
  try {
    localStorage.setItem(songKey(id, hands), JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

/** A piece's record over every hand choice: the most mastered, every play, the latest date. */
export function songOverall(id: string): { bestMastery: number; plays: number; lastPlayed: number } {
  let bestMastery = 0;
  let plays = 0;
  let lastPlayed = 0;
  for (const h of ['both', 'R', 'L']) {
    const p = loadSong(id, h);
    bestMastery = Math.max(bestMastery, p.bestMastery || 0);
    plays += p.plays || 0;
    lastPlayed = Math.max(lastPlayed, p.lastPlayed || 0);
  }
  return { bestMastery, plays, lastPlayed };
}

export function resetSong(id: string): void {
  for (const h of ['both', 'R', 'L']) {
    try {
      localStorage.removeItem(songKey(id, h));
    } catch {
      /* ignore */
    }
  }
}

const ARCADE_KEY = 'cadenza.arcade.v1';

export function arcadeBest(game: string): number {
  try {
    const raw = localStorage.getItem(ARCADE_KEY);
    if (raw) return (JSON.parse(raw) as Record<string, number>)[game] ?? 0;
  } catch {
    /* ignore */
  }
  return 0;
}

export function arcadeRecord(game: string, score: number): boolean {
  try {
    const raw = localStorage.getItem(ARCADE_KEY);
    const all = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    if (score > (all[game] ?? 0)) {
      all[game] = score;
      localStorage.setItem(ARCADE_KEY, JSON.stringify(all));
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}
