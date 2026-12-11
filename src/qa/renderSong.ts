// Offline song render for films and QA (loaded only with ?render=song). Plays a song exactly as Play mode does,
// every note on the piano as if the player hit it at its written time and the band on the same bar plan, through
// the real mix bus into an OfflineAudioContext. The result is sample-accurate on the song clock: song time t is
// sample t * rate, so a film cut to it lands on the beat by construction.

import { AudioEngine, GRAPH_DELAY } from '../audio/engine';
import { Band } from '../audio/band';
import { Piano } from '../audio/piano';
import { DEFAULT_SETTINGS } from '../core/settings';
import { builtinSongs } from '../music/library';
import { barStarts, chordAt, intensityAt, pedalledEnd } from '../music/song';

const RATE = 48000;

export interface RenderResult {
  id: string;
  rate: number;
  seconds: number;
  notes: number;
  bars: number;
  peak: number;
  /** 24-bit little-endian PCM WAV, base64. */
  wav: string;
}

function wav24(data: Float32Array[]): Uint8Array {
  const n = data[0].length;
  const ch = data.length;
  const bytes = new Uint8Array(44 + n * ch * 3);
  const v = new DataView(bytes.buffer);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  v.setUint32(4, 36 + n * ch * 3, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, ch, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * ch * 3, true);
  v.setUint16(32, ch * 3, true);
  v.setUint16(34, 24, true);
  str(36, 'data');
  v.setUint32(40, n * ch * 3, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const x = Math.max(-1, Math.min(1, data[c][i]));
      const q = Math.round(x * 8388607);
      bytes[o++] = q & 0xff;
      bytes[o++] = (q >> 8) & 0xff;
      bytes[o++] = (q >> 16) & 0xff;
    }
  }
  return bytes;
}

function base64(b: Uint8Array): string {
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < b.length; i += step) s += String.fromCharCode(...b.subarray(i, i + step));
  return btoa(s);
}

/** Render `id` from song time 0 for `seconds` (default: the song plus `tail`). */
export async function run(id: string, tail = 2.5, seconds?: number): Promise<RenderResult> {
  const song = builtinSongs().find((s) => s.id === id);
  if (!song) throw new Error(`no song ${id}`);
  const total = seconds ?? song.duration + tail;
  // everything is scheduled PAD late (no time is ever negative), and the master bus delays it by GRAPH_DELAY: render
  // that much longer and drop it, so sample 0 is the moment song time 0 is heard
  const PAD = 0.05;
  const skip = Math.round((PAD + GRAPH_DELAY) * RATE);
  const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE) + skip, RATE);
  const eng = new AudioEngine(ctx as unknown as AudioContext);
  const s = DEFAULT_SETTINGS;
  eng.setVolumes({ master: s.master, piano: s.piano, band: s.band, assist: s.assist, metronome: s.metronome });
  const piano = new Piano(eng);
  const ms = song.notes.map((n) => n.sound ?? n.midi);
  await piano.load('/samples/salamander', Math.max(21, Math.min(...ms) - 2), Math.min(108, Math.max(...ms) + 2));
  const band = new Band(eng);
  band.setVoices(song.backing?.voices);

  for (const n of song.notes) piano.noteOn(n.sound ?? n.midi, n.vel, 'player', PAD + n.t, pedalledEnd(song, n.t + n.dur * 1.03) - n.t);

  const b = song.backing;
  const bars = barStarts(song);
  if (b) {
    const beat = song.beatDur;
    const resting = (x: number) => (b.rests ?? []).some(([a, z]) => x >= a - 1e-3 && x < z - 1e-3);
    for (const t of bars) {
      const iv = intensityAt(b, t);
      const ivNext = intensityAt(b, t + song.barDur);
      const ivPrev = intensityAt(b, t - song.barDur);
      const bandOn = t >= b.bandFrom - 1e-3 && !resting(t);
      const backIn = (b.rests ?? []).some(([, z]) => Math.abs(t - z) < 1e-3);
      band.scheduleBar({
        start: PAD + t,
        beatSec: beat,
        style: b.style,
        intensity: iv,
        chords: [0, 1, 2, 3].map((k) => chordAt(b, t + k * beat)),
        next: chordAt(b, t + song.barDur),
        drums: b.drums && bandOn,
        bass: b.bass && bandOn,
        pad: b.pad && !((b.style === 'swing' || b.style === 'jazzwaltz')),
        fill: bandOn && (ivNext > iv + 0.12 || resting(t + song.barDur)),
        crash: bandOn && (Math.abs(t - b.bandFrom) < 1e-3 || backIn || iv > ivPrev + 0.15),
      });
    }
  }

  const out = await ctx.startRendering();
  const data = [out.getChannelData(0).subarray(skip), out.getChannelData(1).subarray(skip)];
  let peak = 0;
  for (const c of data) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  return { id, rate: RATE, seconds: total, notes: song.notes.length, bars: bars.length, peak, wav: base64(wav24(data)) };
}
