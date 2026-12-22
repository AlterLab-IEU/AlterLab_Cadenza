// The beginner's course: from never having touched a piano to a first piece with both hands. Written for someone
// who knows no theory at all. Every idea arrives with a picture and is checked at the keyboard before the next one:
// read a little, play it, move on. Terms are defined the first time they appear and again in the glossary.
//
// MIDI numbers: middle C (C4) is 60; each key is one more. Tasks are judged by the lesson controller.

import type { HandSel } from '../music/song';
import type { SessionConfig } from '../modes/session';
import { PIECES } from './pieces';
import { TUNE_LESSONS } from './songbook';
import { intervals, inversions, minorScales, rests } from './skills';

export type Mark = 'target' | 'done' | 'ink' | 'red';

export type Figure =
  | {
      kind: 'keys';
      from: number;
      to: number;
      /** Keys drawn marked (blue pencil for targets). */
      marks?: Record<number, Mark>;
      /** Names on keys: 'white' names every white key, 'c' only Cs, or a custom map. */
      labels?: 'white' | 'c' | 'all' | Record<number, string>;
      fingers?: Record<number, number>;
      /** Step marks between neighbouring keys: [from, to, label] (W, H). */
      steps?: [number, number, string][];
      /** Bracket groups of black keys (lesson 1). */
      groups?: boolean;
      caption?: string;
    }
  | {
      kind: 'staff';
      clef: 'treble' | 'bass' | 'grand';
      notes?: { midi: number; label?: string; acc?: 'sharp' | 'flat' | 'natural'; at?: number; bass?: boolean }[];
      /** Name the lines and spaces of the staff. */
      names?: 'lines' | 'spaces' | 'both';
      /** Key signature in fifths. */
      fifths?: number;
      /** Spell chromatic notes for the relative minor (D♯ in E minor, not E♭). */
      minor?: boolean;
      time?: [number, number];
      caption?: string;
    }
  | { kind: 'hand'; caption?: string }
  | { kind: 'values'; caption?: string }
  | { kind: 'dynamics'; caption?: string }
  | { kind: 'rhythm'; pattern: number[]; beats: number; caption?: string };

export type Task =
  /** Play any key of these pitch classes, `count` different keys in all. */
  | { kind: 'pcs'; pcs: number[]; count: number; say: string }
  /** Play these keys in this order (a wrong key does not reset; it is marked and you try again). */
  | { kind: 'sequence'; notes: number[]; fingers?: number[]; say: string }
  /** Play `count` keys, each higher than the one before. */
  | { kind: 'ascending'; count: number; say: string }
  /** A chord can optionally require a particular pitch class as the lowest note. */
  | { kind: 'chord'; pcs: number[]; bass?: number; name: string; say: string }
  /** Read each note from the staff and play it (exact key). */
  | { kind: 'read'; clef: 'treble' | 'bass'; notes: number[]; fifths?: number; say: string }
  /** Play on the clicks: onsets in beats from the first downbeat after a one-bar count-in, `repeats` times. `meter` is beats per bar (4 unless set). */
  | { kind: 'rhythm'; bpm: number; beats: number; pattern: number[]; rests?: number[]; repeats: number; meter?: number; /** Beats each note of the pattern lasts, for the ones that have to be held (0 or left out: any length). */ holds?: number[]; say: string }
  /** Play `count` notes with a velocity in [lo, hi]. */
  | { kind: 'velocity'; lo: number; hi: number; count: number; level: string; say: string }
  /** Jam in Session mode with these settings; Esc comes back to the lesson. */
  | { kind: 'session'; preset: Partial<SessionConfig>; say: string }
  /** Open a piece in Learn mode (Wait). With `phrases`, loop just those until `passes` clean passes, then come back. */
  | { kind: 'song'; songId: string; hands: HandSel; speed: number; phrases?: [number, number]; passes?: number; say: string };

export interface Step {
  title: string;
  body: string[];
  figure?: Figure;
  task?: Task;
  /** Shown after two wrong tries. */
  hint?: string;
  /** Notes to play when "Hear it" is pressed: chords as arrays, one per beat. */
  demo?: number[][];
  demoBpm?: number;
  /** Or "Hear it" plays these phrases of a piece from the library, as written. */
  listen?: { songId: string; phrases: [number, number]; hands?: HandSel };
}

export interface Lesson {
  id: string;
  part: string;
  title: string;
  blurb: string;
  steps: Step[];
}

const C4 = 60;
const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const whites = (a: number, b: number) => range(a, b).filter((m) => ![1, 3, 6, 8, 10].includes(m % 12));
const marks = (ms: number[], m: Mark = 'target') => Object.fromEntries(ms.map((x) => [x, m])) as Record<number, Mark>;

const BASICS: Lesson[] = [
  {
    id: 'keyboard',
    part: 'The instrument',
    title: 'The keyboard',
    blurb: 'White keys, black keys, and the pattern that tells you where you are.',
    steps: [
      {
        title: 'Two kinds of key',
        body: [
          'A piano has white keys and black keys. The black keys come in groups: two, then three, then two, then three, all the way along.',
          'That pattern is how pianists find their way. Nobody reads labels on the keys; you look for the groups.',
        ],
        figure: { kind: 'keys', from: 48, to: 71, groups: true, caption: 'Groups of two and three black keys, repeating.' },
      },
      {
        title: 'Find a group of two',
        body: ['Play black keys that sit in a group of two. Any group, anywhere on the keyboard.'],
        figure: { kind: 'keys', from: 48, to: 71, groups: true, marks: marks([49, 51, 61, 63]) },
        task: { kind: 'pcs', pcs: [1, 3], count: 3, say: 'Play 3 different black keys from groups of two' },
        hint: 'Look for two black keys side by side, with a gap of white keys either side.',
      },
      {
        title: 'Find a group of three',
        body: ['Now the black keys that sit in a group of three.'],
        figure: { kind: 'keys', from: 48, to: 71, groups: true, marks: marks([54, 56, 58, 66, 68, 70]) },
        task: { kind: 'pcs', pcs: [6, 8, 10], count: 3, say: 'Play 3 different black keys from groups of three' },
      },
      {
        title: 'Low and high',
        body: [
          'Keys to the left sound lower; keys to the right sound higher. Moving from one key to the very next one, white or black, is the smallest step in Western music: a half step (also called a semitone).',
        ],
        figure: { kind: 'keys', from: 48, to: 71, steps: [[52, 53, 'half'], [60, 61, 'half']], caption: 'Each neighbouring pair of keys is a half step apart.' },
        task: { kind: 'ascending', count: 6, say: 'Play 6 keys in a row, each one higher than the last' },
        hint: 'Start anywhere and walk to the right.',
      },
      {
        title: 'Your first tune',
        body: [
          'Three black keys are enough for a tune. Find a group of three near the middle and play it from right to left: high, middle, low. That is the start of Hot Cross Buns.',
          'Press Hear it, then play it through. Any three fingers will do.',
        ],
        figure: { kind: 'keys', from: 60, to: 76, groups: true, marks: marks([66, 68, 70]), labels: { 66: 'low', 68: 'mid', 70: 'high' } },
        task: { kind: 'sequence', notes: [70, 68, 66, 70, 68, 66, 66, 66, 66, 66, 68, 68, 68, 68, 70, 68, 66], say: 'High middle low, twice; low four times, middle four times; high middle low' },
        demo: [[70], [68], [66], [], [70], [68], [66], [], [66], [66], [66], [66], [68], [68], [68], [68], [70], [68], [66]],
        demoBpm: 132,
        hint: 'All of it is on the three black keys that sit together.',
      },
    ],
  },
  {
    id: 'alphabet',
    part: 'The instrument',
    title: 'The musical alphabet',
    blurb: 'Seven letters name every white key. Find C, D and F by the black keys.',
    steps: [
      {
        title: 'Seven letters',
        body: [
          'The white keys are named with the first seven letters: A B C D E F G. After G the letters start again at A.',
          'C is the white key just to the left of a group of two black keys. Every C on the piano sits in the same place in the pattern.',
          'If you learned Do Re Mi at school, they are the same notes: C is Do, D Re, E Mi, F Fa, G Sol, A La, B Si.',
        ],
        figure: { kind: 'keys', from: 48, to: 71, labels: 'white', marks: marks([48, 60]) },
      },
      {
        title: 'Find the Cs',
        body: ['Play three different Cs: left of each group of two black keys.'],
        figure: { kind: 'keys', from: 48, to: 71, labels: 'c', marks: marks([48, 60]) },
        task: { kind: 'pcs', pcs: [0], count: 3, say: 'Play 3 different Cs' },
        hint: 'Find two black keys side by side; C is the white key immediately to their left.',
      },
      {
        title: 'Middle C and octaves',
        body: [
          'The C nearest the middle of the piano is middle C. It is written C4: the number says which octave it is in. C3 is the C below it, C5 the C above.',
          'An octave is the distance from one note to the next one with the same letter: eight white keys counting both ends. The two notes sound like the same note, one higher.',
        ],
        figure: { kind: 'keys', from: 48, to: 72, labels: { 48: 'C3', 60: 'C4', 72: 'C5' }, marks: { 48: 'ink', 60: 'target', 72: 'ink' } },
        task: { kind: 'sequence', notes: [C4], say: 'Play middle C (C4)' },
        hint: 'On a 61-key keyboard it is usually the third C from the left. The keyboard below marks it.',
        demo: [[48], [60], [72]],
      },
      {
        title: 'D and F',
        body: [
          'D is the white key between the two black keys. F is the white key just to the left of a group of three.',
          'With C, D and F you can find any white key: count letters up from the nearest one.',
        ],
        figure: { kind: 'keys', from: 48, to: 71, labels: { 50: 'D', 53: 'F', 62: 'D', 65: 'F' }, marks: marks([50, 53, 62, 65]) },
        task: { kind: 'pcs', pcs: [2, 5], count: 4, say: 'Play 4 keys that are D or F' },
      },
      {
        title: 'Spell up the keyboard',
        body: ['Start on middle C and play every white key up to the next C, saying the letters as you go: C D E F G A B C.'],
        figure: { kind: 'keys', from: 60, to: 72, labels: 'white', marks: marks(whites(60, 72)) },
        task: { kind: 'sequence', notes: whites(60, 72), say: 'C D E F G A B C, from middle C' },
      },
    ],
  },
  {
    id: 'hands',
    part: 'The instrument',
    title: 'Your hands',
    blurb: 'Finger numbers, how to sit, and your first five-finger position.',
    steps: [
      {
        title: 'Finger numbers',
        body: [
          'Pianists number their fingers on both hands the same way: thumb 1, index 2, middle 3, ring 4, little finger 5.',
          'The small italic numbers beside notes in this app, and in printed music, are fingerings: which finger to use.',
        ],
        figure: { kind: 'hand', caption: 'Both hands: thumbs are 1.' },
      },
      {
        title: 'Sitting and hand shape',
        body: [
          'Sit facing middle C, far enough back that your elbows are a little in front of your body and your forearms are level with the keys.',
          'Curve your fingers as if holding a small ball and play on the fingertips. Keep the wrist loose: the weight of the arm makes the sound, not a pressed, stiff hand.',
        ],
      },
      {
        title: 'Right hand in C position',
        body: ['Put your right thumb on middle C and one finger on each white key after it. Play up: C D E F G with fingers 1 2 3 4 5.'],
        figure: { kind: 'keys', from: 57, to: 69, labels: 'white', marks: marks(whites(60, 67)), fingers: { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 } },
        task: { kind: 'sequence', notes: [60, 62, 64, 65, 67], fingers: [1, 2, 3, 4, 5], say: 'Right hand: C D E F G, fingers 1 2 3 4 5' },
      },
      {
        title: 'And back down',
        body: ['Without moving the hand: G F E D C, fingers 5 4 3 2 1. Each finger stays over its own key.'],
        figure: { kind: 'keys', from: 57, to: 69, labels: 'white', marks: marks(whites(60, 67)), fingers: { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 } },
        task: { kind: 'sequence', notes: [67, 65, 64, 62, 60], fingers: [5, 4, 3, 2, 1], say: 'Right hand: G F E D C, fingers 5 4 3 2 1' },
      },
      {
        title: 'Left hand in C position',
        body: [
          'Left hand one octave lower: little finger on C3, the C below middle C. Play C D E F G. In the left hand that is fingers 5 4 3 2 1, because the thumb is on the right.',
        ],
        figure: { kind: 'keys', from: 45, to: 57, labels: 'white', marks: marks(whites(48, 55)), fingers: { 48: 5, 50: 4, 52: 3, 53: 2, 55: 1 } },
        task: { kind: 'sequence', notes: [48, 50, 52, 53, 55], fingers: [5, 4, 3, 2, 1], say: 'Left hand: C D E F G, fingers 5 4 3 2 1' },
      },
    ],
  },
  {
    id: 'beat',
    part: 'Time',
    title: 'Beat and tempo',
    blurb: 'The steady pulse under all music, and how fast it goes.',
    steps: [
      {
        title: 'The beat',
        body: [
          'Music moves over a steady pulse called the beat: the thing you tap your foot to. Beats are grouped into bars (also called measures), usually of three or four.',
          'Tempo is how fast the beats go, in beats per minute (BPM). At 60 BPM there is one beat every second; at 120 BPM, two.',
        ],
        figure: { kind: 'rhythm', pattern: [0, 1, 2, 3, 4, 5, 6, 7], beats: 8, caption: 'Two bars of four beats. The first beat of each bar is the strongest.' },
      },
      {
        title: 'Play on the beat',
        body: ['After four clicks to count you in, play any key exactly with each click. Eight beats.'],
        figure: { kind: 'rhythm', pattern: [0, 1, 2, 3, 4, 5, 6, 7], beats: 8 },
        task: { kind: 'rhythm', bpm: 72, beats: 8, pattern: [0, 1, 2, 3, 4, 5, 6, 7], repeats: 1, say: 'Play with each click (72 BPM)' },
        hint: 'Count out loud: one, two, three, four. Play as you say each number.',
      },
    ],
  },
  {
    id: 'values',
    part: 'Time',
    title: 'Note values and time signatures',
    blurb: 'Whole, half, quarter and eighth notes, and the numbers at the start of the staff.',
    steps: [
      {
        title: 'How long a note lasts',
        body: [
          'The shape of a note says how long it lasts, counted in beats. In most music a quarter note gets one beat. A half note lasts two, a whole note four. An eighth note is half a beat: two of them fit in one beat. A dot after a note adds half its length again.',
        ],
        figure: { kind: 'values', caption: 'With a quarter note as the beat.' },
      },
      {
        title: 'The time signature',
        body: [
          'The two numbers after the clef are the time signature. The top number is how many beats are in each bar; the bottom number is the note that gets one beat (4 means a quarter note, 8 an eighth).',
          '4/4 is the most common: four quarter-note beats a bar. 3/4 has three, like a waltz: ONE two three.',
        ],
        figure: { kind: 'staff', clef: 'treble', time: [3, 4], notes: [{ midi: 67, at: 0 }, { midi: 64, at: 1 }, { midi: 64, at: 2 }], caption: '3/4: three quarter-note beats in each bar.' },
      },
      {
        title: 'Quarter, quarter, half',
        body: ['Play this rhythm on any key, twice: quarter, quarter, half. Count 1, 2, 3-4: the half note starts on 3 and you hold the key down through 4. Letting go early does not count.'],
        figure: { kind: 'rhythm', pattern: [0, 1, 2], beats: 4 },
        task: { kind: 'rhythm', bpm: 72, beats: 4, pattern: [0, 1, 2], holds: [0, 0, 2], repeats: 2, say: 'Quarter, quarter, half, twice' },
        demo: [[60], [62], [64], []],
        demoBpm: 72,
      },
      {
        title: 'Eighth notes',
        body: ['Two eighth notes on beat 1, two on beat 2, then quarters on 3 and 4. Count: 1-and, 2-and, 3, 4.'],
        figure: { kind: 'rhythm', pattern: [0, 0.5, 1, 1.5, 2, 3], beats: 4 },
        task: { kind: 'rhythm', bpm: 66, beats: 4, pattern: [0, 0.5, 1, 1.5, 2, 3], repeats: 2, say: 'Eighths on 1 and 2, quarters on 3 and 4, twice' },
      },
    ],
  },
  rests,
  {
    id: 'staff',
    part: 'Reading',
    title: 'Reading the staff',
    blurb: 'Lines and spaces, the treble and bass clefs, and middle C between them.',
    steps: [
      {
        title: 'Five lines',
        body: [
          'Music is written on five lines called the staff. Notes sit on the lines or in the spaces between them. The higher a note sits, the higher it sounds. Going up, each line and each space is the next letter.',
        ],
        figure: { kind: 'staff', clef: 'treble', notes: whites(64, 77).map((m, i) => ({ midi: m, at: i * 0.7 })), caption: 'Up the staff, one letter at a time.' },
      },
      {
        title: 'The treble clef',
        body: [
          'The treble clef, or G clef, curls around the second line from the bottom: that line is the G above middle C. The right hand usually reads from it.',
          'The lines, bottom to top, are E G B D F ("Every Good Boy Does Fine"). The spaces spell F A C E.',
        ],
        figure: { kind: 'staff', clef: 'treble', names: 'both' },
      },
      {
        title: 'Read the treble staff',
        body: ['A note appears on the staff. Play that key. Use the line and space names if you need to.'],
        task: { kind: 'read', clef: 'treble', notes: [67, 64, 71, 69, 65, 72, 74, 62], say: 'Play each note shown' },
        hint: 'Find the line or space, name it, then find that letter near middle C.',
      },
      {
        title: 'The bass clef',
        body: [
          'The bass clef, or F clef, has two dots either side of the fourth line: that line is the F below middle C. The left hand usually reads from it.',
          'Its lines, bottom to top, are G B D F A ("Good Boys Do Fine Always"); the spaces are A C E G ("All Cows Eat Grass").',
        ],
        figure: { kind: 'staff', clef: 'bass', names: 'both' },
      },
      {
        title: 'Read the bass staff',
        body: ['Same again in the bass clef. These are all below middle C.'],
        task: { kind: 'read', clef: 'bass', notes: [43, 48, 53, 50, 57, 45, 55, 52], say: 'Play each note shown' },
      },
      {
        title: 'Middle C and the grand staff',
        body: [
          'Piano music joins the two staves with a brace: the grand staff. Middle C sits between them on a short extra line of its own, a ledger line: just below the treble staff, or just above the bass staff. Both mean the same key.',
        ],
        figure: { kind: 'staff', clef: 'grand', notes: [{ midi: 60, at: 0.3, label: 'C4' }] },
        task: { kind: 'sequence', notes: [60], say: 'Play the C on the ledger line' },
      },
    ],
  },
  intervals,
  {
    id: 'accidentals',
    part: 'Reading',
    title: 'Sharps, flats and naturals',
    blurb: 'What the black keys are called, and the signs that raise and lower notes.',
    steps: [
      {
        title: 'Sharp and flat',
        body: [
          'A sharp (♯) raises a note by a half step: to the very next key on the right. A flat (♭) lowers it a half step: the next key on the left.',
          'So the black key between C and D is C♯ ("C sharp") and also D♭ ("D flat"): one key, two names. Which name is used depends on the key of the music.',
        ],
        figure: { kind: 'keys', from: 60, to: 71, labels: { 61: 'C♯ D♭', 63: 'D♯ E♭', 66: 'F♯ G♭', 68: 'G♯ A♭', 70: 'A♯ B♭' }, marks: marks([61]) },
      },
      {
        title: 'Find them',
        body: ['Play F♯, then B♭, then E♭: any octave.'],
        figure: { kind: 'keys', from: 60, to: 71, labels: 'white' },
        task: { kind: 'sequence', notes: [66, 70, 63], say: 'F♯, B♭, E♭ (around middle C)' },
        hint: 'F♯ is just right of F. B♭ is just left of B. E♭ is just left of E.',
      },
      {
        title: 'Naturals, and white-key sharps',
        body: [
          'A natural (♮) cancels a sharp or flat. A sign written before a note lasts until the end of the bar.',
          'Sharps and flats are not always black keys: E♯ is the key you know as F, and C♭ is B, because the next key is white.',
        ],
        figure: { kind: 'staff', clef: 'treble', notes: [{ midi: 66, acc: 'sharp', at: 0 }, { midi: 66, at: 0.9 }, { midi: 65, acc: 'natural', at: 1.8 }], caption: 'F♯, F♯ again in the same bar, then F natural.' },
      },
      {
        title: 'Read the signs',
        body: ['Play each note, with its sharp or flat.'],
        task: { kind: 'read', clef: 'treble', notes: [66, 70, 61, 63, 68, 65], say: 'Play each note shown' },
      },
    ],
  },
  {
    id: 'scales',
    part: 'Harmony',
    title: 'Steps and the major scale',
    blurb: 'Whole steps, half steps, the major scale, and why pieces have key signatures.',
    steps: [
      {
        title: 'Whole steps and half steps',
        body: [
          'A half step is one key to the next. A whole step is two half steps: C to D skips the black key between them. E to F is only a half step, because there is no black key between them; so is B to C.',
          'The major scale is a pattern of steps: whole, whole, half, whole, whole, whole, half. Starting on C it lands on white keys only.',
        ],
        figure: { kind: 'keys', from: 60, to: 72, labels: 'white', marks: marks(whites(60, 72)), steps: [[60, 62, 'W'], [62, 64, 'W'], [64, 65, 'H'], [65, 67, 'W'], [67, 69, 'W'], [69, 71, 'W'], [71, 72, 'H']] },
        demo: [[60], [62], [64], [65], [67], [69], [71], [72]],
        demoBpm: 120,
      },
      {
        title: 'C major, thumb under',
        body: [
          'Five fingers do not reach eight notes, so the thumb passes under: play C D E with 1 2 3, tuck the thumb under to F, then F G A B C with 1 2 3 4 5. Coming down, finger 3 crosses over the thumb onto E.',
        ],
        figure: { kind: 'keys', from: 60, to: 72, labels: 'white', marks: marks(whites(60, 72)), fingers: { 60: 1, 62: 2, 64: 3, 65: 1, 67: 2, 69: 3, 71: 4, 72: 5 } },
        task: { kind: 'sequence', notes: [60, 62, 64, 65, 67, 69, 71, 72, 71, 69, 67, 65, 64, 62, 60], fingers: [1, 2, 3, 1, 2, 3, 4, 5, 4, 3, 2, 1, 3, 2, 1], say: 'C major scale, up and down, right hand' },
      },
      {
        title: 'G major and the key signature',
        body: [
          'Start the same pattern on G and the seventh step must be F♯, a black key, to keep the half step in the right place.',
          'Instead of writing a sharp on every F, music in G major puts one sharp at the start of each line: the key signature. Every F is then played as F♯.',
        ],
        figure: { kind: 'staff', clef: 'treble', fifths: 1, notes: [67, 69, 71, 72, 74, 76, 78, 79].map((m, i) => ({ midi: m, at: i * 0.62 })), caption: 'G major: one sharp, F♯.' },
        task: { kind: 'sequence', notes: [67, 69, 71, 72, 74, 76, 78, 79], fingers: [1, 2, 3, 1, 2, 3, 4, 5], say: 'G major scale, up, right hand' },
      },
    ],
  },
  minorScales,
  {
    id: 'chords',
    part: 'Harmony',
    title: 'Chords',
    blurb: 'Triads, major and minor, and the three chords behind a great deal of music.',
    steps: [
      {
        title: 'Three notes together',
        body: [
          'Notes played together make a chord. The basic chord is a triad: a root, the note a third above it and the note a fifth above it. On white keys that means every other key: C, E, G.',
        ],
        figure: { kind: 'keys', from: 60, to: 71, labels: 'white', marks: marks([60, 64, 67]), fingers: { 60: 1, 64: 3, 67: 5 } },
        task: { kind: 'chord', pcs: [0, 4, 7], name: 'C major', say: 'Hold C, E and G together (fingers 1 3 5)' },
        demo: [[60, 64, 67]],
      },
      {
        title: 'Major and minor',
        body: [
          'Lower the middle note by a half step and the chord turns minor: C, E♭, G. Major chords tend to sound bright and settled; minor chords darker. Listen, then play C minor.',
        ],
        figure: { kind: 'keys', from: 60, to: 71, labels: 'white', marks: marks([60, 63, 67]), fingers: { 60: 1, 63: 3, 67: 5 } },
        task: { kind: 'chord', pcs: [0, 3, 7], name: 'C minor', say: 'Hold C, E♭ and G together' },
        demo: [[60, 64, 67], [], [60, 63, 67], []],
        demoBpm: 60,
      },
      {
        title: 'F major and G major',
        body: [
          'The same shape on F gives F A C; on G it gives G B D. With C, these are the I, IV and V chords of C major (counted from the scale step they start on). They carry a great deal of music, from hymns to rock.',
        ],
        figure: { kind: 'keys', from: 60, to: 76, labels: 'white', marks: marks([65, 69, 72]) },
        task: { kind: 'chord', pcs: [5, 9, 0], name: 'F major', say: 'Hold F, A and C together' },
      },
      {
        title: 'G major',
        body: ['And the V chord: G, B, D.'],
        figure: { kind: 'keys', from: 60, to: 76, labels: 'white', marks: marks([67, 71, 74]) },
        task: { kind: 'chord', pcs: [7, 11, 2], name: 'G major', say: 'Hold G, B and D together' },
        demo: [[60, 64, 67], [60, 65, 69], [59, 62, 67], [60, 64, 67]],
        demoBpm: 66,
      },
    ],
  },
  inversions,
  {
    id: 'dynamics',
    part: 'Expression',
    title: 'Loud and soft',
    blurb: 'Dynamics: how hard you play, and the marks that ask for it.',
    steps: [
      {
        title: 'Dynamics',
        body: [
          'How fast a key goes down sets how loud it sounds. Music marks loudness with Italian words, shortened: pp (pianissimo, very soft), p (piano, soft), mp, mf (mezzo, half), f (forte, loud), ff (fortissimo, very loud).',
          'The touch meter in this app shows which level you just played.',
        ],
        figure: { kind: 'dynamics' },
      },
      {
        title: 'Soft',
        body: ['Play three notes softly: p or softer. Let the finger sink slowly into the key.'],
        task: { kind: 'velocity', lo: 1, hi: 56, count: 3, level: 'p', say: 'Three notes at p or softer' },
      },
      {
        title: 'Loud',
        body: ['Now three loud notes: f or louder. Drop the weight of the arm; do not hit with a stiff finger.'],
        task: { kind: 'velocity', lo: 88, hi: 127, count: 3, level: 'f', say: 'Three notes at f or louder' },
      },
      {
        title: 'In the middle',
        body: ['The hardest one: three notes at mf, moderately loud. Aim for the middle of your range.'],
        task: { kind: 'velocity', lo: 72, hi: 87, count: 3, level: 'mf', say: 'Three notes at mf' },
        hint: 'If it keeps coming out too loud, play from closer to the key.',
      },
    ],
  },
  {
    id: 'first-piece',
    part: 'Expression',
    title: 'Your first piece',
    blurb: 'Ode to Joy with one hand: five keys, and nothing you have not already played.',
    steps: [
      {
        title: 'How the highway works',
        body: [
          'In a song the notes come towards the keyboard down lanes, one lane for each key. Play each note as it reaches the double bar line. Filled notes are for the right hand, open notes for the left.',
          'For now every note waits at the line until you play it, so there is no hurry. The small number beside a note is the finger to use. The staff above shows the same notes as printed music; you can ignore it until you have learned to read it.',
        ],
      },
      {
        title: 'The first line',
        body: [
          'Right hand in C position again: thumb on middle C, one finger to a key. Beethoven\'s tune starts on E, under your middle finger, and walks up and down from there. Play the line through twice without a wrong key.',
        ],
        figure: { kind: 'keys', from: 57, to: 69, labels: 'white', marks: marks(whites(60, 67)), fingers: { 60: 1, 62: 2, 64: 3, 65: 4, 67: 5 } },
        listen: { songId: 'ode-to-joy', phrases: [0, 0], hands: 'R' },
        task: { kind: 'song', songId: 'ode-to-joy', hands: 'R', speed: 0.7, phrases: [0, 0], passes: 2, say: 'The first four bars, right hand' },
      },
      {
        title: 'Ode to Joy, right hand',
        body: [
          'Now the whole tune. It stays in the same five keys, apart from one low G at the end of the middle section: reach the thumb down for it. Each note still waits for you.',
        ],
        task: { kind: 'song', songId: 'ode-to-joy', hands: 'R', speed: 0.75, say: 'Open Ode to Joy (right hand, note by note)' },
      },
    ],
  },
];

/**
 * The whole course, in order. Tunes come first and theory when a tune needs it: a lesson that names an idea is
 * followed, as soon as it can be, by a piece that uses it.
 */
const ORDER: [string, string[]][] = [
  ['First tunes', ['keyboard', 'alphabet', 'hands', 'first-piece', 'two-hands']],
  ['Time and reading', ['beat', 'values', 'piece-twinkle', 'rests', 'staff', 'intervals', 'piece-mary-lamb', 'piece-frere-jacques', 'accidentals', 'dynamics']],
  ['Keys and chords', ['scales', 'chords', 'piece-the-saints', 'piece-amazing-grace', 'minor-scales', 'piece-uskudar', 'inversions', 'piece-paper-boats']],
  ['Pieces', [
    'piece-night-train', 'piece-hanon-1', 'piece-amber-hour', 'piece-minuet', 'piece-fur-elise', 'piece-prelude-c', 'piece-salt-air', 'piece-chopin-e-minor',
    'piece-brass-tacks', 'piece-happy-farmer', 'piece-gymnopedie', 'piece-k545', 'piece-opening-night',
  ]],
  ['Improvising', ['improv-first-solo', 'improv-blues']],
];
const ALL: Lesson[] = [...BASICS, ...TUNE_LESSONS, ...PIECES];
export const COURSE: Lesson[] = ORDER.flatMap(([part, ids]) =>
  ids.map((id) => {
    const lesson = ALL.find((l) => l.id === id);
    if (!lesson) throw new Error(`No lesson ${id}`);
    return { ...lesson, part };
  }),
);
/** Lessons written but left out of the order (a test keeps this empty). */
export const UNLISTED = ALL.filter((l) => !COURSE.some((c) => c.id === l.id)).map((l) => l.id);

/** The lesson that teaches a piece from the library, if there is one. */
export const lessonForSong = (songId: string): Lesson | undefined =>
  COURSE.find((l) => l.steps.some((s) => (s.task?.kind === 'song' && s.task.songId === songId) || s.listen?.songId === songId));

/** Short definitions for every term the course and the app use. */
export const GLOSSARY: { term: string; def: string }[] = [
  { term: 'Accidental', def: 'A sharp, flat or natural written before a note. It lasts to the end of the bar.' },
  { term: 'Bar', def: 'A group of beats between two vertical lines on the staff. Also called a measure.' },
  { term: 'Beat', def: 'The steady pulse of the music, the one you tap your foot to.' },
  { term: 'BPM', def: 'Beats per minute: the tempo. 60 BPM is one beat a second.' },
  { term: 'Chord', def: 'Three or more notes played together.' },
  { term: 'Clef', def: 'The sign at the start of a staff that fixes which line is which note. Treble (G) clef and bass (F) clef.' },
  { term: 'Dynamics', def: 'How loud or soft to play: pp, p, mp, mf, f, ff.' },
  { term: 'Fingering', def: 'Which finger plays a note: 1 thumb, 2 index, 3 middle, 4 ring, 5 little finger.' },
  { term: 'Flat (♭)', def: 'Lowers a note by a half step.' },
  { term: 'Grand staff', def: 'Treble and bass staves joined by a brace: the way piano music is written.' },
  { term: 'Half step', def: 'The distance from one key to the very next. Also called a semitone.' },
  { term: 'Interval', def: 'The distance between two notes. Count both letters, so C to E is a third.' },
  { term: 'Inversion', def: 'A chord with a note other than its root at the bottom. E G C is the first inversion of C major.' },
  { term: 'Key', def: 'The scale a piece is built on, named after its home note: C major, A minor.' },
  { term: 'Key signature', def: 'Sharps or flats at the start of each line that apply to every bar.' },
  { term: 'Ledger line', def: 'A short extra line for notes above or below the staff, such as middle C.' },
  { term: 'Major / minor', def: 'The two main kinds of scale and chord. Major tends to sound bright, minor darker.' },
  { term: 'Middle C', def: 'The C nearest the middle of the piano, written C4.' },
  { term: 'Natural (♮)', def: 'Cancels a sharp or flat.' },
  { term: 'Offbeat', def: 'The point halfway between two beats when you count one-and, two-and.' },
  { term: 'Octave', def: 'From one note to the next with the same letter, eight white keys apart. They sound alike.' },
  { term: 'Phrase', def: 'A musical sentence. Cadenza levels up each phrase on its own.' },
  { term: 'Pickup', def: 'One or a few notes before the first full bar. The incomplete bar is numbered 0.' },
  { term: 'Rest', def: 'A sign that tells you how long to stay silent while the beat continues.' },
  { term: 'Riff Repeater', def: 'Loops a phrase and lets you slow it down, then speeds it back up as you get it.' },
  { term: 'Root', def: 'The note a chord is named after. The root of C major is C, even when E or G is lowest.' },
  { term: 'Scale', def: 'A set of notes in step order, such as C D E F G A B C.' },
  { term: 'Sharp (♯)', def: 'Raises a note by a half step.' },
  { term: 'Staff', def: 'The five lines music is written on.' },
  { term: 'Tempo', def: 'How fast the beat goes.' },
  { term: 'Time signature', def: 'Two numbers at the start: beats per bar on top, the note that gets a beat below.' },
  { term: 'Triad', def: 'A three-note chord: root, third and fifth.' },
  { term: 'Whole step', def: 'Two half steps, such as C to D.' },
];
