// Written rhythm: turns a song's notes into what a copyist would put on two staves. Per hand, one voice: chords with
// the note value they are written in, tied across the bar line and across the beat, rests in the gaps, beams by the
// beat, triplets with their number, a clef that changes when a hand moves to the other register.
//
// Positions are in ticks, 48 to the printed quarter. Everything is worked out from the beat grid (never from
// seconds), so it holds through tempo changes, and swung tunes come out in the straight eighths a lead sheet uses.

import { beatPos, type Hand, type Song } from './song';

export const Q = 48;
export type Head = 'whole' | 'half' | 'black';
export type Clef = 'treble' | 'bass';

/** One written chord or rest. A long note can be several, tied. */
export interface Piece {
  hand: Hand;
  /** Ticks from the start of bar 0, and the same place on the song's own beat grid (see beatPos). */
  tick: number;
  p: number;
  /** Beat-grid position of the end. */
  end: number;
  bar: number;
  /** Indices into song.notes, lowest first; empty for a rest. */
  notes: number[];
  /** Printed value in ticks (a triplet eighth prints as an eighth: 24). */
  value: number;
  head: Head;
  dots: number;
  flags: number;
  /** Tied from the piece before / to the piece after (same hand). */
  tieIn: boolean;
  tieOut: boolean;
  staccato: boolean;
  /** A rest for the whole bar, set in its middle. */
  wholeBar?: boolean;
  beam: number;
  tuplet: number;
  /** A note of a second voice that falls between the first voice's notes (a dotted tune over triplets): own stem, no rests. */
  second?: boolean;
  /** A note played just ahead of the beat: printed small, before the note it leads to. */
  grace?: boolean;
}

export interface Tuplet {
  pieces: number[];
  n: number;
}

export interface Notation {
  pieces: Piece[];
  /** Piece indices per beam, at least two each. */
  beams: number[][];
  tuplets: Tuplet[];
  /** Clef per bar for each hand. */
  clefs: Record<Hand, Clef[]>;
  /** For each note, how far its written value reaches on the beat grid. */
  writtenEnd: Float64Array;
  meter: { num: number; den: number };
  barTicks: number;
  /** Beats on the song's grid per tick. */
  beatsPerTick: number;
}

/** [ticks, head, dots, flags], longest first. */
const VALUES: [number, Head, number, number][] = [
  [288, 'whole', 1, 0], [192, 'whole', 0, 0], [144, 'half', 1, 0], [96, 'half', 0, 0], [72, 'black', 1, 0], [48, 'black', 0, 0],
  [36, 'black', 1, 1], [24, 'black', 0, 1], [18, 'black', 1, 2], [12, 'black', 0, 2], [9, 'black', 1, 3], [6, 'black', 0, 3], [3, 'black', 0, 4],
];
const EPS = 0.75;
const near = (a: number, b: number, e = EPS): boolean => Math.abs(a - b) <= e;
const valueOf = (ticks: number) => VALUES.find(([v]) => v <= ticks + EPS) ?? VALUES[VALUES.length - 1];
const isValue = (ticks: number): boolean => VALUES.some(([v]) => near(v, ticks));

/** A swung tune keeps its off-beats on the last triplet; a lead sheet writes them as plain eighths. */
export const isSwung = (song: Song): boolean => {
  const style = song.backing?.style;
  return !song.tuplets && (style === 'swing' || style === 'jazzwaltz');
};
const unswing = (f: number): number => (f < 2 / 3 ? f * 0.75 : 0.5 + (f - 2 / 3) * 1.5);

/** Snap a performed beat (an imported MIDI) to the plainest grid that fits it: halves, quarters, thirds, eighths, sixths. */
function snapBeat(offsets: number[]): (x: number) => number {
  let best = 4;
  let bestCost = Infinity;
  for (const [n, price] of [[1, 0], [2, 0.005], [4, 0.012], [3, 0.016], [8, 0.03], [6, 0.03]] as const) {
    const err = offsets.reduce((s, x) => s + Math.abs(x * n - Math.round(x * n)) / n, 0) / Math.max(1, offsets.length);
    const cost = err + price;
    if (cost < bestCost) {
      bestCost = cost;
      best = n;
    }
  }
  return (x) => Math.round(x * best) / best;
}

interface Onset {
  tick: number;
  notes: number[];
  /** Sounding length in ticks. */
  len: number;
}

export function notate(song: Song): Notation {
  const meter = song.writtenMeter ?? song.meter;
  const barTicks = (meter.num * 4 * Q) / meter.den;
  const dataBar = song.meter.num; // beats on the grid per bar
  const ticksPerBeat = barTicks / dataBar;
  const beatsPerTick = 1 / ticksPerBeat;
  // the metre's own pulse: a dotted quarter in 6/8, 9/8 and 12/8, the bar in 3/8, a quarter otherwise
  const compound = meter.den === 8 && meter.num % 3 === 0;
  const pulse = compound ? 72 : 48;
  const swung = isSwung(song);
  // an imported file or a recorded performance: played time, to be snapped before it can be written
  const performed = song.category === 'imported' || !!song.hidden;

  const raw = song.notes.map((n) => {
    const p = beatPos(song, n.t);
    const e = beatPos(song, n.t + n.dur);
    const straight = (x: number) => Math.floor(x + 1e-4) + unswing(Math.max(0, x - Math.floor(x + 1e-4)));
    return { p, len: Math.max(0.01, swung ? straight(e) - straight(p) : e - p) };
  });
  // beat by beat, both hands together, so that chords played by two hands stay together
  const snaps = new Map<number, (x: number) => number>();
  if (performed) {
    const per = new Map<number, number[]>();
    raw.forEach(({ p }) => {
      const b = Math.floor(p + 0.06);
      per.set(b, [...(per.get(b) ?? []), Math.max(0, p - b)]);
    });
    for (const [b, xs] of per) snaps.set(b, snapBeat(xs));
  }
  const place = (p: number): number => {
    let beat = Math.floor(p + (performed ? 0.06 : 1e-4));
    let f = p - beat;
    if (swung) f = unswing(Math.max(0, f));
    if (performed) f = (snaps.get(beat) ?? ((x: number) => Math.round(x * 4) / 4))(Math.max(0, f));
    if (f >= 0.999) {
      beat += 1;
      f = 0;
    }
    return Math.round((beat + f) * ticksPerBeat * 100) / 100;
  };

  const lastBeat = song.beats.length ? song.beats.length - 1 : dataBar;
  const bars = Math.max(1, Math.round(lastBeat / dataBar));
  // nothing is printed before a pickup; any other opening rest is
  const songStart = song.barBase === 0 && raw.length ? place(Math.min(...raw.map((r) => r.p))) : 0;
  const pieces: Piece[] = [];
  const beams: number[][] = [];
  const tuplets: Tuplet[] = [];
  const writtenEnd = new Float64Array(song.notes.length);
  const clefs: Record<Hand, Clef[]> = { L: [], R: [] };

  for (const hand of ['R', 'L'] as const) {
    clefs[hand] = clefRuns(song, hand, bars, (i) => Math.floor((place(raw[i].p) + EPS) / barTicks));
    const onsets: Onset[] = [];
    song.notes.forEach((n, i) => {
      if (n.hand !== hand) return;
      const tick = place(raw[i].p);
      const last = onsets[onsets.length - 1];
      const len = raw[i].len * ticksPerBeat;
      if (last && near(last.tick, tick)) {
        last.notes.push(i);
        last.len = Math.max(last.len, len);
      } else onsets.push({ tick, notes: [i], len });
    });
    for (const o of onsets) o.notes.sort((a, b) => song.notes[a].midi - song.notes[b].midi);
    // notes that only lead into the next one take no time of their own
    const graces: [Onset, number][] = [];
    for (let k = onsets.length - 2; k >= 0; k--) {
      const to = onsets[k + 1].tick;
      if (to - onsets[k].tick < 5 && !near(onsets[k].tick % 6, 0, 0.1)) graces.push([onsets.splice(k, 1)[0], to]);
    }
    const seconds = compound || swung ? [] : takeSecondVoice(onsets);

    const first = pieces.length;
    let at = songStart; // written so far
    onsets.forEach((o, k) => {
      if (o.tick > at + EPS) rests(at, o.tick);
      const next = k + 1 < onsets.length ? onsets[k + 1].tick : bars * barTicks;
      const gap = Math.max(1, next - o.tick);
      let len = gap;
      let staccato = false;
      if (o.len < gap * 0.9) {
        const half = near(o.len, gap / 2, 0.6);
        // half its length, up to a quarter, is a staccato dot; a clipped eighth before a rest is one too
        if (gap > 24 + EPS && gap <= Q + EPS && o.len >= gap * 0.36 && o.len < gap * 0.62) staccato = true;
        else if (near(o.len, 12, 1) && gap > 24 + EPS && (near(o.tick % 24, 0) || near(o.tick % 24, 24))) {
          len = 24;
          staccato = true;
        } else if (near(gap, 24) && near(o.len, 12, 1) && !(k > 0 && near(o.tick - onsets[k - 1].tick, 12))) {
          staccato = true; // the same, in a row of eighths; after a sixteenth it is a sixteenth and a rest
        } else if (!performed && gap - o.len > 2.5 && near((gap - o.len + 1) % 3, 1, 0.5) && VALUES.some(([v]) => near(v, o.len, 0.4))) len = Math.min(gap, valueOf(o.len)[0]); // as the score has it
        else if (o.len < gap * 0.62 && !half) len = roundUp(o.len, o.tick, gap);
        else if (half) len = gap > Q + EPS ? roundUp(o.len, o.tick, gap) : gap;
      }
      write(o, len, staccato);
      at = o.tick + len;
    });
    if (at < bars * barTicks - EPS) rests(at, bars * barTicks);
    beamHand(first);
    for (const o of seconds) {
      const toBeat = Q - (o.tick % Q);
      push(o.tick, toBeat, o.notes, toBeat, false, false, false);
      pieces[pieces.length - 1].second = true;
      for (const i of o.notes) writtenEnd[i] = (o.tick + toBeat) * beatsPerTick;
    }
    for (const [o, to] of graces) {
      push(o.tick, to - o.tick, o.notes, 24, false, false, false);
      Object.assign(pieces[pieces.length - 1], { second: true, grace: true });
      for (const i of o.notes) writtenEnd[i] = to * beatsPerTick;
    }

    /** A held length is written up to the next plain place: the end of its value, on the grid. */
    function roundUp(len: number, tick: number, gap: number): number {
      const grid = len > Q * 1.5 ? Q : len > Q * 0.75 ? 24 : len > 10 ? 12 : 6;
      const third = !near((tick / 12) % 1, 0, 0.06) && !near((tick / 12) % 1, 1, 0.06);
      const g = third ? 16 : grid;
      const end = Math.max(1, Math.round((tick + len) / g)) * g;
      const v = end - tick;
      return v < 3 ? Math.min(gap, g) : Math.min(gap, v);
    }

    function push(tick: number, len: number, notes: number[], printed: number, tieIn: boolean, tieOut: boolean, staccato: boolean, wholeBar = false): void {
      const [value, head, dots, flags] = valueOf(printed);
      pieces.push({
        hand, tick, p: tick * beatsPerTick, end: (tick + len) * beatsPerTick, bar: Math.floor((tick + EPS) / barTicks), notes,
        value, head, dots, flags, tieIn, tieOut, staccato, beam: -1, tuplet: -1, ...(wholeBar ? { wholeBar } : {}),
      });
    }

    /** Cut [tick, tick + len) at bar lines, then so that no value hides a beat. */
    function cuts(tick: number, len: number): [number, number][] {
      const out: [number, number][] = [];
      let a = tick;
      const end = tick + len;
      while (a < end - EPS) {
        const bar = Math.floor((a + EPS) / barTicks) * barTicks;
        const z = Math.min(end, bar + barTicks);
        const inBar = a - bar;
        const want = z - a;
        const onBeat = near(inBar % pulse, 0) || near(inBar % pulse, pulse);
        const toBeat = pulse - (inBar % pulse);
        let take = want;
        if (!onBeat && want > toBeat + EPS) {
          // off the beat: a syncopated quarter is written as one note unless it hides the middle of the bar
          const half = barTicks / 2;
          const hidesMiddle = !compound && meter.num % 2 === 0 && meter.num > 2 && inBar < half - EPS && inBar + want > half + EPS;
          if (!(near(want, pulse) && near(toBeat, pulse / 2) && !compound && !hidesMiddle)) take = toBeat;
        }
        if (!isValue(take) && !inTuplet(a, take)) take = Math.min(take, valueOf(take)[0]);
        take = Math.max(3, take);
        out.push([a, take]);
        a += take;
      }
      return out;
    }

    function write(o: Onset, len: number, staccato: boolean): void {
      const parts = cuts(o.tick, len);
      parts.forEach(([a, d], j) => push(a, d, o.notes, d, j > 0, j < parts.length - 1, staccato && j === 0));
      for (const i of o.notes) writtenEnd[i] = (o.tick + len) * beatsPerTick;
    }

    function rests(from: number, to: number): void {
      let a = from;
      while (a < to - EPS) {
        const bar = Math.floor((a + EPS) / barTicks) * barTicks;
        const z = Math.min(to, bar + barTicks);
        const inBar = a - bar;
        if (near(inBar, 0) && near(z - a, barTicks)) {
          push(a, barTicks, [], 192, false, false, false, true);
          a = z;
          continue;
        }
        const left = z - a;
        let v = 0;
        // a rest that ends or begins on a third belongs to a triplet: it is written as one
        const off = (x: number) => !near(x % 12, 0) && !near(x % 12, 12);
        const inBeat = Math.min(left, Q - (inBar % Q));
        if (!compound && (off(inBar) || (off(inBar + left) && left <= Q)) && [8, 16, 32].some((d) => near(d, inBeat, 0.4))) v = inBeat;
        const caps = compound ? [72, 48, 24, 12, 6] : meter.num === 3 ? [48, 24, 12, 6] : [96, 48, 24, 12, 6];
        for (const c of v ? [] : caps) {
          if (c > left + EPS) continue;
          const grid = c === 72 ? 72 : compound && c === 48 ? 72 : c;
          if (near(inBar % grid, 0) || near(inBar % grid, grid)) {
            v = c;
            break;
          }
        }
        // a rest inside a triplet, or off any grid, runs to the next beat or to the note
        if (!v) v = Math.min(left, Math.max(3, near(inBar % 24, 0) ? 24 : 24 - (inBar % 24)));
        push(a, v, [], v, false, false, false);
        a += v;
      }
    }

    /** Is this stretch made of thirds of a beat? Then its value is settled with its triplet. */
    function inTuplet(a: number, d: number): boolean {
      return near((d * 1.5) % 6, 0, 0.4) && !near(d % 3, 0, 0.1) && a >= 0;
    }

    function beamHand(from: number): void {
      // tuplets first: any beat (or half beat) whose notes fall on thirds
      const byBeat = new Map<number, number[]>();
      for (let i = from; i < pieces.length; i++) {
        const b = Math.floor((pieces[i].tick + EPS) / Q);
        byBeat.set(b, [...(byBeat.get(b) ?? []), i]);
      }
      const offGrid = (x: number) => !near(x % 6, 0, 0.3) && !near(x % 6, 6, 0.3);
      const done = new Set<number>();
      const group = (idx: number[], span: number) => {
        if (idx.length < 2 && !idx.some((i) => offGrid(pieces[i].tick))) return;
        const total = idx.reduce((s, i) => s + ticksOf(pieces[i]), 0);
        if (!near(total, span, 2)) return;
        const smallest = Math.min(...idx.map((i) => ticksOf(pieces[i])));
        const n = Math.round(span / smallest);
        // n in the time of the power of two below it
        const normal = 2 ** Math.floor(Math.log2(Math.max(2, n - 0.01)));
        const thirds = idx.some((i) => !isValue(ticksOf(pieces[i])));
        if (!thirds && (n === normal || n === normal * 2)) return; // plain sixty-fourths, not a tuplet
        const triple = n % 3 === 0 || (thirds && (n === normal || n === normal * 2));
        const factor = triple ? 1.5 : n / normal;
        for (const i of idx) {
          if (triple && isValue(ticksOf(pieces[i])) && !offGrid(ticksOf(pieces[i])) && thirds && n > 6) continue;
          const [value, head, dots, flags] = valueOf(Math.round(ticksOf(pieces[i]) * factor * 4) / 4);
          Object.assign(pieces[i], { value, head, dots, flags, tuplet: tuplets.length });
        }
        idx.forEach((i) => done.add(i));
        tuplets.push({ pieces: idx, n: triple ? (n === 6 && span === Q ? 6 : 3) : n });
      };
      if (!swung) {
        for (const [b, idx] of [...byBeat].sort((x, y) => x[0] - y[0])) {
          if (idx.some((i) => done.has(i)) || !idx.some((i) => offGrid(pieces[i].tick) || offGrid(pieces[i].tick + ticksOf(pieces[i])))) continue;
          const start = b * Q;
          const next = byBeat.get(b + 1) ?? [];
          const both = [...idx, ...next];
          const at = both.map((i) => pieces[i].tick - start);
          const across = idx.reduce((s, i) => s + ticksOf(pieces[i]), 0) > Q + EPS || (at.length === 3 && at.every((x) => near(x % 32, 0) || near(x % 32, 32)));
          if (across && at.length >= 2 && near(both.reduce((s, i) => s + ticksOf(pieces[i]), 0), 96, 2)) {
            group(both, 96); // three quarters in the time of two
            continue;
          }
          const half = idx.filter((i) => pieces[i].tick - start < 24 - EPS);
          const rest = idx.filter((i) => pieces[i].tick - start >= 24 - EPS);
          const splits = rest.length && near(pieces[rest[0]].tick - start, 24) && near(half.reduce((s, i) => s + ticksOf(pieces[i]), 0), 24, 1.5);
          if (splits) {
            if (half.some((i) => offGrid(pieces[i].tick))) group(half, 24);
            if (rest.some((i) => offGrid(pieces[i].tick))) group(rest, 24);
          } else group(idx, Q);
        }
      }

      // beams: the flagged notes of one beat; plain eighths run on through half a bar of four, a bar of two or three
      let run: number[] = [];
      const key = (i: number): string => {
        const p = pieces[i];
        const inBar = p.tick - p.bar * barTicks;
        const beat = Math.floor((inBar + EPS) / pulse);
        return `${p.bar}:${beat}`;
      };
      const flush = () => {
        if (run.length >= 2) {
          for (const i of run) pieces[i].beam = beams.length;
          beams.push(run);
        }
        run = [];
      };
      const eighths = (idx: number[]) => idx.every((i) => near(pieces[i].value, 24) && pieces[i].flags === 1 && pieces[i].tuplet < 0);
      const beatRuns: number[][] = [];
      for (let i = from; i < pieces.length; i++) {
        const p = pieces[i];
        if (!p.notes.length || p.flags === 0) {
          if (run.length) beatRuns.push(run);
          run = [];
          beatRuns.push([]); // a rest or a longer note breaks the beam
          continue;
        }
        if (run.length && key(run[0]) !== key(i)) {
          beatRuns.push(run);
          run = [];
        }
        run.push(i);
      }
      if (run.length) beatRuns.push(run);
      run = [];
      const wide = (i: number): string => {
        const p = pieces[i];
        const inBar = p.tick - p.bar * barTicks;
        const part = !compound && meter.num >= 4 && meter.num % 2 === 0 ? Math.floor((inBar + EPS) / 96) : !compound && meter.den === 2 ? Math.floor((inBar + EPS) / 96) : 0;
        return `${p.bar}:${part}`;
      };
      for (const r of beatRuns) {
        if (!r.length) {
          flush();
          continue;
        }
        if (run.length && !compound && wide(run[0]) === wide(r[0]) && eighths(run) && eighths(r)) run = [...run, ...r];
        else {
          flush();
          run = r;
        }
      }
      flush();
    }
  }

  function ticksOf(p: Piece): number {
    return (p.end - p.p) / beatsPerTick;
  }

  return { pieces, beams, tuplets, clefs, writtenEnd, meter: { num: meter.num, den: meter.den }, barTicks, beatsPerTick };
}

/**
 * A beat that holds both thirds and quarters (the dotted call over the triplets of the Moonlight) is two voices: the
 * notes of the rarer grid are taken out of the line, to be written with stems of their own.
 */
function takeSecondVoice(onsets: Onset[]): Onset[] {
  const out: Onset[] = [];
  let i = 0;
  while (i < onsets.length) {
    const beat = Math.floor((onsets[i].tick + EPS) / Q);
    let j = i;
    while (j < onsets.length && Math.floor((onsets[j].tick + EPS) / Q) === beat) j++;
    const thirds: number[] = [];
    const quarters: number[] = [];
    for (let k = i; k < j; k++) {
      const f = onsets[k].tick - beat * Q;
      if (near(f, 16) || near(f, 32)) thirds.push(k);
      else if (near(f, 12) || near(f, 24) || near(f, 36)) quarters.push(k);
    }
    // 0, 8, 16, 24 ... is a run of sixths, one line
    const sixths = onsets.slice(i, j).some((o) => near(o.tick - beat * Q, 8) || near(o.tick - beat * Q, 40));
    if (thirds.length && quarters.length && !sixths) {
      const drop = new Set(thirds.length >= quarters.length ? quarters : thirds);
      for (const k of [...drop].reverse()) {
        out.push(onsets[k]);
        onsets.splice(k, 1);
      }
      j -= drop.size;
    }
    i = Math.max(j, i + 1);
  }
  return out;
}

/** Bars where a hand lives on the other staff's ground are written in the other clef; a bar or two is not worth a change. */
function clefRuns(song: Song, hand: Hand, bars: number, barOf: (i: number) => number): Clef[] {
  const home: Clef = hand === 'R' ? 'treble' : 'bass';
  const other: Clef = hand === 'R' ? 'bass' : 'treble';
  const sums = Array.from({ length: bars }, () => ({ s: 0, n: 0, lo: 127, hi: 0 }));
  song.notes.forEach((n, i) => {
    if (n.hand !== hand) return;
    const b = sums[Math.min(bars - 1, Math.max(0, barOf(i)))];
    b.s += n.midi;
    b.n++;
    b.lo = Math.min(b.lo, n.midi);
    b.hi = Math.max(b.hi, n.midi);
  });
  const want: (Clef | null)[] = sums.map((b) => {
    if (!b.n) return null;
    const mean = b.s / b.n;
    if (hand === 'L') return mean >= 61 && b.lo >= 53 ? other : home;
    return mean <= 56.5 && b.hi <= 62 ? other : home;
  });
  const out: Clef[] = [];
  let cur: Clef = want.find((x) => x) ?? home;
  if (cur === other) {
    const lead = want.filter((x) => x).slice(0, 2);
    if (lead.length < 2 || lead[1] !== other) cur = home;
  }
  for (let i = 0; i < bars; i++) {
    const w = want[i];
    if (w && w !== cur) {
      const ahead = want.slice(i, i + 5).filter((x): x is Clef => !!x);
      const need = w === other ? 3 : 2;
      if (ahead.length >= need && ahead.slice(0, need).every((x) => x === w)) cur = w;
    }
    out.push(cur);
  }
  return out;
}
