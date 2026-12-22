// Pieces: the course's second half. Each lesson takes one piece from the library apart the way a teacher would:
// what it is and how it sounds, the one idea of theory it is built on, its first phrase note by note with the
// fingering, then the piece itself note by note, looped on those bars until two clean passes, one hand and then both.
//
// Fingerings are the usual teaching ones, written out here rather than computed. MIDI: middle C (C4) is 60.

import type { Lesson, Mark } from './course';
import { SONGBOOK_LESSONS } from './songbook';

const marks = (keys: number[], m: Mark = 'target'): Record<number, Mark> => Object.fromEntries(keys.map((k) => [k, m]));

export const PIECES: Lesson[] = [
  ...SONGBOOK_LESSONS,
  {
    id: 'piece-minuet',
    part: 'Pieces',
    title: 'Minuet in G',
    blurb: 'A dance in three, one sharp in the key signature, and the right hand in two positions.',
    steps: [
      {
        title: 'A dance in three',
        body: [
          'A minuet is a dance with three beats in every bar: one strong, two light. Count "one two three, one two three" and you have its swing.',
          'This one comes from a notebook of keyboard pieces Bach kept for his wife Anna Magdalena in 1725. For two centuries it was called Bach\'s; it was written by Christian Petzold. Press Hear it for the first four bars.',
        ],
        figure: { kind: 'staff', clef: 'treble', fifths: 1, time: [3, 4], notes: [74, 67, 69, 71, 72, 74, 67, 67].map((midi, at) => ({ midi, at })), caption: 'Bars 1 and 2, right hand. The 3/4 means three quarter-note beats in each bar.' },
        listen: { songId: 'bach-minuet-g', phrases: [0, 0] },
      },
      {
        title: 'One sharp: every F is F♯',
        body: [
          'The sharp sitting on the top line right after the clef is the key signature. It turns every F in the piece into F♯, the black key just above F, although no sharp is printed next to the notes themselves.',
          'One sharp means G major: G is home, the note the piece settles on. Read these notes and watch for the F.',
        ],
        task: { kind: 'read', clef: 'treble', notes: [67, 71, 74, 78, 72, 79], fifths: 1, say: 'Play each note; an F here means F♯' },
        hint: 'The note on the top line is F, and the key signature makes it F♯: the black key between F and G.',
      },
      {
        title: 'Five fingers on G',
        body: [
          'Put your right thumb on G4, the G just above middle C, and the other fingers on A, B, C and D, one finger to a key.',
          'Bar 1 starts with the little finger on D, drops to the thumb on G and climbs back up through all five fingers. Bar 2 lands on D again and the thumb plays G twice.',
        ],
        figure: { kind: 'keys', from: 64, to: 81, labels: 'white', marks: marks([67, 69, 71, 72, 74]), fingers: { 67: 1, 69: 2, 71: 3, 72: 4, 74: 5 } },
        task: { kind: 'sequence', notes: [74, 67, 69, 71, 72, 74, 67, 67], fingers: [5, 1, 2, 3, 4, 5, 1, 1], say: 'D, G A B C, D, G, G' },
      },
      {
        title: 'Bars 3 and 4: the hand moves',
        body: [
          'Now the thumb moves up to C5. Play E with the middle finger, then C D E F♯ G climb from the thumb to the little finger, and the thumb jumps back down to G4 for the last two notes.',
        ],
        figure: { kind: 'keys', from: 64, to: 81, labels: 'white', marks: marks([72, 74, 76, 78, 79]), fingers: { 72: 1, 74: 2, 76: 3, 78: 4, 79: 5 } },
        task: { kind: 'sequence', notes: [76, 72, 74, 76, 78, 79, 67, 67], fingers: [3, 1, 2, 3, 4, 5, 1, 1], say: 'E, C D E F♯, G, G, G' },
        hint: 'F♯ is the black key between F and G.',
      },
      {
        title: 'Feel the three',
        body: [
          'Tap the rhythm of bars 1 and 2 on any key: a quarter and four eighths, then three quarters. The clicks count three to a bar, the first of each bar higher.',
        ],
        figure: { kind: 'rhythm', pattern: [0, 1, 1.5, 2, 2.5, 3, 4, 5], beats: 6, caption: 'Bar 1: one, two-and, three-and. Bar 2: one, two, three.' },
        task: { kind: 'rhythm', bpm: 76, beats: 6, meter: 3, pattern: [0, 1, 1.5, 2, 2.5, 3, 4, 5], repeats: 2, say: 'Tap bars 1 and 2 on the clicks, twice' },
      },
      {
        title: 'Right hand, in the piece',
        body: [
          'Now in the piece itself, in Note by note: every note waits at the line until you play it. It loops the first eight bars until you have played them cleanly twice, then brings you back here.',
        ],
        task: { kind: 'song', songId: 'bach-minuet-g', hands: 'R', speed: 0.8, phrases: [0, 1], passes: 2, say: 'Practise bars 1 to 8, right hand' },
      },
      {
        title: 'The left hand',
        body: [
          'The left hand opens with a chord: G, B and D together, the G major chord, then A on the third beat. After that it holds one long note in each bar, all three beats: B, C, B.',
          'Hold the opening chord with fingers 5, 3 and 1.',
        ],
        figure: { kind: 'staff', clef: 'bass', fifths: 1, time: [3, 4], notes: [{ midi: 55, at: 0 }, { midi: 59, at: 0 }, { midi: 62, at: 0 }, { midi: 57, at: 1 }, { midi: 59, at: 2 }, { midi: 60, at: 3 }, { midi: 59, at: 4 }], caption: 'Left hand, bars 1 to 4.' },
        task: { kind: 'chord', pcs: [7, 11, 2], name: 'G major', say: 'Hold G3, B3 and D4 together' },
      },
      {
        title: 'Left hand, in the piece',
        body: ['The same eight bars with the left hand. Let each long note ring for its full three beats.'],
        task: { kind: 'song', songId: 'bach-minuet-g', hands: 'L', speed: 0.8, phrases: [0, 1], passes: 2, say: 'Practise bars 1 to 8, left hand' },
      },
      {
        title: 'Both hands',
        body: [
          'Hands together, slower. The left hand\'s long notes leave the right hand free: play the chord on beat one with the right hand\'s D, then let it ring under the melody.',
        ],
        task: { kind: 'song', songId: 'bach-minuet-g', hands: 'both', speed: 0.65, phrases: [0, 1], passes: 2, say: 'Bars 1 to 8, both hands' },
      },
    ],
  },
  {
    id: 'piece-fur-elise',
    part: 'Pieces',
    title: 'Für Elise',
    blurb: 'A pickup, a half-step rocking between E and D♯, and broken chords in the left hand.',
    steps: [
      {
        title: 'For Elise',
        body: [
          'Beethoven wrote it in 1810; it was found and printed forty years after his death, and nobody is sure who Elise was. You will learn the theme, the part everybody knows.',
          'It is in A minor, which has no sharps or flats in its key signature; the sharps it needs are written in front of the notes. Press Hear it.',
        ],
        figure: { kind: 'staff', clef: 'treble', minor: true, time: [3, 8], notes: [76, 75, 76, 75, 76, 71, 74, 72, 69].map((midi, at) => ({ midi, at })), caption: 'The opening, run together without bar lines. A written ♯ holds to the end of its bar.' },
        listen: { songId: 'fur-elise', phrases: [0, 0] },
      },
      {
        title: 'It starts before bar 1',
        body: [
          'The first two notes, E and D♯, are a pickup: they come before the first full bar, the way "and" comes before "one". Cadenza numbers that short bar 0.',
          'The time signature 3/8 means three eighth notes in each bar, counted lightly, almost in one.',
        ],
        figure: { kind: 'keys', from: 69, to: 77, labels: { 75: 'D♯', 76: 'E', 71: 'B', 74: 'D', 72: 'C', 69: 'A' }, marks: marks([75, 76]), fingers: { 75: 4, 76: 5 } },
      },
      {
        title: 'The half-step rocking',
        body: [
          'E and D♯ are neighbours, a half step apart: a white key and the black key just to its left. Rock between them with fingers 5 and 4, then come down: B with 2, D with 4, C with 3, A with the thumb.',
        ],
        figure: { kind: 'keys', from: 67, to: 77, labels: 'white', marks: marks([69, 71, 72, 74, 75, 76]), fingers: { 69: 1, 71: 2, 72: 3, 74: 4, 76: 5 } },
        task: { kind: 'sequence', notes: [76, 75, 76, 75, 76, 71, 74, 72, 69], fingers: [5, 4, 5, 4, 5, 2, 4, 3, 1], say: 'E D♯ E D♯ E, B D C, A' },
        hint: 'D♯ is the black key just to the left of E.',
      },
      {
        title: 'The answer',
        body: [
          'After the A, the right hand answers with two short climbs that lead back to the rocking: C E A B, then E G♯ B C. The thumb takes the first note of each.',
          'G♯ is the leading note of A minor: a half step below A, it leans towards home.',
        ],
        figure: { kind: 'keys', from: 59, to: 74, labels: 'white', marks: marks([60, 64, 68, 69, 71, 72]) },
        task: { kind: 'sequence', notes: [60, 64, 69, 71, 64, 68, 71, 72], fingers: [1, 2, 4, 5, 1, 2, 4, 5], say: 'C E A B, then E G♯ B C' },
        hint: 'G♯ is the black key just to the right of G.',
      },
      {
        title: 'Right hand, in the piece',
        body: ['Note by note, the opening phrase on a loop, until two clean passes.'],
        task: { kind: 'song', songId: 'fur-elise', hands: 'R', speed: 0.75, phrases: [0, 0], passes: 2, say: 'Practise the opening, right hand' },
      },
      {
        title: 'The left hand',
        body: [
          'The left hand plays broken chords in the gaps of the melody: A E A with fingers 5, 2, 1 (the A minor chord), then E E G♯ (E major), then A E A again. Its notes come exactly where the right hand rests, so the two hands take turns.',
        ],
        figure: { kind: 'keys', from: 38, to: 59, labels: 'white', marks: marks([40, 45, 52, 56, 57]), fingers: { 40: 5, 45: 5, 52: 2, 56: 1, 57: 1 } },
        task: { kind: 'sequence', notes: [45, 52, 57, 40, 52, 56, 45, 52, 57], fingers: [5, 2, 1, 5, 2, 1, 5, 2, 1], say: 'A E A, E E G♯, A E A' },
      },
      {
        title: 'Hands together',
        body: [
          'Together, slowly: right, left, right, the melody handing over to the broken chords and back. The whole theme loops until two clean passes.',
        ],
        task: { kind: 'song', songId: 'fur-elise', hands: 'both', speed: 0.6, phrases: [0, 1], passes: 2, say: 'The theme, both hands, slowly' },
      },
    ],
  },
  {
    id: 'piece-prelude-c',
    part: 'Pieces',
    title: 'Prelude in C',
    blurb: 'Every bar is one chord broken into a pattern: learn the shapes first, then ripple them.',
    steps: [
      {
        title: 'One chord in every bar',
        body: [
          'Bach wrote this prelude in 1722 as the first piece of The Well-Tempered Clavier. Every bar is a single chord played as a pattern: two low notes in the left hand, three rippling in the right, and the half bar played twice.',
          'The trick is to know the chord before you play the pattern. Hear the first four bars.',
        ],
        figure: {
          kind: 'staff',
          clef: 'grand',
          time: [4, 4],
          notes: [[60, 64, 67, 72, 76], [60, 62, 69, 74, 77], [59, 62, 67, 74, 77], [60, 64, 67, 72, 76]].flatMap((ch, at) => ch.map((midi, k) => ({ midi, at, bass: k < 2 }))),
          caption: 'The chords of bars 1 to 4 as blocks: the left hand\'s two notes on the lower staff, the right hand\'s three on the upper.',
        },
        listen: { songId: 'prelude-in-c', phrases: [0, 1] },
      },
      {
        title: 'Bar 1: C major',
        body: [
          'Hold all five notes of bar 1 together: left hand C4 and E4, right hand G4, C5 and E5. That is the C major chord, C E G, spread across two hands.',
        ],
        figure: { kind: 'keys', from: 57, to: 79, labels: 'c', marks: marks([60, 64, 67, 72, 76]), caption: 'Left hand: C and E. Right hand: G, C and E.' },
        task: { kind: 'chord', pcs: [0, 4, 7], name: 'C major', say: 'Hold C4 E4 G4 C5 E5' },
      },
      {
        title: 'Bar 2: every finger moves a little',
        body: [
          'In bar 2 the low C stays and E steps down to D; in the right hand G, C and E each step up, to A, D and F. Bach changes chord by moving each finger as little as possible.',
          'This chord is D minor with a seventh, C, in the bass, written Dm7/C.',
        ],
        figure: { kind: 'keys', from: 57, to: 79, labels: 'c', marks: marks([60, 62, 69, 74, 77]) },
        task: { kind: 'chord', pcs: [0, 2, 5, 9], name: 'Dm7/C', say: 'Hold C4 D4 A4 D5 F5' },
      },
      {
        title: 'Bar 3: G7, then home',
        body: [
          'Bar 3 moves the bass down from C to B and the A down to G: B D G D F, a G7 chord with B at the bottom. G7 pulls towards C, and bar 4 comes home to C major.',
          'That pull, G7 to C, is the strongest move in Western harmony: the dominant going home to the tonic.',
        ],
        figure: { kind: 'keys', from: 55, to: 79, labels: 'c', marks: marks([59, 62, 67, 74, 77]) },
        task: { kind: 'chord', pcs: [11, 2, 7, 5], name: 'G7/B', say: 'Hold B3 D4 G4 D5 F5' },
      },
      {
        title: 'Break it',
        body: [
          'Now ripple bar 1 the way it is written: C E with the left hand, G C E with the right, then G C E again. Keep the left-hand notes held down while the right hand plays.',
        ],
        figure: { kind: 'keys', from: 57, to: 79, labels: 'c', marks: marks([60, 64, 67, 72, 76]) },
        task: { kind: 'sequence', notes: [60, 64, 67, 72, 76, 67, 72, 76], say: 'C E, G C E, G C E' },
      },
      {
        title: 'In the piece',
        body: [
          'Bars 1 to 4, note by note, both hands. Before each bar, find the chord shape with both hands, then ripple it.',
        ],
        task: { kind: 'song', songId: 'prelude-in-c', hands: 'both', speed: 0.6, phrases: [0, 1], passes: 2, say: 'Bars 1 to 4, both hands' },
      },
    ],
  },
  {
    id: 'piece-chopin-e-minor',
    part: 'Pieces',
    title: 'Prelude in E minor',
    blurb: 'Chopin\'s chords that sink a half step at a time under a melody of two notes.',
    steps: [
      {
        title: 'Sinking chords',
        body: [
          'Chopin finished his 24 Preludes in 1839, one in every major and minor key. This one, in E minor, was played at his funeral.',
          'The right hand sings a melody that hardly moves, B and C, while the left hand repeats soft chords that sink one note at a time. Hear the opening.',
        ],
        figure: {
          kind: 'staff',
          clef: 'bass',
          fifths: 1,
          minor: true,
          notes: [[55, 59, 64], [54, 57, 64], [54, 57, 63], [53, 57, 63], [53, 57, 62]].flatMap((ch, at) => ch.map((midi) => ({ midi, at }))),
          caption: 'The first five left-hand chords. Each time one note slides down a half step.',
        },
        listen: { songId: 'chopin-prelude-4', phrases: [0, 1] },
      },
      {
        title: 'The first chord',
        body: [
          'Left hand G3, B3 and E4: the E minor chord with G at the bottom. One sharp in the key signature, F♯, the same as G major: E minor is its relative minor.',
        ],
        figure: { kind: 'keys', from: 52, to: 66, labels: 'white', marks: marks([55, 59, 64]) },
        task: { kind: 'chord', pcs: [7, 11, 4], name: 'E minor', say: 'Hold G3, B3 and E4' },
      },
      {
        title: 'Slide two notes down',
        body: [
          'Keep E on top and move the two lower notes down a half step: G to F♯, B to A. Nothing jumps; each finger slides to the next key. Moving voices this way is called voice leading.',
        ],
        figure: { kind: 'keys', from: 52, to: 66, labels: 'white', marks: marks([54, 57, 64]) },
        task: { kind: 'chord', pcs: [6, 9, 4], name: 'F♯ A E', say: 'Hold F♯3, A3 and E4' },
        hint: 'From G B E: G slides down to F♯, B down to A, E stays.',
      },
      {
        title: 'Now the top',
        body: ['Then the top note slides: E down to D♯, a black key. The other two stay.'],
        figure: { kind: 'keys', from: 52, to: 66, labels: 'white', marks: marks([54, 57, 63]) },
        task: { kind: 'chord', pcs: [6, 9, 3], name: 'F♯ A D♯', say: 'Hold F♯3, A3 and D♯4' },
      },
      {
        title: 'And the bottom: F natural',
        body: [
          'Then the bottom note: F♯ down to F. In the score a natural sign (♮) cancels the sharp from the key signature for the rest of the bar. The whole left hand of the prelude goes on like this, one half step at a time.',
        ],
        figure: { kind: 'keys', from: 52, to: 66, labels: 'white', marks: marks([53, 57, 63]) },
        task: { kind: 'chord', pcs: [5, 9, 3], name: 'F A D♯', say: 'Hold F3, A3 and D♯4' },
      },
      {
        title: 'The melody',
        body: [
          'Right hand: B4 with the fourth finger and C5 with the fifth, a half step apart. The first line of the melody lives on those two keys and only falls to B♭ at the end.',
        ],
        figure: { kind: 'keys', from: 67, to: 74, labels: 'white', marks: marks([70, 71, 72]), fingers: { 70: 3, 71: 4, 72: 5 } },
        task: { kind: 'sequence', notes: [71, 71, 72, 71, 72, 71, 72, 71, 70], fingers: [4, 4, 5, 4, 5, 4, 5, 4, 3], say: 'B B C B C B C B B♭' },
      },
      {
        title: 'Left hand, in the piece',
        body: ['The left hand alone first: soft, even eighth notes, sliding from chord to chord. Note by note loops the opening until two clean passes.'],
        task: { kind: 'song', songId: 'chopin-prelude-4', hands: 'L', speed: 0.75, phrases: [0, 1], passes: 2, say: 'The opening, left hand' },
      },
      {
        title: 'Both hands',
        body: ['Now with the melody on top, slowly. Play the chords softer than the melody so it sings over them.'],
        task: { kind: 'song', songId: 'chopin-prelude-4', hands: 'both', speed: 0.6, phrases: [0, 1], passes: 2, say: 'The opening, both hands' },
      },
    ],
  },
  {
    id: 'piece-brass-tacks',
    part: 'Pieces',
    title: 'Brass Tacks: a blues',
    blurb: 'Swing eighths, blue notes, and the two notes a jazz left hand plays: the third and the seventh.',
    steps: [
      {
        title: 'Twelve bars',
        body: [
          'Brass Tacks is a twelve-bar blues in F, written for Cadenza. A blues is built on three chords, all sevenths: F7, the home chord, and B♭7 and C7, built on the fourth and fifth notes of the F scale. Jazz and rock have used its twelve-bar pattern for a hundred years; this one adds a few jazz passing chords, such as Gm7 before C7.',
          'Hear the first four bars, both hands. In the piece the band adds bass and drums.',
        ],
        listen: { songId: 'brass-tacks', phrases: [0, 0] },
      },
      {
        title: 'Swing',
        body: [
          'In swing the eighth notes are uneven: the one on the beat is long and the one after it, the "and", comes late, two thirds of the way to the next beat. Say "doo-ba doo-ba".',
          'The tune starts on the "and" before beat two. Tap its first bar on the clicks.',
        ],
        figure: { kind: 'rhythm', pattern: [0.67, 1, 1.67, 2, 3], beats: 4, caption: 'And-two, and-three, four. The "and" sits late, on the last third of the beat.' },
        task: { kind: 'rhythm', bpm: 96, beats: 4, pattern: [0.67, 1, 1.67, 2, 3], repeats: 2, say: 'Tap the swung rhythm, twice' },
      },
      {
        title: 'Shells: the third and the seventh',
        body: [
          'A jazz pianist\'s left hand often plays just two notes of each chord: its third and its seventh. Those two decide whether the chord is major, minor or a dominant seventh; the bass plays the root.',
          'For F7 the third is A and the seventh is E♭.',
        ],
        figure: { kind: 'keys', from: 48, to: 60, labels: { 51: 'E♭', 57: 'A', 53: 'F' }, marks: marks([51, 57]), caption: 'F7 = F A C E♭. The shell keeps A and E♭.' },
        task: { kind: 'chord', pcs: [3, 9], name: 'F7 shell', say: 'Hold E♭3 and A3' },
      },
      {
        title: 'To B♭7: a half step each',
        body: [
          'B♭7\'s third is D and its seventh A♭. From the F7 shell each finger moves down a half step: E♭ to D, A to A♭. That smooth move is why pianists voice chords in shells.',
        ],
        figure: { kind: 'keys', from: 48, to: 60, labels: { 50: 'D', 56: 'A♭' }, marks: marks([50, 56]) },
        task: { kind: 'chord', pcs: [2, 8], name: 'B♭7 shell', say: 'Hold D3 and A♭3' },
      },
      {
        title: 'Blue notes',
        body: [
          'The riff: C D F E♭ C, then D C♯ C A♭ F. E♭ and A♭ are blue notes, the flattened seventh and third of F that give the blues its bite. C♯ is a passing note sliding into C.',
        ],
        figure: { kind: 'keys', from: 64, to: 79, labels: 'white', marks: marks([65, 68, 72, 73, 74, 75, 77]), fingers: { 65: 1, 68: 2, 74: 3, 75: 4, 77: 5 } },
        task: { kind: 'sequence', notes: [72, 74, 77, 75, 72, 74, 73, 72, 68, 65], fingers: [2, 3, 5, 4, 2, 3, 2, 1, 2, 1], say: 'C D F E♭ C, D C♯ C A♭ F' },
      },
      {
        title: 'Right hand, with the band',
        body: ['The riff, note by note, looped until two clean passes. The highway is already swung: play each note when it reaches the line.'],
        task: { kind: 'song', songId: 'brass-tacks', hands: 'R', speed: 0.75, phrases: [0, 0], passes: 2, say: 'The riff, right hand' },
      },
      {
        title: 'Both hands',
        body: ['Shells under the riff, both hands, the first eight bars. The left hand plays each shell twice a bar, on beat one and late on the "and" of two: the Charleston rhythm.'],
        task: { kind: 'song', songId: 'brass-tacks', hands: 'both', speed: 0.7, phrases: [0, 1], passes: 2, say: 'Bars 1 to 8, both hands' },
      },
    ],
  },
  {
    id: 'piece-happy-farmer',
    part: 'Pieces',
    title: 'The Happy Farmer',
    blurb: 'The tune goes to the left hand; the right hand answers with soft chords.',
    steps: [
      {
        title: 'A tune in the bass',
        body: [
          'Schumann wrote his Album for the Young in 1848 for his daughters. In The Happy Farmer the melody is in the left hand, and the right hand plays short chords in the gaps.',
          'The trick is balance: the left hand sings, louder; the right hand stays light. Hear the first phrase.',
        ],
        figure: { kind: 'staff', clef: 'bass', fifths: -1, time: [4, 4], notes: [48, 53, 57, 60, 53, 58, 62, 65].map((midi, at) => ({ midi, at })), caption: 'The left hand\'s tune: a pickup C, then up the F major chord and on to B♭.' },
        listen: { songId: 'schumann-happy-farmer', phrases: [0, 0] },
      },
      {
        title: 'One flat: B♭',
        body: ['F major has one flat in its key signature: every B is B♭. The tune climbs F A C, then from B♭ up to F.'],
        figure: { kind: 'keys', from: 45, to: 67, labels: 'white', marks: marks([48, 53, 57, 58, 60, 62, 65]), fingers: { 48: 5, 53: 3, 57: 2, 60: 1, 58: 3, 62: 2, 65: 1 } },
        task: { kind: 'sequence', notes: [48, 53, 57, 60, 53, 58, 62, 65, 62, 60], fingers: [5, 3, 2, 1, 5, 3, 2, 1, 2, 1], say: 'C, F A C, F B♭ D F, D C' },
        hint: 'B♭ is the black key just left of B.',
      },
      {
        title: 'Left hand, in the piece',
        body: ['The tune alone, note by note, looped on the first phrase. Play it strongly, mf or louder.'],
        task: { kind: 'song', songId: 'schumann-happy-farmer', hands: 'L', speed: 0.8, phrases: [0, 0], passes: 2, say: 'The tune, left hand' },
      },
      {
        title: 'The chords on top',
        body: [
          'The right hand plays three-note chords on the off-beats: C F A, then F A C, a little higher. Keep them short and soft, like a guitar strumming behind a singer.',
        ],
        figure: { kind: 'keys', from: 57, to: 79, labels: 'white', marks: marks([60, 65, 69]) },
        task: { kind: 'chord', pcs: [0, 5, 9], name: 'F major', say: 'Hold C4, F4 and A4' },
      },
      {
        title: 'Both hands',
        body: ['Together, slowly. Listen for the tune under the chords: if the chords cover it, play them softer.'],
        task: { kind: 'song', songId: 'schumann-happy-farmer', hands: 'both', speed: 0.65, phrases: [0, 1], passes: 2, say: 'The first two phrases, both hands' },
      },
    ],
  },
  {
    id: 'piece-gymnopedie',
    part: 'Pieces',
    title: 'Gymnopédie No. 1',
    blurb: 'Satie\'s slow waltz: a left hand that swings from bass note to chord, and two seventh chords that rock.',
    steps: [
      {
        title: 'Slow and sorrowful',
        body: [
          'Erik Satie wrote the three Gymnopédies in Paris in 1888. The first opens with four bars of chords alone, rocking between two of them, before the tune floats in.',
          'Hear the opening.',
        ],
        figure: { kind: 'staff', clef: 'grand', fifths: 2, time: [3, 4], notes: [{ midi: 43, at: 0, bass: true }, { midi: 59, at: 1, bass: true }, { midi: 62, at: 1, bass: true }, { midi: 66, at: 1, bass: true }, { midi: 38, at: 2, bass: true }, { midi: 57, at: 3, bass: true }, { midi: 61, at: 3, bass: true }, { midi: 66, at: 3, bass: true }], caption: 'Bars 1 and 2: a low note on beat one, a chord on beat two, held.' },
        listen: { songId: 'satie-gymnopedie-1', phrases: [0, 1] },
      },
      {
        title: 'G major seventh',
        body: [
          'The first chord is G major with a seventh, F♯, on top: G B D F♯. A major seventh chord sounds soft and a little unresolved, which is the whole mood of the piece.',
        ],
        figure: { kind: 'keys', from: 41, to: 67, labels: 'white', marks: marks([43, 59, 62, 66]) },
        task: { kind: 'chord', pcs: [7, 11, 2, 6], name: 'Gmaj7', say: 'Hold G, B, D and F♯ (any octaves)' },
      },
      {
        title: 'D major seventh',
        body: ['The second chord is D major seventh: D F♯ A C♯. The left hand rocks between the two for the whole opening.'],
        figure: { kind: 'keys', from: 36, to: 67, labels: 'white', marks: marks([38, 57, 61, 66]) },
        task: { kind: 'chord', pcs: [2, 6, 9, 1], name: 'Dmaj7', say: 'Hold D, F♯, A and C♯' },
      },
      {
        title: 'The leap',
        body: [
          'In each bar the left hand plays the low note on one, then jumps up to the chord on two and holds it. Look at where you are going before you leave the bass note, and press the sustain pedal on each new bass note so nothing is cut short.',
        ],
        task: { kind: 'song', songId: 'satie-gymnopedie-1', hands: 'L', speed: 0.85, phrases: [0, 0], passes: 2, say: 'Bars 1 to 4, left hand' },
      },
      {
        title: 'The tune',
        body: ['The melody comes in at bar 5, high and slow: F♯ A G F♯ C♯ B C♯ D A. Let each note sing for its whole length.'],
        figure: { kind: 'keys', from: 67, to: 83, labels: 'white', marks: marks([69, 71, 73, 74, 78, 79, 81]) },
        task: { kind: 'sequence', notes: [78, 81, 79, 78, 73, 71, 73, 74, 69], fingers: [3, 5, 4, 3, 2, 1, 2, 3, 1], say: 'F♯ A G F♯, C♯ B C♯ D, A' },
      },
      {
        title: 'Both hands',
        body: ['The opening and the first phrase of the tune together, slowly. The tune floats; the left hand rocks underneath.'],
        task: { kind: 'song', songId: 'satie-gymnopedie-1', hands: 'both', speed: 0.8, phrases: [0, 1], passes: 2, say: 'Bars 1 to 12, both hands' },
      },
    ],
  },
  {
    id: 'piece-k545',
    part: 'Pieces',
    title: 'Mozart\'s Alberti bass',
    blurb: 'The sonata "for beginners": a tune over the broken chord that bears Domenico Alberti\'s name.',
    steps: [
      {
        title: 'Sonata facile',
        body: [
          'Mozart wrote this sonata in 1788 and called it a little sonata for beginners. It opens with a plain tune in C major over a left hand that never stops moving.',
          'Hear the first four bars.',
        ],
        listen: { songId: 'mozart-k545-1', phrases: [0, 0] },
      },
      {
        title: 'Low, high, middle, high',
        body: [
          'The left hand breaks the C major chord into four notes: C G E G, lowest, highest, middle, highest. That pattern is an Alberti bass. Keep it even and quiet, the thumb on G light every time.',
        ],
        figure: { kind: 'keys', from: 57, to: 72, labels: 'white', marks: marks([60, 64, 67]), fingers: { 60: 5, 64: 3, 67: 1 } },
        task: { kind: 'sequence', notes: [60, 67, 64, 67, 60, 67, 64, 67], fingers: [5, 1, 3, 1, 5, 1, 3, 1], say: 'C G E G, twice' },
      },
      {
        title: 'The chord changes, the pattern stays',
        body: ['In bar 2 the same shape moves to a G7 chord: D G F G, then back to C G E G. Only two notes move.'],
        task: { kind: 'sequence', notes: [62, 67, 65, 67, 60, 67, 64, 67], fingers: [4, 1, 2, 1, 5, 1, 3, 1], say: 'D G F G, then C G E G' },
      },
      {
        title: 'The tune',
        body: ['Right hand: C, E G, then B with a turn, C D C. Sing it in your head first.'],
        task: { kind: 'sequence', notes: [72, 76, 79, 71, 72, 74, 72], say: 'C E G, B, C D C' },
      },
      {
        title: 'Left hand, in the piece',
        body: ['The Alberti bass alone, looped on the first phrase: every eighth note the same length and the same loudness.'],
        task: { kind: 'song', songId: 'mozart-k545-1', hands: 'L', speed: 0.7, phrases: [0, 0], passes: 2, say: 'Bars 1 to 4, left hand' },
      },
      {
        title: 'Both hands',
        body: ['Together, slowly. The tune on top, the bass a shade softer underneath.'],
        task: { kind: 'song', songId: 'mozart-k545-1', hands: 'both', speed: 0.6, phrases: [0, 0], passes: 2, say: 'Bars 1 to 4, both hands' },
      },
    ],
  },
  {
    id: 'improv-first-solo',
    part: 'Improvising',
    title: 'Your first solo',
    blurb: 'Five notes that never clash, small ideas, space, and landing home. Then jam with the band.',
    steps: [
      {
        title: 'Make it up',
        body: [
          'Improvising is making music up as you play. Players do it inside a set of notes that fit the music, so nothing sounds wrong.',
          'The friendliest set is the A minor pentatonic: A C D E G, five white keys. Any of them, in any order, fits over the band.',
        ],
        figure: { kind: 'keys', from: 57, to: 81, labels: 'white', marks: marks([57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81]) },
        task: { kind: 'pcs', pcs: [9, 0, 2, 4, 7], count: 8, say: 'Play eight different keys, only A C D E G' },
        hint: 'Leave out B and F, and every black key.',
      },
      {
        title: 'A small idea',
        body: ['A solo is built from small ideas. Play three notes, A C D, then the same shape one step higher: C D E.'],
        task: { kind: 'sequence', notes: [69, 72, 74, 72, 74, 76], fingers: [1, 2, 3, 2, 3, 4], say: 'A C D, then C D E' },
      },
      {
        title: 'Leave space',
        body: ['Good solos breathe. Play a short phrase, then rest for a whole bar while the band answers. Tap this on any key: a bar of rhythm, a bar of silence.'],
        figure: { kind: 'rhythm', pattern: [0, 1, 1.5, 2.5], beats: 8, caption: 'One, two-and, three-and, then rest through bar 2.' },
        task: { kind: 'rhythm', bpm: 90, beats: 8, pattern: [0, 1, 1.5, 2.5], repeats: 2, say: 'Play a bar, rest a bar, twice' },
      },
      {
        title: 'Land on home',
        body: ['End a phrase on A, the home note, and it sounds finished. Walk down to it: E D C A.'],
        task: { kind: 'sequence', notes: [76, 74, 72, 69], fingers: [4, 3, 2, 1], say: 'E D C, A' },
      },
      {
        title: 'Jam with the band',
        body: [
          'Now with the band. The key with the filled mark is home (A); the keys with a blue rule are the notes of the chord the band is on: the safest places to land. Play small ideas, leave space, end on one of those. Press Esc to come back.',
        ],
        task: { kind: 'session', preset: { key: 9, scale: 'minPent', style: 'pop', bpm: 92, followChords: false, trade: false }, say: 'Jam in A minor pentatonic' },
      },
      {
        title: 'Trade with the band',
        body: [
          'Now take turns. The band\'s piano plays two bars; you answer in the next two. Copy its rhythm if you like, keep to the five notes, and end on a key with a blue rule. Each answer is read back to you.',
        ],
        task: { kind: 'session', preset: { key: 9, scale: 'minPent', style: 'pop', bpm: 88, followChords: false, trade: true }, say: 'Answer the band, two bars at a time' },
      },
    ],
  },
  {
    id: 'improv-blues',
    part: 'Improvising',
    title: 'The blues',
    blurb: 'One extra note that bends, swung eighths, the dominant seventh, and trading two bars with the band.',
    steps: [
      {
        title: 'The blue note',
        body: [
          'Add one note to the minor pentatonic, the E♭ between D and E, and you have the blues scale: A C D E♭ E G. That E♭ is the blue note: it rubs, and that rub is the sound of the blues.',
        ],
        figure: { kind: 'keys', from: 57, to: 81, labels: 'white', marks: marks([57, 60, 62, 63, 64, 67, 69, 72, 74, 75, 76, 79, 81]) },
        task: { kind: 'pcs', pcs: [9, 0, 2, 3, 4, 7], count: 6, say: 'Play all six notes of the A blues scale' },
        hint: 'E♭ is the black key between D and E.',
      },
      {
        title: 'Slide through it',
        body: ['Pianists cannot bend a string, so they slide: D, E♭, E in quick succession, landing on E.'],
        task: { kind: 'sequence', notes: [74, 75, 76], fingers: [2, 3, 4], say: 'D, E♭, E' },
      },
      {
        title: 'Swing',
        body: ['The blues swings: each "and" comes late, two thirds of the way through the beat. Tap it.'],
        figure: { kind: 'rhythm', pattern: [0, 0.67, 1, 1.67, 2, 3], beats: 4, caption: 'One-and, two-and, three, four: the "and" sits late.' },
        task: { kind: 'rhythm', bpm: 96, beats: 4, pattern: [0, 0.67, 1, 1.67, 2, 3], repeats: 2, say: 'Tap the swung rhythm, twice' },
      },
      {
        title: 'Major under minor',
        body: [
          'The band plays dominant seventh chords: A7 is A C♯ E G. The chord has C♯, your scale has C: in the blues the minor third of the melody rubs against the major third of the chord, on purpose.',
          'Land on A, E or G and you are always on the chord.',
        ],
        figure: { kind: 'keys', from: 55, to: 72, labels: { 57: 'A', 61: 'C♯', 64: 'E', 67: 'G' }, marks: marks([57, 61, 64, 67]) },
        task: { kind: 'chord', pcs: [9, 1, 4, 7], name: 'A7', say: 'Hold A7: A, C♯, E and G' },
      },
      {
        title: 'Trade with the band',
        body: [
          'A blues in A with brushes and an upright bass. The band\'s piano plays two bars, you answer two. Swing your eighths, use the blue note, land on A, E or G. Esc comes back here.',
        ],
        task: { kind: 'session', preset: { key: 9, scale: 'blues', style: 'swing', bpm: 100, drums: true, bass: true, pad: true, followChords: false, trade: true, voices: { kit: 'brushes', bass: 'upright', keys: 'rhodes', comp: 'none' } }, say: 'Trade two bars at a time' },
      },
    ],
  },
];
