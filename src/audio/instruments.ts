// The band's instruments, synthesized with Web Audio: three drum kits (studio sticks, jazz brushes, a drum machine),
// three basses (electric, upright, synth) and eight keys/comping voices (pad, electric piano, Wurlitzer, organ,
// clavinet, vibraphone, strings, jazz guitar).
// Each note is a handful of oscillators and filters; the shared motion (electric-piano tremolo, vibraphone motor,
// organ rotor) runs on one LFO per instrument for the whole session, so a chord costs a few nodes, not dozens.

import type { BassVoiceId, KeysVoiceId, KitId } from './voices';

export type DrumVoice = 'kick' | 'snare' | 'ghost' | 'hat' | 'openhat' | 'ride' | 'crash' | 'rim' | 'shaker' | 'clap' | 'tomHi' | 'tomMid' | 'tomLo';

export interface SynthHost {
  ctx: BaseAudioContext;
  noise: () => AudioBuffer;
  /** Register a scheduled source so the band can stop it. */
  track: (node: AudioScheduledSourceNode, end: number) => void;
}

export interface HeldChord {
  key: string;
  gains: GainNode[];
  oscs: OscillatorNode[];
  notes: number[];
  voice: KeysVoiceId;
}

const hz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export class Instruments {
  private lfoBuses = new Map<string, AudioNode>();

  constructor(private h: SynthHost, private out: AudioNode) {}

  private get ctx(): BaseAudioContext {
    return this.h.ctx;
  }

  // ---------- building blocks ----------

  private env(when: number, peak: number, decay: number, attack = 0.002): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, peak), when + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, when + attack + decay);
    return g;
  }

  private noiseSrc(when: number, dur: number, loop = false): AudioBufferSourceNode {
    const s = this.ctx.createBufferSource();
    s.buffer = this.h.noise();
    s.loop = loop;
    s.start(when, loop ? Math.random() : Math.random() * 1.4);
    s.stop(when + dur);
    this.h.track(s, when + dur);
    return s;
  }

  private osc(type: OscillatorType, f: number, when: number, dur: number): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, when);
    o.start(when);
    o.stop(when + dur);
    this.h.track(o, when + dur);
    return o;
  }

  private filter(type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  private gainNode(v: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = v;
    return g;
  }

  /** A bus with a running LFO on it (amplitude tremolo, optionally a pitch-wobbling delay), created once. */
  private lfoBus(name: string, rate: number, depth: number, chorus = 0): AudioNode {
    const have = this.lfoBuses.get(name);
    if (have) return have;
    const input = this.ctx.createGain();
    const trem = this.ctx.createGain();
    trem.gain.value = 1 - depth / 2;
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = rate;
    const lg = this.gainNode(depth / 2);
    lfo.connect(lg).connect(trem.gain);
    lfo.start(this.ctx.currentTime);
    if (chorus > 0) {
      // Rotor: a short delay swept by the LFO (Doppler wobble) mixed with the dry signal.
      const d = this.ctx.createDelay(0.05);
      d.delayTime.value = 0.006;
      const dg = this.gainNode(chorus);
      lfo.connect(dg).connect(d.delayTime);
      const wet = this.gainNode(0.55);
      const dry = this.gainNode(0.6);
      input.connect(d).connect(wet).connect(trem);
      input.connect(dry).connect(trem);
    } else input.connect(trem);
    trem.connect(this.out);
    this.lfoBuses.set(name, input);
    return input;
  }

  // ---------- drums ----------

  drum(kit: KitId, v: DrumVoice, t: number, vel: number): void {
    if (kit === 'brushes') this.brushes(v, t, vel);
    else if (kit === 'electronic') this.machine(v, t, vel);
    else this.studio(v, t, vel);
  }

  /** A drum machine in the 808 and 909 manner: a long sine boom, a noisy snare, metallic hats from square partials. */
  private machine(v: DrumVoice, t: number, vel: number): void {
    const out = this.out;
    const metal = (d: number, peak: number) => {
      const bp = this.filter('bandpass', 10200, 1.1);
      bp.connect(this.filter('highpass', 7200)).connect(this.env(t, peak, d)).connect(out);
      for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) this.osc('square', f * 1.72, t, d + 0.08).connect(bp);
    };
    switch (v) {
      case 'kick': {
        const o = this.osc('sine', 168, t, 0.8);
        o.frequency.exponentialRampToValueAtTime(47, t + 0.075);
        o.connect(this.env(t, vel * 0.8, 0.62, 0.001)).connect(out);
        this.osc('triangle', 900, t, 0.02).connect(this.env(t, vel * 0.12, 0.006)).connect(out);
        break;
      }
      case 'snare':
      case 'ghost': {
        const k = v === 'ghost' ? 0.3 : 1;
        this.noiseSrc(t, 0.3).connect(this.filter('highpass', 1600)).connect(this.env(t, vel * 0.62 * k, v === 'ghost' ? 0.05 : 0.16)).connect(out);
        for (const [f, g] of [[185, 0.3], [330, 0.18]] as const) this.osc('sine', f, t, 0.2).connect(this.env(t, vel * g * k, 0.08)).connect(out);
        break;
      }
      case 'clap': {
        for (let i = 0; i < 4; i++) {
          const tt = t + i * 0.009;
          this.noiseSrc(tt, 0.25).connect(this.filter('bandpass', 1150, 1.2)).connect(this.env(tt, vel * 0.5, i === 3 ? 0.19 : 0.01)).connect(out);
        }
        break;
      }
      case 'hat':
        metal(0.05, vel * 0.3);
        break;
      case 'openhat':
        metal(0.34, vel * 0.24);
        break;
      case 'ride':
        this.ride(t, vel * 0.9, 1);
        break;
      case 'crash':
        this.studio('crash', t, vel * 0.85);
        break;
      case 'rim': {
        this.osc('triangle', 1680, t, 0.04).connect(this.env(t, vel * 0.26, 0.022)).connect(out);
        this.osc('sine', 820, t, 0.04).connect(this.env(t, vel * 0.18, 0.02)).connect(out);
        break;
      }
      case 'shaker':
        this.noiseSrc(t, 0.08).connect(this.filter('highpass', 7400)).connect(this.env(t, vel * 0.2, 0.04, 0.008)).connect(out);
        break;
      case 'tomHi':
      case 'tomMid':
      case 'tomLo': {
        const f = v === 'tomHi' ? 190 : v === 'tomMid' ? 135 : 96;
        const o = this.osc('sine', f * 1.35, t, 0.7);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.1);
        o.connect(this.env(t, vel * 0.75, 0.5)).connect(out);
        break;
      }
    }
  }

  private studio(v: DrumVoice, t: number, vel: number): void {
    const out = this.out;
    switch (v) {
      case 'kick': {
        const o = this.osc('sine', 150, t, 0.5);
        o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
        o.connect(this.env(t, vel * 0.88, 0.42)).connect(out);
        this.noiseSrc(t, 0.03).connect(this.filter('highpass', 2600)).connect(this.env(t, vel * 0.22, 0.015)).connect(out);
        break;
      }
      case 'snare':
      case 'ghost': {
        const k = v === 'ghost' ? 0.28 : 1;
        this.noiseSrc(t, 0.3).connect(this.filter('bandpass', 1900, 0.8)).connect(this.filter('highpass', 700)).connect(this.env(t, vel * 0.75 * k, v === 'ghost' ? 0.07 : 0.17)).connect(out);
        this.osc('triangle', 186, t, 0.15).connect(this.env(t, vel * 0.32 * k, 0.09)).connect(out);
        break;
      }
      case 'clap': {
        for (let i = 0; i < 3; i++) {
          const tt = t + i * 0.011;
          this.noiseSrc(tt, 0.12).connect(this.filter('bandpass', 1250, 1.4)).connect(this.env(tt, vel * 0.5, i === 2 ? 0.12 : 0.012)).connect(out);
        }
        break;
      }
      case 'hat':
      case 'openhat': {
        const d = v === 'hat' ? 0.045 : 0.33;
        this.noiseSrc(t, d + 0.05).connect(this.filter('highpass', 7400)).connect(this.filter('bandpass', 10500, 0.9)).connect(this.env(t, vel * 0.38, d)).connect(out);
        break;
      }
      case 'ride':
        this.ride(t, vel, 1);
        break;
      case 'crash': {
        const d = 1.9;
        const bp = this.filter('bandpass', 7000, 0.6);
        const hp = this.filter('highpass', 3800);
        bp.connect(hp).connect(this.env(t, vel * 0.2, d)).connect(out);
        for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) this.osc('square', f * 1.3, t, d + 0.1).connect(bp);
        this.noiseSrc(t, d).connect(this.filter('highpass', 3500)).connect(this.env(t, vel * 0.42, d * 0.9)).connect(out);
        break;
      }
      case 'rim': {
        this.osc('triangle', 1720, t, 0.05).connect(this.env(t, vel * 0.32, 0.03)).connect(out);
        this.noiseSrc(t, 0.04).connect(this.filter('highpass', 2200)).connect(this.env(t, vel * 0.18, 0.018)).connect(out);
        break;
      }
      case 'shaker': {
        this.noiseSrc(t, 0.12).connect(this.filter('bandpass', 6400, 1.5)).connect(this.env(t, vel * 0.22, 0.06, 0.012)).connect(out);
        break;
      }
      case 'tomHi':
      case 'tomMid':
      case 'tomLo': {
        const f = v === 'tomHi' ? 210 : v === 'tomMid' ? 150 : 105;
        const o = this.osc('sine', f * 1.6, t, 0.5);
        o.frequency.exponentialRampToValueAtTime(f, t + 0.07);
        o.connect(this.env(t, vel * 0.8, 0.34)).connect(out);
        break;
      }
    }
  }

  /**
   * A ride cymbal: the stick's ping, a pair of bell partials and the wash of inharmonic square partials that
   * keeps ringing under the next hit. `soft` darkens and lowers it for brushes.
   */
  private ride(t: number, vel: number, soft: number): void {
    const out = this.out;
    const d = 1.5;
    const bp = this.filter('bandpass', 7400 * (0.85 + 0.15 * soft), 0.55);
    const hp = this.filter('highpass', 5200);
    bp.connect(hp).connect(this.env(t, vel * 0.17 * soft, d, 0.003)).connect(out);
    for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) this.osc('square', f * 1.62, t, d + 0.05).connect(bp);
    for (const [f, a] of [[3420, 0.05], [5120, 0.028]] as const) this.osc('sine', f, t, 0.6).connect(this.env(t, vel * a * soft, 0.45)).connect(out);
    this.noiseSrc(t, 0.03).connect(this.filter('highpass', 6000)).connect(this.env(t, vel * 0.22 * soft, 0.012)).connect(out);
  }

  /** Jazz brushes: brush slaps and taps, a feathered kick, the hi-hat foot "chick", and a brushed ride. */
  private brushes(v: DrumVoice, t: number, vel: number): void {
    const out = this.out;
    switch (v) {
      case 'kick': {
        const o = this.osc('sine', 96, t, 0.3);
        o.frequency.exponentialRampToValueAtTime(52, t + 0.08);
        o.connect(this.env(t, vel * 0.9, 0.24, 0.004)).connect(out);
        break;
      }
      case 'snare':
      case 'clap':
      case 'ghost': {
        const k = v === 'ghost' ? 0.38 : 1;
        this.noiseSrc(t, 0.22).connect(this.filter('bandpass', 3400, 0.55)).connect(this.filter('highpass', 900)).connect(this.env(t, vel * 0.8 * k, v === 'ghost' ? 0.06 : 0.13, 0.005)).connect(out);
        this.osc('triangle', 190, t, 0.1).connect(this.env(t, vel * 0.1 * k, 0.05)).connect(out);
        break;
      }
      case 'hat': {
        // The foot closing the hats: a short, dull "chick".
        this.noiseSrc(t, 0.06).connect(this.filter('bandpass', 5200, 1.1)).connect(this.filter('highpass', 2600)).connect(this.env(t, vel * 0.55, 0.032, 0.003)).connect(out);
        this.osc('triangle', 420, t, 0.04).connect(this.env(t, vel * 0.04, 0.02)).connect(out);
        break;
      }
      case 'openhat': {
        this.noiseSrc(t, 0.3).connect(this.filter('highpass', 6400)).connect(this.env(t, vel * 0.22, 0.25)).connect(out);
        break;
      }
      case 'ride':
        this.ride(t, vel * 1.5, 0.82);
        break;
      case 'crash': {
        const bp = this.filter('bandpass', 5600, 0.6);
        bp.connect(this.filter('highpass', 3200)).connect(this.env(t, vel * 0.13, 1.6, 0.01)).connect(out);
        for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) this.osc('square', f * 1.2, t, 1.7).connect(bp);
        this.noiseSrc(t, 1.5).connect(this.filter('highpass', 3000)).connect(this.env(t, vel * 0.18, 1.3, 0.02)).connect(out);
        break;
      }
      case 'rim':
        this.studio('rim', t, vel * 0.8);
        break;
      case 'shaker':
        this.studio('shaker', t, vel);
        break;
      case 'tomHi':
      case 'tomMid':
      case 'tomLo':
        this.studio(v, t, vel * 0.6);
        break;
    }
  }

  /** A brush swirl on the snare head: filtered noise that swells and turns over `dur` seconds. */
  sweep(t: number, dur: number, vel: number): void {
    const src = this.noiseSrc(t, dur + 0.05, true);
    const bp = this.filter('bandpass', 1900, 0.7);
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.linearRampToValueAtTime(3800, t + dur * 0.5);
    bp.frequency.linearRampToValueAtTime(2000, t + dur);
    const g = this.ctx.createGain();
    const peak = vel * 0.14;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + dur * 0.45);
    g.gain.linearRampToValueAtTime(peak * 0.35, t + dur * 0.92);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(this.filter('highpass', 650)).connect(g).connect(this.out);
  }

  // ---------- bass ----------

  bass(voice: BassVoiceId, midi: number, t: number, dur: number, vel: number): void {
    if (voice === 'upright') this.upright(midi, t, dur, vel);
    else if (voice === 'synth') this.synthBass(midi, t, dur, vel);
    else this.electric(midi, t, dur, vel);
  }

  /** Synth bass: a saw and a square an octave apart through a resonant low-pass that snaps shut after the attack. */
  private synthBass(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const lp = this.filter('lowpass', 300 + vel * 2200, 6);
    lp.frequency.setTargetAtTime(190 + vel * 260, t + 0.004, 0.09);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.42, t + 0.004);
    g.gain.setTargetAtTime(vel * 0.31, t + 0.01, 0.12);
    g.gain.setTargetAtTime(0.0001, t + Math.max(0.05, dur - 0.03), 0.03);
    lp.connect(g).connect(this.out);
    const end = t + dur + 0.2;
    this.osc('sawtooth', f, t, end - t).connect(lp);
    this.osc('square', f / 2, t, end - t).connect(this.gainNode(0.5)).connect(lp);
    this.osc('sine', f, t, end - t).connect(this.gainNode(0.5)).connect(g);
  }

  private electric(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const lp = this.filter('lowpass', 1300, 3);
    lp.frequency.setValueAtTime(1300 + vel * 700, t);
    lp.frequency.exponentialRampToValueAtTime(360, t + 0.24);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.36, t + 0.006);
    g.gain.setTargetAtTime(vel * 0.26, t + 0.03, 0.15);
    g.gain.setTargetAtTime(0.0001, t + Math.max(0.05, dur - 0.04), 0.035);
    lp.connect(g).connect(this.out);
    const end = t + dur + 0.25;
    const a = this.osc('sawtooth', f, t, end - t);
    a.detune.value = -6;
    a.connect(lp);
    const b = this.osc('square', f, t, end - t);
    b.detune.value = 5;
    b.connect(this.gainNode(0.35)).connect(lp);
    this.osc('sine', f, t, end - t).connect(this.gainNode(0.9)).connect(g);
  }

  /** Upright bass: a woody pluck, a slight pitch drop as the string settles, a fast initial decay, then bloom. */
  private upright(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const end = t + dur + 0.2;
    const lp = this.filter('lowpass', 900, 1.2);
    lp.frequency.setValueAtTime(900 + vel * 900, t);
    lp.frequency.exponentialRampToValueAtTime(380 + vel * 120, t + 0.16);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel * 0.32, t + 0.005);
    g.gain.setTargetAtTime(vel * 0.17, t + 0.012, 0.07);
    g.gain.setTargetAtTime(vel * 0.085, t + 0.15, 0.5);
    g.gain.setTargetAtTime(0.0001, t + Math.max(0.06, dur - 0.03), 0.04);
    lp.connect(g).connect(this.out);
    const tri = this.osc('triangle', f * 1.012, t, end - t);
    tri.frequency.exponentialRampToValueAtTime(f, t + 0.045);
    tri.connect(lp);
    const sine = this.osc('sine', f * 1.008, t, end - t);
    sine.frequency.exponentialRampToValueAtTime(f, t + 0.04);
    sine.connect(this.gainNode(1.1)).connect(g);
    const h2 = this.osc('sine', f * 2, t, 0.35);
    h2.connect(this.env(t, vel * 0.06, 0.22)).connect(this.out);
    // The finger on the string.
    this.noiseSrc(t, 0.05).connect(this.filter('lowpass', 420)).connect(this.env(t, vel * 0.16, 0.035)).connect(this.out);
  }

  // ---------- keys and comping ----------

  /** A struck or plucked chord tone: electric piano, organ, vibraphone or guitar, `dur` seconds long. */
  note(voice: KeysVoiceId, midi: number, t: number, dur: number, vel: number): void {
    switch (voice) {
      case 'rhodes':
        return this.rhodes(midi, t, dur, vel);
      case 'wurli':
        return this.wurli(midi, t, dur, vel);
      case 'clav':
        return this.clav(midi, t, dur, vel);
      case 'organ':
        return this.organ(midi, t, dur, vel);
      case 'vibes':
        return this.vibes(midi, t, dur, vel);
      case 'guitar':
        return this.guitar(midi, t, dur, vel);
      case 'pad':
      case 'strings':
        return this.heldNote(voice, midi, t, dur, vel);
    }
  }

  /** Electric piano: two-operator FM, a tine "ping" partial on the attack, and a shared tremolo. */
  private rhodes(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const bus = this.lfoBus('rhodes', 4.6, 0.22);
    const end = t + dur + 0.6;
    const reg = Math.max(0.55, Math.min(1.2, 1.25 - (midi - 48) / 48));
    const car = this.osc('sine', f, t, end - t);
    const mod = this.osc('sine', f, t, end - t);
    const mi = this.ctx.createGain();
    mi.gain.setValueAtTime(f * (0.6 + vel * 1.4), t);
    mi.gain.setTargetAtTime(f * 0.25, t + 0.005, 0.35);
    mod.connect(mi).connect(car.frequency);
    const tine = this.osc('sine', f * 14, t, 0.25);
    const ti = this.ctx.createGain();
    ti.gain.setValueAtTime(f * (0.4 + vel * 0.9), t);
    ti.gain.exponentialRampToValueAtTime(0.01, t + 0.05);
    tine.connect(ti).connect(car.frequency);
    const g = this.ctx.createGain();
    const peak = vel * 0.17 * reg;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.45, t + 0.01, 0.6);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.12);
    car.connect(g).connect(bus);
  }

  /** Wurlitzer: a reed under FM that stays nasal while it rings, a quicker decay than tines, a faster tremolo. */
  private wurli(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const bus = this.lfoBus('wurli', 5.6, 0.3);
    const end = t + dur + 0.4;
    const reg = Math.max(0.55, Math.min(1.2, 1.25 - (midi - 48) / 48));
    const car = this.osc('sine', f, t, end - t);
    const mod = this.osc('sine', f, t, end - t);
    const mi = this.ctx.createGain();
    mi.gain.setValueAtTime(f * (0.5 + vel * 2.1), t);
    mi.gain.setTargetAtTime(f * (0.35 + vel * 0.35), t + 0.004, 0.14);
    mod.connect(mi).connect(car.frequency);
    const g = this.ctx.createGain();
    const peak = vel * 0.17 * reg;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.4, t + 0.008, 0.35);
    g.gain.setTargetAtTime(0.0001, t + dur, 0.08);
    car.connect(g).connect(bus);
  }

  /** Clavinet comping: a bright pulse through a plucked low-pass, short and percussive. */
  private clav(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const len = Math.min(dur, 0.32);
    const lp = this.filter('lowpass', 1400 + vel * 4800, 2.4);
    lp.frequency.setTargetAtTime(800 + vel * 1200 + f, t + 0.004, 0.12);
    const g = this.ctx.createGain();
    const peak = vel * 0.1;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.setTargetAtTime(peak * 0.45, t + 0.004, 0.1);
    g.gain.setTargetAtTime(0.0001, t + len, 0.025);
    lp.connect(this.filter('highpass', 150)).connect(g).connect(this.out);
    this.osc('sawtooth', f, t, len + 0.2).connect(lp);
    this.osc('square', f * 1.003, t, len + 0.2).connect(this.gainNode(0.6)).connect(lp);
  }

  /** Drawbar organ (16', 8', 5 1/3' plus third-harmonic percussion) through a slow rotor. */
  private organ(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const bus = this.lfoBus('organ', 0.85, 0.16, 0.0018);
    const end = t + dur + 0.15;
    const g = this.ctx.createGain();
    const peak = 0.044 + vel * 0.036;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.setValueAtTime(peak, t + dur);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    g.connect(bus);
    for (const [r, a] of [[0.5, 0.8], [1, 1], [1.5, 0.75]] as const) this.osc('sine', f * r, t, end - t).connect(this.gainNode(a)).connect(g);
    // Percussion: the third harmonic, decaying fast, plus the key click.
    this.osc('sine', f * 3, t, 0.4).connect(this.env(t, peak * 0.7, 0.22, 0.003)).connect(bus);
    this.noiseSrc(t, 0.015).connect(this.filter('bandpass', 2400, 1)).connect(this.env(t, vel * 0.035, 0.006, 0.001)).connect(bus);
  }

  /** Vibraphone: the bar's fundamental with its fourth and tenth partials, under a motor tremolo. */
  private vibes(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const bus = this.lfoBus('vibes', 5.4, 0.42);
    const ring = Math.max(dur, 0.6) + 1.4;
    const g = this.ctx.createGain();
    const peak = vel * 0.125;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.002);
    g.gain.setTargetAtTime(0.0001, t + 0.004, 1.1);
    g.connect(bus);
    this.osc('sine', f, t, ring).connect(g);
    this.osc('sine', f * 4, t, 0.5).connect(this.env(t, peak * 0.3, 0.16)).connect(bus);
    this.osc('sine', f * 10, t, 0.15).connect(this.env(t, peak * 0.08, 0.04)).connect(bus);
    this.noiseSrc(t, 0.02).connect(this.filter('bandpass', 3000, 2)).connect(this.env(t, vel * 0.02, 0.008)).connect(bus);
  }

  /** Archtop guitar comping: a muted, woody strum of short chords. */
  private guitar(midi: number, t: number, dur: number, vel: number): void {
    const f = hz(midi);
    const len = Math.min(dur, 0.24);
    const bp = this.filter('bandpass', 1100, 0.7);
    const lp = this.filter('lowpass', 2400, 0.5);
    const g = this.ctx.createGain();
    const peak = vel * 0.14;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.4, t + 0.006, 0.05);
    g.gain.setTargetAtTime(0.0001, t + len, 0.03);
    bp.connect(lp).connect(g).connect(this.out);
    this.osc('sawtooth', f, t, len + 0.2).connect(bp);
    this.osc('triangle', f, t, len + 0.2).connect(this.gainNode(1.2)).connect(lp);
  }

  /** Pad or strings as a one-off note (when a sustained voice is asked to play a single note). */
  private heldNote(voice: 'pad' | 'strings', midi: number, t: number, dur: number, vel: number): void {
    const h = this.hold(voice, [midi], t, vel, `n${midi}`);
    this.release(h, t + dur, 0.3);
  }

  /** Start a sustained chord (pad or strings) that rings until released. */
  hold(voice: KeysVoiceId, notes: number[], when: number, vel: number, key: string): HeldChord {
    const gains: GainNode[] = [];
    const oscs: OscillatorNode[] = [];
    const strings = voice === 'strings';
    const lp = this.filter('lowpass', strings ? 2200 + vel * 1600 : 900 + vel * 1500, strings ? 0.5 : 0.4);
    lp.connect(this.out);
    for (const m of notes) {
      const f = hz(m);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.setTargetAtTime(strings ? 0.03 + vel * 0.03 : 0.05 + vel * 0.045, when, strings ? 0.4 : 0.25);
      g.connect(lp);
      const dets = strings ? [-11, 0, 9] : [-8, 7];
      for (const det of dets) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = f;
        o.detune.value = det;
        o.connect(g);
        o.start(when);
        oscs.push(o);
      }
      if (!strings) {
        const tri = this.ctx.createOscillator();
        tri.type = 'triangle';
        tri.frequency.value = f / 2;
        tri.connect(this.gainNode(0.6)).connect(g);
        tri.start(when);
        oscs.push(tri);
      }
      gains.push(g);
    }
    return { key, gains, oscs, notes, voice };
  }

  release(h: HeldChord, when: number, tau: number): void {
    for (const g of h.gains) {
      const p = g.gain as AudioParam & { cancelAndHoldAtTime?: (t: number) => void };
      if (p.cancelAndHoldAtTime) p.cancelAndHoldAtTime(when);
      else p.cancelScheduledValues(when);
      p.setTargetAtTime(0.0001, when, tau);
    }
    for (const o of h.oscs) {
      try {
        o.stop(when + tau * 7);
      } catch {
        /* stopped */
      }
    }
  }

  click(t: number, accent: boolean, out: AudioNode): void {
    this.osc('sine', accent ? 2350 : 1750, t, 0.06).connect(this.env(t, accent ? 0.55 : 0.35, 0.035)).connect(out);
  }
}
