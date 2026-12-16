// A synthesized backing band with four slots, like Rocksmith's Session Mode: drums (studio kit, brushes or a drum
// machine), bass (electric, upright or synth), keys and an optional second comping instrument. Song backings schedule a bar at a time;
// the session band schedules beat by beat so the harmony can follow the chord you just played.

import type { AudioEngine } from './engine';
import { GROOVES, stepTime, stepsOf, tierFor, type GrooveId, type Groove } from './grooves';
import { Instruments, type DrumVoice, type HeldChord } from './instruments';
import { SUSTAINED, resolveVoices, type BandVoices, type KeysVoiceId } from './voices';
import { newWalk, parseComp, walkBar, walkStep, type WalkState } from './walking';
import { jazzVoicing, voiceChord, type ChordSym } from '../music/theory';
import { rng } from '../core/math';

export type { DrumVoice } from './instruments';
export type BandPart = 'drums' | 'bass' | 'pad';

export interface BarPlan {
  start: number;
  /** Seconds per quarter note at the current speed. */
  beatSec: number;
  style: GrooveId;
  intensity: number;
  /** Chord for each beat (null keeps the previous). */
  chords: (ChordSym | null)[];
  drums: boolean;
  bass: boolean;
  /** Keys and the second comping slot. */
  pad: boolean;
  fill: boolean;
  crash: boolean;
  /** The chord that starts the next bar, so the walking bass can approach it (optional). */
  next?: ChordSym | null;
  /** Instruments for this bar; otherwise the band's current voices, then the groove's own. */
  voices?: Partial<BandVoices>;
}

export interface BeatPlan {
  start: number;
  beatSec: number;
  style: GrooveId;
  intensity: number;
  chord: ChordSym | null;
  beat: number;
  bass: boolean;
  pad: boolean;
  /** The chord on the next beat (for the walking bass's approach note). */
  next?: ChordSym | null;
}

type Slot = 'keys' | 'comp';

/** The band's glue compressor adds its own 6 ms look-ahead, so band parts are scheduled that much early to land with
 * the piano (which only passes the master bus). */
const GLUE_LEAD = 0.006;

export class Band {
  private live: { node: AudioScheduledSourceNode; end: number }[] = [];
  private inst: Instruments;
  private held: Record<Slot, HeldChord | null> = { keys: null, comp: null };
  private lastVoicing: Record<Slot, number[] | null> = { keys: null, comp: null };
  private lastChord: ChordSym | null = null;
  private walk: WalkState = newWalk();
  private prevBeatChord: ChordSym | null = null;
  private explicit: Partial<BandVoices> | undefined;
  private barCount = 0;
  private figure: Record<Slot, string> = { keys: '', comp: '' };
  private rnd = rng(7);
  /** The kit live pad hits use (the last one scheduled). */
  private kit: BandVoices['kit'] = 'studio';
  /** Visual hook: called with the context time a part sounds and its strength. */
  onHit: ((part: BandPart, when: number, vel: number, detail?: number) => void) | null = null;

  constructor(private eng: AudioEngine) {
    // Glue: a gentle compressor that only touches the peaks (a kick on top of a bass note on the downbeat), so the
    // band keeps headroom under the piano without squashing the groove.
    const glue = eng.ctx.createDynamicsCompressor();
    glue.threshold.value = -9;
    glue.knee.value = 6;
    glue.ratio.value = 4;
    glue.attack.value = 0.003;
    glue.release.value = 0.15;
    // Web Audio adds automatic makeup gain (about +2.9 dB at these settings); take it back out.
    const trim = eng.ctx.createGain();
    trim.gain.value = 0.72;
    glue.connect(trim).connect(eng.bandBus);
    this.inst = new Instruments(
      { ctx: eng.ctx, noise: () => eng.noiseBuffer(), track: (node, end) => this.track(node, end) },
      glue,
    );
  }

  private get ctx(): BaseAudioContext {
    return this.eng.ctx;
  }

  /** Choose the band's instruments (undefined: each groove's own band). */
  setVoices(v: Partial<BandVoices> | undefined): void {
    this.explicit = v ? { ...v } : undefined;
    const now = this.ctx.currentTime;
    for (const s of ['keys', 'comp'] as Slot[]) this.releaseHeld(s, now, 0.3);
    if (v?.kit) this.kit = v.kit;
  }

  voicesFor(style: GrooveId, plan?: Partial<BandVoices>): BandVoices {
    return resolveVoices(plan, this.explicit, GROOVES[style].voices);
  }

  private track(node: AudioScheduledSourceNode, end: number): void {
    this.live.push({ node, end });
    if (this.live.length > 600) {
      const now = this.ctx.currentTime;
      this.live = this.live.filter((s) => s.end > now);
    }
  }

  stopAll(fade = 0.08): void {
    const now = this.ctx.currentTime;
    for (const s of this.live) {
      if (s.end > now) {
        try {
          s.node.stop(now + fade);
        } catch {
          /* not started or already stopped */
        }
      }
    }
    this.live = [];
    for (const s of ['keys', 'comp'] as Slot[]) this.releaseHeld(s, now, 0.4);
    this.lastChord = null;
    this.prevBeatChord = null;
    this.walk = newWalk();
  }

  /** One drum hit on the current kit (live pads, count-ins). */
  drum(v: DrumVoice, when: number, vel: number): void {
    this.inst.drum(this.kit, v, Math.max(when - GLUE_LEAD, this.ctx.currentTime), vel);
  }

  /** One bass note on the given (or current) bass. */
  bass(midi: number, when: number, dur: number, vel: number, voice: BandVoices['bass'] = this.explicit?.bass ?? 'electric'): void {
    this.inst.bass(voice, midi, Math.max(when - GLUE_LEAD, this.ctx.currentTime), dur, vel);
  }

  click(when: number, accent: boolean): void {
    this.inst.click(Math.max(when, this.ctx.currentTime), accent, this.eng.clickBus);
  }

  // ---------- keys ----------

  private releaseHeld(slot: Slot, when: number, tau: number): void {
    const h = this.held[slot];
    if (!h) return;
    this.inst.release(h, when, tau);
    this.held[slot] = null;
  }

  private range(voice: KeysVoiceId, slot: Slot): [number, number] {
    if (voice === 'strings') return [60, 81];
    if (voice === 'vibes') return [57, 79];
    if (voice === 'guitar') return [50, 67];
    if (voice === 'clav') return slot === 'comp' ? [57, 77] : [55, 74];
    if (voice === 'organ') return slot === 'comp' ? [55, 76] : [52, 74];
    return slot === 'comp' ? [57, 77] : [50, 74];
  }

  private voicing(ch: ChordSym, voice: KeysVoiceId, slot: Slot, jazz: boolean): number[] {
    const [lo, hi] = this.range(voice, slot);
    const prev = this.lastVoicing[slot];
    const v = jazz && voice !== 'pad' && voice !== 'strings' ? jazzVoicing(ch, prev, lo, hi) : voiceChord(ch, prev, lo, hi);
    this.lastVoicing[slot] = v;
    return v;
  }

  /** Hold a sustained chord (pad, strings) until the chord changes. */
  private holdChord(slot: Slot, voice: KeysVoiceId, ch: ChordSym, when: number, vel: number, jazz: boolean): void {
    const key = `${voice}:${ch.name}`;
    const h = this.held[slot];
    if (h && h.key === key) return;
    this.releaseHeld(slot, when, voice === 'strings' ? 0.45 : 0.35);
    const notes = this.voicing(ch, voice, slot, jazz);
    this.held[slot] = this.inst.hold(voice, notes, when, vel, key);
    this.onHit?.('pad', when, vel, notes.length);
  }

  private compFigure(g: Groove, voice: KeysVoiceId, tier: 0 | 1 | 2 | 3): string {
    const set = voice === 'guitar' && g.guitar ? g.guitar[tier] : g.comp[tier];
    return set[Math.floor(this.rnd() * set.length)] ?? set[0];
  }

  /** Strike a chord on a rhythmic keys voice: a slight strum for guitar, together for the rest. */
  private strike(voice: KeysVoiceId, slot: Slot, ch: ChordSym, at: number, dur: number, vel: number, jazz: boolean): void {
    const notes = this.voicing(ch, voice, slot, jazz);
    notes.forEach((m, k) => {
      const spread = voice === 'guitar' ? k * 0.007 : voice === 'rhodes' || voice === 'wurli' || voice === 'vibes' ? (this.rnd() - 0.5) * 0.008 : 0;
      this.inst.note(voice, m, at + spread, dur, vel * (k === notes.length - 1 ? 1 : 0.88));
    });
    this.onHit?.('pad', at, vel, notes.length);
  }

  private playKeys(
    slot: Slot,
    voice: KeysVoiceId,
    g: Groove,
    tier: 0 | 1 | 2 | 3,
    p: { start: number; beatSec: number; intensity: number },
    chordAtStep: (i: number) => ChordSym | null,
    fromStep: number,
    toStep: number,
  ): void {
    const jazz = g.feel === 'swing8';
    const lvl = 0.42 + p.intensity * 0.5;
    if (SUSTAINED.has(voice)) {
      for (let i = fromStep; i < toStep; i += 4) {
        const ch = chordAtStep(i);
        if (ch) this.holdChord(slot, voice, ch, p.start + stepTime(g, i, p.beatSec), lvl * (slot === 'comp' ? 0.75 : 1), jazz);
      }
      return;
    }
    // A second comping instrument plays a tier lighter so the two don't crowd each other.
    const t = slot === 'comp' && voice !== 'guitar' ? (Math.max(0, tier - 1) as 0 | 1 | 2 | 3) : tier;
    if (fromStep % stepsOf(g) === 0 || !this.figure[slot]) this.figure[slot] = this.compFigure(g, voice, t);
    for (const hit of parseComp(this.figure[slot])) {
      if (hit.step < fromStep || hit.step >= toStep) continue;
      const ch = chordAtStep(hit.step);
      if (!ch) continue;
      const at = p.start + stepTime(g, hit.step, p.beatSec);
      const end = p.start + stepTime(g, Math.min(stepsOf(g), hit.step + hit.len), p.beatSec);
      const dur = Math.max(0.08, (end - at) * 0.94);
      const vel = lvl * (hit.accent ? 1 : 0.78) * (slot === 'comp' ? 0.8 : 1);
      this.strike(voice, slot, ch, at, dur, vel, jazz);
    }
  }

  // ---------- drums ----------

  private playDrums(g: Groove, tier: 0 | 1 | 2 | 3, kit: BandVoices['kit'], p: { start: number; beatSec: number; intensity: number; fill: boolean; crash: boolean }): void {
    const n = stepsOf(g);
    const at = (i: number) => p.start + stepTime(g, i, p.beatSec);
    const dyn = 0.55 + 0.45 * p.intensity;
    const pat = g.tiers[tier];
    const lanes: [string | undefined, DrumVoice][] = [
      [pat.kick, 'kick'], [pat.snare, 'snare'], [pat.hat, 'hat'], [pat.openhat, 'openhat'], [pat.ride, 'ride'],
      [pat.rim, 'rim'], [pat.shaker, 'shaker'], [pat.clap, 'clap'],
    ];
    const fillFrom = p.fill ? n - 4 : n;
    for (const [s, voice] of lanes) {
      if (!s) continue;
      for (let i = 0; i < n; i++) {
        if (i >= fillFrom && (voice === 'snare' || voice === 'kick' || (g.fill !== 'jazz' && voice === 'hat'))) continue;
        const c = s[i];
        if (c === '.' || c === undefined) continue;
        let v = c === 'x' ? 1 : c === 'o' ? 0.62 : 0.3;
        const vv: DrumVoice = voice === 'snare' && c === 'g' ? 'ghost' : voice;
        // The ride carries swing time: lean on two and four.
        if (voice === 'ride' && g.feel === 'swing8' && i % 8 === 4) v *= 1.12;
        v *= dyn;
        this.inst.drum(kit, vv, at(i), v);
        if (voice === 'kick' || voice === 'snare') this.onHit?.('drums', at(i), v, voice === 'kick' ? 0 : 1);
      }
    }
    if (kit === 'brushes' && pat.sweep) {
      const starts: number[] = [];
      for (let i = 0; i < n; i++) if (pat.sweep[i] === 'o') starts.push(i);
      starts.forEach((s, k) => {
        const e = k + 1 < starts.length ? starts[k + 1] : n;
        const t0 = at(s);
        this.inst.sweep(t0, p.start + stepTime(g, e, p.beatSec) - t0, dyn);
      });
    }
    if (p.fill) {
      if (g.fill === 'jazz') {
        // A triplet on the snare across the last beat, and the kick on its swung "and" setting up the downbeat.
        const b0 = (n / 4 - 1) * p.beatSec;
        [0.45, 0.65, 0.9].forEach((v, k) => {
          const t = p.start + b0 + (k / 3) * p.beatSec;
          this.inst.drum(kit, k === 0 ? 'ghost' : 'snare', t, v * dyn);
          this.onHit?.('drums', t, v * dyn, 2);
        });
        this.inst.drum(kit, 'kick', at(n - 2), 0.75 * dyn);
      } else {
        const fill: [number, DrumVoice, number][] = [[n - 4, 'snare', 0.7], [n - 3, 'tomHi', 0.75], [n - 2, 'tomMid', 0.85], [n - 1, 'tomLo', 0.95]];
        for (const [i, v, vel] of fill) {
          this.inst.drum(kit, v, at(i), vel * dyn);
          this.onHit?.('drums', at(i), vel * dyn, 2);
        }
        this.inst.drum(kit, 'kick', at(n - 4), 0.8 * dyn);
      }
    }
    if (p.crash) {
      this.inst.drum(kit, g.feel === 'swing8' ? 'ride' : 'crash', p.start, (g.feel === 'swing8' ? 1 : 0.75) * dyn);
      if (g.feel === 'swing8') this.inst.drum(kit, 'kick', p.start, 0.6 * dyn);
      this.onHit?.('drums', p.start, 1, 3);
    }
  }

  // ---------- scheduling ----------

  /**
   * Schedule bass and keys for a single beat (the session band). Drums come from scheduleBar with bass and pad off.
   */
  scheduleBeat(beat: BeatPlan): void {
    const p = { ...beat, start: Math.max(0, beat.start - GLUE_LEAD) };
    const g = GROOVES[p.style];
    const tier = tierFor(p.intensity);
    const voices = this.voicesFor(p.style);
    const dyn = 0.55 + 0.45 * p.intensity;
    const ch = p.chord;
    if (!ch) return;
    const bpb = g.beats ?? 4;
    if (p.beat === 0) this.barCount++;
    if (p.bass) {
      if (g.walk) {
        const after = p.next === undefined ? ch : p.next;
        for (const w of walkStep(this.walk, ch, p.beat === 0 ? null : this.prevBeatChord, after, p.beat, bpb, tier, this.rnd)) {
          const at = p.start + w.offset * p.beatSec;
          this.inst.bass(voices.bass, w.midi, at, w.dur * p.beatSec, w.vel * dyn);
          if (!w.ghost) this.onHit?.('bass', at, w.vel * dyn, w.midi);
        }
      } else {
        for (const [s, iv, len, vel] of g.bass[tier]) {
          if (Math.floor(s / 4) !== p.beat) continue;
          const at = p.start + stepTime(g, s, p.beatSec) - p.beat * p.beatSec;
          const midi = 28 + ((ch.root - 4 + 12) % 12) + iv;
          this.inst.bass(voices.bass, midi, at, len * (p.beatSec / 4) * 0.92, vel * dyn);
          this.onHit?.('bass', at, vel * dyn, midi);
        }
      }
    }
    this.prevBeatChord = ch;
    this.lastChord = ch;
    const barStart = p.start - p.beat * p.beatSec;
    const plan = { start: barStart, beatSec: p.beatSec, intensity: p.intensity };
    const from = p.beat * 4;
    for (const [slot, voice] of [['keys', voices.keys], ['comp', voices.comp]] as [Slot, KeysVoiceId | 'none'][]) {
      if (voice === 'none' || !p.pad) {
        this.releaseHeld(slot, p.start, 0.5);
        continue;
      }
      this.playKeys(slot, voice, g, tier, plan, () => ch, from, from + 4);
    }
    void bpb;
  }

  /** Schedule one bar of the groove (song backings, and the session band's drums). */
  scheduleBar(bar: BarPlan): void {
    const p = { ...bar, start: Math.max(0, bar.start - GLUE_LEAD) };
    const g = GROOVES[p.style];
    const tier = tierFor(p.intensity);
    const voices = this.voicesFor(p.style, p.voices);
    this.kit = voices.kit;
    const n = stepsOf(g);
    const bpb = n / 4;
    const dyn = 0.55 + 0.45 * p.intensity;
    if (p.drums) this.playDrums(g, tier, voices.kit, p);

    let cur: ChordSym | null = this.lastChord;
    const chordOfBeat: (ChordSym | null)[] = [];
    for (let b = 0; b < bpb; b++) {
      if (p.chords[b]) cur = p.chords[b];
      chordOfBeat.push(cur);
    }
    const prevBar = this.lastChord;
    this.lastChord = cur;
    if (p.bass) {
      if (g.walk) {
        const next = p.next === undefined ? cur : p.next;
        for (const w of walkBar(this.walk, chordOfBeat, next, tier, this.rnd, prevBar)) {
          const at = p.start + (w.beat + w.offset) * p.beatSec;
          this.inst.bass(voices.bass, w.midi, at, w.dur * p.beatSec, w.vel * dyn);
          if (!w.ghost) this.onHit?.('bass', at, w.vel * dyn, w.midi);
        }
      } else {
        for (const [s, iv, len, vel] of g.bass[tier]) {
          if (s >= n) continue;
          const ch = chordOfBeat[Math.floor(s / 4)];
          if (!ch) continue;
          const at = p.start + stepTime(g, s, p.beatSec);
          const midi = 28 + ((ch.root - 4 + 12) % 12) + iv;
          this.inst.bass(voices.bass, midi, at, len * (p.beatSec / 4) * 0.92, vel * dyn);
          this.onHit?.('bass', at, vel * dyn, midi);
        }
      }
    }
    this.barCount++;
    for (const [slot, voice] of [['keys', voices.keys], ['comp', voices.comp]] as [Slot, KeysVoiceId | 'none'][]) {
      if (voice === 'none' || !p.pad) {
        this.releaseHeld(slot, p.start, 0.4);
        continue;
      }
      this.playKeys(slot, voice, g, tier, p, (i) => chordOfBeat[Math.floor(i / 4)] ?? null, 0, n);
    }
  }
}
