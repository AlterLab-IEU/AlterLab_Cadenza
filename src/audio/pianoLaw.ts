// How hard you play to how the piano sounds: which recorded layers sound and how loud. Pure functions, tested.
//
// The app ships four recorded dynamics (PP, MP, MF, FF), each sample peak-normalised, so the recordings
// carry the timbre of a dynamic but not its loudness. Loudness therefore comes from one continuous law over the whole
// velocity range (about 32 dB from the softest touch to the hardest, a grand's working range), and the layers only
// change the colour. Each sample is matched in loudness to the MF sample of the same note, and near a layer boundary
// a strike picks either layer, so a crescendo never jumps in level and changes colour gradually. Below the PP recordings, a closing low-pass on the PP samples stands in for ppp, the way
// the instrument's own SFZ mapping does.

export interface LayerDef {
  name: 'PP' | 'MP' | 'MF' | 'FF';
  lo: number;
  hi: number;
}

/** Velocity ranges for the four layers (Splendid's SFZ split, kept for the Salamander cut; ppp is PP filtered, below 41). */
export const LAYERS: LayerDef[] = [
  { name: 'PP', lo: 1, hi: 67 },
  { name: 'MP', lo: 68, hi: 84 },
  { name: 'MF', lo: 85, hi: 100 },
  { name: 'FF', lo: 101, hi: 127 },
];

/** Half-width, in velocity steps, of the band around each layer boundary where both layers are used. */
export const XFADE = 5;

/** Loudness of a note struck at `vel`, in dB below the hardest strike. Monotonic and continuous. */
export function velocityDb(vel: number): number {
  const v = Math.max(1, Math.min(127, vel)) / 127;
  return -32 * Math.pow(1 - v, 1.5);
}

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

/**
 * The layers a velocity can sound and how often each. Near a boundary the strike goes to one layer or the other at
 * random, the upper one more often the harder you play, so the colour changes gradually over a few velocity steps.
 * One sample per strike, never two mixed: two recordings of the same string are never in phase, and mixing them
 * comb-filters (measured on the machine: up to 4 dB dips at the crossfade point).
 */
export function layerOdds(vel: number): { layer: number; p: number }[] {
  const v = Math.max(1, Math.min(127, vel));
  for (let i = 0; i < LAYERS.length - 1; i++) {
    const b = LAYERS[i].hi + 0.5; // boundary between layer i and i + 1
    if (v > b - XFADE && v < b + XFADE) {
      const x = (v - (b - XFADE)) / (2 * XFADE);
      return [
        { layer: i, p: 1 - x },
        { layer: i + 1, p: x },
      ];
    }
  }
  const i = LAYERS.findIndex((l) => v >= l.lo && v <= l.hi);
  return [{ layer: i < 0 ? 0 : i, p: 1 }];
}

/** The layer for one strike; `r` is a uniform random number in [0, 1). */
export function pickLayer(vel: number, r: number): number {
  let acc = 0;
  const odds = layerOdds(vel);
  for (const o of odds) {
    acc += o.p;
    if (r < acc) return o.layer;
  }
  return odds[odds.length - 1].layer;
}

/**
 * Gain that brings a sample to the loudness of the reference layer's sample at the same note. The recordings are
 * peak-normalised, but their energy is not: measured over the first 300 ms, the MP layer sits up to 4 dB under PP and
 * MF at the same key, so without this a harder touch could come out quieter. Clamped to ±12 dB.
 */
export function matchGain(rms: number, refRms: number): number {
  if (!(rms > 0) || !(refRms > 0)) return 1;
  return Math.max(0.25, Math.min(4, refRms / rms));
}

/** RMS of the first `seconds` of a buffer's channels. */
export function attackRms(channels: Float32Array[], rate: number, seconds = 0.3): number {
  let s = 0;
  let n = 0;
  for (const d of channels) {
    const len = Math.min(d.length, Math.floor(seconds * rate));
    for (let i = 0; i < len; i++) s += d[i] * d[i];
    n += len;
  }
  return n ? Math.sqrt(s / n) : 0;
}

/**
 * Low-pass cutoff (Hz) that stands in for ppp on the PP samples, or null when the note is not that soft. It never
 * falls below the third harmonic, so a soft treble note loses its sparkle, not its pitch.
 */
export function softFilterHz(vel: number, midi = 60): number | null {
  if (vel > 44) return null;
  const f0 = 440 * Math.pow(2, (midi - 69) / 12);
  return Math.max(650 + 6200 * Math.pow(Math.max(1, vel) / 44, 1.6), 3 * f0);
}

/**
 * Seconds of each sample to keep in memory. Bass strings ring for a long time with the pedal down; treble notes are
 * short. Decoded audio is large (a stereo second at 48 kHz is 384 kB), so this is the main memory lever.
 */
export const keepSeconds = (midi: number): number => Math.max(3, Math.min(8, 9 - (midi - 21) * 0.075));

/**
 * The samples worth decoding: the recorded set is dense (every one or two semitones), so keep a subset no more than
 * `maxGap` semitones apart. A piano sample pitched by a semitone and a half is not audible as such.
 */
export function thinSamples(sorted: readonly number[], maxGap = 3): number[] {
  if (sorted.length <= 2) return [...sorted];
  const out = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    const next = sorted[i + 1];
    if (next === undefined || next - out[out.length - 1] > maxGap) out.push(sorted[i]);
  }
  return out;
}

/** The top of a grand has no dampers (from about F♯6 up): those strings ring on after the key comes up. */
export const hasDamper = (midi: number): boolean => midi < 90;

/** Release time constant (s) when a damper falls on a string: quick in the treble, slower on the heavy bass strings. */
export const releaseTau = (midi: number): number => 0.06 + Math.max(0, (90 - midi) / 90) * 0.14;
