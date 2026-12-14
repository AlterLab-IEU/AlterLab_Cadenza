// The staff that follows the playhead: a grand staff engraved in Bravura (SMuFL) above the highway, in
// proportional time so it scrolls in step with the notes below. Right hand on the treble staff, left on the bass.
//
// It is engraved the way a printed page is: the key signature and time signature after the clefs; notes spelled in
// the piece's key (keys.ts), with an accidental only where the signature and the bar so far do not already say it,
// and a natural sign when a note returns; one stem per chord, seconds set either side of it, flags and dots for the
// note values; bar numbers that count a pickup as bar 0. Played notes turn to blue pencil, misses are circled in
// red, notes played for you are graphite. Fingering sits beside the heads.

import type { Song } from '../music/song';
import { barNumber, beatLenAt, beatPos, timeAtBeat } from '../music/song';
import { PALETTE } from '../core/palette';
import { lowerBound } from '../core/math';
import { makeKey, parseKey, signatureLetters, spell, type Key } from '../music/keys';

export type StripState = 'pending' | 'hit' | 'miss' | 'ghost' | 'auto';

export interface StripView {
  song: Song;
  /** Song time at the playhead, seconds. */
  s: number;
  state(i: number): StripState;
  fingers: readonly number[] | null;
  dynamics: readonly { t: number; glyph: string }[];
  /** A still engraving (an incipit): this time sits just after the time signature, and there is no playhead. */
  from?: number;
}

const G = {
  pedal: '\uE650',
  pedalUp: '\uE655',
  gClef: '',
  fClef: '',
  brace: '',
  whole: '',
  half: '',
  black: '',
  flat: '',
  natural: '',
  sharp: '',
  dsharp: '',
  dflat: '',
  dot: '',
  flagUp: ['', '', '', ''],
  flagDown: ['', '', '', ''],
  digit: (d: number) => String.fromCharCode(0xe080 + d),
};
const ACC_GLYPH: Record<number, string> = { [-2]: G.dflat, [-1]: G.flat, 0: G.natural, 1: G.sharp, 2: G.dsharp };

/** Note values the strip can write, in quarters: [value, head, dots, flags]. */
const VALUES: [number, string, number, number][] = [
  [4, G.whole, 0, 0], [3, G.half, 1, 0], [2, G.half, 0, 0], [1.5, G.black, 1, 0], [1, G.black, 0, 0],
  [0.75, G.black, 1, 1], [0.5, G.black, 0, 1], [0.375, G.black, 1, 2], [0.25, G.black, 0, 2], [0.125, G.black, 0, 3],
];

// Key-signature positions (diatonic steps, C4 = 28) in the order the accidentals are written.
const SIG_STEPS = {
  trebleSharp: [38, 35, 39, 36, 33, 37, 34],
  trebleFlat: [34, 37, 33, 36, 32, 35, 31],
  bassSharp: [24, 21, 25, 22, 19, 23, 20],
  bassFlat: [20, 23, 19, 22, 18, 21, 17],
};

interface Engraved {
  step: number;
  /** Accidental glyph to print before this note, or ''. */
  acc: string;
  head: string;
  dots: number;
  flags: number;
  /** Index of the first note of its chord (same hand, same onset); the chord's stem is drawn there. */
  chord: number;
  /** The middle note of a triplet: the 3 is printed at its stem. */
  three?: boolean;
}

interface Prepared {
  key: Key;
  eng: Engraved[];
  chords: Map<number, number[]>;
  reach: { aboveT: number; belowT: number; aboveB: number; belowB: number };
  meter: { num: number; den: number };
}

function prepare(song: Song): Prepared {
  const key = parseKey(song.keyName) ?? makeKey(0, 'major');
  const barTimes = song.beats.filter((b) => b.bar).map((b) => b.t);
  const barOf = (t: number): number => Math.max(0, lowerBound(barTimes, t + 1e-6, (x) => x) - 1);
  // Written rhythm: data quarters to printed quarters (a 12/8 piece counted in four beats: one beat = 1.5).
  const dataBarQ = (song.meter.num * 4) / song.meter.den;
  const shown = song.writtenMeter ?? song.meter;
  const scale = ((shown.num * 4) / shown.den) / dataBarQ;
  const qPerBeat = 4 / song.meter.den;
  // Accidentals: the signature's, then whatever the bar has already said for that line or space, per staff.
  const memory = new Map<string, number>();
  let memBar = -1;
  const eng: Engraved[] = [];
  const chords = new Map<number, number[]>();
  const lastOnset = { L: { t: -1, i: -1 }, R: { t: -1, i: -1 } };
  // The next onset in the same hand: a note's written value runs to it (a pedalled arpeggio is written in
  // sixteenths however long it rings) unless it stops well short of it (an eighth, then a rest).
  const onsets = { L: [] as number[], R: [] as number[] };
  for (const n of song.notes) {
    const o = onsets[n.hand];
    if (!o.length || n.t - o[o.length - 1] > 1e-4) o.push(n.t);
  }
  const nextOnset = song.notes.map((n) => {
    const o = onsets[n.hand];
    const j = lowerBound(o, n.t + 1e-4, (x) => x);
    return j < o.length ? o[j] : Infinity;
  });
  const barSec = song.barDur;
  const reach = { aboveT: 0, belowT: 0, aboveB: 0, belowB: 0 };
  song.notes.forEach((n, i) => {
    const sp = spell(n.midi, key);
    const bar = barOf(n.t);
    if (bar !== memBar) {
      memory.clear();
      memBar = bar;
    }
    const mk = `${n.hand}:${sp.step}`;
    const current = memory.has(mk) ? (memory.get(mk) as number) : signatureAlterFor(key, sp.letter);
    const acc = sp.alter !== current ? ACC_GLYPH[sp.alter] ?? '' : '';
    memory.set(mk, sp.alter);
    const gap = nextOnset[i] - n.t;
    const written = gap < barSec + 1e-6 && n.dur >= gap * 0.75 ? gap : n.dur;
    // note values from the beat grid, so they read right through tempo changes
    const wq = (beatPos(song, n.t + written) - beatPos(song, n.t)) * qPerBeat * scale;
    let v = VALUES.find(([q]) => q <= wq / 0.85 + 1e-6) ?? VALUES[VALUES.length - 1];
    // A triplet is written with the value it replaces (three quarters in the time of two are three quarters),
    // and a 3 over the middle one.
    let three = false;
    if (song.tuplets) {
      for (const [third, full] of [[4 / 3, 2], [2 / 3, 1], [1 / 3, 0.5]] as const) {
        if (Math.abs(wq - third) > 0.03) continue;
        v = VALUES.find(([q]) => q === full) ?? v;
        const inBar = (beatPos(song, n.t) - beatPos(song, barTimes[bar] ?? 0)) * qPerBeat * scale;
        three = Math.round(inBar / third) % 3 === 1;
      }
    }
    const lo = lastOnset[n.hand];
    let chord = i;
    if (Math.abs(lo.t - n.t) < 1e-4) chord = lo.i;
    else {
      lo.t = n.t;
      lo.i = i;
    }
    if (!chords.has(chord)) chords.set(chord, []);
    (chords.get(chord) as number[]).push(i);
    eng.push({ step: sp.step, acc, head: v[1], dots: v[2], flags: v[3], chord, ...(three ? { three } : {}) });
    if (n.hand === 'R') {
      reach.aboveT = Math.max(reach.aboveT, sp.step - 38);
      reach.belowT = Math.max(reach.belowT, 30 - sp.step);
    } else {
      reach.aboveB = Math.max(reach.aboveB, sp.step - 26);
      reach.belowB = Math.max(reach.belowB, 18 - sp.step);
    }
  });
  return { key, eng, chords, reach, meter: shown };
}

function signatureAlterFor(key: Key, letter: number): number {
  for (const s of signatureLetters(key)) if (s.letter === letter) return s.alter;
  return 0;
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
    if (this.preparedFor !== v.song || !this.prepared) {
      this.prepared = prepare(v.song);
      this.preparedFor = v.song;
    }
    const P = this.prepared;
    const { w, h } = this;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, w, h);

    // Staff geometry in staff spaces: room above the treble for its highest ledger note plus fingering and bar
    // numbers, a gap between the staves wide enough for both hands' inner ledger notes and the dynamics, room
    // below the bass. The space `sp` is the largest that fits the strip, capped at 9 px; spare height centres it.
    const rc = P.reach;
    const above = Math.max(3.4, rc.aboveT / 2 + 3);
    const gap = Math.max(5, (rc.belowT + rc.aboveB) / 2 + 2.4);
    // a piece with pedalling gets a row of its own under the bar numbers and the fingering
    const pedal = v.from === undefined ? v.song.pedal ?? [] : [];
    const below = Math.max(3.4, rc.belowB / 2 + 2.6) + (pedal.length ? 1.9 : 0);
    const units = above + 4 + gap + 4 + below;
    // an incipit is a small engraving: it may go finer than the play screen's 5 px space to fit both staves
    const sp = Math.max(v.from !== undefined ? 3 : 5, Math.min(9, h / units));
    const trebleTop = Math.round(above * sp + Math.max(0, (h - units * sp) / 2));
    const bassTop = trebleTop + sp * 4 + sp * gap;
    const yT = (step: number) => trebleTop + sp * 4 - (step - 30) * (sp / 2);
    const yB = (step: number) => bassTop + sp * 4 - (step - 18) * (sp / 2);
    const ink = PALETTE.ink;
    const font = (px: number) => `${px}px Bravura`;

    // The system: barline, brace, clefs, key signature, time signature. Notes begin after them.
    const sysX = 34;
    const clefX = sysX + 8;
    const sigX = clefX + sp * 3.4;
    const sig = signatureLetters(P.key);
    const sigW = sig.length * sp * 1.15;
    const timeX = sigX + sigW + sp * 0.8;
    const left = Math.round(timeX + sp * 3.2);
    const headX = Math.round(Math.max(left + 120, w * 0.24));
    // spaced by the beat grid, not by seconds: a tempo change keeps the engraving's spacing
    const beat = beatLenAt(v.song, v.s) || 0.5;
    const still = v.from !== undefined;
    const ppb = sp * (still ? 9 : 11);
    const anchorX = still ? left + sp * 2.75 : headX;
    const p0 = beatPos(v.song, still ? (v.from as number) : v.s);
    const xOf = (t: number) => anchorX + (beatPos(v.song, t) - p0) * ppb;
    const tFrom = timeAtBeat(v.song, p0 - (anchorX - left) / ppb);
    const tTo = timeAtBeat(v.song, p0 + (w - anchorX) / ppb);

    g.strokeStyle = ink;
    g.globalAlpha = 0.78;
    g.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      for (const top of [trebleTop, bassTop]) {
        const y = Math.round(top + i * sp) + 0.5;
        g.beginPath();
        g.moveTo(sysX, y);
        g.lineTo(w - 12, y);
        g.stroke();
      }
    }
    g.globalAlpha = 1;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(sysX + 0.5, trebleTop);
    g.lineTo(sysX + 0.5, bassTop + sp * 4);
    g.stroke();
    g.fillStyle = ink;
    g.textBaseline = 'alphabetic';
    g.font = font(sp * 4);
    g.fillText(G.gClef, clefX, yT(32));
    g.fillText(G.fClef, clefX, yB(24));
    g.font = font(bassTop + sp * 4 - trebleTop);
    g.fillText(G.brace, sysX - 18, bassTop + sp * 4);
    g.font = font(sp * 4);
    sig.forEach((s, i) => {
      const x = sigX + i * sp * 1.15;
      const glyph = s.alter > 0 ? G.sharp : G.flat;
      g.fillText(glyph, x, yT((s.alter > 0 ? SIG_STEPS.trebleSharp : SIG_STEPS.trebleFlat)[i]));
      g.fillText(glyph, x, yB((s.alter > 0 ? SIG_STEPS.bassSharp : SIG_STEPS.bassFlat)[i]));
    });
    // time signature: digits centred on the second line from the top and the second from the bottom
    const digits = (n: number) => String(n).split('').map((d) => G.digit(+d)).join('');
    for (const [top, mid] of [[yT(36), yT(32)], [yB(24), yB(20)]]) {
      const num = digits(P.meter.num);
      const den = digits(P.meter.den);
      const wn = g.measureText(num).width;
      const wd = g.measureText(den).width;
      const cx = timeX + Math.max(wn, wd) / 2;
      g.fillText(num, cx - wn / 2, top);
      g.fillText(den, cx - wd / 2, mid);
    }

    // Everything after the system is engraved inside the staff: a note or its duration line running off the right
    // end of the five lines is cut where they end.
    g.save();
    g.beginPath();
    g.rect(0, 0, w - 12, h);
    g.clip();

    // barlines and bar numbers
    const beats = v.song.beats;
    g.font = `italic 560 ${Math.round(sp * 1.6)}px "EB Garamond Variable", Garamond, serif`;
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      if (!b.bar || b.t < tFrom || b.t > tTo) continue;
      // Leave the downbeat clear of the barline without changing the note's playback position.
      const x = Math.round(xOf(b.t) - sp * 1.4) + 0.5;
      if (x < left) continue;
      g.globalAlpha = 0.85;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, trebleTop);
      g.lineTo(x, bassTop + sp * 4);
      g.stroke();
      // Bar numbers under the bass staff, clear of the fingering above the treble.
      const no = barNumber(v.song, b.barIndex);
      if (no > 0) {
        g.globalAlpha = 0.8;
        g.fillText(String(no), x - g.measureText(String(no)).width / 2, bassTop + sp * 6.2);
      }
    }
    g.globalAlpha = 1;

    // dynamics between the staves
    g.font = font(sp * 3.2);
    for (const d of v.dynamics) {
      if (d.t < tFrom || d.t > tTo || xOf(d.t) < left) continue;
      g.globalAlpha = 0.9;
      g.fillText(d.glyph, xOf(d.t) - sp, trebleTop + sp * (4 + gap * 0.6));
    }
    g.globalAlpha = 1;

    // pedalling under the bass staff, as in an edition: Ped. where the foot goes down, the star where it comes up
    if (pedal.length) {
      g.font = font(sp * 2.8);
      g.globalAlpha = 0.78;
      const py = bassTop + sp * (4 + below - 0.45);
      for (const [d, u] of pedal) {
        if (u < tFrom || d > tTo) continue;
        const xd = xOf(d) + sp * 0.6;
        if (xd >= left) g.fillText(G.pedal, xd, py);
        const xu = xOf(u) - sp * 2.4;
        if (xu >= left && xu > xd + sp * 3.6) g.fillText(G.pedalUp, xu, py);
      }
      g.globalAlpha = 1;
    }

    // notes, chord by chord
    const notes = v.song.notes;
    const start = lowerBound(notes, tFrom - 4, (n) => n.t);
    const headW = sp * 1.18;
    for (let i = start; i < notes.length; i++) {
      const n = notes[i];
      if (n.t > tTo) break;
      if (P.eng[i].chord !== i) continue; // drawn with its chord
      const members = P.chords.get(i) ?? [i];
      const x = xOf(n.t);
      const fadeL = still ? 1 : Math.min(1, Math.max(0, (x - left) / 36));
      const treble = n.hand === 'R';
      const y = (step: number) => (treble ? yT(step) : yB(step));
      const mid = treble ? 34 : 22;
      const steps = members.map((k) => P.eng[k].step);
      const hi = Math.max(...steps);
      const lo = Math.min(...steps);
      const up = hi - mid < mid - lo; // the head farthest from the middle line decides
      const E = P.eng[i];

      // the sounding length of each note, as a fine rule after the head
      for (const k of members) {
        const st = v.state(k);
        const end = xOf(notes[k].t + notes[k].dur);
        if (end - x <= headW * 1.6 || end < left) continue;
        g.globalAlpha = (st === 'ghost' ? 0.5 : st === 'auto' ? 0.55 : 1) * 0.28;
        g.strokeStyle = colorOf(st);
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(Math.max(left, x + headW * 0.7), y(P.eng[k].step));
        g.lineTo(Math.max(left, end - 2), y(P.eng[k].step));
        g.stroke();
      }
      if (x < left - 4) continue;

      // seconds sit on the other side of the stem
      const order = [...members].sort((a, b) => (up ? P.eng[a].step - P.eng[b].step : P.eng[b].step - P.eng[a].step));
      const shifted = new Set<number>();
      for (let j = 1; j < order.length; j++) {
        const d = Math.abs(P.eng[order[j]].step - P.eng[order[j - 1]].step);
        if (d === 1 && !shifted.has(order[j - 1])) shifted.add(order[j]);
      }
      // accidentals, staggered leftwards when they would collide
      const accs = [...members].filter((k) => P.eng[k].acc).sort((a, b) => P.eng[b].step - P.eng[a].step);
      const accCol = new Map<number, number>();
      accs.forEach((k, j) => {
        const prev = accs[j - 1];
        const col = prev !== undefined && P.eng[prev].step - P.eng[k].step < 6 ? ((accCol.get(prev) as number) + 1) % 2 : 0;
        accCol.set(k, col);
      });

      for (const k of members) {
        const e = P.eng[k];
        const st = v.state(k);
        const col = colorOf(st);
        const alpha = (st === 'ghost' ? 0.5 : st === 'auto' ? 0.55 : 1) * fadeL;
        const hx = x - headW / 2 + (shifted.has(k) ? (up ? headW : -headW) : 0);
        const yy = y(e.step);
        // ledger lines
        g.globalAlpha = alpha * 0.9;
        g.strokeStyle = ink;
        g.lineWidth = 1;
        const top = treble ? 38 : 26;
        const bottom = treble ? 30 : 18;
        for (let s = bottom - 2; s >= e.step; s -= 2) line(g, hx - headW * 0.35, hx + headW * 1.35, Math.round(y(s)) + 0.5);
        for (let s = top + 2; s <= e.step; s += 2) line(g, hx - headW * 0.35, hx + headW * 1.35, Math.round(y(s)) + 0.5);
        g.globalAlpha = alpha;
        g.fillStyle = col;
        g.font = font(sp * 4);
        g.fillText(e.head, hx, yy);
        if (e.acc) g.fillText(e.acc, x - headW / 2 - sp * (1.35 + 1.1 * (accCol.get(k) ?? 0)), yy);
        for (let d = 0; d < e.dots; d++) {
          const onLine = (e.step - (treble ? 30 : 18)) % 2 === 0;
          g.fillText(G.dot, x + headW / 2 + sp * (0.45 + 0.6 * d) + (shifted.size && up ? headW : 0), yy - (onLine ? sp / 2 : 0));
        }
        // fingering only where it helps: your own notes, from just behind the playhead to two bars ahead
        const f = v.fingers?.[k];
        if (f && (st === 'pending' || st === 'hit') && n.t > v.s - beat * 0.5 && n.t < v.s + beat * 8) {
          g.font = `italic 640 ${Math.round(sp * 1.6)}px "EB Garamond Variable", Garamond, serif`;
          g.fillStyle = st === 'pending' ? ink : col;
          if (k === order[order.length - 1] || members.length === 1) {
            // A chord's fingers stack in a column on the side away from the stem, top finger for the top note.
            const fs = [...members].sort((a, b) => P.eng[b].step - P.eng[a].step).map((m) => v.fingers?.[m] ?? 0).filter((d) => d > 0);
            const lh = sp * 1.45;
            fs.forEach((d, j) => {
              const text = String(d);
              const fy = !up ? y(hi) - sp * 1.7 - (fs.length - 1 - j) * lh : y(lo) + sp * 2.5 + j * lh;
              g.fillText(text, x - g.measureText(text).width / 2, fy);
            });
          }
        }
        if (st === 'miss') {
          g.globalAlpha = 0.9 * fadeL;
          g.strokeStyle = PALETTE.red;
          g.lineWidth = 1.8;
          g.beginPath();
          g.ellipse(hx + headW / 2, yy, headW * 1.15, sp * 1.05, -0.12, 0, Math.PI * 2);
          g.stroke();
        }
      }

      // one stem for the chord, flags at its end
      if (E.head !== G.whole) {
        const st = v.state(i);
        g.globalAlpha = (st === 'ghost' ? 0.5 : st === 'auto' ? 0.55 : 1) * fadeL;
        g.strokeStyle = colorOf(st);
        g.fillStyle = colorOf(st);
        g.lineWidth = 1.2;
        const sx = up ? x + headW / 2 - 0.6 : x - headW / 2 + 0.6;
        const from = up ? y(lo) - sp * 0.2 : y(hi) + sp * 0.2;
        const to = up ? y(hi) - sp * 3.4 : y(lo) + sp * 3.4;
        line(g, sx, sx, from, to);
        if (E.flags) {
          g.font = font(sp * 4);
          g.fillText(up ? G.flagUp[E.flags] : G.flagDown[E.flags], sx - 0.6, to);
        }
        if (E.three) {
          g.font = `italic 640 ${Math.round(sp * 1.75)}px "EB Garamond Variable", Garamond, serif`;
          g.fillText('3', sx - g.measureText('3').width / 2, up ? to - sp * 0.55 : to + sp * 1.75);
        }
      }
    }
    g.globalAlpha = 1;
    g.restore();

    if (still) return;
    // playhead: red pencil
    g.strokeStyle = PALETTE.red;
    g.globalAlpha = 0.8;
    g.lineWidth = 2;
    line(g, headX, headX, trebleTop - sp * 1.2, bassTop + sp * 5.2);
    g.globalAlpha = 1;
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

export const scoreStrip = new ScoreStrip();
