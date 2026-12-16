// Band voices: which instrument plays each band part. Shared by song backings (library) and the session band.
// Like Rocksmith's Session Mode, the band has four slots: drums, bass, keys and a second comping instrument.

export type KitId = 'studio' | 'brushes' | 'electronic';
export type BassVoiceId = 'electric' | 'upright' | 'synth';
export type KeysVoiceId = 'pad' | 'rhodes' | 'wurli' | 'organ' | 'clav' | 'vibes' | 'strings' | 'guitar';

export interface BandVoices {
  kit: KitId;
  bass: BassVoiceId;
  keys: KeysVoiceId;
  /** The fourth slot: a second comping instrument, or 'none'. */
  comp: KeysVoiceId | 'none';
}

export const DEFAULT_VOICES: BandVoices = { kit: 'studio', bass: 'electric', keys: 'pad', comp: 'none' };

export const KIT_NAMES: Record<KitId, string> = { studio: 'Studio kit', brushes: 'Brushes', electronic: 'Drum machine' };
export const BASS_NAMES: Record<BassVoiceId, string> = { electric: 'Electric bass', upright: 'Upright bass', synth: 'Synth bass' };
export const KEYS_NAMES: Record<KeysVoiceId, string> = {
  pad: 'Synth pad',
  rhodes: 'Electric piano',
  wurli: 'Wurlitzer',
  organ: 'Organ',
  clav: 'Clavinet',
  vibes: 'Vibraphone',
  strings: 'Strings',
  guitar: 'Jazz guitar',
};

/** Instruments that hold a chord until it changes; the others comp in rhythm. */
export const SUSTAINED: ReadonlySet<KeysVoiceId> = new Set<KeysVoiceId>(['pad', 'strings']);

/** Resolve a partial voice set: explicit choices, then the groove's own defaults, then the house defaults. */
export function resolveVoices(...layers: (Partial<BandVoices> | undefined)[]): BandVoices {
  const out: BandVoices = { ...DEFAULT_VOICES };
  for (let i = layers.length - 1; i >= 0; i--) {
    const l = layers[i];
    if (!l) continue;
    if (l.kit) out.kit = l.kit;
    if (l.bass) out.bass = l.bass;
    if (l.keys) out.keys = l.keys;
    if (l.comp) out.comp = l.comp;
  }
  return out;
}
