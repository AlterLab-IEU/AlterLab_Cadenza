import { createStore } from './store';

export type ActionId =
  | 'pause'
  | 'restart'
  | 'riff'
  | 'slower'
  | 'faster'
  | 'masterVolume'
  | 'bandVolume'
  | 'assistVolume'
  | 'bandIntensity';

export interface Binding {
  kind: 'cc' | 'note';
  channel: number;
  number: number;
}

export const ACTION_LABELS: Record<ActionId, { label: string; continuous: boolean }> = {
  pause: { label: 'Pause / resume', continuous: false },
  restart: { label: 'Restart phrase', continuous: false },
  riff: { label: 'Riff Repeater', continuous: false },
  slower: { label: 'Speed down 5%', continuous: false },
  faster: { label: 'Speed up 5%', continuous: false },
  masterVolume: { label: 'Master volume', continuous: true },
  bandVolume: { label: 'Band volume', continuous: true },
  assistVolume: { label: 'Assist piano volume', continuous: true },
  bandIntensity: { label: 'Session band intensity (manual)', continuous: true },
};

export interface Settings {
  midiInput: string;
  /** A player's explicit range choice for each physical MIDI input. */
  keyboardRanges: Record<string, [number, number]>;
  lowNote: number;
  highNote: number;
  padsOnChannel10: boolean;
  velocityCurve: number;
  noteSpeed: number;
  labels: 'off' | 'c' | 'all';
  master: number;
  piano: number;
  band: number;
  assist: number;
  metronome: number;
  quality: 'high' | 'medium' | 'low';
  calibrationMs: number;
  /** True once the offset has been measured or set by hand (the home screen asks until then). */
  calibrated: boolean;
  bindings: Partial<Record<ActionId, Binding>>;
  leftColor: string;
  rightColor: string;
  relaxedTiming: boolean;
  reduceMotion: boolean;
  /** The camera holds still: no orbit, sway, shake or following the hands; the whole keyboard stays in view. */
  lockCamera: boolean;
  /** Fingering numbers beside the notes and on the staff. */
  fingering: boolean;
  /** The grand staff above the highway that follows the playhead. */
  staff: boolean;
  /** Long notes have to be held: letting go of one early costs half of it. */
  judgeLength: boolean;
  lang: 'en' | 'tr';
}

/** The left hand's ink until 22 December 2026: a brown that sank into the lanes. Saved settings still carry it. */
const OLD_LEFT = '#5A3E2B';

const systemLang = (): 'en' | 'tr' => (typeof navigator !== 'undefined' && /^tr\b/i.test(navigator.language ?? '') ? 'tr' : 'en');

export const DEFAULT_SETTINGS: Settings = {
  midiInput: 'all',
  keyboardRanges: {},
  lowNote: 36,
  highNote: 96,
  padsOnChannel10: true,
  velocityCurve: 1,
  noteSpeed: 13,
  labels: 'c',
  master: 0.85,
  piano: 0.9,
  band: 0.7,
  assist: 0.55,
  metronome: 0.5,
  quality: 'high',
  calibrationMs: 0,
  calibrated: false,
  bindings: {},
  leftColor: '#24584A',
  rightColor: '#1B1A17',
  relaxedTiming: false,
  reduceMotion: typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  lockCamera: false,
  fingering: true,
  staff: true,
  judgeLength: true,
  lang: systemLang(),
};

export const RANGE_PRESETS: { label: string; lo: number; hi: number }[] = [
  { label: '25 keys (C3–C5)', lo: 48, hi: 72 },
  { label: '37 keys (C3–C6)', lo: 48, hi: 84 },
  { label: '49 keys (C2–C6)', lo: 36, hi: 84 },
  { label: '61 keys (C2–C7)', lo: 36, hi: 96 },
  { label: '76 keys (E1–G7)', lo: 28, hi: 103 },
  { label: '88 keys (A0–C8)', lo: 21, hi: 108 },
];

const KEY = 'cadenza.settings.v3';
const OLD_KEY = 'cadenza.settings.v2';

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Settings>;
      // saved before the flag existed: an offset other than zero was measured
      if (s.calibrated === undefined) s.calibrated = (s.calibrationMs ?? 0) !== 0;
      if (s.leftColor?.toUpperCase() === OLD_LEFT.toUpperCase()) delete s.leftColor;
      return { ...DEFAULT_SETTINGS, ...s };
    }
    // From the concert-grand build: keep the player's setup (MIDI, range, calibration, volumes, bindings) but
    // not its brass and verdigris hand colours, which do not read on paper.
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const o = JSON.parse(old) as Partial<Settings>;
      delete o.leftColor;
      delete o.rightColor;
      return { ...DEFAULT_SETTINGS, ...o };
    }
  } catch {
    /* storage unavailable or corrupt: defaults */
  }
  return { ...DEFAULT_SETTINGS };
}

export const settings = createStore<Settings>(typeof localStorage === 'undefined' ? { ...DEFAULT_SETTINGS } : load());

settings.subscribe(() => {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings.get()));
  } catch {
    /* ignore */
  }
});
