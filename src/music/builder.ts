import { parseChord, parseNote } from './theory';
import { assignTiers, computeChordLabels } from './difficulty';
import type { Backing, Beat, Hand, Meter, Note, Phrase, Song } from './song';
import type { GrooveId } from '../audio/grooves';
import type { BandVoices } from '../audio/voices';

export interface SongMeta {
  id: string;
  title: string;
  composer: string;
  credit: string;
  category: Song['category'];
  stars: number;
  description: string;
  bpm: number;
  meter: Meter;
  keyName: string;
  writtenMeter?: Meter;
  /** Built in but not listed (the launch film's performance). */
  hidden?: boolean;
  /** The score writes triplets (see Song.tuplets). */
  tuplets?: boolean;
}

type Pitch = string | number;
/** [pitch or chord or rest, duration in quarter notes, optional velocity]. */
export type SeqItem = [Pitch | Pitch[] | null, number, number?];

interface RawNote {
  midi: number;
  q: number;
  durQ: number;
  vel: number;
  hand: Hand;
}

const toMidi = (p: Pitch): number => (typeof p === 'number' ? p : parseNote(p));

/**
 * Authoring helper for built-in songs. Positions are in quarter notes from the top; build() converts to seconds,
 * lays the beat grid, assigns phrases, difficulty tiers and chord labels.
 */
export class SongBuilder {
  readonly qSec: number;
  readonly barQ: number;
  private raw: RawNote[] = [];
  private phrases: { name: string; group: string; fromQ: number; toQ: number }[] = [];
  private chords: { q: number; durQ: number; sym: string }[] = [];
  private pedals: [number, number][] = [];
  private slurs: [Hand, number, number][] = [];
  /** Tempo changes, [quarter, bpm], sorted; the first is at 0 with the song's bpm. */
  private tempos: [number, number][] = [];
  private backingSpec: {
    style: GrooveId;
    drums: boolean;
    bass: boolean;
    pad: boolean;
    bandFromBar: number;
    intensity: [number, number][];
    voices?: Partial<BandVoices>;
    restBars?: [number, number][];
  } | null = null;

  constructor(readonly meta: SongMeta) {
    this.qSec = 60 / meta.bpm;
    this.barQ = (meta.meter.num * 4) / meta.meter.den;
    this.tempos = [[0, meta.bpm]];
  }

  /** The tempo from quarter `q` on (a written tempo change, or a performer's rubato beat by beat). */
  tempo(q: number, bpm: number): this {
    this.tempos = this.tempos.filter(([tq]) => Math.abs(tq - q) > 1e-9);
    this.tempos.push([q, bpm]);
    this.tempos.sort((a, b) => a[0] - b[0]);
    return this;
  }

  /** Seconds at quarter `q`, through the tempo map. */
  sec(q: number): number {
    let t = 0;
    for (let i = 0; i < this.tempos.length; i++) {
      const [q0, bpm] = this.tempos[i];
      const q1 = i + 1 < this.tempos.length ? this.tempos[i + 1][0] : Infinity;
      if (q <= q0) break;
      t += (Math.min(q, q1) - q0) * (60 / bpm);
      if (q <= q1) break;
    }
    return t;
  }

  bar(n: number): number {
    return n * this.barQ;
  }

  note(hand: Hand, p: Pitch, q: number, durQ: number, vel = 80): this {
    this.raw.push({ midi: toMidi(p), q, durQ, vel, hand });
    return this;
  }

  /** Lay a sequence end to end; returns the position after the last item. */
  seq(hand: Hand, q: number, items: SeqItem[], opts: { vel?: number; legato?: number } = {}): number {
    const legato = opts.legato ?? 0.92;
    let at = q;
    for (const [p, d, v] of items) {
      if (p !== null) {
        const list = Array.isArray(p) ? p : [p];
        for (const x of list) this.note(hand, x, at, d * legato, v ?? opts.vel ?? 80);
      }
      at += d;
    }
    return at;
  }

  /** Sustain pedal down at fromQ, up at toQ (quarter notes). */
  pedal(fromQ: number, toQ: number): this {
    this.pedals.push([fromQ, toQ]);
    return this;
  }

  /** A slur over one hand, from the onset at fromQ to the onset at toQ (quarter notes). */
  slur(hand: Hand, fromQ: number, toQ: number): this {
    this.slurs.push([hand, fromQ, toQ]);
    return this;
  }

  phrase(name: string, group: string, fromQ: number, toQ: number): this {
    this.phrases.push({ name, group, fromQ, toQ });
    return this;
  }

  chord(q: number, durQ: number, sym: string): this {
    this.chords.push({ q, durQ, sym });
    return this;
  }

  backing(
    style: GrooveId,
    opts: { drums?: boolean; bass?: boolean; pad?: boolean; bandFromBar?: number; intensity: [number, number][]; voices?: Partial<BandVoices>; restBars?: [number, number][] },
  ): this {
    this.backingSpec = {
      restBars: opts.restBars,
      style,
      drums: opts.drums ?? true,
      bass: opts.bass ?? true,
      pad: opts.pad ?? true,
      bandFromBar: opts.bandFromBar ?? 0,
      intensity: opts.intensity,
      voices: opts.voices,
    };
    return this;
  }

  build(): Song {
    const { meta, barQ } = this;
    const S = (q: number) => this.sec(q);
    const D = (q: number, d: number) => this.sec(q + d) - this.sec(q);
    const sorted = [...this.raw].sort((a, b) => a.q - b.q || a.midi - b.midi);
    const endQ = Math.max(
      ...sorted.map((n) => n.q + n.durQ),
      ...this.phrases.map((p) => p.toQ),
      ...this.chords.map((c) => c.q + c.durQ),
    );
    const barsTotal = Math.ceil(endQ / barQ - 1e-6);
    const beatQ = 4 / meta.meter.den;
    const beats: Beat[] = [];
    for (let b = 0; b <= barsTotal; b++) {
      for (let k = 0; k < meta.meter.num; k++) {
        const q = b * barQ + k * beatQ;
        if (q > barsTotal * barQ + 1e-6) break;
        beats.push({ t: S(q), bar: k === 0, barIndex: b, beatInBar: k });
      }
    }
    const phrases: Phrase[] = this.phrases
      .sort((a, b) => a.fromQ - b.fromQ)
      .map((p, index) => ({ index, name: p.name, group: p.group, start: S(p.fromQ), end: S(p.toQ) }));
    if (phrases.length === 0) phrases.push({ index: 0, name: 'All', group: 'all', start: 0, end: S(endQ) });

    const notes: Note[] = sorted.map((r, id) => {
      const t = S(r.q);
      let phrase = phrases.length - 1;
      for (let i = 0; i < phrases.length; i++) {
        if (t >= phrases[i].start - 1e-6 && t < phrases[i].end - 1e-6) {
          phrase = i;
          break;
        }
      }
      return { id, midi: r.midi, t, dur: D(r.q, r.durQ), vel: r.vel, hand: r.hand, phrase, tier: 0 };
    });

    let backing: Backing | undefined;
    if (this.backingSpec) {
      const s = this.backingSpec;
      backing = {
        style: s.style,
        drums: s.drums,
        bass: s.bass,
        pad: s.pad,
        bandFrom: S(s.bandFromBar * barQ),
        chords: this.chords
          .sort((a, b) => a.q - b.q)
          .map((c) => ({ t: S(c.q), dur: D(c.q, c.durQ), chord: parseChord(c.sym) })),
        intensity: s.intensity.map(([bar, v]) => ({ t: S(bar * barQ), v })),
        ...(s.voices ? { voices: s.voices } : {}),
        ...(s.restBars ? { rests: s.restBars.map(([a, b]) => [S(a * barQ), S(b * barQ)] as [number, number]) } : {}),
      };
    }

    const midis = notes.map((n) => n.midi);
    // A first bar whose notes only start in its second half is a pickup: printed scores number it 0.
    const firstQ = sorted.length ? sorted[0].q : 0;
    const barBase = firstQ >= barQ * 0.5 - 1e-6 && firstQ < barQ - 1e-6 ? 0 : 1;
    const song: Song = {
      ...meta,
      barBase,
      beatDur: beatQ * this.qSec,
      barDur: barQ * this.qSec,
      notes,
      phrases,
      beats,
      duration: S(endQ),
      backing,
      ...(!backing && this.chords.length
        ? { chart: [...this.chords].sort((a, b) => a.q - b.q).map((c) => ({ t: S(c.q), dur: D(c.q, c.durQ), chord: parseChord(c.sym) })) }
        : {}),
      ...(this.pedals.length ? { pedal: this.pedals.map(([a, b]) => [S(a), S(b)] as [number, number]).sort((x, y) => x[0] - y[0]) } : {}),
      ...(this.slurs.length ? { slurs: this.slurs.map(([hand, a, z]) => ({ hand, from: S(a), to: S(z) })).sort((x, y) => x.from - y.from) } : {}),
      chordLabels: [],
      range: [Math.min(...midis), Math.max(...midis)],
    };
    assignTiers(song);
    song.chordLabels = computeChordLabels(song);
    return song;
  }
}
