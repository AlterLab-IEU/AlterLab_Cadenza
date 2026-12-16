// Offline loudness probe for the jam's instruments (loaded only with ?probe=voices). Renders the soloist's
// synthesized instruments against the sampled grand, and every band voice, through the real mix bus into an
// OfflineAudioContext, and reports what a listener gets: attack and held loudness by velocity, what is left after
// the key is let go, chord peaks, clipping and any sample that is not a number.

import { AudioEngine } from '../audio/engine';
import { Piano } from '../audio/piano';
import { LEAD_ORDER, LiveInstrument, type LeadId } from '../audio/live';
import { Instruments, type DrumVoice } from '../audio/instruments';
import { BASS_NAMES, KEYS_NAMES, KIT_NAMES, type BassVoiceId, type KeysVoiceId, type KitId } from '../audio/voices';
import { DEFAULT_SETTINGS } from '../core/settings';

const RATE = 48000;
const db = (x: number): number => Math.round(20 * Math.log10(Math.max(1e-9, x)) * 10) / 10;

export interface LeadRow {
  id: LeadId;
  /** RMS over the first 0.3 s, by velocity. */
  attack: { vel: number; db: number }[];
  /** RMS 0.8 to 1.1 s into a note held 1.2 s, at velocity 80. */
  held: number;
  /** RMS 0.4 to 0.7 s after letting go, against the held level (dB below it). */
  afterRelease: number;
  /** Peak of a five-note chord at velocity 100. */
  chordPeak: number;
}

export interface BandRow {
  part: 'kit' | 'bass' | 'keys';
  id: string;
  /** RMS over the first 0.3 s (kits: a kick, a snare and a hat; bass: E1 and E2; keys: a C major triad). */
  db: number;
  peak: number;
}

export interface VoiceProbeResult {
  lead: LeadRow[];
  band: BandRow[];
  clipped: number;
  nan: number;
  seconds: number;
}

export async function run(): Promise<VoiceProbeResult> {
  const vels = [40, 80, 120];
  const leadSlot = vels.length * 2.2 + 2.2 + 2.6;
  const kits = Object.keys(KIT_NAMES) as KitId[];
  const basses = Object.keys(BASS_NAMES) as BassVoiceId[];
  const keys = Object.keys(KEYS_NAMES) as KeysVoiceId[];
  const total = LEAD_ORDER.length * leadSlot + (kits.length + basses.length + keys.length) * 2 + 3;
  const ctx = new OfflineAudioContext(2, Math.ceil(total * RATE), RATE);
  const eng = new AudioEngine(ctx as unknown as AudioContext);
  const s = DEFAULT_SETTINGS;
  eng.setVolumes({ master: s.master, piano: s.piano, band: s.band, assist: s.assist, metronome: s.metronome });
  const piano = new Piano(eng);
  await piano.load('/samples/salamander', 36, 96);
  const lead = new LiveInstrument(eng);
  const inst = new Instruments({ ctx, noise: () => eng.noiseBuffer(), track: () => {} }, eng.bandBus);

  type Mark = { id: LeadId; vel: number; t: number; kind: 'attack' | 'held' | 'chord' };
  const marks: Mark[] = [];
  let t = 0.5;
  const play = (id: LeadId, midi: number, vel: number, at: number, dur: number) => {
    if (id === 'grand') piano.noteOn(midi, vel, 'player', at, dur);
    else {
      lead.noteOn(midi, vel, at);
      lead.noteOff(midi, at + dur);
    }
  };
  for (const id of LEAD_ORDER) {
    lead.setVoice(id);
    for (const vel of vels) {
      play(id, 60, vel, t, 1.2);
      marks.push({ id, vel, t, kind: 'attack' });
      t += 2.2;
    }
    play(id, 60, 80, t, 1.2);
    marks.push({ id, vel: 80, t, kind: 'held' });
    t += 2.2;
    for (const m of [48, 60, 64, 67, 72]) play(id, m, 100, t, 1.2);
    marks.push({ id, vel: 100, t, kind: 'chord' });
    t += 2.6;
  }
  const bandAt: { part: BandRow['part']; id: string; t: number }[] = [];
  for (const kit of kits) {
    for (const [v, dt] of [['kick', 0], ['snare', 0.5], ['hat', 1]] as [DrumVoice, number][]) inst.drum(kit, v, t + dt, 1);
    bandAt.push({ part: 'kit', id: kit, t });
    t += 2;
  }
  for (const b of basses) {
    inst.bass(b, 28, t, 0.5, 0.8);
    inst.bass(b, 40, t + 0.6, 0.5, 0.8);
    bandAt.push({ part: 'bass', id: b, t });
    t += 2;
  }
  for (const k of keys) {
    if (k === 'pad' || k === 'strings') {
      const h = inst.hold(k, [60, 64, 67], t, 0.7, 'probe');
      inst.release(h, t + 0.8, 0.3);
    } else for (const m of [60, 64, 67]) inst.note(k, m, t, 0.8, 0.7);
    bandAt.push({ part: 'keys', id: k, t });
    t += 2;
  }

  const out = await ctx.startRendering();
  const data = [out.getChannelData(0), out.getChannelData(1)];
  const rms = (from: number, to: number) => {
    let sum = 0;
    let n = 0;
    for (const ch of data) for (let i = Math.floor(from * RATE); i < Math.min(ch.length, Math.floor(to * RATE)); i++) {
      sum += ch[i] * ch[i];
      n++;
    }
    return Math.sqrt(sum / Math.max(1, n));
  };
  const peak = (from: number, to: number) => {
    let p = 0;
    for (const ch of data) for (let i = Math.floor(from * RATE); i < Math.min(ch.length, Math.floor(to * RATE)); i++) p = Math.max(p, Math.abs(ch[i]));
    return p;
  };
  let clipped = 0;
  let nan = 0;
  for (const ch of data) for (let i = 0; i < ch.length; i++) {
    const x = ch[i];
    if (!Number.isFinite(x)) nan++;
    else if (Math.abs(x) >= 0.999) clipped++;
  }
  const leadRows: LeadRow[] = LEAD_ORDER.map((id) => {
    const m = marks.filter((x) => x.id === id);
    const held = m.find((x) => x.kind === 'held') as Mark;
    const chord = m.find((x) => x.kind === 'chord') as Mark;
    const heldDb = db(rms(held.t + 0.8, held.t + 1.1));
    return {
      id,
      attack: m.filter((x) => x.kind === 'attack').map((x) => ({ vel: x.vel, db: db(rms(x.t, x.t + 0.3)) })),
      held: heldDb,
      afterRelease: Math.round((db(rms(held.t + 1.6, held.t + 1.9)) - heldDb) * 10) / 10,
      chordPeak: db(peak(chord.t, chord.t + 1.2)),
    };
  });
  return {
    lead: leadRows,
    band: bandAt.map((b) => ({ part: b.part, id: b.id, db: db(rms(b.t, b.t + (b.part === 'kit' ? 1.3 : 0.3))), peak: db(peak(b.t, b.t + 1.4)) })),
    clipped,
    nan,
    seconds: Math.round(total),
  };
}
