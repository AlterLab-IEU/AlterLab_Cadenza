// Offline audio probe for QA (loaded only with ?probe=audio). Renders the real piano through the real mix bus into an
// OfflineAudioContext and measures what a listener gets: loudness against velocity, the step across each layer
// boundary, chord peaks and clipping, and the memory the samples take.

import { AudioEngine } from '../audio/engine';
import { Piano } from '../audio/piano';
import { DEFAULT_SETTINGS } from '../core/settings';

export interface ProbeResult {
  layers: string[];
  decodedMB: number;
  sweeps: { midi: number; points: { vel: number; db: number }[]; rangeDb: number; maxStepDb: number; minStepDb: number }[];
  chordPeakDb: { vel: number; db: number }[];
  clipped: number;
  /** Level 0.5 to 0.7 s after the strike of a note released at 0.2 s, against the same note held: 0 dB means it rang on. */
  releaseDb: { midi: number; db: number }[];
}

const RATE = 48000;
const dbOf = (x: number): number => 20 * Math.log10(Math.max(1e-9, x));

function rms(data: Float32Array[], from: number, to: number): number {
  let s = 0;
  let n = 0;
  for (const ch of data) {
    for (let i = Math.floor(from * RATE); i < Math.min(ch.length, Math.floor(to * RATE)); i++) {
      s += ch[i] * ch[i];
      n++;
    }
  }
  return Math.sqrt(s / Math.max(1, n));
}

function peak(data: Float32Array[], from: number, to: number): number {
  let p = 0;
  for (const ch of data) for (let i = Math.floor(from * RATE); i < Math.min(ch.length, Math.floor(to * RATE)); i++) p = Math.max(p, Math.abs(ch[i]));
  return p;
}

export async function run(): Promise<ProbeResult> {
  const vels: number[] = [];
  for (let v = 8; v <= 127; v += 4) vels.push(v);
  vels.push(127);
  const sweepMidis = [45, 60, 84];
  const gap = 1.1;
  const chords = [64, 100, 127];
  const total = sweepMidis.length * (vels.length * gap + 3) + chords.length * 2 + 14;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE);
  // The engine only needs the graph-building half of AudioContext here.
  const eng = new AudioEngine(ctx as unknown as AudioContext);
  const s = DEFAULT_SETTINGS;
  eng.setVolumes({ master: s.master, piano: s.piano, band: s.band, assist: s.assist, metronome: s.metronome });
  const piano = new Piano(eng);
  await piano.load('/samples/salamander', 21, 108);

  let t = 0.5;
  const onsets: { midi: number; vel: number; t: number }[] = [];
  for (const midi of sweepMidis) {
    for (const vel of vels) {
      piano.noteOn(midi, vel, 'player', t, 0.7);
      onsets.push({ midi, vel, t });
      t += gap;
    }
    t += 3; // let the hall go quiet before the next sweep starts at pp
  }
  const chordAt: { vel: number; t: number }[] = [];
  for (const vel of chords) {
    for (const m of [48, 55, 60, 64, 67, 72]) piano.noteOn(m, vel, 'player', t, 1.2);
    chordAt.push({ vel, t });
    t += 2;
  }
  // Release: each note once released at 0.2 s and once held, 3 s apart so the hall dies away in between.
  const releaseAt: { midi: number; short: number; held: number }[] = [];
  for (const midi of [96, 72]) {
    piano.noteOn(midi, 90, 'player', t, 0.2);
    piano.noteOn(midi, 90, 'player', t + 3, 2.5);
    releaseAt.push({ midi, short: t, held: t + 3 });
    t += 6;
  }

  const out = await ctx.startRendering();
  const data = [out.getChannelData(0), out.getChannelData(1)];

  const sweeps = sweepMidis.map((midi) => {
    const points = onsets.filter((o) => o.midi === midi).map((o) => ({ vel: o.vel, db: Math.round(dbOf(rms(data, o.t, o.t + 0.25)) * 10) / 10 }));
    const steps = points.slice(1).map((p, i) => p.db - points[i].db).filter((_, i) => points[i + 1].vel !== points[i].vel);
    return {
      midi,
      points,
      rangeDb: Math.round((points[points.length - 1].db - points[0].db) * 10) / 10,
      maxStepDb: Math.round(Math.max(...steps) * 10) / 10,
      minStepDb: Math.round(Math.min(...steps) * 10) / 10,
    };
  });
  let clipped = 0;
  for (const ch of data) for (let i = 0; i < ch.length; i++) if (Math.abs(ch[i]) >= 0.999) clipped++;
  return {
    layers: piano.loadedLayers,
    decodedMB: Math.round(piano.decodedBytes / 1e5) / 10,
    sweeps,
    chordPeakDb: chordAt.map((c) => ({ vel: c.vel, db: Math.round(dbOf(peak(data, c.t, c.t + 1)) * 10) / 10 })),
    clipped,
    releaseDb: releaseAt.map((r) => ({ midi: r.midi, db: Math.round((dbOf(rms(data, r.short + 0.5, r.short + 0.7)) - dbOf(rms(data, r.held + 0.5, r.held + 0.7))) * 10) / 10 })),
  };
}
