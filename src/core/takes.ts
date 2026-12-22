// Takes: what you played, kept so you can hear it back. A take is note events in song time (so it lines up with the
// score and the band), the pedal, and the tempo it was played at. The last twenty are kept in IndexedDB.

import { Midi } from '@tonejs/midi';
import type { Backing, Hand, Note, Song } from '../music/song';
import { parseChord } from '../music/theory';
import { takesDb } from './midiStore';

export const TAKES_KEPT = 20;

export interface Take {
  id: string;
  kind: 'song' | 'session';
  /** The piece it was played on (a session has none). */
  songId: string | null;
  title: string;
  hands: 'both' | 'R' | 'L';
  at: number;
  /** Share of the written tempo. */
  speed: number;
  bpm: number;
  /** Seconds of song time it covers. */
  from: number;
  to: number;
  accuracy: number | null;
  /** [song seconds, length, key, velocity] */
  notes: [number, number, number, number][];
  /** [down, up] in song seconds. */
  pedal: [number, number][];
  /** A session's band, so the replay has it too. */
  band?: { beatsPerBar: number; chords: [number, number, string][]; style: string; voices?: Backing['voices']; key: string };
}

export const listTakes = async (): Promise<Take[]> => (await takesDb.all<Take>()).sort((a, b) => b.at - a.at);
export const deleteTake = (id: string): Promise<void> => takesDb.remove(id);

/** Keep a take, and only the newest twenty. */
export async function saveTake(take: Take): Promise<void> {
  await takesDb.put(take);
  const all = await listTakes();
  for (const old of all.slice(TAKES_KEPT)) await takesDb.remove(old.id);
}

/** Records what is played against the song clock. */
export class TakeRecorder {
  private notes: { s: number; off: number; midi: number; vel: number }[] = [];
  private foot: [number, boolean][] = [];

  noteOn(midi: number, vel: number, s: number): void {
    this.noteOff(midi, s);
    this.notes.push({ s, off: Infinity, midi, vel });
  }

  noteOff(midi: number, s: number): void {
    for (let i = this.notes.length - 1; i >= 0 && i > this.notes.length - 40; i--) {
      const n = this.notes[i];
      if (n.midi === midi && n.off === Infinity) {
        n.off = Math.max(n.s + 0.03, s);
        return;
      }
    }
  }

  pedal(down: boolean, s: number): void {
    this.foot.push([s, down]);
  }

  /** The player went back to `s`: what came after it is another try. */
  rewind(s: number): void {
    this.notes = this.notes.filter((n) => n.s < s);
    for (const n of this.notes) if (n.off > s) n.off = Math.min(n.off, s);
    this.foot = this.foot.filter(([at]) => at < s);
  }

  get length(): number {
    return this.notes.length;
  }

  get pedalEvents(): readonly [number, boolean][] {
    return this.foot;
  }

  events(end: number): { notes: Take['notes']; pedal: Take['pedal'] } {
    const r = (x: number) => Math.round(x * 1000) / 1000;
    const pedal: Take['pedal'] = [];
    let since: number | null = null;
    for (const [s, d] of this.foot) {
      if (d && since === null) since = s;
      else if (!d && since !== null) {
        pedal.push([r(since), r(s)]);
        since = null;
      }
    }
    if (since !== null) pedal.push([r(since), r(end)]);
    return {
      notes: this.notes.map((n) => [r(n.s), r(Math.min(n.off, Math.max(end, n.s + 0.05)) - n.s), n.midi, n.vel]),
      pedal,
    };
  }
}

/** Which hand played a key: the hand the score gives that note, else the side of the keyboard it is on. */
function handOf(song: Song | null, s: number, midi: number): { hand: Hand; sound?: number } {
  let best: Note | null = null;
  let bestD = 0.45;
  for (const n of song?.notes ?? []) {
    if (n.t < s - 0.45) continue;
    if (n.t > s + 0.45) break;
    const d = Math.abs(n.t - s);
    if (n.midi === midi && d < bestD) {
      best = n;
      bestD = d;
    }
  }
  if (best) return { hand: best.hand, ...(best.sound !== undefined ? { sound: best.sound } : {}) };
  return { hand: midi >= 60 ? 'R' : 'L' };
}

/** A take as a piece the stage can play: your notes on the highway and the staff, over the same bars and band. */
export function takeSong(take: Take, song: Song | null): Song {
  const base: Song = song ?? sessionFrame(take);
  const notes: Note[] = take.notes.map(([s, dur, midi, vel], id) => {
    const p = base.phrases.find((q) => s < q.end - 1e-3) ?? base.phrases[base.phrases.length - 1];
    return { id, midi, t: Math.max(0, s), dur, vel, phrase: p.index, tier: 0, ...handOf(song, s, midi) };
  });
  const midis = notes.map((n) => n.midi);
  return {
    ...base, id: `take-${take.id}`, title: take.title, category: 'exercise', hidden: true, notes, chordLabels: [], slurs: undefined, tuplets: undefined,
    pedal: take.pedal.length ? take.pedal : undefined, range: midis.length ? [Math.min(...midis), Math.max(...midis)] : base.range,
  };
}

function sessionFrame(take: Take): Song {
  const per = take.band?.beatsPerBar ?? 4;
  const beat = 60 / take.bpm;
  const bars = Math.max(1, Math.ceil(take.to / (beat * per)));
  const duration = bars * beat * per;
  const phrases = Array.from({ length: Math.ceil(bars / 4) }, (_, i) => ({
    index: i, name: '', group: `p${i}`, start: i * 4 * per * beat, end: Math.min(duration, (i + 1) * 4 * per * beat),
  }));
  const band = take.band;
  return {
    id: take.id, title: take.title, composer: '', credit: '', category: 'exercise', stars: 1, description: '', bpm: take.bpm, meter: { num: per, den: 4 }, beatDur: beat, barDur: beat * per,
    notes: [], phrases, beats: Array.from({ length: bars * per + 1 }, (_, k) => ({ t: k * beat, bar: k % per === 0, barIndex: Math.floor(k / per), beatInBar: k % per })),
    duration, keyName: band?.key ?? 'C major', barBase: 1, chordLabels: [], range: [60, 72],
    ...(band ? {
      backing: {
        style: band.style as Backing['style'], drums: true, bass: true, pad: true, bandFrom: 0, intensity: [{ t: 0, v: 0.5 }], ...(band.voices ? { voices: band.voices } : {}),
        chords: band.chords.map(([t, dur, sym]) => ({ t, dur, chord: parseChord(sym) })),
      },
    } : {}),
  };
}

/** A take as a standard MIDI file, at the tempo it was played. */
export function takeMidi(take: Take): Uint8Array {
  const m = new Midi();
  m.header.setTempo(take.bpm * take.speed);
  m.name = take.title;
  const track = m.addTrack();
  track.name = take.title;
  const at = (s: number) => Math.max(0, (s - take.from) / take.speed);
  for (const [s, dur, midi, vel] of take.notes) track.addNote({ midi, time: at(s), duration: Math.max(0.03, dur / take.speed), velocity: Math.max(1, Math.min(127, vel)) / 127 });
  for (const [d, u] of take.pedal) {
    track.addCC({ number: 64, value: 1, time: at(d) });
    track.addCC({ number: 64, value: 0, time: at(u) });
  }
  return m.toArray();
}
