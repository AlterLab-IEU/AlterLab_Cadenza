// The session band's ears. It listens to what you play and decides, beat by beat and bar by bar, what the band
// does: which chord (yours if you play one, the progression if you solo), how hard (your velocity and density),
// whether to drop to a breakdown when you rest, and whether you have moved to a new key.
// Modelled on Rocksmith 2014's Session Mode, where the band "follows your lead".

import {
  SCALES, detectChord, detectKey, diatonicChord, jazzProgression, makeChord, pc, progressionFor, scalePcs,
  type ChordSym, type KeyGuess, type ScaleId,
} from '../music/theory';
import { GROOVES, type GrooveId } from '../audio/grooves';

export type BandState = 'waiting' | 'playing' | 'breakdown';

export interface BrainConfig {
  key: number;
  scale: ScaleId;
  followChords: boolean;
  followKey: boolean;
  followDynamics: boolean;
  split: number;
  /** The groove decides the band's own progression: swing grooves play jazz changes. */
  style?: GrooveId;
  /** Keep playing through rests (trading with the band: you rest while it plays its call). */
  steady?: boolean;
}

interface Onset {
  t: number;
  midi: number;
  vel: number;
}

export interface BarDecision {
  state: BandState;
  intensity: number;
  fill: boolean;
  crash: boolean;
  keyChange: KeyGuess | null;
}

export class SessionBrain {
  cfg: BrainConfig;
  state: BandState = 'waiting';
  intensity = 0.4;
  manualIntensity: number | null = null;
  chord: ChordSym;
  chordSource: 'you' | 'band' = 'band';
  private onsets: Onset[] = [];
  private held = new Map<number, Onset>();
  private lastNote = -Infinity;
  private lastYourChord = -Infinity;
  /** One array of chords per bar, the bar split evenly between them. */
  private progression: ChordSym[][];
  private pendingKey: KeyGuess | null = null;
  private barsPlaying = 0;
  private prevIntensity = 0.4;

  constructor(cfg: BrainConfig) {
    this.cfg = cfg;
    this.progression = this.buildProgression();
    this.chord = this.progression[0][0];
  }

  private get jazz(): boolean {
    return !!this.cfg.style && GROOVES[this.cfg.style].feel === 'swing8';
  }

  get beatsPerBar(): number {
    return this.cfg.style ? GROOVES[this.cfg.style].beats ?? 4 : 4;
  }

  private buildProgression(): ChordSym[][] {
    if (this.jazz) return jazzProgression(this.cfg.key, this.cfg.scale);
    return progressionFor(this.cfg.key, this.cfg.scale).map((c) => [c]);
  }

  setKey(key: number, scale: ScaleId): void {
    this.cfg = { ...this.cfg, key, scale };
    this.progression = this.buildProgression();
  }

  /** The band's own chord at a beat of a bar (its progression, ignoring what you play). */
  progressionChord(barIndex: number, beatInBar: number): ChordSym {
    const bar = this.progression[((barIndex % this.progression.length) + this.progression.length) % this.progression.length];
    return bar[Math.min(bar.length - 1, Math.floor((beatInBar * bar.length) / this.beatsPerBar))];
  }

  /**
   * The chord the band expects on the beat after (barIndex, beatInBar): the progression's when the band leads,
   * the chord you hold when you lead. The walking bass approaches it.
   */
  peekChord(barIndex: number, beatInBar: number): ChordSym {
    let b = barIndex;
    let k = beatInBar + 1;
    if (k >= this.beatsPerBar) {
      k = 0;
      b++;
    }
    if (this.chordSource === 'you') return this.chord;
    return this.progressionChord(b, k);
  }

  noteOn(t: number, midi: number, vel: number): void {
    const o = { t, midi, vel };
    this.onsets.push(o);
    this.held.set(midi, o);
    this.lastNote = t;
    if (this.onsets.length > 400) this.onsets.splice(0, this.onsets.length - 400);
  }

  noteOff(midi: number): void {
    this.held.delete(midi);
  }

  get scalePcs(): Set<number> {
    return scalePcs(this.cfg.key, this.cfg.scale);
  }

  /** Share of your last 32 notes that were in the scale. */
  inScale(): number {
    const set = this.scalePcs;
    const recent = this.onsets.slice(-32);
    if (recent.length === 0) return 1;
    return recent.filter((o) => set.has(pc(o.midi))).length / recent.length;
  }

  /** Decide the chord for the beat starting at t (seconds), from what you hold and just played. */
  chordForBeat(t: number, beatSec: number, barIndex: number, beatInBar: number): ChordSym {
    if (this.cfg.followChords) {
      const recent = this.onsets.filter((o) => o.t > t - beatSec * 1.1).map((o) => o.midi);
      const held = [...this.held.keys()];
      const pool = [...new Set([...held, ...recent])];
      const left = pool.filter((m) => m < this.cfg.split);
      let found: ChordSym | null = null;
      if (left.length >= 2) found = detectChord(left);
      if (!found && left.length === 1) {
        // A single bass note: the diatonic chord built on it, so a walking left hand still steers the band.
        const root = pc(left[0]);
        const steps = SCALES[this.cfg.scale].parent;
        const deg = steps.findIndex((s) => pc(this.cfg.key + s) === root);
        found = deg >= 0 ? diatonicChord(this.cfg.key, this.cfg.scale, deg) : makeChord(root, SCALES[this.cfg.scale].family === 'minor' ? 'min' : 'maj');
      }
      if (!found && held.length >= 3) found = detectChord(held);
      if (found) {
        this.chord = found;
        this.chordSource = 'you';
        this.lastYourChord = t;
        return found;
      }
      if (t - this.lastYourChord < beatSec * 8) return this.chord;
    }
    const bar = this.progression[barIndex % this.progression.length];
    const part = (k: number) => Math.floor((k * bar.length) / this.beatsPerBar);
    const splitPoint = beatInBar > 0 && part(beatInBar) !== part(beatInBar - 1);
    if (beatInBar === 0 || (this.chordSource === 'band' && splitPoint)) {
      this.chord = this.progressionChord(barIndex, beatInBar);
      this.chordSource = 'band';
    }
    return this.chord;
  }

  /** Called at each bar line to set the band's state and intensity for the coming bar. */
  decideBar(t: number, barSec: number, barIndex: number): BarDecision {
    const silence = t - this.lastNote;
    const was = this.state;
    if (this.cfg.steady) this.state = 'playing';
    else if (silence > barSec * 6) this.state = 'waiting';
    else if (silence > barSec * 2) this.state = was === 'waiting' ? 'waiting' : 'breakdown';
    else this.state = 'playing';
    const entering = this.state === 'playing' && was !== 'playing';
    if (this.state === 'playing') this.barsPlaying++;
    else this.barsPlaying = 0;

    const win = this.onsets.filter((o) => o.t > t - barSec * 2);
    const velAvg = win.length ? win.reduce((s, o) => s + o.vel, 0) / win.length / 127 : 0;
    const rate = win.length / (barSec * 2);
    const target = Math.min(1, 0.08 + 0.62 * velAvg + 0.38 * Math.min(1, rate / 5));
    this.prevIntensity = this.intensity;
    if (this.manualIntensity !== null) this.intensity = this.manualIntensity;
    else if (!this.cfg.followDynamics) this.intensity = 0.55;
    else this.intensity = this.state === 'playing' ? this.intensity * 0.45 + target * 0.55 : this.intensity * 0.7 + 0.1 * 0.3;

    const rising = this.intensity > this.prevIntensity + 0.12;
    const fill = this.state === 'playing' && (rising || (this.barsPlaying > 0 && barIndex % 8 === 7));
    const crash = entering || (this.state === 'playing' && barIndex % 8 === 0 && this.barsPlaying > 1);

    let keyChange: KeyGuess | null = null;
    if (this.cfg.followKey && this.state === 'playing') {
      const hist = new Array(12).fill(0);
      for (const o of this.onsets.filter((x) => x.t > t - barSec * 8)) hist[pc(o.midi)] += 0.4 + o.vel / 127;
      const g = detectKey(hist);
      const fam = SCALES[this.cfg.scale].family;
      // A relative major or minor uses the same notes: not a modulation.
      const same = (() => {
        if (!g) return true;
        const cur = new Set(SCALES[this.cfg.scale].parent.map((s) => pc(this.cfg.key + s)));
        const guess = new Set(SCALES[g.mode === 'major' ? 'major' : 'minor'].steps.map((s) => pc(g.root + s)));
        if (cur.size !== guess.size) return false;
        for (const p of cur) if (!guess.has(p)) return false;
        return true;
      })();
      if (g && !same && g.score > 0.62 && g.margin > 0.05 && (g.root !== this.cfg.key || g.mode !== fam)) {
        if (this.pendingKey && this.pendingKey.root === g.root && this.pendingKey.mode === g.mode) {
          const scale: ScaleId = g.mode === fam ? this.cfg.scale : g.mode === 'major' ? 'major' : 'minor';
          this.setKey(g.root, scale);
          keyChange = g;
          this.pendingKey = null;
        } else this.pendingKey = g;
      } else this.pendingKey = null;
    }
    return { state: this.state, intensity: this.intensity, fill, crash, keyChange };
  }
}
