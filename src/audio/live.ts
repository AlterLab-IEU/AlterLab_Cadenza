// The soloist's instruments in a jam, played live from the keyboard. The grand piano stays the sampled Salamander;
// the others are synthesized with Web Audio like the band, but gated: a note sounds while its key is down (or the
// pedal holds it) and lets go when it is released. Each note is a few oscillators and filters; the shared motion
// (tine tremolo, organ rotor, vibraphone motor) runs on one LFO per instrument. Loudness follows velocity on one
// law for all of them (24 dB from the softest touch to the hardest), so a phrase shaped on the grand keeps its shape
// on the organ or the lead.

import type { AudioEngine } from './engine';

export type LeadId = 'grand' | 'epiano' | 'organ' | 'clav' | 'vibes' | 'lead' | 'strings';

export const LEAD_ORDER: LeadId[] = ['grand', 'epiano', 'organ', 'clav', 'vibes', 'lead', 'strings'];

export const LEAD_NAMES: Record<LeadId, string> = {
  grand: 'Grand piano',
  epiano: 'Electric piano',
  organ: 'Organ',
  clav: 'Clavinet',
  vibes: 'Vibraphone',
  lead: 'Synth lead',
  strings: 'Strings',
};

/** One line on how each instrument answers the hands. */
export const LEAD_NOTES: Record<LeadId, string> = {
  grand: 'Sampled grand, all the touch',
  epiano: 'Bell tines and tremolo',
  organ: 'Drawbars through a rotor',
  clav: 'Bright, short and funky',
  vibes: 'Motor on, rings with the pedal',
  lead: 'Two saws and a soft vibrato',
  strings: 'A slow bow, held with the key',
};

const hz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);
/** Velocity to gain: 0 dB at 127, -24 dB at 0, straight in dB. */
export const touch = (vel: number): number => Math.pow(10, (-24 * (1 - Math.max(0, Math.min(127, vel)) / 127)) / 20);

interface Voice {
  midi: number;
  start: number;
  held: boolean;
  sustained: boolean;
  done: boolean;
  /** Let the note go (key up, or pedal up after it): its own release. */
  release: (when: number) => void;
  /** Cut it short (re-strike, voice stealing, switching instruments). */
  cut: (when: number) => void;
}

type Param = AudioParam & { cancelAndHoldAtTime?: (t: number) => void };
const hold = (p: AudioParam, t: number): void => {
  const q = p as Param;
  if (q.cancelAndHoldAtTime) q.cancelAndHoldAtTime(t);
  else q.cancelScheduledValues(t);
};

/** Most notes ringing at once; the oldest give way. */
const MAX_VOICES = 28;

export class LiveInstrument {
  voice: LeadId = 'grand';
  private voices: Voice[] = [];
  private sustain = false;
  private buses = new Map<string, AudioNode>();

  constructor(private eng: AudioEngine, private out: AudioNode = eng.pianoBus) {}

  private get ctx(): BaseAudioContext {
    return this.eng.ctx;
  }

  setVoice(id: LeadId): void {
    if (id === this.voice) return;
    this.allOff();
    this.voice = id;
  }

  get active(): number {
    return this.voices.filter((v) => !v.done).length;
  }

  noteOn(midi: number, vel: number, when = 0): void {
    if (this.voice === 'grand') return;
    const t = Math.max(when, this.ctx.currentTime);
    // a re-struck key: the old note gives way quickly, as a hammer or a pluck would
    for (const v of this.voices) if (v.midi === midi && !v.done) this.finish(v, t, true);
    const live = this.voices.filter((v) => !v.done);
    if (live.length >= MAX_VOICES) this.finish(live[0], t, true);
    const v = this.make(this.voice, midi, vel, t);
    this.voices.push(v);
    if (this.voices.length > 96) this.voices = this.voices.filter((x) => !x.done);
  }

  noteOff(midi: number, when = 0): void {
    const t = Math.max(when, this.ctx.currentTime);
    for (const v of this.voices) {
      if (v.midi !== midi || !v.held || v.done) continue;
      v.held = false;
      if (this.sustain) v.sustained = true;
      else this.finish(v, t, false);
    }
  }

  setSustain(down: boolean): void {
    this.sustain = down;
    if (down) return;
    const t = this.ctx.currentTime;
    for (const v of this.voices) if (v.sustained && !v.held && !v.done) this.finish(v, t, false);
  }

  allOff(): void {
    const t = this.ctx.currentTime;
    for (const v of this.voices) if (!v.done) this.finish(v, t, true);
    this.voices = [];
    this.sustain = false;
  }

  /** A short phrase on an instrument, for the setup page: up a C major arpeggio, then the chord. */
  preview(id: LeadId): void {
    if (id === 'grand') return;
    this.setVoice(id);
    const t = this.ctx.currentTime + 0.03;
    const step = 0.16;
    [60, 64, 67, 72].forEach((m, i) => {
      this.noteOn(m, 84, t + i * step);
      this.noteOff(m, t + i * step + step * 0.9);
    });
    for (const m of [48, 60, 64, 67, 72]) {
      this.noteOn(m, 92, t + 4 * step);
      this.noteOff(m, t + 4 * step + 1.1);
    }
  }

  private finish(v: Voice, t: number, cut: boolean): void {
    v.done = true;
    v.held = false;
    if (cut) v.cut(t);
    else v.release(t);
  }

  // ---------- building blocks ----------

  private osc(type: OscillatorType, f: number, t: number): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.start(t);
    return o;
  }

  private gain(v: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }

  private filter(type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  private noise(t: number, dur: number): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.eng.noiseBuffer();
    s.start(t, Math.random() * 1.4);
    s.stop(t + dur);
    return s;
  }

  /** A bus with a running LFO on it: amplitude tremolo, optionally a swept delay (rotor), made once per instrument. */
  private bus(name: string, rate: number, depth: number, chorus = 0): AudioNode {
    const have = this.buses.get(name);
    if (have) return have;
    const input = this.ctx.createGain();
    const trem = this.ctx.createGain();
    trem.gain.value = 1 - depth / 2;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = rate;
    lfo.connect(this.gain(depth / 2)).connect(trem.gain);
    lfo.start(this.ctx.currentTime);
    if (chorus > 0) {
      const d = this.ctx.createDelay(0.05);
      d.delayTime.value = 0.006;
      lfo.connect(this.gain(chorus)).connect(d.delayTime);
      input.connect(d).connect(this.gain(0.55)).connect(trem);
      input.connect(this.gain(0.6)).connect(trem);
    } else input.connect(trem);
    trem.connect(this.out);
    this.buses.set(name, input);
    return input;
  }

  /** The voice's amplitude stage: an envelope gain whose release and cut are shared by every instrument. */
  private voiceOf(midi: number, t: number, env: GainNode, oscs: AudioScheduledSourceNode[], rel: number, tail: number): Voice {
    const stop = (at: number) => {
      for (const o of oscs) {
        try {
          o.stop(at);
        } catch {
          /* already stopped */
        }
      }
    };
    return {
      midi, start: t, held: true, sustained: false, done: false,
      release: (at) => {
        hold(env.gain, at);
        env.gain.setTargetAtTime(0.0001, at, rel);
        stop(at + rel * 7 + tail);
      },
      cut: (at) => {
        hold(env.gain, at);
        env.gain.setTargetAtTime(0.0001, at, 0.012);
        stop(at + 0.1);
      },
    };
  }

  private make(id: LeadId, midi: number, vel: number, t: number): Voice {
    const a = touch(vel);
    const v = vel / 127;
    switch (id) {
      case 'epiano':
        return this.epiano(midi, a, v, t);
      case 'organ':
        return this.organ(midi, a, v, t);
      case 'clav':
        return this.clav(midi, a, v, t);
      case 'vibes':
        return this.vibes(midi, a, t);
      case 'lead':
        return this.lead(midi, a, v, t);
      default:
        return this.strings(midi, a, v, t);
    }
  }

  // ---------- the instruments ----------

  /** Electric piano: two-operator FM with a tine partial on the strike; rings down over seconds while held. */
  private epiano(midi: number, a: number, v: number, t: number): Voice {
    const f = hz(midi);
    const reg = Math.max(0.55, Math.min(1.25, 1.3 - (midi - 48) / 46));
    const env = this.ctx.createGain();
    const peak = 0.34 * a * reg;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.003);
    env.gain.setTargetAtTime(peak * 0.5, t + 0.01, 0.5);
    env.gain.setTargetAtTime(0.0001, t + 0.8, 2.6 * reg);
    env.connect(this.bus('epiano', 4.8, 0.24));
    const car = this.osc('sine', f, t);
    const mod = this.osc('sine', f, t);
    const mi = this.ctx.createGain();
    mi.gain.setValueAtTime(f * (0.5 + v * 1.7), t);
    mi.gain.setTargetAtTime(f * 0.22, t + 0.005, 0.35);
    mod.connect(mi).connect(car.frequency);
    const tine = this.osc('sine', f * 14, t);
    const ti = this.ctx.createGain();
    ti.gain.setValueAtTime(f * (0.3 + v * 1.0), t);
    ti.gain.exponentialRampToValueAtTime(0.01, t + 0.05);
    tine.connect(ti).connect(car.frequency);
    tine.stop(t + 0.3);
    car.connect(env);
    return this.voiceOf(midi, t, env, [car, mod], 0.1, 0.05);
  }

  /** Drawbar organ (16', 8', 5 1/3', 4') with third-harmonic percussion and key click, through a slow rotor. */
  private organ(midi: number, a: number, v: number, t: number): Voice {
    const f = hz(midi);
    // an organ barely answers touch; a little, so accents still read
    const peak = 0.085 * (0.6 + 0.4 * v) * (0.75 + 0.25 * a);
    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.006);
    const bus = this.bus('organ', 0.85, 0.18, 0.0018);
    env.connect(bus);
    const oscs: OscillatorNode[] = [];
    for (const [r, g] of [[0.5, 0.75], [1, 1], [1.5, 0.6], [2, 0.45]] as const) {
      const o = this.osc('sine', f * r, t);
      o.connect(this.gain(g)).connect(env);
      oscs.push(o);
    }
    const perc = this.osc('sine', f * 3, t);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(0.0001, t);
    pg.gain.linearRampToValueAtTime(peak * 0.8, t + 0.003);
    pg.gain.setTargetAtTime(0.0001, t + 0.004, 0.09);
    perc.connect(pg).connect(bus);
    perc.stop(t + 0.6);
    this.noise(t, 0.012).connect(this.filter('bandpass', 2400, 1)).connect(this.gain(0.03 + 0.03 * v)).connect(bus);
    return this.voiceOf(midi, t, env, oscs, 0.025, 0.02);
  }

  /** Clavinet: a bright pulse through a plucked filter, short sustain, a dull thunk when the key lets go. */
  private clav(midi: number, a: number, v: number, t: number): Voice {
    const f = hz(midi);
    const env = this.ctx.createGain();
    const peak = 0.2 * a;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.002);
    env.gain.setTargetAtTime(peak * 0.4, t + 0.004, 0.16);
    env.gain.setTargetAtTime(0.0001, t + 0.5, 1.6);
    const lp = this.filter('lowpass', 1200 + v * 5200, 2.4);
    lp.frequency.setTargetAtTime(700 + v * 1400 + f, t + 0.004, 0.22);
    const hp = this.filter('highpass', 140);
    lp.connect(hp).connect(env).connect(this.out);
    const saw = this.osc('sawtooth', f, t);
    saw.connect(lp);
    const sq = this.osc('square', f * 1.003, t);
    sq.connect(this.gain(0.6)).connect(lp);
    const voice = this.voiceOf(midi, t, env, [saw, sq], 0.03, 0.02);
    const release = voice.release;
    voice.release = (at) => {
      release(at);
      this.noise(at, 0.03).connect(this.filter('lowpass', 500)).connect(this.gain(0.05 * a)).connect(this.out);
    };
    return voice;
  }

  /** Vibraphone: the bar's fundamental with its fourth and tenth partials under the motor; the pedal lets it ring. */
  private vibes(midi: number, a: number, t: number): Voice {
    const f = hz(midi);
    const env = this.ctx.createGain();
    const peak = 0.3 * a;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.002);
    env.gain.setTargetAtTime(0.0001, t + 0.004, 1.5);
    const bus = this.bus('vibes', 5.2, 0.45);
    env.connect(bus);
    const fund = this.osc('sine', f, t);
    fund.connect(env);
    const p4 = this.osc('sine', f * 4, t);
    const g4 = this.ctx.createGain();
    g4.gain.setValueAtTime(peak * 0.3, t);
    g4.gain.setTargetAtTime(0.0001, t + 0.002, 0.12);
    p4.connect(g4).connect(bus);
    p4.stop(t + 0.8);
    const p10 = this.osc('sine', f * 10, t);
    const g10 = this.ctx.createGain();
    g10.gain.setValueAtTime(peak * 0.07, t);
    g10.gain.setTargetAtTime(0.0001, t + 0.002, 0.03);
    p10.connect(g10).connect(bus);
    p10.stop(t + 0.3);
    // the damper bar comes up when the key is let go without the pedal
    return this.voiceOf(midi, t, env, [fund], 0.09, 0.05);
  }

  /** Synth lead: two detuned saws and a sub square through a resonant low-pass, vibrato after the note settles. */
  private lead(midi: number, a: number, v: number, t: number): Voice {
    const f = hz(midi);
    const env = this.ctx.createGain();
    const peak = 0.19 * a;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.008);
    env.gain.setTargetAtTime(peak * 0.78, t + 0.01, 0.2);
    const lp = this.filter('lowpass', 700 + v * 4600, 4.5);
    lp.frequency.setTargetAtTime(520 + v * 2300 + f * 1.5, t + 0.01, 0.28);
    lp.connect(env).connect(this.out);
    const vib = this.osc('sine', 5.4, t);
    const depth = this.ctx.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.setTargetAtTime(13, t + 0.35, 0.25);
    vib.connect(depth);
    const oscs: OscillatorNode[] = [vib];
    for (const det of [-7, 7]) {
      const o = this.osc('sawtooth', f, t);
      o.detune.value = det;
      depth.connect(o.detune);
      o.connect(lp);
      oscs.push(o);
    }
    const sub = this.osc('square', f / 2, t);
    sub.connect(this.gain(0.32)).connect(lp);
    oscs.push(sub);
    return this.voiceOf(midi, t, env, oscs, 0.11, 0.05);
  }

  /** Strings: an ensemble of three detuned saws, a slow bow in, a slow bow off. */
  private strings(midi: number, a: number, v: number, t: number): Voice {
    const f = hz(midi);
    const env = this.ctx.createGain();
    const peak = 0.15 * a;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.setTargetAtTime(peak, t, 0.09 + 0.12 * (1 - v));
    const lp = this.filter('lowpass', 1800 + v * 2600, 0.5);
    lp.connect(env).connect(this.out);
    const oscs: OscillatorNode[] = [];
    for (const det of [-11, 0, 9]) {
      const o = this.osc('sawtooth', f, t);
      o.detune.value = det;
      o.connect(lp);
      oscs.push(o);
    }
    return this.voiceOf(midi, t, env, oscs, 0.3, 0.1);
  }
}
