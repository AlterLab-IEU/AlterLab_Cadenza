// Drum, bass and comping patterns for the session band and song backings. 16 steps per 4/4 bar (12 for 3/4).
// Each groove has four intensity tiers; the band moves between them as the player plays softer or harder, the way
// Rocksmith's Session Mode drummer "keeps things light" or "amps up alongside you".
// Drum characters: x = accent, o = normal, g = ghost, . = rest.
// Comp characters: x = accented chord, o = chord, - = keep holding the chord, . = rest.

import type { BandVoices } from './voices';

export type GrooveId = 'pop' | 'rock' | 'funk' | 'ballad' | 'bossa' | 'lofi' | 'swing' | 'jazzwaltz';

export interface DrumTier {
  kick: string;
  snare: string;
  hat: string;
  openhat?: string;
  ride?: string;
  rim?: string;
  shaker?: string;
  clap?: string;
  /** Brush swirl on the snare (brushes kit only): each o starts a sweep that lasts until the next one. */
  sweep?: string;
}

/** [step, semitones above root, length in steps, velocity 0..1] */
export type BassHit = [number, number, number, number];

type Four<T> = [T, T, T, T];

export interface Groove {
  name: string;
  blurb: string;
  /** Straight grooves delay odd sixteenths by swing x 2 steps; swing8 grooves swing the eighths (see stepTime). */
  swing: number;
  feel?: 'straight' | 'swing8';
  /** Beats per bar (4 unless set). */
  beats?: 3 | 4;
  /** Walking bass generated from the chords instead of the bass patterns. */
  walk?: boolean;
  fill?: 'toms' | 'jazz';
  /** The band this groove calls for when nothing else is chosen. */
  voices?: Partial<BandVoices>;
  tiers: Four<DrumTier>;
  bass: Four<BassHit[]>;
  /** Comping figures for rhythmic keys, per tier; the band picks one per bar so the comping doesn't loop. */
  comp: Four<string[]>;
  /** Rhythm guitar figures per tier (defaults to comp). */
  guitar?: Four<string[]>;
  tempo: [number, number];
}


export const GROOVES: Record<GrooveId, Groove> = {
  pop: {
    name: 'Pop',
    blurb: 'Straight eighths, backbeat on two and four.',
    swing: 0,
    tempo: [70, 130],
    comp: [['o-------o-------'], ['o-----o-....o-..', 'o-------..o-....'], ['o-..o-..o-..o-..', 'o-..o-.o..o-o-..'], ['o.o.o.o.o.o.o.o.', 'x-o-o-.ox-o-o-.o']],
    guitar: [['o.......o.......'], ['..o...o...o...o.'], ['o.o.o.o.o.o.o.o.'], ['o.oxo.oxo.oxo.ox']],
    tiers: [
      { kick: 'x.........x.....', snare: '................', hat: '..o...o...o...o.', rim: '....o.......o...' },
      { kick: 'x.....o.x.......', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x.....o.x.o.....', snare: '....x.......x..g', hat: 'xoooxoooxoooxooo' },
      { kick: 'x..o..o.x.o..o..', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o...', openhat: '..............o.', clap: '....o.......o...' },
    ],
    bass: [
      [[0, 0, 8, 0.8], [8, 0, 8, 0.7]],
      [[0, 0, 4, 0.85], [6, 0, 2, 0.6], [8, 0, 4, 0.8], [14, 7, 2, 0.6]],
      [[0, 0, 3, 0.9], [3, 0, 1, 0.5], [6, 0, 2, 0.7], [8, 0, 3, 0.85], [11, 0, 1, 0.5], [14, 7, 2, 0.7]],
      [[0, 0, 2, 1], [2, 0, 2, 0.6], [4, 12, 2, 0.7], [6, 0, 2, 0.7], [8, 0, 2, 0.9], [10, 0, 2, 0.6], [12, 7, 2, 0.75], [14, 10, 2, 0.7]],
    ],
  },
  rock: {
    name: 'Rock',
    blurb: 'Driving eighths; louder playing opens the hats and brings the ride.',
    swing: 0,
    tempo: [80, 160],
    comp: [['o---------------'], ['o-------o-------'], ['o-..o-..o-..o-..'], ['x.o.x.o.x.o.x.o.']],
    guitar: [['o.......o.......'], ['o...o...o...o...'], ['o.o.o.o.o.o.o.o.'], ['xooooooxxooooooo']],
    tiers: [
      { kick: 'x.......x.......', snare: '................', hat: 'o...o...o...o...' },
      { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x.x.....x.x.....', snare: '....x.......x...', hat: 'x.o.x.o.x.o.x.o.', openhat: '..............o.' },
      { kick: 'x.x...x.x.x...x.', snare: '....x.......x...', hat: '................', ride: 'x.o.x.o.x.o.x.o.' },
    ],
    bass: [
      [[0, 0, 8, 0.8], [8, 0, 8, 0.75]],
      [[0, 0, 2, 0.85], [2, 0, 2, 0.6], [4, 0, 2, 0.7], [6, 0, 2, 0.6], [8, 0, 2, 0.85], [10, 0, 2, 0.6], [12, 0, 2, 0.7], [14, 0, 2, 0.6]],
      [[0, 0, 2, 0.95], [2, 0, 2, 0.7], [4, 0, 2, 0.8], [6, 0, 2, 0.7], [8, 0, 2, 0.95], [10, 0, 2, 0.7], [12, 7, 2, 0.8], [14, 12, 2, 0.7]],
      [[0, 0, 1, 1], [1, 0, 1, 0.6], [2, 0, 1, 0.7], [3, 0, 1, 0.6], [4, 0, 1, 0.8], [5, 0, 1, 0.6], [6, 0, 1, 0.7], [7, 0, 1, 0.6], [8, 0, 1, 1], [9, 0, 1, 0.6], [10, 0, 1, 0.7], [11, 0, 1, 0.6], [12, 7, 1, 0.8], [13, 7, 1, 0.6], [14, 12, 1, 0.8], [15, 12, 1, 0.6]],
    ],
  },
  funk: {
    name: 'Funk',
    blurb: 'Sixteenth hats, ghost notes and a syncopated bass.',
    swing: 0.04,
    tempo: [84, 118],
    comp: [['o.......o.......'], ['....o.......o...', '..o.....o..o....'], ['....o..o.o..o...', '.o..o...o.o.o...'], ['.o..o..o.o..o..o', 'x..o..o...o.o..o']],
    guitar: [['....o.......o...'], ['....o..o....o..o'], ['o.oo.oo.o.oo.oo.'], ['oooxoooxoooxooox']],
    tiers: [
      { kick: 'x.........x.....', snare: '....o.......o...', hat: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x..x......x.....', snare: '....x..g.g..x...', hat: 'oooooooooooooooo' },
      { kick: 'x..x..x...x..x..', snare: '....x..g.g..x..g', hat: 'xoooxoooxoooxooo', openhat: '......o.........' },
      { kick: 'x..x..x...x..x.o', snare: '.g..x..g.g.gx..g', hat: 'xoooxoooxoooxo..', openhat: '..............o.', clap: '....o.......o...' },
    ],
    bass: [
      [[0, 0, 4, 0.85], [10, 0, 2, 0.6]],
      [[0, 0, 2, 0.9], [3, 12, 1, 0.55], [6, 0, 1, 0.6], [10, 0, 2, 0.7], [14, 7, 1, 0.55]],
      [[0, 0, 2, 0.95], [3, 12, 1, 0.6], [6, 0, 1, 0.65], [7, 0, 1, 0.5], [10, 0, 1, 0.7], [11, 12, 1, 0.55], [14, 10, 1, 0.6], [15, 7, 1, 0.5]],
      [[0, 0, 1, 1], [2, 12, 1, 0.6], [3, 0, 1, 0.65], [6, 0, 1, 0.7], [7, 12, 1, 0.55], [8, 0, 1, 0.8], [10, 0, 1, 0.7], [11, 12, 1, 0.6], [13, 10, 1, 0.6], [14, 7, 1, 0.65], [15, 5, 1, 0.55]],
    ],
  },
  ballad: {
    name: 'Ballad',
    blurb: 'Half-time and spacious; the cross-stick becomes a snare as you build.',
    swing: 0,
    tempo: [56, 92],
    comp: [['o---------------'], ['o-------o-------'], ['o-------o---o---'], ['o---o---o---o---']],
    tiers: [
      { kick: 'x...............', snare: '................', hat: '................', rim: '........o.......', shaker: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x.........o.....', snare: '................', hat: 'o.o.o.o.o.o.o.o.', rim: '........x.......' },
      { kick: 'x.........o.....', snare: '........x.......', hat: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x.....o...o.....', snare: '........x.......', hat: '................', ride: 'x.o.o.o.x.o.o.o.' },
    ],
    bass: [
      [[0, 0, 16, 0.75]],
      [[0, 0, 8, 0.8], [8, 7, 8, 0.7]],
      [[0, 0, 6, 0.85], [6, 0, 2, 0.6], [8, 7, 8, 0.75]],
      [[0, 0, 6, 0.9], [6, 0, 2, 0.65], [8, 7, 4, 0.8], [12, 12, 4, 0.7]],
    ],
  },
  bossa: {
    name: 'Bossa',
    voices: { bass: 'upright' },
    blurb: 'Cross-stick clave, root and fifth in the bass.',
    swing: 0,
    tempo: [100, 150],
    comp: [['o-------o-------'], ['o--o--o---o--o--'], ['o--o--o---o--o--', 'o-.o-.o-..o-.o-.'], ['o-.o-.o-.o-.o-.o']],
    guitar: [['o.......o.......'], ['o..o..o...o..o..'], ['o..o..o...o..o..'], ['o.oo.oo.o.oo.oo.']],
    tiers: [
      { kick: 'x.......x.......', snare: '................', hat: '................', shaker: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x..x....x..x....', snare: '................', hat: '................', rim: 'x..x..x...x..x..', shaker: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x..x....x..x....', snare: '................', hat: 'o.o.o.o.o.o.o.o.', rim: 'x..x..x...x..x..' },
      { kick: 'x..x....x..x....', snare: '................', hat: '................', ride: 'x.o.x.o.x.o.x.o.', rim: 'x..x..x...x..x..' },
    ],
    bass: [
      [[0, 0, 8, 0.75], [8, 7, 8, 0.7]],
      [[0, 0, 6, 0.8], [6, 7, 2, 0.6], [8, 7, 6, 0.75], [14, 0, 2, 0.6]],
      [[0, 0, 6, 0.85], [6, 7, 2, 0.65], [8, 7, 6, 0.8], [14, 0, 2, 0.65]],
      [[0, 0, 3, 0.9], [3, 0, 3, 0.6], [6, 7, 2, 0.7], [8, 7, 3, 0.85], [11, 7, 3, 0.6], [14, 12, 2, 0.7]],
    ],
  },
  lofi: {
    name: 'Lo-fi',
    blurb: 'Lazy swung sixteenths and a dusty backbeat.',
    swing: 0.16,
    tempo: [64, 96],
    comp: [['o-------........'], ['o-----....o-....'], ['o-..o-....o-o-..'], ['o-..o-.o..o-o-.o']],
    tiers: [
      { kick: 'x.........x.....', snare: '................', hat: 'o...o...o...o...', rim: '....o.......o...' },
      { kick: 'x......o..x.....', snare: '....x.......x...', hat: 'o.o.o.o.o.o.o.o.' },
      { kick: 'x......o..x..o..', snare: '....x.......x...', hat: 'o.ooo.ooo.ooo.oo' },
      { kick: 'x..o...o..x..o..', snare: '....x..g....x...', hat: 'o.ooo.ooo.ooo.oo', openhat: '..............o.' },
    ],
    bass: [
      [[0, 0, 8, 0.75], [10, 0, 6, 0.6]],
      [[0, 0, 6, 0.8], [7, 0, 1, 0.5], [10, 7, 4, 0.7]],
      [[0, 0, 6, 0.85], [7, 0, 1, 0.55], [10, 7, 3, 0.75], [14, 12, 2, 0.55]],
      [[0, 0, 3, 0.9], [3, 0, 1, 0.5], [7, 0, 1, 0.6], [10, 7, 3, 0.8], [13, 10, 1, 0.55], [14, 12, 2, 0.6]],
    ],
  },
  swing: {
    name: 'Swing',
    blurb: 'Ride on the swung eighths, hi-hat on two and four, a walking bass and Charleston comping.',
    swing: 0.66,
    feel: 'swing8',
    walk: true,
    fill: 'jazz',
    voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes' },
    tempo: [72, 240],
    tiers: [
      { kick: '................', snare: '................', hat: '....o.......o...', ride: 'o.......o.......', sweep: 'o...o...o...o...' },
      { kick: 'g...g...g...g...', snare: '................', hat: '....o.......o...', ride: 'o...o.o.o...o.o.', sweep: 'o.......o.......' },
      { kick: 'g...g...g...g...', snare: '..........g.....', hat: '....o.......o...', ride: 'o...x.o.o...x.o.' },
      { kick: 'o.....g...g.....', snare: 'g.....o...g...o.', hat: '....x.......x...', ride: 'o...x.o.o...x.o.' },
    ],
    bass: [
      [[0, 0, 8, 0.7], [8, 7, 8, 0.65]],
      [[0, 0, 4, 0.75], [4, 4, 4, 0.65], [8, 7, 4, 0.7], [12, 5, 4, 0.65]],
      [[0, 0, 4, 0.8], [4, 4, 4, 0.7], [8, 7, 4, 0.75], [12, 6, 4, 0.7]],
      [[0, 0, 4, 0.85], [4, 4, 4, 0.75], [8, 7, 4, 0.8], [12, 11, 4, 0.75]],
    ],
    comp: [
      ['o-------........', '........o-------', '..............o-'],
      ['......o-o-......', 'x-----o-........', '..........o-....', 'o.......o.......'],
      ['x-----o-........', '..o-....o-......', '......o-....o-..', 'x-----o-....o-..'],
      ['x-....o-..o-..o-', '..o-..o-..o-..o.', 'x-----o-..o-.o-.', 'o-o-..o-o-....o-'],
    ],
    // Freddie Green: four short chords to the bar, leaning on two and four.
    guitar: [['o.......o.......'], ['o...x...o...x...'], ['o...x...o...x...'], ['o...x...o...x...']],
  },
  jazzwaltz: {
    name: 'Jazz waltz',
    blurb: 'Three to the bar with a lilt: ride on one, two-and, three; bass walking in threes.',
    swing: 0.64,
    feel: 'swing8',
    beats: 3,
    walk: true,
    fill: 'jazz',
    voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes' },
    tempo: [96, 200],
    tiers: [
      { kick: '............', snare: '............', hat: '....o...o...', ride: 'o...........', sweep: 'o...o...o...' },
      { kick: 'g...........', snare: '............', hat: '....o...o...', ride: 'o...o.o.o...', sweep: 'o...........' },
      { kick: 'g.......g...', snare: '......g.....', hat: '....o...o...', ride: 'o...x.o.o...' },
      { kick: 'o.....g.....', snare: '......g...o.', hat: '....x...x...', ride: 'x...o.o.o.o.' },
    ],
    bass: [
      [[0, 0, 12, 0.7]],
      [[0, 0, 4, 0.75], [4, 7, 4, 0.65], [8, 4, 4, 0.65]],
      [[0, 0, 4, 0.8], [4, 7, 4, 0.7], [8, 4, 4, 0.7]],
      [[0, 0, 4, 0.85], [4, 7, 4, 0.75], [8, 4, 4, 0.75]],
    ],
    comp: [
      ['o-----------', '........o---'],
      ['....o-o-....', 'o-......o-..'],
      ['o-....o-....', '..o-....o-..', '....o-..o-..'],
      ['o-..o-o-..o-', '..o-o-..o-..', 'x-....o-o-..'],
    ],
    guitar: [['o...........'], ['o...o...o...'], ['o...x...x...'], ['o...x...x...']],
  },
};

export const GROOVE_ORDER: GrooveId[] = ['swing', 'jazzwaltz', 'bossa', 'ballad', 'pop', 'rock', 'funk', 'lofi'];

/** Steps in a bar of this groove. */
export const stepsOf = (g: Groove): number => (g.beats ?? 4) * 4;

/**
 * Where the off-beat eighth lands in a swing8 groove, as a fraction of the beat. Swing straightens as the tempo
 * rises, the way drummers play it: a lazy triplet feel at ballad tempos, close to even eighths up-tempo.
 */
export function swingRatio(g: Groove, beatSec: number): number {
  if (g.feel !== 'swing8') return 0.5;
  const bpm = 60 / beatSec;
  const t = Math.max(0, Math.min(1, (bpm - 110) / 140));
  return g.swing + (0.56 - g.swing) * t;
}

/** Seconds from the start of the bar to step i of the groove, with its swing applied. */
export function stepTime(g: Groove, i: number, beatSec: number): number {
  const step = beatSec / 4;
  if (g.feel === 'swing8') {
    const beat = Math.floor(i / 4);
    const r = swingRatio(g, beatSec);
    const pos = [0, r / 2, r, r + (1 - r) / 2][i % 4];
    return (beat + pos) * beatSec;
  }
  return i * step + (i % 2 === 1 ? g.swing * step * 2 : 0);
}

export const tierFor = (intensity: number): 0 | 1 | 2 | 3 => (intensity < 0.22 ? 0 : intensity < 0.5 ? 1 : intensity < 0.78 ? 2 : 3);
