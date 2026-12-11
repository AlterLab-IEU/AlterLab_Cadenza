// The audio graph and the clock. Everything the player hears is scheduled on the AudioContext clock; everything
// the player sees and every key press is mapped onto the same clock as "the moment it is heard", using
// getOutputTimestamp, so the highway, the judge and the speakers agree.

/**
 * Web Audio's DynamicsCompressorNode delays what passes through it by a fixed 6 ms look-ahead (Chromium and Firefox
 * share the implementation). The master bus runs through two of them (glue and limiter), so every sound reaches the
 * speakers 12 ms after the time it was scheduled for. heardAt takes this off, so the highway, the judge and the
 * speakers stay on one clock (measured: 6, 12 and 18 ms through one, two and three compressors).
 */
export const GRAPH_DELAY = 0.012;

export class AudioEngine {
  readonly ctx: AudioContext;
  readonly master: GainNode;
  readonly pianoBus: GainNode;
  readonly assistBus: GainNode;
  readonly bandBus: GainNode;
  readonly clickBus: GainNode;
  readonly sfxBus: GainNode;
  readonly reverbSend: GainNode;
  readonly analyser: AnalyserNode;
  private offset = 0;
  private offsetValid = false;
  private analyserBuf: Uint8Array<ArrayBuffer>;

  /** `ctx` is only passed by the offline audio probe; the app always makes its own live context. */
  constructor(given?: AudioContext) {
    this.ctx = given ?? new AudioContext({ latencyHint: 'interactive' });
    const ctx = this.ctx;
    this.master = ctx.createGain();
    // Glue, not squash: a soft knee and a low ratio keep the distance between pp and ff that the lessons teach.
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.knee.value = 12;
    comp.ratio.value = 2;
    comp.attack.value = 0.012;
    comp.release.value = 0.25;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyserBuf = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.master.connect(comp).connect(limiter).connect(this.analyser).connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.impulse(1.9);
    const reverbOut = ctx.createGain();
    reverbOut.gain.value = 0.85;
    this.reverbSend = ctx.createGain();
    this.reverbSend.connect(reverb).connect(reverbOut).connect(this.master);

    const bus = (send: number) => {
      const g = ctx.createGain();
      g.connect(this.master);
      if (send > 0) {
        const s = ctx.createGain();
        s.gain.value = send;
        g.connect(s).connect(this.reverbSend);
      }
      return g;
    };
    this.pianoBus = bus(0.2);
    this.assistBus = bus(0.24);
    this.bandBus = bus(0.12);
    this.clickBus = bus(0);
    this.sfxBus = bus(0.3);
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  get now(): number {
    return this.ctx.currentTime;
  }

  get latency(): number {
    const c = this.ctx as AudioContext & { outputLatency?: number };
    return (c.outputLatency ?? 0) + (c.baseLatency ?? 0);
  }

  /** Refresh the performance-to-audio mapping; call once per frame. */
  refresh(): void {
    const ts = this.ctx.getOutputTimestamp();
    let raw: number | null = null;
    if (ts.contextTime !== undefined && ts.performanceTime !== undefined && ts.contextTime > 0) {
      raw = ts.contextTime - ts.performanceTime / 1000;
    }
    if (raw === null) raw = this.ctx.currentTime - this.latency - performance.now() / 1000;
    if (!this.offsetValid || Math.abs(raw - this.offset) > 0.05) {
      this.offset = raw;
      this.offsetValid = true;
    } else {
      this.offset += (raw - this.offset) * 0.08;
    }
  }

  /** The context time being heard at a performance.now() timestamp (ms). */
  heardAt(perfMs: number): number {
    if (!this.offsetValid) this.refresh();
    return perfMs / 1000 + this.offset - GRAPH_DELAY;
  }

  setVolumes(v: { master: number; piano: number; band: number; assist: number; metronome: number }): void {
    const t = this.ctx.currentTime;
    const set = (g: GainNode, x: number) => g.gain.setTargetAtTime(x, t, 0.03);
    set(this.master, v.master);
    set(this.pianoBus, v.piano);
    set(this.bandBus, v.band);
    set(this.assistBus, v.assist);
    set(this.clickBus, v.metronome);
    set(this.sfxBus, 0.6);
  }

  /** Output loudness 0..1 for audio-reactive visuals. */
  level(): number {
    this.analyser.getByteTimeDomainData(this.analyserBuf);
    let s = 0;
    for (let i = 0; i < this.analyserBuf.length; i++) {
      const v = (this.analyserBuf[i] - 128) / 128;
      s += v * v;
    }
    return Math.min(1, Math.sqrt(s / this.analyserBuf.length) * 3);
  }

  /**
   * A warm small hall for a piano: 12 ms pre-delay, a handful of early reflections that differ between the ears, then
   * a diffuse tail that builds up over 40 ms and decays exponentially, the treble (above about 1.6 kHz) dying in less
   * than half the time of the body, as air and soft surfaces do. `rt` is the RT60 of the low band in seconds.
   */
  private impulse(rt: number): AudioBuffer {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * rt * 1.15);
    const buf = this.ctx.createBuffer(2, len, rate);
    const pre = 0.012;
    const lowK = 1 - Math.exp((-2 * Math.PI * 1600) / rate);
    const early: [number, number][][] = [
      [[0.011, 0.5], [0.019, -0.34], [0.027, 0.28], [0.041, -0.2], [0.053, 0.16], [0.067, -0.11]],
      [[0.014, 0.46], [0.023, -0.36], [0.031, 0.25], [0.037, -0.22], [0.058, 0.15], [0.071, -0.1]],
    ];
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < len; i++) {
        const t = i / rate - pre;
        if (t < 0) continue;
        const white = Math.random() * 2 - 1;
        low += (white - low) * lowK;
        const high = white - low;
        const build = Math.min(1, t / 0.04);
        const envLow = Math.exp((-6.91 * t) / rt);
        const envHigh = Math.exp((-6.91 * t) / (rt * 0.42));
        d[i] = 0.32 * build * (low * 2.2 * envLow + high * 0.55 * envHigh);
      }
      for (const [at, g] of early[ch]) {
        const i = Math.floor((pre + at) * rate);
        if (i < len) d[i] += g;
      }
      // Fade the last 5% so the tail never stops on a step.
      const fade = Math.floor(len * 0.05);
      for (let i = 0; i < fade; i++) d[len - fade + i] *= 1 - i / fade;
    }
    return buf;
  }

  private noise: AudioBuffer | null = null;
  noiseBuffer(): AudioBuffer {
    if (!this.noise) {
      const rate = this.ctx.sampleRate;
      const b = this.ctx.createBuffer(1, rate * 2, rate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = b;
    }
    return this.noise;
  }
}
