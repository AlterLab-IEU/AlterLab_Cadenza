// Small interface sounds. Kept quiet and tonal so they never fight the piano.

import type { AudioEngine } from './engine';

export class Sfx {
  constructor(private eng: AudioEngine) {}

  private tone(f: number, when: number, dur: number, peak: number, type: OscillatorType = 'sine', glideTo?: number): void {
    const ctx = this.eng.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, when);
    if (glideTo) o.frequency.exponentialRampToValueAtTime(glideTo, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g).connect(this.eng.sfxBus);
    o.start(when);
    o.stop(when + dur + 0.02);
  }

  private noise(when: number, dur: number, peak: number, f0: number, f1: number): void {
    const ctx = this.eng.ctx;
    const s = ctx.createBufferSource();
    s.buffer = this.eng.noiseBuffer();
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(f0, when);
    bp.frequency.exponentialRampToValueAtTime(f1, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    s.connect(bp).connect(g).connect(this.eng.sfxBus);
    s.start(when);
    s.stop(when + dur + 0.02);
  }

  tick(): void {
    this.tone(2600, this.eng.now, 0.03, 0.04);
  }

  select(): void {
    const t = this.eng.now;
    this.tone(880, t, 0.09, 0.06, 'triangle');
    this.tone(1320, t + 0.05, 0.12, 0.05, 'triangle');
  }

  back(): void {
    const t = this.eng.now;
    this.tone(990, t, 0.08, 0.05, 'triangle');
    this.tone(660, t + 0.05, 0.12, 0.05, 'triangle');
  }

  levelUp(): void {
    const t = this.eng.now;
    this.noise(t, 0.5, 0.08, 600, 5200);
    [0, 0.07, 0.14].forEach((d, i) => this.tone([1047, 1319, 1568][i], t + d, 0.35, 0.05, 'triangle'));
  }

  levelDown(): void {
    const t = this.eng.now;
    this.tone(660, t, 0.25, 0.04, 'triangle', 440);
  }

  shatter(): void {
    const t = this.eng.now;
    this.noise(t, 0.35, 0.16, 5000, 900);
    this.tone(1760, t, 0.18, 0.04, 'square', 880);
  }

  fail(): void {
    const t = this.eng.now;
    this.tone(220, t, 0.3, 0.07, 'sawtooth', 110);
  }

  fanfare(): void {
    const t = this.eng.now;
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, t + i * 0.09, 0.5, 0.05, 'triangle'));
  }
}
