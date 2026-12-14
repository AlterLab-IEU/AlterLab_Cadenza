import type { Lesson, Step } from './course';
import type { Hand } from '../music/song';

/** A phrase to play slowly on the diagram, with the same fingering on the keys and in the note guide. */
function run(title: string, body: string, say: string, notes: number[], fingers: number[]): Step {
  return {
    title, body: [body],
    figure: {
      kind: 'keys', from: Math.min(...notes) - 2, to: Math.max(...notes) + 2, labels: 'white',
      marks: Object.fromEntries(notes.map(m => [m, 'target'])),
      fingers: Object.fromEntries(notes.map((m, i) => [m, fingers[i]])),
    },
    task: { kind: 'sequence', notes, fingers, say },
  };
}

function tap(title: string, body: string, pattern: number[], meter: number, bpm: number, rests?: number[]): Step {
  return {
    title, body: [body],
    task: { kind: 'rhythm', beats: meter, meter, bpm, pattern, rests, repeats: 2, say: 'After the count-in, tap this bar twice on any key.' },
  };
}

interface Study {
  songId: string;
  title: string;
  blurb: string;
  listen: string;
  exercises: Step[];
  hand: Hand;
  phrase: number;
  solo: string;
  together: string;
}

function study(s: Study): Lesson {
  const { songId, hand, phrase } = s;
  const side = hand === 'R' ? 'right' : 'left';
  return {
    id: `piece-${songId}`, part: 'Pieces', title: s.title, blurb: s.blurb,
    steps: [
      {
        title: 'Listen for the pattern', body: [s.listen],
        listen: { songId, phrases: [0, phrase] },
      },
      ...s.exercises,
      {
        title: `Practise the ${side} hand`, body: [s.solo, 'The music waits at each note. Play this phrase cleanly twice to continue.'],
        listen: { songId, phrases: [phrase, phrase], hands: hand },
        task: { kind: 'song', songId, hands: hand, phrases: [phrase, phrase], speed: 0.7, passes: 2, say: `Play phrase ${phrase + 1} with your ${side} hand.` },
      },
      {
        title: 'Both hands together', body: [s.together],
        task: { kind: 'song', songId, hands: 'both', speed: 0.75, say: 'Play the whole piece, note by note.' },
      },
    ],
  };
}

export const SONGBOOK_LESSONS: Lesson[] = [
  study({
    songId: 'twinkle', title: 'Twinkle, Twinkle, Little Star',
    blurb: 'Jump a fifth, then feel two beats under each bass note.',
    listen: 'Press Hear it. Listen for two low notes, then the same rhythm up high. Count the white keys from C through G, including both ends. That distance is a fifth.',
    exercises: [
      run('From C to G', 'Play middle C twice with your thumb. Move your hand slightly to the right so finger 4 can play G and finger 5 can reach A. Let the last G ring for two counts.',
        'Right hand · C C G G A A G', [60, 60, 67, 67, 69, 69, 67], [1, 1, 4, 4, 5, 5, 4]),
      run('A slower left hand', 'Place your little finger on C3, one octave below middle C. Count “one two” on each key. Hear how the last E comes back after F.',
        'Left hand · C E F E', [48, 52, 53, 52], [5, 3, 2, 3]),
    ],
    hand: 'L', phrase: 0, solo: 'Listen to the bass on its own. The first and third beats of each bar belong to you.',
    together: 'Play the first C in each hand together. Keep the lower key down while you repeat the upper C. The first four bars return at the end.',
  }),
  study({
    songId: 'frere-jacques', title: 'Frère Jacques',
    blurb: 'Learn a round by following one melody as it passes between the hands.',
    listen: 'Press Hear it. When the upper part reaches E F G, the lower part starts the opening tune. This is a round. Each voice plays the same melody at a different time.',
    exercises: [
      run('The call', 'Use the first three fingers of your right hand. Return to your thumb on C, then play C again to begin the second call.',
        'Right hand · C D E C, twice', [60, 62, 64, 60, 60, 62, 64, 60], [1, 2, 3, 1, 1, 2, 3, 1]),
      run('The echo', 'Move the tune down one octave. The left hand uses the same keys in reverse finger order. Start on C3 with your little finger.',
        'Left hand · C D E C, twice', [48, 50, 52, 48, 48, 50, 52, 48], [5, 4, 3, 5, 5, 4, 3, 5]),
    ],
    hand: 'L', phrase: 1, solo: 'Play the echo in bars 3 and 4. Follow your own four even beats while the upper voice holds G.',
    together: 'Begin with the long bass notes. When the echo starts, land left C and right E together. Later, keep the bells ringing while the other hand takes the faster notes.',
  }),
  study({
    songId: 'amazing-grace', title: 'Amazing Grace',
    blurb: 'Come in before the downbeat and keep a long melody moving in three.',
    listen: 'Press Hear it. The first D sounds alone on beat three. That short opening is a pickup. The first full bar begins when the bass enters under G.',
    exercises: [
      run('Find the landing', 'Place the thumb on D above middle C. Reach G with finger 3 and B with finger 5. Return from B to G with a small turn of the wrist.',
        'Right hand · D G B G B A', [62, 67, 71, 67, 71, 69], [1, 3, 5, 3, 5, 4]),
      tap('Divide beat three', 'Tap on one, hold through two, then play twice on the last beat. Say “one, two, three-and” as you tap.', [0, 2, 2.5], 3, 66),
    ],
    hand: 'R', phrase: 0, solo: 'Start on the pickup D. Give G two whole beats before the quick B and G.',
    together: 'Let the right hand start alone. Bring the left hand in on one, then keep counting through the long notes, especially the high D.',
  }),
  study({
    songId: 'the-saints', title: 'When the Saints Go Marching In',
    blurb: 'Play a call before the beat, then leave space for the band.',
    listen: 'Press Hear it. Listen for the same three short notes before each long G. The band comes in on the first G. Keep counting during the silence between calls.',
    exercises: [
      run('One hand position', 'Set your thumb on middle C and your little finger on G. Skip D. Move straight from the thumb to the middle finger.',
        'Right hand · C E F G', [60, 64, 65, 67], [1, 3, 4, 5]),
      tap('A short march', 'Tap G on one. Rest on two. Tap C on three, then E and F on four-and. The next one is another G.', [0, 2, 3, 3.5], 4, 80, [1]),
    ],
    hand: 'R', phrase: 0, solo: 'Listen once for the two calls. Feel the pulse while the upper part rests so the next C arrives on beat three.',
    together: 'Set the left hand on C3 and G3. Play them on beats one and three. Let each bass note go a little early for a springy marching sound.',
  }),
  study({
    songId: 'paper-boats', title: 'Paper Boats',
    blurb: 'Shape a waltz with one strong beat and two lighter steps.',
    listen: 'Press Hear it. Count three beats per bar. The first note in the bass carries the weight. The next two rise through the chord and sound lighter.',
    exercises: [
      run('A minor in the right hand', 'Find A above middle C. Play every other white key until you reach E. This is an A minor chord played one note at a time.',
        'Right hand · A C E D C', [69, 72, 76, 74, 72], [1, 3, 5, 4, 3]),
      run('Travel with the bass', 'Start on A2. Release the low A before moving towards E3 and C4. Move your hand along with the notes so you never have to hold the whole span.',
        'Left hand · A E C', [45, 52, 60], [5, 2, 1]),
      tap('The waltz pulse', 'Tap three steady beats. Give the first a little more weight. Keep the other two equally spaced and quiet.', [0, 1, 2], 3, 76),
    ],
    hand: 'L', phrase: 0, solo: 'Listen for the lowest note in each bar. Use the end of beat three to prepare for the next low note.',
    together: 'The hands climb together at first. In the second bar the right hand holds D while the left keeps walking. Listen for the melody above the accompaniment.',
  }),
  study({
    songId: 'night-train', title: 'Night Train',
    blurb: 'Fit a syncopated riff into the gaps between steady bass notes.',
    listen: 'Press Hear it. The bass sounds first. The melody enters halfway to beat two. Putting emphasis between the beats like this is called syncopation.',
    exercises: [
      run('Set the shape', 'Put your right thumb on E and your little finger on the C above. Use finger 2 on G and finger 3 on A. Learn the pitches before adding the rhythm.',
        'Right hand · E G A C A', [64, 67, 69, 72, 69], [1, 2, 3, 5, 3]),
      tap('Leave one empty', 'Count "one-and two-and three-and four-and". Rest on one. Tap the first and, both parts of two, the and of three, then four.', [0.5, 1, 1.5, 2.5, 3], 4, 72, [0]),
    ],
    hand: 'R', phrase: 0, solo: 'Listen to the opening four bars before you play. Keep your wrist moving gently through the rests.',
    together: 'Use the left hand as your clock. Let it land alone on the first beat. The opening riff repeats, moves up for the bridge and returns for one last chord.',
  }),
  study({
    songId: 'hanon-1', title: 'Hanon No. 1',
    blurb: 'Move an eight-note pattern up the keyboard, one step at a time.',
    listen: 'Press Hear it. Both hands trace the same shape an octave apart. The first two notes skip a white key. After that, every move is a step until the next group begins.',
    exercises: [
      run('The upward shape', 'Start on middle C. Skip D with a small move to the right. Play to A and return to E. Let your hand follow your fingers as you go.',
        'Right hand · C E F G A G F E', [60, 64, 65, 67, 69, 67, 65, 64], [1, 2, 3, 4, 5, 4, 3, 2]),
      run('Mirror the fingers', 'Begin one octave lower with your little finger. Play four notes to each beat. The thumb arrives on the second beat, just as the other hand would reach its little finger.',
        'Left hand · C E F G A G F E', [48, 52, 53, 55, 57, 55, 53, 52], [5, 4, 3, 2, 1, 2, 3, 4]),
    ],
    hand: 'L', phrase: 0, solo: 'Move the starting note from C to D, then E and F. Listen for the same amount of space between every pair of notes, including the jump into the next group.',
    together: 'Land both hands together at the start of each group. When the direction changes halfway, the opening skip goes down instead. Take your time at the turn.',
  }),
  study({
    songId: 'amber-hour', title: 'Amber Hour',
    blurb: 'Turn a repeating chord pattern into the opening of a pop ballad.',
    listen: 'Listen for the steady high note that returns on every "and". The lower notes change under it. Four chords introduce the verse, where the right hand switches to a slower melody.',
    exercises: [
      run('Keep returning to E', 'Set your right hand over A minor. Play the top E with your little finger between the thumb and middle finger. Keep those repeated Es light.',
        'Right hand · A E C E twice', [69, 76, 72, 76, 69, 76, 72, 76], [1, 5, 3, 5, 1, 5, 3, 5]),
      run('When the verse begins', 'Find the low A with your little finger. Walk through E to the A above, then move the whole hand to F. Give each top note two beats.',
        'Left hand · A E A, F C F', [45, 52, 57, 41, 48, 53], [5, 2, 1, 5, 2, 1]),
    ],
    hand: 'L', phrase: 1, solo: 'Play the first four bars of the verse. Let the thumb finish the octave while your eyes find the next starting note.',
    together: 'In the intro, hold one bass note under eight even melody notes. Change to the moving left hand when the band enters. The chorus adds two bass notes an octave apart.',
  }),
  study({
    songId: 'salt-air', title: 'Salt Air',
    blurb: 'Set a relaxed melody over a two-bar bossa nova pattern.',
    listen: 'Listen for the left hand playing pairs of notes. Count two bars. The first has three attacks and the second has only two. Keep the eighth notes equal.',
    exercises: [
      run('Sing the top line', 'Place the thumb on B above middle C. Neighbouring fingers play D and E. Reach G with the little finger, then let the melody settle on B.',
        'Right hand · E D E, G E B', [76, 74, 76, 79, 76, 71], [3, 2, 3, 5, 3, 1]),
      {
        title: 'Two bars, five taps',
        body: ['Tap on one, the "and" of two and four. In the second bar leave one empty, then tap on two and the "and" of three. Count all the way through to the next one.'],
        task: { kind: 'rhythm', bpm: 68, meter: 4, beats: 8, pattern: [0, 1.5, 3, 5, 6.5], rests: [4], repeats: 2, say: 'Tap the two-bar pattern twice.' },
      },
    ],
    hand: 'L', phrase: 0, solo: 'Use the five taps to place the two-note chords. Listen for which note moves when the chord changes. Keep the other finger close to its key.',
    together: 'The right hand and the first pair of left-hand notes start together. Keep the melody singing when the left hand arrives between beats. The entire tune comes around a second time.',
  }),
  study({
    songId: 'opening-night', title: 'Opening Night',
    blurb: 'Shape a dotted rhythm and follow a theme as it grows into octaves.',
    listen: 'Press Hear it. The prelude takes two bars. Then the music picks up the same A and E, slipping a short C between them. Follow the upper voice through the change.',
    exercises: [
      run('Two answering gestures', 'Use finger 3 on the high C. Reach E with finger 5. As the melody turns downward, move your hand to bring the thumb home on G.',
        'Right hand · A C E, D B G', [69, 72, 76, 74, 71, 67], [1, 3, 5, 4, 2, 1]),
      tap('Wait for the short note', 'The dot adds half a beat to the first quarter note. Count "one-and two-and". The second tap comes on the "and" of two, just before the long note on three.', [0, 1.5, 2], 4, 70),
    ],
    hand: 'R', phrase: 1, solo: 'Play the theme just after the prelude. Let the first note of each bar last long enough to make the next one feel like a small lift.',
    together: 'Follow the top notes when the theme returns in octaves. Keep the accompaniment quiet. Listen for a lighter, high passage before the last return, then let the final chord ring.',
  }),
];
