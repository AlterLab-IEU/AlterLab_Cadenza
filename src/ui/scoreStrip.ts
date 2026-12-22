// The staff that follows the playhead: a grand staff engraved in Bravura (SMuFL) above the highway, in
// proportional time so it scrolls in step with the notes below. Right hand on the upper staff, left on the lower.
//
// It is engraved the way a printed page is: clefs, key signature and time signature; notes spelled in the piece's
// key (keys.ts), with an accidental only where the signature and the bar so far do not already say it; note values,
// ties, rests, beams and triplets from notation.ts; the score's slurs; one stem per chord, seconds set either side
// of it; a clef change where a hand moves to the other register; bar numbers that count a pickup as bar 0.
// Played notes turn to blue pencil, misses are circled in red, notes played for you are graphite. Fingering stands
// outside the notes: over the right hand, under the left.

import { barNumber, beatPos, timeAtBeat, type Hand, type Song } from '../music/song';
import { PALETTE } from '../core/palette';
import { lowerBound } from '../core/math';
import { makeKey, parseKey, signatureLetters, spell, type Key } from '../music/keys';
import { notate, type Clef, type Head, type Notation, type Piece } from '../music/notation';

export type StripState = 'pending' | 'hit' | 'miss' | 'ghost' | 'auto';

export interface StripView {
  song: Song;
  /** Song time at the playhead, seconds. */
  s: number;
  state(i: number): StripState;
  /** The key came up too early: the head gets a red cut after it. */
  short?(i: number): boolean;
  fingers: readonly number[] | null;
  dynamics: readonly { t: number; glyph: string }[];
  /** A still engraving (an incipit): this time sits just after the time signature, and there is no playhead. */
  from?: number;
}

const G = {
  pedal: '\uE650',
  pedalUp: '\uE655',
  clef: { treble: '\uE050', bass: '\uE062' } as Record<Clef, string>,
  clefChange: { treble: '\uE07A', bass: '\uE07C' } as Record<Clef, string>,
  brace: '\uE000',
  head: { whole: '\uE0A2', half: '\uE0A3', black: '\uE0A4' } as Record<Head, string>,
  flat: '\uE260',
  natural: '\uE261',
  sharp: '\uE262',
  dsharp: '\uE263',
  dflat: '\uE264',
  dot: '\uE1E7',
  flagUp: ['', '\uE240', '\uE242', '\uE244', '\uE246'],
  flagDown: ['', '\uE241', '\uE243', '\uE245', '\uE247'],
  restWhole: '\uE4E3',
  restHalf: '\uE4E4',
  rests: ['\uE4E5', '\uE4E6', '\uE4E7', '\uE4E8', '\uE4E9'],
  digit: (d: number) => String.fromCharCode(0xe080 + d),
  tupletDigit: (d: number) => String.fromCharCode(0xe880 + d),
};
const ACC_GLYPH: Record<number, string> = { [-2]: G.dflat, [-1]: G.flat, 0: G.natural, 1: G.sharp, 2: G.dsharp };

/** Diatonic step of each clef's bottom line (C4 = 28). */
const BOTTOM: Record<Clef, number> = { treble: 30, bass: 18 };
// Key-signature positions (diatonic steps) in the order the accidentals are written.
const SIG_STEPS = {
  treble: { sharp: [38, 35, 39, 36, 33, 37, 34], flat: [34, 37, 33, 36, 32, 35, 31] },
  bass: { sharp: [24, 21, 25, 22, 19, 23, 20], flat: [20, 23, 19, 22, 18, 21, 17] },
};
/** Notehead width, stem and beam measures, in staff spaces. */
const HEAD = 1.18;
const STEM = 3.5;
const BEAM = 0.5;
const BEAM_STEP = 0.75;

/** A piece with its place on the staff. All heights are staff spaces below the staff's top line. */
interface Placed extends Piece {
  clef: Clef;
  up: boolean;
  /** Head heights, lowest note first (parallel to `notes`). */
  ys: number[];
  steps: number[];
  stemEnd: number;
  top: number;
  bottom: number;
  /** Where fingering starts: clear of stems, beams and slurs. */
  finger: number;
}

interface PlacedSlur {
  hand: Hand;
  p0: number;
  p1: number;
  y0: number;
  y1: number;
  /** Height of the arc: up is negative. */
  h: number;
}

interface Prepared {
  key: Key;
  n: Notation;
  pieces: Record<Hand, Placed[]>;
  /** Beams per hand: pieces in order, the beam line at its ends. */
  beams: Record<Hand, { of: Placed[]; y0: number; y1: number }[]>;
  tuplets: Record<Hand, { of: Placed[]; n: number; beamed: boolean; edge: number }[]>;
  slurs: PlacedSlur[];
  acc: string[];
  /** Staff spaces needed above the upper staff, between the two (bar by bar, not the worst of each) and below. */
  reach: { above: number; between: number; below: number };
  /** Staff spaces per beat of the song's grid. */
  perBeat: number;
}

const yOf = (step: number, clef: Clef): number => 4 - (step - BOTTOM[clef]) / 2;

function signatureAlterFor(key: Key, letter: number): number {
  for (const s of signatureLetters(key)) if (s.letter === letter) return s.alter;
  return 0;
}

/** Accidentals per note: the signature's, then whatever the bar has already said for that line or space, per staff. */
function accidentals(song: Song, key: Key): { acc: string[]; step: number[] } {
  const barTimes = song.beats.filter((b) => b.bar).map((b) => b.t);
  const memory = new Map<string, number>();
  let memBar = -1;
  const acc: string[] = [];
  const step: number[] = [];
  for (const n of song.notes) {
    const sp = spell(n.midi, key);
    const bar = Math.max(0, lowerBound(barTimes, n.t + 1e-6, (x) => x) - 1);
    if (bar !== memBar) {
      memory.clear();
      memBar = bar;
    }
    const mk = `${n.hand}:${sp.step}`;
    const current = memory.has(mk) ? (memory.get(mk) as number) : signatureAlterFor(key, sp.letter);
    acc.push(sp.alter !== current ? ACC_GLYPH[sp.alter] ?? '' : '');
    memory.set(mk, sp.alter);
    step.push(sp.step);
  }
  return { acc, step };
}

const cache = { play: new WeakMap<Song, Prepared>(), still: new WeakMap<Song, Prepared>() };
function prepare(song: Song, still: boolean): Prepared {
  const store = still ? cache.still : cache.play;
  let P = store.get(song);
  if (!P) store.set(song, (P = engrave(song, still)));
  return P;
}

function engrave(song: Song, still: boolean): Prepared {
  const key = parseKey(song.keyName) ?? makeKey(0, 'major');
  const n = notate(song);
  const { acc, step } = accidentals(song, key);
  const pieces: Record<Hand, Placed[]> = { R: [], L: [] };
  const all: Placed[] = n.pieces.map((p) => {
    const clef = n.clefs[p.hand][Math.min(p.bar, n.clefs[p.hand].length - 1)] ?? (p.hand === 'R' ? 'treble' : 'bass');
    const steps = p.notes.map((i) => step[i]);
    const ys = steps.map((s) => yOf(s, clef));
    const hi = Math.min(...ys, 99);
    const lo = Math.max(...ys, -99);
    const up = hi + lo > 4; // the head farther from the middle line decides
    const q: Placed = { ...p, clef, steps, ys, up, stemEnd: 0, top: 0, bottom: 4, finger: 0 };
    return q;
  });
  // the usual gap between notes sets the scale: about three spaces, never so tight that heads touch
  const gaps: number[] = [];
  for (const hand of ['R', 'L'] as const) {
    let prev = -1;
    for (const p of all) {
      if (p.hand !== hand || !p.notes.length || p.second) continue;
      if (prev >= 0 && p.p - prev > 0.01) gaps.push(p.p - prev);
      prev = p.p;
    }
  }
  gaps.sort((a, b) => a - b);
  const small = gaps.length ? gaps[Math.floor(gaps.length * 0.12)] : 1;
  const perBeat = Math.max(still ? 5.5 : 7, Math.min(24, (still ? 2.5 : 2.8) / small));

  // a second voice pushes the first voice's stems the other way
  const forced = new Map<number, boolean>();
  all.forEach((s) => {
    if (s.grace) s.up = true;
    if (!s.second || s.grace) return;
    let higher = true;
    all.forEach((p, i) => {
      if (p.hand !== s.hand || p.second || !p.notes.length || p.end <= s.p - 1e-6 || p.p >= s.end - 1e-6) return;
      higher = Math.min(...s.ys) <= Math.min(...p.ys);
      forced.set(p.beam >= 0 ? -1 - p.beam : i, !higher);
    });
    s.up = higher;
  });
  const singleStem = (p: Placed) => {
    const hi = Math.min(...p.ys);
    const lo = Math.max(...p.ys);
    const extra = p.flags > 2 ? (p.flags - 2) * 0.7 : 0;
    p.stemEnd = p.up ? Math.min(hi - STEM - extra, 2) : Math.max(lo + STEM + extra, 2);
  };
  all.forEach((p, i) => {
    if (!p.notes.length) return;
    const f = forced.get(i);
    if (f !== undefined && p.beam < 0) p.up = f;
    singleStem(p);
  });
  const beams: Prepared['beams'] = { R: [], L: [] };
  n.beams.forEach((idx, b) => {
    const of = idx.map((i) => all[i]);
    const hi = Math.min(...of.flatMap((p) => p.ys));
    const lo = Math.max(...of.flatMap((p) => p.ys));
    const up = forced.get(-1 - b) ?? hi + lo > 4;
    for (const p of of) {
      p.up = up;
      singleStem(p);
    }
    const first = of[0];
    const last = of[of.length - 1];
    const dx = Math.max(1, (last.p - first.p) * perBeat);
    const cap = Math.min(1.2, dx * 0.16);
    const ends = of.map((p) => p.stemEnd);
    const inner = up ? Math.min(...ends) : Math.max(...ends);
    const flat = up ? inner < Math.min(first.stemEnd, last.stemEnd) - 0.01 : inner > Math.max(first.stemEnd, last.stemEnd) + 0.01;
    const rise = flat ? 0 : Math.max(-cap, Math.min(cap, last.stemEnd - first.stemEnd));
    const at = (p: Placed) => (rise * (p.p - first.p) * perBeat) / dx;
    // the shortest stem still leaves room for its beams
    let y0 = up ? 99 : -99;
    for (const p of of) {
      const need = 2.7 + Math.max(0, p.flags - 1) * BEAM_STEP;
      const y = up ? Math.min(Math.min(...p.ys) - need, 2) - at(p) : Math.max(Math.max(...p.ys) + need, 2) - at(p);
      y0 = up ? Math.min(y0, y) : Math.max(y0, y);
    }
    for (const p of of) p.stemEnd = y0 + at(p);
    beams[first.hand].push({ of, y0, y1: y0 + rise });
  });
  for (const p of all) {
    if (p.notes.length) {
      const hi = Math.min(...p.ys) - 0.55;
      const lo = Math.max(...p.ys) + 0.55;
      const stem = p.head !== 'whole';
      p.top = stem && p.up ? Math.min(hi, p.stemEnd - (p.beam >= 0 ? BEAM / 2 : 0)) : hi;
      p.bottom = stem && !p.up ? Math.max(lo, p.stemEnd + (p.beam >= 0 ? BEAM / 2 : 0)) : lo;
      if (p.staccato) {
        if (p.up) p.bottom += 0.8;
        else p.top -= 0.8;
      }
    }
    pieces[p.hand].push(p);
  }
  for (const hand of ['R', 'L'] as const) pieces[hand].sort((a, b) => a.p - b.p || (a.second ? 1 : 0) - (b.second ? 1 : 0));

  const tuplets: Prepared['tuplets'] = { R: [], L: [] };
  const runs = { R: { end: -1, n: 0 }, L: { end: -1, n: 0 } };
  for (const t of n.tuplets) {
    const of = t.pieces.map((i) => all[i]);
    const run = runs[of[0].hand];
    run.n = Math.abs(of[0].p - run.end) < 0.02 ? run.n + 1 : 0;
    run.end = of[of.length - 1].end;
    if (run.n >= 8) continue; // the pattern is clear by now: editions stop printing the 3
    const edge = of[0].up ? Math.min(...of.map((p) => (p.notes.length ? p.top : 1))) : Math.max(...of.map((p) => (p.notes.length ? p.bottom : 3)));
    tuplets[of[0].hand].push({ of, n: t.n, beamed: of.every((p) => p.beam >= 0 && p.beam === of[0].beam), edge });
  }

  // slurs from the score: over the notes when their stems point down (or are mixed), under them when all point up
  const slurs: PlacedSlur[] = [];
  for (const s of song.slurs ?? []) {
    const list = pieces[s.hand];
    const a = beatPos(song, s.from);
    const b = beatPos(song, s.to);
    const i0 = lowerBound(list, a - 0.02, (p) => p.p);
    const under: Placed[] = [];
    for (let i = i0; i < list.length && list[i].p <= b + 0.02; i++) if (list[i].notes.length && !(list[i].tieIn && list[i].p > a + 0.02)) under.push(list[i]);
    if (under.length < 2) continue;
    const over = under.some((p) => !p.up || p.second) || under.length > 12;
    const first = under[0];
    const last = under[under.length - 1];
    const edge = (p: Placed) => (over ? p.top - 0.35 : p.bottom + 0.35);
    const y0 = edge(first);
    const y1 = edge(last);
    const dx = (last.p - first.p) * perBeat;
    let need = 0;
    for (const p of under.slice(1, -1)) {
      const f = (p.p - first.p) / Math.max(1e-6, last.p - first.p);
      const chord = y0 + (y1 - y0) * f;
      const clear = over ? chord - edge(p) : edge(p) - chord;
      need = Math.max(need, clear / Math.max(0.35, 3 * f * (1 - f)));
    }
    const h = Math.min(4.2, Math.max(Math.min(1.7, 0.7 + dx * 0.035), need));
    slurs.push({ hand: s.hand, p0: first.p, p1: last.p, y0, y1, h: over ? -h : h });
    for (const p of under) {
      const f = (p.p - first.p) / Math.max(1e-6, last.p - first.p);
      const y = y0 + (y1 - y0) * f + (over ? -h : h) * 3 * f * (1 - f);
      if (over && s.hand === 'R') p.top = Math.min(p.top, y - 0.2);
      if (!over && s.hand === 'L') p.bottom = Math.max(p.bottom, y + 0.2);
    }
  }

  // the number of a triplet stands between the beam and the fingering
  for (const hand of ['R', 'L'] as const) for (const t of tuplets[hand]) {
    if (t.of[0].up !== (hand === 'R')) continue;
    for (const p of t.of) if (p.notes.length) {
      if (hand === 'R') p.top = Math.min(p.top, t.edge - 1.4);
      else p.bottom = Math.max(p.bottom, t.edge + 1.4);
    }
  }
  const reach = { above: 0, between: 0, below: 0 };
  const inner = new Map<number, { R: number; L: number }>();
  for (const p of all) {
    if (!p.notes.length) continue;
    const bar = inner.get(p.bar) ?? { R: 0, L: 0 };
    inner.set(p.bar, bar);
    const two = p.notes.length > 1 ? 1.5 : 0; // a second fingering digit
    if (p.hand === 'R') {
      p.finger = p.top;
      reach.above = Math.max(reach.above, -p.top + two);
      bar.R = Math.max(bar.R, p.bottom - 4);
    } else {
      p.finger = p.bottom;
      reach.below = Math.max(reach.below, p.bottom - 4 + two);
      bar.L = Math.max(bar.L, -p.top);
    }
  }
  for (const b of inner.values()) reach.between = Math.max(reach.between, b.R + b.L);
  return { key, n, pieces, beams, tuplets, slurs, acc, reach, perBeat };
}

/** Height the grand staff needs, in staff spaces: what is above, between and below the two staves. */
function layout(P: Prepared, pedal: boolean, still: boolean): { above: number; gap: number; below: number; units: number } {
  const finger = still ? 0.4 : 1.9;
  const above = Math.max(still ? 2.2 : 2.8, P.reach.above + finger - (still ? 1.5 : 0));
  const gap = Math.max(5.2, P.reach.between + 1);
  const below = Math.max(still ? 2 : 3.4, P.reach.below + finger + 0.3 - (still ? 1.5 : 0)) + (pedal ? 1.9 : 0);
  return { above, gap, below, units: above + 4 + gap + 4 + below };
}

/** The strip height, in pixels, that lets a piece be engraved at a readable size (play screen). */
export function stripHeight(song: Song, viewport: number): number {
  const { units } = layout(prepare(song, false), !!song.pedal?.length, false);
  const base = Math.max(150, Math.min(210, viewport * 0.21));
  return Math.round(Math.max(base, Math.min(units * 6.4 + 10, viewport * 0.285)));
}

export class ScoreStrip {
  private canvas: HTMLCanvasElement | null = null;
  private g: CanvasRenderingContext2D | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private prepared: Prepared | null = null;
  private preparedFor: Song | null = null;

  attach(c: HTMLCanvasElement): void {
    this.canvas = c;
    this.g = c.getContext('2d');
    this.resize();
  }

  detach(c: HTMLCanvasElement): void {
    if (this.canvas === c) {
      this.canvas = null;
      this.g = null;
    }
  }

  get attached(): boolean {
    return !!this.g;
  }

  /** The key the strip is writing in, for the HUD. */
  get key(): Key | null {
    return this.prepared?.key ?? null;
  }

  private resize(): void {
    const c = this.canvas;
    if (!c) return;
    const r = c.getBoundingClientRect();
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width));
    const h = Math.max(1, Math.round(r.height));
    if (w !== this.w || h !== this.h || c.width !== Math.round(w * this.dpr)) {
      this.w = w;
      this.h = h;
      c.width = Math.round(w * this.dpr);
      c.height = Math.round(h * this.dpr);
    }
  }

  draw(v: StripView): void {
    const g = this.g;
    if (!g || !this.canvas) return;
    this.resize();
    const still = v.from !== undefined;
    if (this.preparedFor !== v.song || !this.prepared) {
      this.prepared = prepare(v.song, still);
      this.preparedFor = v.song;
    }
    const P = this.prepared;
    const { w, h } = this;
    const ink = PALETTE.ink;
    const font = (px: number) => `${px}px Bravura`;
    const text = (px: number, weight = 640) => `italic ${weight} ${px}px "EB Garamond Variable", Garamond, serif`;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.clearRect(0, 0, w, h);

    // The space `sp` is the largest that fits the strip, capped at 9 px; spare height centres the system.
    const pedal = still ? [] : v.song.pedal ?? [];
    const L = layout(P, pedal.length > 0, still);
    const sp = Math.max(still ? 3 : 4.2, Math.min(9, h / L.units));
    const topR = Math.round(L.above * sp + Math.max(0, (h - L.units * sp) / 2));
    const topL = Math.round(topR + sp * (4 + L.gap));
    const top = (hand: Hand) => (hand === 'R' ? topR : topL);

    // The system: barline, brace, clefs, key signature, time signature. Notes begin after them.
    const sysX = 34;
    const clefX = sysX + 8;
    const sigX = clefX + sp * 3.4;
    const sig = signatureLetters(P.key);
    const timeX = sigX + sig.length * sp * 1.15 + sp * 0.8;
    const left = Math.round(timeX + sp * 3.2);
    const headX = Math.round(Math.max(left + 120, w * 0.24));
    const right = w - 12;
    // spaced by the beat grid, not by seconds: a tempo change keeps the engraving's spacing
    const ppb = sp * P.perBeat;
    const anchorX = still ? left + sp * 2.75 : headX;
    const p0 = beatPos(v.song, still ? (v.from as number) : v.s);
    const X = (p: number) => anchorX + (p - p0) * ppb;
    const pFrom = p0 - (anchorX - left) / ppb;
    const pTo = p0 + (right - anchorX) / ppb;
    const tFrom = timeAtBeat(v.song, pFrom);
    const tTo = timeAtBeat(v.song, pTo);
    const headW = sp * HEAD;

    // ---- the music, cut where the staff ends and rubbed out as it reaches the clefs
    g.save();
    g.beginPath();
    g.rect(left - sp * 1.2, 0, right - left + sp * 1.2, h);
    g.clip();
    g.textBaseline = 'alphabetic';

    // barlines, bar numbers under the lower staff, clef changes before the bar they start
    const beats = v.song.beats;
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      if (!b.bar || i < pFrom - 1 || i > pTo + 1) continue;
      // Leave the downbeat clear of the barline without changing the note's playback position.
      const x = Math.round(X(i) - sp * 1.4) + 0.5;
      g.strokeStyle = ink;
      g.fillStyle = ink;
      g.globalAlpha = 0.85;
      g.lineWidth = 1;
      line(g, x, x, topR, topL + sp * 4);
      const no = barNumber(v.song, b.barIndex);
      if (no > 0 && !still) {
        g.globalAlpha = 0.8;
        g.font = text(Math.max(10, Math.round(sp * 1.6)), 560);
        g.fillText(String(no), x - g.measureText(String(no)).width - 2, topL + sp * 4 + Math.max(11, sp * 2.2));
      }
      for (const hand of ['R', 'L'] as const) {
        const c = P.n.clefs[hand];
        if (b.barIndex > 0 && c[b.barIndex] && c[b.barIndex] !== c[b.barIndex - 1]) {
          g.globalAlpha = 0.9;
          g.font = font(sp * 4);
          const clef = c[b.barIndex];
          g.fillText(G.clefChange[clef], x - sp * 2.5, top(hand) + sp * (clef === 'treble' ? 3 : 1));
        }
      }
    }

    for (const hand of ['R', 'L'] as const) this.drawHand(g, v, P, hand, { X, sp, top: top(hand), headW, pFrom, pTo, still, font, text });

    // slurs, as thin crescents
    for (const s of P.slurs) {
      if (s.p1 < pFrom - 0.5 || s.p0 > pTo) continue;
      const y = top(s.hand);
      const x0 = X(s.p0);
      const x1 = X(s.p1);
      const k = (s.h * 4) / 3;
      g.globalAlpha = 0.82;
      g.fillStyle = ink;
      crescent(g, x0, y + s.y0 * sp, x1, y + s.y1 * sp, k * sp, Math.max(1.1, sp * 0.2) * Math.sign(s.h));
    }

    // dynamics between the staves, in the clear band at their place
    g.fillStyle = ink;
    g.font = font(sp * 3.2);
    for (const d of v.dynamics) {
      const p = beatPos(v.song, d.t);
      if (p < pFrom - 1 || p > pTo) continue;
      let hi = topR + sp * 4;
      let lo = topL;
      for (const hand of ['R', 'L'] as const) {
        const list = P.pieces[hand];
        for (let i = Math.max(0, lowerBound(list, p - 2.4 / P.perBeat, (q) => q.p) - 1); i < list.length && list[i].p < p + 2.4 / P.perBeat; i++) {
          if (!list[i].notes.length) continue;
          if (hand === 'R') hi = Math.max(hi, topR + list[i].bottom * sp);
          else lo = Math.min(lo, topL + list[i].top * sp);
        }
      }
      g.globalAlpha = 0.92;
      g.fillText(d.glyph, X(p) - sp * 1.1, (hi + lo) / 2 + sp * 0.5);
    }

    // pedalling under the lower staff, as in an edition: Ped. where the foot goes down, the star where it comes up
    if (pedal.length) {
      g.font = font(sp * 2.8);
      g.globalAlpha = 0.78;
      const py = topL + sp * (4 + L.below - 0.45);
      for (const [d, u] of pedal) {
        if (u < tFrom || d > tTo) continue;
        const xd = X(beatPos(v.song, d)) + sp * 0.6;
        g.fillText(G.pedal, xd, py);
        const xu = X(beatPos(v.song, u)) - sp * 2.4;
        if (xu > xd + sp * 3.6) g.fillText(G.pedalUp, xu, py);
      }
    }
    if (!still) {
      // the notes leave the page on the left
      const fade = g.createLinearGradient(left - sp * 1.2, 0, left + 34, 0);
      fade.addColorStop(0, 'rgba(0,0,0,1)');
      fade.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = fade;
      g.fillRect(left - sp * 1.2 - 1, 0, 36 + sp * 1.2, h);
      g.globalCompositeOperation = 'source-over';
    }
    g.restore();

    // ---- the page under the music
    g.globalCompositeOperation = 'destination-over';
    g.strokeStyle = ink;
    g.globalAlpha = 0.78;
    g.lineWidth = 1;
    for (let i = 0; i < 5; i++) for (const y0 of [topR, topL]) line(g, sysX, right, Math.round(y0 + i * sp) + 0.5);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.lineWidth = 1.6;
    line(g, sysX + 0.5, sysX + 0.5, topR, topL + sp * 4);
    g.fillStyle = ink;
    g.font = font(topL + sp * 4 - topR);
    g.fillText(G.brace, sysX - 18, topL + sp * 4);
    g.font = font(sp * 4);
    const digits = (n: number) => String(n).split('').map((d) => G.digit(+d)).join('');
    const num = digits(P.n.meter.num);
    const den = digits(P.n.meter.den);
    const wn = g.measureText(num).width;
    const wd = g.measureText(den).width;
    const cx = timeX + Math.max(wn, wd) / 2;
    const barNow = beats[Math.max(0, Math.min(beats.length - 1, Math.floor((still ? p0 : pFrom) + 1e-3)))]?.barIndex ?? 0;
    for (const hand of ['R', 'L'] as const) {
      const c = P.n.clefs[hand];
      const clef = c[Math.min(barNow, c.length - 1)] ?? 'treble';
      const y0 = top(hand);
      g.fillText(G.clef[clef], clefX, y0 + sp * (clef === 'treble' ? 3 : 1));
      sig.forEach((s, i) => g.fillText(s.alter > 0 ? G.sharp : G.flat, sigX + i * sp * 1.15, y0 + sp * yOf(SIG_STEPS[clef][s.alter > 0 ? 'sharp' : 'flat'][i], clef)));
      g.fillText(num, cx - wn / 2, y0 + sp);
      g.fillText(den, cx - wd / 2, y0 + sp * 3);
    }

    if (still) return;
    // the playhead: a thin ink line with a small mark at each end
    const yTop = topR - sp * 1.6;
    const yEnd = topL + sp * 5.4;
    g.strokeStyle = ink;
    g.fillStyle = ink;
    g.globalAlpha = 0.55;
    g.lineWidth = 1.5;
    line(g, headX, headX, yTop, yEnd);
    g.globalAlpha = 0.85;
    for (const [y, d] of [[yTop, 1], [yEnd, -1]]) {
      g.beginPath();
      g.moveTo(headX - 4.5, y - 3 * d);
      g.lineTo(headX + 4.5, y - 3 * d);
      g.lineTo(headX, y + 4 * d);
      g.closePath();
      g.fill();
    }
    g.globalAlpha = 1;
  }

  private drawHand(
    g: CanvasRenderingContext2D,
    v: StripView,
    P: Prepared,
    hand: Hand,
    o: { X: (p: number) => number; sp: number; top: number; headW: number; pFrom: number; pTo: number; still: boolean; font: (px: number) => string; text: (px: number, weight?: number) => string },
  ): void {
    const { X, sp, top, headW, pFrom, pTo, still, font } = o;
    const ink = PALETTE.ink;
    const list = P.pieces[hand];
    const notes = v.song.notes;
    const Y = (y: number) => top + y * sp;
    const start = Math.max(0, lowerBound(list, pFrom - 8, (p) => p.p));
    let fingerFree = -1e9;
    let lastPrint = '';
    for (let i = start; i < list.length; i++) {
      const p = list[i];
      if (p.p > pTo + 0.2) break;
      const x = X(p.p);
      if (p.grace) {
        const gx = X(p.end) - sp * 2.1;
        g.globalAlpha = 0.9;
        g.font = font(sp * 2.7);
        p.notes.forEach((ni, k) => {
          g.fillStyle = colorOf(v.state(ni));
          g.fillText(G.head.black, gx, Y(p.ys[k]));
        });
        g.strokeStyle = g.fillStyle;
        g.lineWidth = 1;
        const hi = Math.min(...p.ys);
        line(g, gx + headW * 0.66, gx + headW * 0.66, Y(Math.max(...p.ys)), Y(hi - 2.4));
        g.fillText(G.flagUp[1], gx + headW * 0.62, Y(hi - 2.4));
        line(g, gx + headW * 0.2, gx + headW * 1.35, Y(hi - 1.1), Y(hi - 2.1));
        continue;
      }

      if (!p.notes.length) {
        if (still && p.end < pFrom) continue;
        g.fillStyle = ink;
        g.globalAlpha = 0.8;
        g.font = font(sp * 4);
        const glyph = p.wholeBar || p.head === 'whole' ? G.restWhole : p.head === 'half' ? G.restHalf : G.rests[p.flags] ?? G.rests[4];
        const wide = g.measureText(glyph).width;
        const rx = p.wholeBar ? (x + X(p.end)) / 2 - sp * 1.4 - wide / 2 : x - headW / 2;
        g.fillText(glyph, rx, Y(p.wholeBar || p.head === 'whole' ? 1 : 2));
        for (let d = 0; d < p.dots; d++) g.fillText(G.dot, rx + wide + sp * (0.35 + d * 0.6), Y(1.5));
        continue;
      }

      // a note that sounds on under the ones written after it: a fine rule for as long as it lasts
      for (let k = 0; k < p.notes.length; k++) {
        if (p.tieIn) break;
        const ni = p.notes[k];
        const end = beatPos(v.song, notes[ni].t + notes[ni].dur);
        if (end - P.n.writtenEnd[ni] < 0.3 || X(end) < x + headW) continue;
        const st = v.state(ni);
        g.globalAlpha = (st === 'ghost' ? 0.5 : st === 'auto' ? 0.55 : 1) * 0.3;
        g.strokeStyle = colorOf(st);
        g.lineWidth = Math.max(1.2, sp * 0.2);
        line(g, x + headW * 0.7, X(end) - 2, Y(p.ys[k]));
      }

      // ties to the next piece
      if (p.tieOut) {
        const next = list.slice(i + 1, i + 4).find((q) => q.tieIn && !q.second);
        if (next) {
          p.notes.forEach((ni, k) => {
            const over = p.notes.length > 1 ? k >= p.notes.length / 2 : !p.up;
            const st = v.state(ni);
            g.globalAlpha = st === 'ghost' || st === 'auto' ? 0.5 : 0.85;
            g.fillStyle = colorOf(st);
            const y = Y(p.ys[k] + (over ? -0.55 : 0.55));
            crescent(g, x + headW * 0.55, y, X(next.p) - headW * 0.55, y, sp * (over ? -0.9 : 0.9), Math.max(1, sp * 0.18) * (over ? -1 : 1));
          });
        }
      }

      const n = p.notes.length;
      // seconds sit on the other side of the stem
      const order = p.up ? [...Array(n).keys()] : [...Array(n).keys()].reverse();
      const shifted = new Set<number>();
      for (let j = 1; j < n; j++) if (Math.abs(p.steps[order[j]] - p.steps[order[j - 1]]) === 1 && !shifted.has(order[j - 1])) shifted.add(order[j]);
      // accidentals from the top down, staggered leftwards when they would collide
      const cols: number[] = [];
      if (!p.tieIn) {
        for (let k = n - 1; k >= 0; k--) {
          if (!P.acc[p.notes[k]]) continue;
          let col = 0;
          while (cols[col] !== undefined && cols[col] - p.steps[k] < 6) col++;
          cols[col] = p.steps[k];
          const st = v.state(p.notes[k]);
          g.globalAlpha = st === 'ghost' ? 0.5 : st === 'auto' ? 0.55 : 1;
          g.fillStyle = colorOf(st);
          g.font = font(sp * 4);
          g.fillText(P.acc[p.notes[k]], x - headW / 2 - sp * (1.35 + 1.1 * col) - (shifted.size && !p.up ? headW : 0), Y(p.ys[k]));
        }
      }

      for (let k = 0; k < n; k++) {
        const ni = p.notes[k];
        const st = v.state(ni);
        const col = colorOf(st);
        const alpha = st === 'ghost' ? 0.5 : st === 'auto' ? 0.55 : 1;
        const hx = x - headW / 2 + (shifted.has(k) ? (p.up ? headW : -headW) : 0);
        const y = p.ys[k];
        g.globalAlpha = alpha * 0.9;
        g.strokeStyle = ink;
        g.lineWidth = 1;
        for (let l = 5; l <= y + 0.01; l++) line(g, hx - headW * 0.35, hx + headW * 1.35, Math.round(Y(l)) + 0.5);
        for (let l = -1; l >= y - 0.01; l--) line(g, hx - headW * 0.35, hx + headW * 1.35, Math.round(Y(l)) + 0.5);
        g.globalAlpha = alpha;
        g.fillStyle = col;
        g.font = font(sp * 4);
        g.fillText(G.head[p.head], hx, Y(y));
        const onLine = Math.abs(y - Math.round(y)) < 0.01;
        for (let d = 0; d < p.dots; d++) g.fillText(G.dot, x + headW / 2 + sp * (0.45 + 0.6 * d) + (shifted.size && p.up ? headW : 0), Y(y - (onLine ? 0.5 : 0)));
        if (st === 'miss' && !p.tieIn) {
          g.globalAlpha = 0.9;
          g.strokeStyle = PALETTE.red;
          g.lineWidth = 1.8;
          g.beginPath();
          g.ellipse(hx + headW / 2, Y(y), headW * 1.15, sp * 1.05, -0.12, 0, Math.PI * 2);
          g.stroke();
        } else if (!p.tieIn && v.short?.(ni)) {
          // let go too soon: a red cut across the rest of the note
          g.globalAlpha = 0.95;
          g.strokeStyle = PALETTE.red;
          g.lineWidth = 1.8;
          const cxs = x + headW * 1.35 + (p.dots ? sp * 0.8 : 0);
          g.beginPath();
          g.moveTo(cxs - sp * 0.35, Y(y) + sp * 0.75);
          g.lineTo(cxs + sp * 0.35, Y(y) - sp * 0.75);
          g.stroke();
        }
      }

      const st0 = v.state(p.notes[0]);
      const same = p.notes.every((ni) => colorOf(v.state(ni)) === colorOf(st0));
      const stemCol = same ? colorOf(st0) : ink;
      const stemAlpha = st0 === 'ghost' ? 0.5 : st0 === 'auto' ? 0.55 : 1;
      if (p.staccato) {
        g.globalAlpha = stemAlpha;
        g.fillStyle = stemCol;
        const y = p.up ? Math.max(...p.ys) + 1.1 : Math.min(...p.ys) - 1.1;
        g.beginPath();
        g.arc(x, Y(y), Math.max(1.1, sp * 0.2), 0, Math.PI * 2);
        g.fill();
      }
      // one stem for the chord; a flag only when it has no beam
      if (p.head !== 'whole') {
        g.globalAlpha = stemAlpha;
        g.strokeStyle = stemCol;
        g.fillStyle = stemCol;
        g.lineWidth = Math.max(1, sp * 0.13);
        const sx = p.up ? x + headW / 2 - 0.6 : x - headW / 2 + 0.6;
        const from = p.up ? Math.max(...p.ys) - 0.2 : Math.min(...p.ys) + 0.2;
        line(g, sx, sx, Y(from), Y(p.stemEnd));
        if (p.flags && p.beam < 0) {
          g.font = font(sp * 4);
          g.fillText(p.up ? G.flagUp[p.flags] : G.flagDown[p.flags], sx - 0.6, Y(p.stemEnd));
        }
      }

      // fingering for your own notes, from just behind the playhead on; a crowded run keeps every other number
      if (v.fingers && !p.tieIn) {
        const mine = p.notes.filter((ni) => (v.fingers?.[ni] ?? 0) > 0 && (v.state(ni) === 'pending' || v.state(ni) === 'hit'));
        const size = Math.max(10, Math.round(sp * 1.6));
        // a repeated note keeps its finger: the number is printed once
        const print = mine.map((ni) => `${notes[ni].midi}:${v.fingers?.[ni]}`).join(',');
        const again = print === lastPrint;
        lastPrint = print;
        if (mine.length && !again && notes[mine[0]].t > v.s - 1 && x > fingerFree) {
          // of a big chord, the outer fingers; the highway numbers every key
          const shown = mine.length > 2 ? [mine[0], mine[mine.length - 1]] : mine;
          const fs = shown.map((ni) => v.fingers?.[ni] ?? 0);
          g.font = o.text(size);
          g.globalAlpha = 0.95;
          g.fillStyle = mine.every((ni) => v.state(ni) === 'hit') ? PALETTE.blue : ink;
          const lh = size * 0.86;
          // top finger for the top note, in a column that grows away from the staff
          const col = [...fs].reverse();
          col.forEach((d, j) => {
            const s = String(d);
            const y = hand === 'R' ? Y(p.finger) - 2 - (col.length - 1 - j) * lh : Y(p.finger) + size * 0.78 + j * lh;
            g.fillText(s, x - g.measureText(s).width / 2, y);
          });
          fingerFree = x + size * 0.62;
        }
      }
    }

    // beams
    for (const b of P.beams[hand]) {
      const first = b.of[0];
      const last = b.of[b.of.length - 1];
      if (last.p < pFrom - 0.5 || first.p > pTo) continue;
      const cols = new Set(b.of.map((p) => colorOf(v.state(p.notes[0]))));
      const dim = b.of.every((p) => ['ghost', 'auto'].includes(v.state(p.notes[0])));
      g.fillStyle = cols.size === 1 ? [...cols][0] : ink;
      g.globalAlpha = dim ? 0.52 : 1;
      const up = first.up;
      const sx = (p: Placed) => X(p.p) + (up ? headW / 2 - 0.6 : -headW / 2 + 0.6);
      const th = Math.max(2, sp * BEAM);
      const bar = (xa: number, ya: number, xb: number, yb: number) => {
        g.beginPath();
        g.moveTo(xa, ya - th / 2);
        g.lineTo(xb, yb - th / 2);
        g.lineTo(xb, yb + th / 2);
        g.lineTo(xa, ya + th / 2);
        g.closePath();
        g.fill();
      };
      bar(sx(first) - 0.6, Y(b.y0), sx(last) + 0.6, Y(b.y1));
      const most = Math.max(...b.of.map((p) => p.flags));
      const slope = (b.y1 - b.y0) / Math.max(1e-6, last.p - first.p);
      for (let level = 2; level <= most; level++) {
        const off = (level - 1) * BEAM_STEP * (up ? 1 : -1);
        const yAt = (p: number) => Y(b.y0 + slope * (p - first.p) + off);
        for (let i = 0; i < b.of.length; i++) {
          if (b.of[i].flags < level) continue;
          let j = i;
          while (j + 1 < b.of.length && b.of[j + 1].flags >= level) j++;
          if (j > i) bar(sx(b.of[i]) - 0.6, yAt(b.of[i].p), sx(b.of[j]) + 0.6, yAt(b.of[j].p));
          else {
            // a lone sixteenth: a stub towards the note it completes
            const back = i > 0;
            const len = (sp * 1.15) / (P.perBeat * sp);
            const from = back ? b.of[i].p - len : b.of[i].p;
            const shift = up ? headW / 2 - 0.6 : -headW / 2 + 0.6;
            bar(X(from) + shift, yAt(from), X(from + len) + shift, yAt(from + len));
          }
          i = j;
        }
      }
    }

    // the 3 of a triplet: on its beam, or on a bracket
    for (const t of P.tuplets[hand]) {
      const first = t.of[0];
      const last = t.of[t.of.length - 1];
      if (last.p < pFrom || first.p > pTo) continue;
      const up = first.up;
      const s = String(t.n).split('').map((d) => G.tupletDigit(+d)).join('');
      g.font = font(sp * 3);
      g.fillStyle = ink;
      g.strokeStyle = ink;
      g.globalAlpha = 0.85;
      const wide = g.measureText(s).width;
      const mid = (X(first.p) + X(last.p)) / 2 + (t.beamed ? (up ? headW / 2 : -headW / 2) : 0);
      const y = Y(t.edge + (up ? -0.35 : 1.35));
      g.fillText(s, mid - wide / 2, y);
      if (!t.beamed) {
        const by = y - sp * 0.55;
        const x0 = X(first.p) - headW * 0.6;
        const x1 = X(last.p) + headW * 0.8;
        const hook = sp * 0.6 * (up ? 1 : -1);
        g.lineWidth = 1;
        line(g, x0, mid - wide * 0.8, by);
        line(g, mid + wide * 0.8, x1, by);
        line(g, x0, x0, by, by + hook);
        line(g, x1, x1, by, by + hook);
      }
    }
  }
}

function colorOf(st: StripState): string {
  return st === 'hit' ? PALETTE.blue : st === 'miss' ? PALETTE.red : st === 'ghost' || st === 'auto' ? PALETTE.graphite : PALETTE.ink;
}

function line(g: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1 = y0): void {
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
}

/** A slur or tie: two curves that meet at the ends, `arc` high and `thick` in the middle (both signed: up is negative). */
function crescent(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, arc: number, thick: number): void {
  const dx = (x1 - x0) * 0.24;
  g.beginPath();
  g.moveTo(x0, y0);
  g.bezierCurveTo(x0 + dx, y0 + arc, x1 - dx, y1 + arc, x1, y1);
  g.bezierCurveTo(x1 - dx, y1 + arc + thick, x0 + dx, y0 + arc + thick, x0, y0);
  g.fill();
}

export const scoreStrip = new ScoreStrip();
