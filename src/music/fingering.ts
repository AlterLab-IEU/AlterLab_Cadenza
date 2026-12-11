// Automatic piano fingering: a dynamic-programming search for the least-effort finger sequence, one hand at a
// time, in the tradition of Parncutt et al. (1997) and Kasimi, Nichols and Raphael (ISMIR 2007). Notes that start
// together form a chord; a chord's fingers rise with pitch in the right hand. The left hand is solved as a mirror
// image of the right. Costs come from comfortable and practical spans per finger pair, plus the usual rules: no
// thumb or fifth finger on a black key when it can be helped, no 3-4 alternation, no slides on one finger, and a
// thumb crossing only in the direction a hand can actually cross.

import type { Hand, Note } from './song';
import { isBlack } from './theory';

/** Spans in semitones from the lower-numbered finger to the higher, right hand: [minPrac, minComf, minRel, maxRel, maxComf, maxPrac]. */
const SPAN: Record<string, [number, number, number, number, number, number]> = {
  '1-2': [-5, -3, 1, 5, 8, 10],
  '1-3': [-4, -2, 3, 7, 10, 12],
  '1-4': [-3, -1, 5, 9, 12, 14],
  '1-5': [-1, 1, 7, 10, 13, 15],
  '2-3': [1, 1, 1, 2, 3, 5],
  '2-4': [1, 1, 3, 4, 5, 7],
  '2-5': [2, 2, 5, 6, 8, 10],
  '3-4': [1, 1, 1, 2, 2, 4],
  '3-5': [1, 1, 3, 4, 5, 7],
  '4-5': [1, 1, 1, 2, 3, 5],
};

/** Cost of placing finger fb on pitch b right after finger fa on pitch a (right-hand geometry). */
export function stepCost(fa: number, a: number, fb: number, b: number): number {
  const d = b - a;
  if (fa === fb) {
    if (d === 0) return 0;
    // One finger sliding to a new key: possible, rarely right.
    return 7 + Math.abs(d) * 0.5;
  }
  const lo = Math.min(fa, fb);
  const hi = Math.max(fa, fb);
  const span = fa < fb ? d : -d;
  const [minP, minC, minR, maxR, maxC, maxP] = SPAN[`${lo}-${hi}`];
  let c = 0;
  if (span < minC) c += 2 * (minC - span);
  if (span > maxC) c += 2 * (span - maxC);
  if (span < minR) c += minR - span;
  if (span > maxR) c += span - maxR;
  if (span < minP) c += 10 * (minP - span);
  if (span > maxP) c += 10 * (span - maxP);
  // A crossing (thumb under, or a finger over the thumb) is only easy with the thumb involved.
  if (span < 0 && lo !== 1) c += 6;
  if (span < 0 && lo === 1 && isBlack(fb === 1 ? b : a)) c += 2.5;
  // Every crossing costs something: a pianist only passes the thumb when the line runs out of fingers.
  if (span < 0 && lo === 1) c += 2.5;
  // The weak pair.
  if ((fa === 3 && fb === 4) || (fa === 4 && fb === 3)) c += 1;
  if (d === 0) c += 0.6;
  return c;
}

function keyCost(f: number, m: number, prevBlack: boolean, nextBlack: boolean): number {
  if (!isBlack(m)) return 0;
  if (f === 1) return 2 + (prevBlack || nextBlack ? 0 : 1);
  if (f === 5) return 1;
  return 0;
}

interface Group {
  idx: number[];
  pitches: number[];
  t: number;
  end: number;
}

/** Every way to give k ascending pitches k ascending fingers. */
function combos(k: number): number[][] {
  const out: number[][] = [];
  const rec = (start: number, acc: number[]) => {
    if (acc.length === k) {
      out.push(acc.slice());
      return;
    }
    for (let f = start; f <= 5; f++) {
      acc.push(f);
      rec(f + 1, acc);
      acc.pop();
    }
  };
  rec(1, []);
  return out;
}

const COMBOS = [[], combos(1), combos(2), combos(3), combos(4), combos(5)];

function chordCost(fs: number[], ps: number[]): number {
  let c = 0;
  // A chord spreads the hand about a finger per two semitones (a triad in root position is 1 3 5).
  if (fs.length > 1) c += 0.3 * Math.abs(fs[fs.length - 1] - fs[0] - Math.min(4, Math.round((ps[ps.length - 1] - ps[0]) / 2)));
  for (let i = 1; i < fs.length; i++) {
    const span = ps[i] - ps[i - 1];
    const [, minC, minR, maxR, maxC, maxP] = SPAN[`${fs[i - 1]}-${fs[i]}`];
    if (span > maxP) c += 30;
    if (span > maxC) c += 1.5 * (span - maxC);
    if (span < minC) c += 1.5 * (minC - span);
    if (span > maxR) c += span - maxR;
    if (span < minR) c += minR - span;
  }
  return c;
}

/**
 * Finger one hand's notes (pitches mirrored for the left hand by the caller). Returns a finger per note index of
 * `notes`. Chords above five notes keep their outer five.
 */
function solveHand(notes: { i: number; midi: number; t: number; dur: number }[]): Map<number, number> {
  const groups: Group[] = [];
  const sorted = notes.slice().sort((a, b) => a.t - b.t || a.midi - b.midi);
  for (const n of sorted) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(n.t - g.t) < 0.03) {
      if (!g.pitches.includes(n.midi)) {
        g.idx.push(n.i);
        g.pitches.push(n.midi);
      }
      g.end = Math.max(g.end, n.t + n.dur);
    } else groups.push({ idx: [n.i], pitches: [n.midi], t: n.t, end: n.t + n.dur });
  }
  for (const g of groups) {
    const order = g.pitches.map((p, k) => k).sort((a, b) => g.pitches[a] - g.pitches[b]);
    g.pitches = order.map((k) => g.pitches[k]);
    g.idx = order.map((k) => g.idx[k]);
    if (g.pitches.length > 5) {
      g.pitches = [...g.pitches.slice(0, 2), ...g.pitches.slice(-3)];
      g.idx = [...g.idx.slice(0, 2), ...g.idx.slice(-3)];
    }
  }
  const out = new Map<number, number>();
  if (groups.length === 0) return out;
  const cand = groups.map((g) => COMBOS[g.pitches.length]);
  const cost: number[][] = [];
  const back: number[][] = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const prevG = groups[gi - 1];
    const nextG = groups[gi + 1];
    const prevBlack = prevG ? isBlack(prevG.pitches[0]) : false;
    const nextBlack = nextG ? isBlack(nextG.pitches[0]) : false;
    cost.push([]);
    back.push([]);
    for (let ci = 0; ci < cand[gi].length; ci++) {
      const fs = cand[gi][ci];
      let local = chordCost(fs, g.pitches);
      for (let k = 0; k < fs.length; k++) local += keyCost(fs[k], g.pitches[k], prevBlack, nextBlack);
      if (gi === 0) {
        // A phrase usually starts in a five-finger position around its first note; a slight pull to the middle.
        cost[gi].push(local + (g.pitches.length === 1 ? Math.abs(fs[0] - 2) * 0.3 : 0));
        back[gi].push(-1);
        continue;
      }
      // After a long gap the hand is free to move: only the shape of the chord counts.
      const gap = g.t - prevG.end;
      const free = gap > 0.6;
      let best = Infinity;
      let arg = 0;
      for (let pj = 0; pj < cand[gi - 1].length; pj++) {
        const pf = cand[gi - 1][pj];
        let tc = 0;
        if (!free) {
          // Outer voices carry the hand's motion: lowest to lowest, highest to highest.
          tc += stepCost(pf[0], prevG.pitches[0], fs[0], g.pitches[0]);
          if (pf.length > 1 || fs.length > 1) tc += stepCost(pf[pf.length - 1], prevG.pitches[prevG.pitches.length - 1], fs[fs.length - 1], g.pitches[g.pitches.length - 1]);
          // A finger still holding a note cannot take a new key.
          if (prevG.end > g.t + 0.02) for (const f of fs) if (pf.includes(f) && !g.pitches.some((p, k) => fs[k] === f && prevG.pitches[pf.indexOf(f)] === p)) tc += 8;
        }
        const v = cost[gi - 1][pj] + tc;
        if (v < best) {
          best = v;
          arg = pj;
        }
      }
      cost[gi].push(best + local);
      back[gi].push(arg);
    }
  }
  let ci = 0;
  const last = cost[cost.length - 1];
  for (let k = 1; k < last.length; k++) if (last[k] < last[ci]) ci = k;
  for (let gi = groups.length - 1; gi >= 0; gi--) {
    const fs = cand[gi][ci];
    groups[gi].idx.forEach((ni, k) => out.set(ni, fs[k]));
    ci = back[gi][ci];
  }
  return out;
}

/** Finger every note of a song: returns finger numbers (1 = thumb) indexed like `notes`. */
export function fingerNotes(notes: readonly Note[]): number[] {
  const res = new Array<number>(notes.length).fill(0);
  for (const hand of ['R', 'L'] as Hand[]) {
    const mine = notes.map((n, i) => ({ n, i })).filter((x) => x.n.hand === hand);
    // The left hand is the right hand in a mirror: flip pitch so the same span table applies.
    const input = mine.map(({ n, i }) => ({ i, midi: hand === 'R' ? n.midi : -n.midi + 2 * 62, t: n.t, dur: n.dur }));
    // Solve phrase-sized windows (split at rests longer than a second) so a long piece stays fast.
    let start = 0;
    for (let k = 1; k <= input.length; k++) {
      const brk = k === input.length || input[k].t - (input[k - 1].t + input[k - 1].dur) > 1.0;
      if (!brk) continue;
      const part = input.slice(start, k);
      const map = solveHand(part.map((p) => (hand === 'R' ? p : { ...p, midi: p.midi })));
      for (const [i, f] of map) res[i] = f;
      start = k;
    }
  }
  return res;
}
