// Sampled grand piano. The Salamander Grand Piano V3 (a Yamaha C5 recorded by Alexander Holm, CC BY 3.0), cut down
// by scripts/build-piano.py to four of its sixteen velocity layers for PP, MP, MF and FF, a sample every three semitones
// from A0 to C8, self-hosted in public/samples/salamander. The launch film plays the full library, so the app sounds like
// the film. The Splendid Grand (public domain) in public/samples/piano is the fallback when the Salamander files are
// not built. Each note is pitched from the nearest sample. How hard you play sets the
// loudness through one continuous law (every sample matched to the MF one of its note) and the colour through the
// layer, picked at random between neighbours near a boundary (pianoLaw.ts). Falls back to a small additive synth until (or unless) the samples are there.

import type { AudioEngine } from './engine';
import { LAYERS, attackRms, dbToGain, hasDamper, keepSeconds, matchGain, pickLayer, releaseTau, softFilterHz, thinSamples, velocityDb } from './pianoLaw';

export type PianoChannel = 'player' | 'assist';

interface LayerFile {
  name: string;
  vel_range: [number, number];
  cutoff?: number;
  samples: [number, string][];
}

interface Layer {
  name: string;
  files: Map<number, string>;
  buffers: Map<number, AudioBuffer>;
  /** Attack loudness of each sample, for matching the layers to MF. */
  rms: Map<number, number>;
  samples: number[];
}

interface Voice {
  midi: number;
  channel: PianoChannel;
  env: GainNode;
  stopAll: (when: number) => void;
  start: number;
  end: number;
  released: boolean;
  sustained: boolean;
}

/** Gain of the hardest strike before the bus (each sample is peak-normalised). */
const PEAK = 0.5;
/** Most voices allowed to ring at once; the oldest give way first. */
const MAX_VOICES = 96;
/** Load the middle layer first so the piano is playable early, then the softer and harder colours. */
const LOAD_ORDER = ['MF', 'MP', 'PP', 'FF'];

/** Where the piano can come from, best first, with the credit each recording asks for. */
const sources = [
  { id: 'salamander', base: `${import.meta.env.BASE_URL}samples/salamander`, credit: 'Grand piano: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0.' },
  { id: 'splendid', base: `${import.meta.env.BASE_URL}samples/piano`, credit: "Grand piano: Splendid Grand, public domain, via kinwie's SFZ." },
] as const;
export const PIANO_SOURCES = sources.filter(source => !import.meta.env.CADENZA_PIANO || source.id === import.meta.env.CADENZA_PIANO);
export type PianoSource = (typeof PIANO_SOURCES)[number]['id'];

export class Piano {
  private layers: Layer[] = [];
  private voices: Voice[] = [];
  private sustain: Record<PianoChannel, boolean> = { player: false, assist: false };
  private outs: Record<PianoChannel, AudioNode>;
  loaded = 0;
  total = 0;
  ready = false;
  private base = '';

  constructor(private eng: AudioEngine) {
    this.outs = { player: eng.pianoBus, assist: eng.assistBus };
  }

  async load(base: string, lo: number, hi: number, onProgress?: (done: number, total: number) => void): Promise<boolean> {
    let manifest: LayerFile[];
    try {
      const res = await fetch(`${base}/layers.json`);
      if (!res.ok) throw new Error(String(res.status));
      manifest = (await res.json()) as LayerFile[];
    } catch {
      return false;
    }
    this.layers = LAYERS.map((def) => {
      const files = new Map<number, string>();
      for (const [m, f] of manifest.find((m) => m.name === def.name)?.samples ?? []) files.set(m, f);
      return { name: def.name, files, buffers: new Map(), rms: new Map(), samples: [] };
    });
    this.base = base;
    await this.fetchRange(lo, hi, onProgress);
    return this.ready;
  }

  /** After the keyboard range changes: fetch the samples the new keys need (the ones in memory stay). */
  async ensureRange(lo: number, hi: number): Promise<void> {
    if (!this.base || !this.ready) return;
    await this.fetchRange(lo, hi);
  }

  private async fetchRange(lo: number, hi: number, onProgress?: (done: number, total: number) => void): Promise<void> {
    const base = this.base;
    const jobs: { layer: Layer; midi: number; file: string }[] = [];
    for (const name of LOAD_ORDER) {
      const L = this.layers.find((l) => l.name === name);
      if (!L) continue;
      const all = thinSamples([...L.files.keys()].sort((a, b) => a - b));
      const need = all.filter((m, i) => (all[i + 1] ?? Infinity) >= lo && (all[i - 1] ?? -Infinity) <= hi);
      for (const m of need) if (!L.buffers.has(m)) jobs.push({ layer: L, midi: m, file: L.files.get(m) as string });
    }
    this.total = jobs.length;
    this.loaded = 0;
    let cursor = 0;
    const worker = async () => {
      while (cursor < jobs.length) {
        const j = jobs[cursor++];
        try {
          const res = await fetch(`${base}/${encodeURIComponent(j.file)}.ogg`);
          if (!res.ok) throw new Error(String(res.status));
          const raw = await this.eng.ctx.decodeAudioData(await res.arrayBuffer());
          j.layer.rms.set(j.midi, attackRms(Array.from({ length: raw.numberOfChannels }, (_, c) => raw.getChannelData(c)), raw.sampleRate));
          j.layer.buffers.set(j.midi, this.trim(raw, keepSeconds(j.midi)));
          j.layer.samples = [...j.layer.buffers.keys()].sort((a, b) => a - b);
          this.ready = true;
        } catch {
          /* a missing sample: its neighbours and the other layers cover it */
        }
        this.loaded++;
        onProgress?.(this.loaded, this.total);
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
  }

  /** Memory taken by the decoded samples, in bytes. */
  get decodedBytes(): number {
    let n = 0;
    for (const L of this.layers) for (const b of L.buffers.values()) n += b.length * b.numberOfChannels * 4;
    return n;
  }

  /** Layers with at least one sample in memory, by name. */
  get loadedLayers(): string[] {
    return this.layers.filter((l) => l.samples.length > 0).map((l) => l.name);
  }

  private trim(buf: AudioBuffer, seconds: number): AudioBuffer {
    const len = Math.min(buf.length, Math.floor(seconds * buf.sampleRate));
    if (len >= buf.length) return buf;
    const out = this.eng.ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
    const fade = Math.floor(0.4 * buf.sampleRate);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch);
      const dst = out.getChannelData(ch);
      dst.set(src.subarray(0, len));
      // Cosine fade: no corner at either end of the tail.
      for (let i = 0; i < fade; i++) dst[len - fade + i] *= 0.5 + 0.5 * Math.cos((Math.PI * i) / fade);
    }
    return out;
  }

  /** The nearest sample in a layer, falling back to the closest layer that has loaded anything yet. */
  private sampleFor(layer: number, midi: number): { buf: AudioBuffer; rate: number; layer: number; sample: number } | null {
    const order = this.layers.map((_, i) => i).sort((a, b) => Math.abs(a - layer) - Math.abs(b - layer) || b - a);
    for (const i of order) {
      const L = this.layers[i];
      if (!L || L.samples.length === 0) continue;
      let best = L.samples[0];
      for (const s of L.samples) if (Math.abs(s - midi) < Math.abs(best - midi)) best = s;
      const buf = L.buffers.get(best);
      if (buf) return { buf, rate: Math.pow(2, (midi - best) / 12), layer: i, sample: best };
    }
    return null;
  }

  noteOn(midi: number, vel: number, channel: PianoChannel = 'player', when = 0, dur?: number): void {
    const ctx = this.eng.ctx;
    const t = Math.max(when, ctx.currentTime);
    // Striking a string that is still sounding: the hammer takes over from the old vibration, quickly but not as a click.
    for (const v of this.voices) if (v.midi === midi && v.channel === channel && v.end > t) this.release(v, t, 0.05, true);
    this.cull(t);
    const env = ctx.createGain();
    env.connect(this.outs[channel]);
    const v = Math.max(1, Math.min(127, Math.round(vel)));
    let stopAll: (w: number) => void;
    let end = t;
    const parts = this.ready ? this.partsFor(midi, v) : [];
    if (parts.length) {
      const srcs: AudioBufferSourceNode[] = [];
      for (const p of parts) {
        const src = ctx.createBufferSource();
        src.buffer = p.buf;
        src.playbackRate.value = p.rate;
        let head: AudioNode = src;
        if (p.soft !== null) {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.Q.value = 0.5;
          lp.frequency.value = p.soft;
          head = head.connect(lp);
        }
        const g = ctx.createGain();
        g.gain.value = p.weight;
        head.connect(g).connect(env);
        const stop = t + p.buf.duration / p.rate + 0.02;
        src.start(t);
        src.stop(stop);
        end = Math.max(end, stop);
        srcs.push(src);
      }
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(PEAK * dbToGain(velocityDb(v)), t + 0.002);
      stopAll = (w) => {
        for (const s of srcs) {
          try {
            s.stop(w);
          } catch {
            /* already stopped */
          }
        }
      };
    } else {
      stopAll = this.synthVoice(midi, v, t, env);
      end = t + 4;
    }
    const voice: Voice = { midi, channel, env, stopAll, start: t, end, released: false, sustained: false };
    this.voices.push(voice);
    if (dur !== undefined) this.release(voice, t + dur, releaseTau(midi));
  }

  /** The sample for one strike: its layer picked by velocity, its gain matched to the MF sample of the same note. */
  private partsFor(midi: number, vel: number): { buf: AudioBuffer; rate: number; weight: number; soft: number | null }[] {
    const s = this.sampleFor(pickLayer(vel, Math.random()), midi);
    if (!s) return [];
    const L = this.layers[s.layer];
    const ref = this.layers.find((l) => l.name === 'MF');
    const refRms = ref?.rms.get(s.sample) ?? ref?.rms.get(this.nearest(ref, s.sample) ?? -1);
    const weight = L === ref || refRms === undefined ? 1 : matchGain(L.rms.get(s.sample) ?? 0, refRms);
    const soft = L.name === 'PP' ? softFilterHz(vel, midi) : null;
    return [{ buf: s.buf, rate: s.rate, weight, soft }];
  }

  private nearest(L: Layer, midi: number): number | null {
    let best: number | null = null;
    for (const s of L.samples) if (best === null || Math.abs(s - midi) < Math.abs(best - midi)) best = s;
    return best;
  }

  noteOff(midi: number, channel: PianoChannel = 'player', when = 0): void {
    const t = Math.max(when, this.eng.ctx.currentTime);
    for (const v of this.voices) {
      if (v.midi !== midi || v.channel !== channel || v.released) continue;
      if (this.sustain[channel]) v.sustained = true;
      else this.release(v, t, releaseTau(midi));
    }
  }

  setSustain(down: boolean, channel: PianoChannel = 'player', when = 0): void {
    this.sustain[channel] = down;
    if (down) return;
    const t = Math.max(when, this.eng.ctx.currentTime);
    // All the dampers fall together; the bass ones take a little longer to stop the heavy strings.
    for (const v of this.voices) if (v.channel === channel && v.sustained && !v.released) this.release(v, t, releaseTau(v.midi) * 1.5);
  }

  allOff(channel?: PianoChannel, fast = true): void {
    const t = this.eng.ctx.currentTime;
    for (const v of this.voices) if (v.end > t && (!channel || v.channel === channel)) this.release(v, t, fast ? 0.04 : 0.25, true);
    if (channel) this.sustain[channel] = false;
    else this.sustain = { player: false, assist: false };
  }

  get activeVoices(): number {
    const now = this.eng.ctx.currentTime;
    return this.voices.filter((v) => !v.released && v.end > now).length;
  }

  /** Damp a voice. Strings above the dampers keep ringing unless `force` (re-strike, panic, voice stealing). */
  private release(v: Voice, t: number, tau: number, force = false): void {
    if (v.released && !force) return;
    v.released = true;
    if (!force && !hasDamper(v.midi)) return;
    const g = v.env.gain as AudioParam & { cancelAndHoldAtTime?: (t: number) => void };
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
    else g.cancelScheduledValues(t);
    g.setTargetAtTime(0, t, tau);
    const stop = t + tau * 9;
    if (stop < v.end) {
      v.end = stop;
      v.stopAll(stop);
    }
  }

  private cull(t: number): void {
    const now = this.eng.ctx.currentTime;
    this.voices = this.voices.filter((v) => v.end > now);
    const live = this.voices.filter((v) => v.end > t + 0.1);
    if (live.length >= MAX_VOICES) {
      // Steal the quietest first: released voices, then the oldest.
      live.sort((a, b) => Number(b.released) - Number(a.released) || a.start - b.start);
      for (const v of live.slice(0, live.length - MAX_VOICES + 1)) this.release(v, t, 0.03, true);
    }
  }

  /** Warm additive voice used before the samples arrive. */
  private synthVoice(midi: number, vel: number, t: number, env: GainNode): (w: number) => void {
    const ctx = this.eng.ctx;
    const f = 440 * Math.pow(2, (midi - 69) / 12);
    const amp = 0.3 * dbToGain(velocityDb(vel));
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(16000, f * (3 + 9 * (vel / 127))), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 1.5), t + 2.5);
    lp.connect(env);
    const oscs: OscillatorNode[] = [];
    const partials: [number, number, OscillatorType][] = [[1, 1, 'sine'], [2, 0.45, 'sine'], [3, 0.18, 'triangle'], [4.02, 0.08, 'sine']];
    for (const [mul, a, type] of partials) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f * mul;
      const g = ctx.createGain();
      g.gain.setValueAtTime(a, t);
      g.gain.exponentialRampToValueAtTime(a * 0.05, t + 3.5 / Math.sqrt(mul));
      o.connect(g).connect(lp);
      o.start(t);
      o.stop(t + 4);
      oscs.push(o);
    }
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(amp, t + 0.004);
    env.gain.setTargetAtTime(amp * 0.35, t + 0.01, 0.6);
    return (w) => {
      for (const o of oscs) {
        try {
          o.stop(w);
        } catch {
          /* already stopped */
        }
      }
    };
  }
}
