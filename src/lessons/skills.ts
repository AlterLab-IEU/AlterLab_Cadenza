import type { Lesson, Step } from './course';

function rhythm(title: string, body: string, pattern: number[], rests: number[], say: string): Step {
  return {
    title, body: [body],
    task: { kind: 'rhythm', bpm: 60, beats: 4, pattern, rests, repeats: 2, say },
  };
}

export const rests: Lesson = {
  id: 'rests', part: 'Time', title: 'Rests and offbeats',
  blurb: 'Stay in time through silence, then play between the clicks.',
  steps: [
    rhythm('Count through the silence',
      'A rest is written silence. The two zigzag signs each last a beat. Tap on one and three. Lift your finger and say "rest" on two and four. Try Hear it before starting the clicks.',
      [0, 2], [1, 3], 'Tap 1 and 3 for two bars.'),
    rhythm('Let the first click go by',
      'This time the first beat is silent. Count all four beats out loud and tap only on two and four. Keep listening through the next downbeat.',
      [1, 3], [0, 2], 'Tap 2 and 4 for two bars.'),
    rhythm('Find the offbeat',
      'Split each beat in half. Say "one-and, two-and, three-and, four-and". Each small hooked rest takes the number. Play on every "and", halfway between the clicks.',
      [0.5, 1.5, 2.5, 3.5], [0, 1, 2, 3], 'Tap the four offbeats twice.'),
  ],
};

export const intervals: Lesson = {
  id: 'intervals', part: 'Reading', title: 'Reading by distance',
  blurb: 'Spot a step, a skip and a larger leap on either staff.',
  steps: [
    {
      title: 'Step to a neighbour',
      body: ['The distance between two notes is an interval. A step moves from a line to the next space or back again. Start on E, the bottom line of the treble staff. Follow the direction of each new note.'],
      task: { kind: 'read', clef: 'treble', notes: [64, 65, 67, 65, 64], say: 'Read five steps starting on E4.' },
      hint: 'Look one white key to the left or right of the last note.',
    },
    {
      title: 'Skip one white key',
      body: ['A third goes from one line to the next line, or from one space to the next space. Count both ends. C, D, E makes three letters. Start on middle C, on its short extra line.'],
      task: { kind: 'read', clef: 'treble', notes: [60, 64, 67, 64, 60, 62, 65, 69], say: 'Read the thirds and find the single step.' },
      hint: 'A skip leaves one white key untouched. The one step goes from C to D.',
    },
    {
      title: 'Take a fifth in the bass',
      body: ['Find C3 in the second space from the bottom. Skip past the next space to get to G3. That leap spans five letters. Watch for a smaller jump on the way home.'],
      task: { kind: 'read', clef: 'bass', notes: [48, 55, 52, 48, 50, 57, 53, 50], say: 'Read the left hand starting on C3.' },
      hint: 'The second group starts on D3. A fifth above D is A.',
    },
  ],
};

function minorRun(title: string, body: string, notes: number[], fingers: number[], say: string): Step {
  return {
    title, body: [body],
    figure: {
      kind: 'keys', from: 57, to: 69,
      labels: { 57: 'A', 59: 'B', 60: 'C', 62: 'D', 64: 'E', 65: 'F', 67: 'G', 68: 'G♯', 69: 'A' },
      marks: Object.fromEntries(notes.map(m => [m, 'target'])),
      fingers: Object.fromEntries(notes.map((m, i) => [m, fingers[i]])),
    },
    task: { kind: 'sequence', notes, fingers, say },
  };
}

export const minorScales: Lesson = {
  id: 'minor-scales', part: 'Harmony', title: 'Two sounds of A minor',
  blurb: 'Compare natural and harmonic minor by changing one note.',
  steps: [
    minorRun('A new home note', 'Use the white keys of C major, but start on the A below middle C and finish on A. Pass your thumb under finger 3 to play D. Listen to the whole step from G to A.',
      [57, 59, 60, 62, 64, 65, 67, 69], [1, 2, 3, 1, 2, 3, 4, 5], 'Right hand · A natural minor'),
    minorRun('Raise the seventh', 'Move finger 4 from G to G♯, the black key immediately to its right. There is now only a half step to A. This version is called harmonic minor.',
      [57, 59, 60, 62, 64, 65, 68, 69], [1, 2, 3, 1, 2, 3, 4, 5], 'Right hand · A harmonic minor'),
    minorRun('Compare the endings', 'Listen once. The first ending uses white keys. In the second, feel the wider distance from F to G♯ and the short step home. Use finger 4 for both versions of G.',
      [64, 65, 67, 69, 64, 65, 68, 69], [2, 3, 4, 5, 2, 3, 4, 5], 'Play both endings · E F G A then E F G♯ A'),
  ],
};

function voicing(title: string, body: string, notes: number[], fingers: number[], say: string): Step {
  return {
    title, body: [body], demo: [notes],
    figure: {
      kind: 'keys', from: 60, to: 76, labels: 'white',
      marks: Object.fromEntries(notes.map(m => [m, 'target'])),
      fingers: Object.fromEntries(notes.map((m, i) => [m, fingers[i]])),
    },
    task: { kind: 'chord', pcs: [0, 4, 7], bass: notes[0] % 12, name: title, say },
  };
}

export const inversions: Lesson = {
  id: 'inversions', part: 'Harmony', title: 'Turning a chord around',
  blurb: 'Keep the same three notes and change which one is lowest.',
  steps: [
    voicing('Root position', 'The root gives the chord its name. Put C at the bottom of C major. Press the three keys together with your right hand and listen for the lowest sound.',
      [60, 64, 67], [1, 3, 5], 'Hold C E G with C lowest.'),
    voicing('First inversion', 'Release the chord. Move the low C up an octave, keeping E and G in place. E now sits at the bottom. This new order is called an inversion.',
      [64, 67, 72], [1, 2, 5], 'Hold E G C with E lowest.'),
    voicing('Second inversion', 'Move E to the top and put your thumb on G. The gap is wider between your thumb and finger 3. Listen to the same chord with G underneath.',
      [67, 72, 76], [1, 3, 5], 'Hold G C E with G lowest.'),
    {
      title: 'Find it without the diagram',
      body: ['Listen for the lowest note of the final chord. Play C major with its third, E, at the bottom. You can use any octave.'],
      demo: [[60, 64, 67], [55, 60, 64], [52, 55, 60]],
      task: { kind: 'chord', pcs: [0, 4, 7], bass: 4, name: 'First inversion', say: 'Play C major in first inversion.' },
    },
  ],
};
