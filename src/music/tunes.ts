// Well-known tunes in the public domain, arranged for Cadenza: short, playable early, two hands from the start.
// Üsküdar'a Gider İken follows the SymbTr transcription of the song (nihavent, nim sofyan), moved to A minor;
// Oh! Susanna, Silent Night, Greensleeves, Brahms' Lullaby and In the Hall of the Mountain King were checked against
// independent encodings (Nottingham Music Database, Mutopia Project).
import { SongBuilder, type SeqItem, type SongMeta } from './builder';
import { groupPhrasesBySignature } from './difficulty';
import type { Song } from './song';

/**
 * Read a line of music: `E4:1 D4 C4+E4:2 r:1 | ...`. A length (in quarters) lasts until the next one is written,
 * `+` stacks a chord, `r` rests, and `|` must fall on a bar line.
 */
export function line(text: string, barQ: number, pickup = 0): SeqItem[] {
  const out: SeqItem[] = [];
  let len = 1;
  let at = pickup > 0 ? barQ - pickup : 0;
  for (const tok of text.trim().split(/\s+/)) {
    if (tok === '|') {
      if (Math.abs(at / barQ - Math.round(at / barQ)) > 1e-6) throw new Error(`Bar line off the bar at quarter ${at}: ${text.slice(0, 60)}`);
      continue;
    }
    const [what, d] = tok.split(':');
    if (d) len = Number(d);
    out.push([what === 'r' ? null : what.includes('+') ? what.split('+') : what, len]);
    at += len;
  }
  return out;
}

const PD = { category: 'song', composer: 'Traditional', credit: 'Traditional melody, arranged for Cadenza.' } as const;
type Left = (b: SongBuilder, q: number, chord: string) => void;

/** Lay one left-hand figure per chord and write the chord down. `chords` holds one entry a bar; `C/G` splits the bar. */
function accompany(b: SongBuilder, fromBar: number, chords: string, left: Left | null): void {
  chords.trim().split(/\s+/).forEach((entry, i) => {
    const parts = entry.split('/');
    parts.forEach((c, k) => {
      const q = b.bar(fromBar + i) + (k * b.barQ) / parts.length;
      b.chord(q, b.barQ / parts.length, c);
      left?.(b, q, c);
    });
  });
}

type Shapes = Record<string, readonly string[]>;
/** One figure per chord: [index into the shape, or several, start, length, velocity]. */
const figure = (shapes: Shapes, steps: [number | number[], number, number, number?][]): Left => (b, q, c) => {
  const s = shapes[c];
  if (!s) throw new Error(`No left-hand shape for ${c}`);
  for (const [idx, at, len, vel] of steps) {
    for (const i of Array.isArray(idx) ? idx : [idx]) if (s[i]) b.note('L', s[i], q + at, len * 0.94, vel ?? 56);
  }
};

/** Phrases by their length in bars (the first one takes in the pickup bar). */
function close(b: SongBuilder, phrases: [string, number][]): Song {
  let at = 0;
  let bar = 0;
  phrases.forEach(([name, bars], i) => {
    bar += bars;
    b.phrase(name, String(i), at, b.bar(bar));
    at = b.bar(bar);
  });
  const song = b.build();
  groupPhrasesBySignature(song);
  return song;
}
const make = (meta: Omit<SongMeta, 'category' | 'composer' | 'credit'> & Partial<SongMeta>): SongBuilder => new SongBuilder({ ...PD, ...meta });

const four = { num: 4, den: 4 };
const three = { num: 3, den: 4 };

function hotCrossBuns(): Song {
  const b = make({ id: 'hot-cross-buns', title: 'Hot Cross Buns', stars: 1, bpm: 84, meter: four, keyName: 'C major',
    description: 'Three notes. First the right hand sings them, then the left, then both together.' });
  const tune = 'E4:1 D4 C4:2 | E4:1 D4 C4:2 | C4:0.5 C4 C4 C4 D4 D4 D4 D4 | E4:1 D4 C4:2';
  const low = tune.replace(/4(?=[: ])/g, '3');
  b.seq('R', 0, line(tune, 4), { vel: 78 });
  b.seq('L', 0, line('C3:4 | C3 | G3 | C3', 4), { vel: 52 });
  b.seq('L', 16, line(low, 4), { vel: 74 });
  b.seq('R', 16, line('E4+G4:4 | E4+G4 | F4+G4 | E4+G4', 4), { vel: 54 });
  b.seq('R', 32, line(tune, 4), { vel: 82 });
  b.seq('L', 32, line(low, 4), { vel: 70 });
  return close(b, [['Right hand', 4], ['Left hand', 4], ['Together', 4]]);
}

function maryLamb(): Song {
  const b = make({ id: 'mary-lamb', title: 'Mary Had a Little Lamb', stars: 1, bpm: 96, meter: four, keyName: 'C major',
    description: 'Four notes up and down. The left hand only has two chords to find: C and G.' });
  const tune = 'E4:1 D4 C4 D4 | E4 E4 E4:2 | D4:1 D4 D4:2 | E4:1 G4 G4:2 | E4:1 D4 C4 D4 | E4 E4 E4 E4 | D4 D4 E4 D4 | C4:4';
  b.seq('R', 0, line(tune, 4), { vel: 76 });
  b.seq('R', 32, line(tune, 4), { vel: 82 });
  const shapes: Shapes = { C: ['C3', 'G3'], G7: ['B2', 'G3'] };
  accompany(b, 0, 'C C G7 C C C G7 C', figure(shapes, [[[0, 1], 0, 4, 52]]));
  accompany(b, 8, 'C C G7 C C C G7 C', figure(shapes, [[0, 0, 1, 58], [1, 1, 1, 50], [0, 2, 1, 54], [1, 3, 1, 50]]));
  return close(b, [['Verse, first half', 4], ['Verse, second half', 4], ['Again, first half', 4], ['Again, second half', 4]]);
}

function auClair(): Song {
  const b = make({ id: 'au-clair', title: 'Au clair de la lune', stars: 1, bpm: 92, meter: four, keyName: 'C major',
    description: 'A French song from the eighteenth century. In the third line the thumb reaches below middle C.' });
  const a = 'C4:1 C4 C4 D4 | E4:2 D4 | C4:1 E4 D4 D4 | C4:4';
  b.seq('R', 0, line(`${a} | ${a} | D4:1 D4 D4 D4 | A3:2 A3 | D4:1 C4 B3 A3 | G3:4 | ${a}`, 4), { vel: 76 });
  const shapes: Shapes = { C: ['C3', 'G3'], G7: ['G2', 'F3'], Dm: ['D3', 'F3'], D7: ['D3', 'F#3'], G: ['G2', 'D3'], Am: ['A2', 'E3'] };
  const halves = figure(shapes, [[0, 0, 2, 56], [1, 2, 2, 50]]);
  const quick = figure(shapes, [[0, 0, 1, 56], [1, 1, 1, 50]]);
  accompany(b, 0, 'C', halves); accompany(b, 1, 'C/G7', quick); accompany(b, 2, 'C/G7', quick); accompany(b, 3, 'C', halves);
  accompany(b, 4, 'C', halves); accompany(b, 5, 'C/G7', quick); accompany(b, 6, 'C/G7', quick); accompany(b, 7, 'C', halves);
  accompany(b, 8, 'Dm', halves); accompany(b, 9, 'Dm', halves); accompany(b, 10, 'D7', halves); accompany(b, 11, 'G', halves);
  accompany(b, 12, 'C', halves); accompany(b, 13, 'C/G7', quick); accompany(b, 14, 'C/G7', quick); accompany(b, 15, 'C', halves);
  return close(b, [['By the moonlight', 4], ['Again', 4], ['Lower', 4], ['Home', 4]]);
}

function rowYourBoat(): Song {
  const b = make({ id: 'row-your-boat', title: 'Row, Row, Row Your Boat', stars: 2, bpm: 84, meter: { num: 6, den: 8 }, keyName: 'C major',
    description: 'Once with a simple bass, then as a round: the left hand rows two bars behind you.' });
  const up = 'C4:1.5 C4 | C4:1 D4:0.5 E4:1.5 | E4:1 D4:0.5 E4:1 F4:0.5 | G4:3 | C5:0.5 C5 C5 G4 G4 G4 | E4 E4 E4 C4 C4 C4 | G4:1 F4:0.5 E4:1 D4:0.5 | C4:3';
  const low = up.replace(/([A-G])(\d)/g, (_, n: string, o: string) => `${n}${Number(o) - 1}`);
  b.seq('R', 0, line(up, 3), { vel: 78 });
  b.seq('L', 0, line('C3:1.5 G3 | C3 G3 | C3 G3 | C3 G3 | C3 E3 | G3 C3 | G2 G2 | C3:3', 3), { vel: 54 });
  b.seq('R', 24, line(`${up} | E4+G4:3 | E4+G4`, 3), { vel: 80 });
  b.seq('L', 24, line('C3:3 | G3', 3), { vel: 48 });
  b.seq('L', 30, line(low, 3), { vel: 72 });
  return close(b, [['Row', 4], ['Merrily', 4], ['The round begins', 4], ['Two boats', 4], ['The left hand lands', 2]]);
}

function oldMacDonald(): Song {
  const b = make({ id: 'old-macdonald', title: 'Old MacDonald', stars: 1, bpm: 108, meter: four, keyName: 'G major',
    description: 'The same tune children sing in Turkey as Ali Baba’nın Çiftliği. Quick repeated notes in the middle, chords underneath.' });
  const a = 'G4:1 G4 G4 D4 | E4 E4 D4:2 | B4:1 B4 A4 A4';
  b.seq('R', 0, line(`${a} | G4:3 D4:1 | ${a} | G4:3 D4:0.5 D4 | G4:1 G4 G4 D4:0.5 D4 | G4:1 G4 G4:2 | G4:0.5 G4 G4:1 G4:0.5 G4 G4:1 | G4:0.5 G4 G4 G4 G4:1 G4 | ${a} | G4:4`, 4), { vel: 80 });
  const shapes: Shapes = { G: ['G2', 'D3'], C: ['C3', 'G3'], D7: ['D3', 'A3'] };
  const two = figure(shapes, [[0, 0, 1, 60], [1, 1, 1, 52]]);
  accompany(b, 0, 'G/G C/G G/D7 G/G G/G C/G G/D7 G/G G/G G/G G/G G/G G/G C/G G/D7', two);
  accompany(b, 15, 'G', figure(shapes, [[[0, 1], 0, 4, 56]]));
  b.backing('pop', { bass: false, pad: false, bandFromBar: 4, intensity: [[0, 0.2], [4, 0.35], [8, 0.6], [12, 0.45]] });
  return close(b, [['The farm', 4], ['The animals', 4], ['Here and there', 4], ['The farm again', 4]]);
}

function jingleBells(): Song {
  const b = make({ id: 'jingle-bells', title: 'Jingle Bells', stars: 2, bpm: 116, meter: four, keyName: 'C major',
    composer: 'James Lord Pierpont', credit: 'Published in 1857 as “One Horse Open Sleigh”. Arrangement: AlterLab.',
    description: 'The chorus sits under five fingers. The verse starts below middle C, so move the hand and come back.' });
  const verse = 'G3:1 E4 D4 C4 | G3:3 G3:0.5 G3 | G3:1 E4 D4 C4 | A3:4 | A3:1 F4 E4 D4 | B3:4 | G4:1 G4 F4 D4 | E4:4';
  const verse2 = 'G3:1 E4 D4 C4 | G3:4 | G3:1 E4 D4 C4 | A3:3 A3:1 | A3 F4 E4 D4 | G4 G4 G4 G4 | A4 G4 F4 D4 | C4:2 G4';
  const bells = 'E4:1 E4 E4:2 | E4:1 E4 E4:2 | E4:1 G4 C4:1.5 D4:0.5 | E4:4 | F4:1 F4 F4:1.5 F4:0.5 | F4:1 E4 E4 E4:0.5 E4';
  b.seq('R', 0, line(verse, 4), { vel: 74 });
  b.seq('R', 32, line(verse2, 4), { vel: 76 });
  b.seq('R', 64, line(`${bells} | E4:1 D4 D4 E4 | D4:2 G4`, 4), { vel: 86 });
  b.seq('R', 96, line(`${bells} | G4:1 G4 F4 D4 | C4:4`, 4), { vel: 90 });
  const shapes: Shapes = { C: ['C3', 'E3'], F: ['F2', 'C3'], G7: ['G2', 'D3'], D7: ['D3', 'F#3'] };
  const halves = figure(shapes, [[0, 0, 2, 58], [1, 2, 2, 50]]);
  const drive = figure(shapes, [[0, 0, 1, 64], [1, 1, 1, 54], [0, 2, 1, 60], [1, 3, 1, 54]]);
  accompany(b, 0, 'C C C F F G7 G7 C C C C F F G7 G7 C', halves);
  accompany(b, 16, 'C C C C F C D7 G7 C C C C F C G7 C', drive);
  b.backing('pop', { bass: false, bandFromBar: 8, intensity: [[0, 0.18], [8, 0.35], [16, 0.62], [24, 0.75]] });
  return close(b, [['Verse, first half', 4], ['Verse, second half', 4], ['Laughing all the way', 4], ['Up to the chorus', 4], ['Chorus', 4], ['Chorus, open end', 4], ['Chorus again', 4], ['Chorus, home', 4]]);
}

function silentNight(): Song {
  const b = make({ id: 'silent-night', title: 'Silent Night', stars: 2, bpm: 84, meter: three, keyName: 'C major',
    composer: 'Franz Xaver Gruber', credit: 'Composed in 1818. Arrangement: AlterLab, checked against the Mutopia Project edition.',
    description: 'A lullaby in three. Hold the long notes for their full length: the left hand fills them.' });
  const a = 'G4:1.5 A4:0.5 G4:1 | E4:3';
  const c = 'A4:2 A4:1 | C5:1.5 B4:0.5 A4:1';
  b.seq('R', 0, line(`${a} | ${a} | D5:2 D5:1 | B4:3 | C5:2 C5:1 | G4:3 | ${c} | ${a} | ${c} | ${a} | D5:2 D5:1 | F5:1.5 D5:0.5 B4:1 | C5:3 | E5:3 | C5:1.5 G4:0.5 E4:1 | G4:1.5 F4:0.5 D4:1 | C4:3 | C4:3`, 3), { vel: 72 });
  const shapes: Shapes = { C: ['C3', 'G3', 'E3'], G7: ['G2', 'D3', 'F3'], F: ['F2', 'C3', 'A2'] };
  accompany(b, 0, 'C C C C G7 G7 C C F F C C F F C C G7 G7 C C C G7 C', figure(shapes, [[0, 0, 1, 52], [1, 1, 1, 46], [2, 2, 1, 46]]));
  accompany(b, 23, 'C', figure(shapes, [[[0, 1], 0, 3, 48]]));
  for (let i = 0; i < 24; i++) b.pedal(b.bar(i) + 0.08, b.bar(i) + 2.98);
  return close(b, [['Silent night', 4], ['All is calm', 4], ['Round yon virgin', 4], ['Holy infant', 4], ['The high note', 4], ['Sleep', 4]]);
}

function weWishYou(): Song {
  const b = make({ id: 'we-wish-you', title: 'We Wish You a Merry Christmas', stars: 2, bpm: 132, meter: three, keyName: 'G major',
    credit: 'English carol from the West Country, arranged for Cadenza.',
    description: 'A quick waltz with one pickup note. Each line starts a step higher than the last.' });
  const verse = 'G4:1 G4:0.5 A4 G4 F#4 | E4:1 E4 E4 | A4 A4:0.5 B4 A4 G4 | F#4:1 D4 D4 | B4 B4:0.5 C5 B4 A4 | G4:1 E4 D4:0.5 D4 | E4:1 A4 F#4';
  b.seq('R', 2, line(`D4:1 | ${verse} | G4:2 D4:1 | G4 G4 G4 | F#4:2 F#4:1 | G4 F#4 E4 | D4:2 A4:1 | B4 A4 G4 | D5 D4 D4:0.5 D4 | E4:1 A4 F#4 | G4:2 D4:1 | ${verse} | G4:3`, 3, 1), { vel: 82 });
  const shapes: Shapes = { G: ['G2', 'D3', 'B3'], C: ['C3', 'E3', 'G3'], A7: ['A2', 'E3', 'C#4'], D: ['D3', 'F#3', 'A3'], B7: ['B2', 'F#3', 'A3'], Em: ['E3', 'G3', 'B3'], D7: ['D3', 'F#3', 'C4'] };
  const waltz = figure(shapes, [[0, 0, 1, 60], [[1, 2], 1, 0.6, 46], [[1, 2], 2, 0.6, 46]]);
  const verseChords = 'G C A7 D B7 Em D7 G';
  accompany(b, 1, `${verseChords} G D A7 D G D D7 G G C A7 D B7 Em D7`, waltz);
  accompany(b, 24, 'G', figure(shapes, [[[0, 1], 0, 3, 54]]));
  return close(b, [['We wish you', 5], ['And a happy new year', 4], ['Good tidings', 4], ['To you', 4], ['We wish you again', 4], ['Happy new year', 4]]);
}

function happyBirthday(): Song {
  const b = make({ id: 'happy-birthday', title: 'Happy Birthday to You', stars: 1, bpm: 100, meter: three, keyName: 'C major',
    composer: 'Mildred and Patty Hill', credit: 'Melody published in 1893 as “Good Morning to All”. Arrangement: AlterLab.',
    description: 'The tune you will be asked for most. It starts before the bar, and the third line jumps an octave.' });
  const tune = 'A4:1 G4 C5 | B4:2 G4:0.75 G4:0.25 | A4:1 G4 D5 | C5:2 G4:0.75 G4:0.25 | G5:1 E5 C5 | B4 A4 F5:0.75 F5:0.25 | E5:1 C5 D5';
  b.seq('R', 2, line(`G4:0.75 G4:0.25 | ${tune} | C5:2 G4:0.75 G4:0.25 | ${tune} | C5:3`, 3, 1), { vel: 80 });
  const shapes: Shapes = { C: ['C3', 'E3', 'G3'], G7: ['G2', 'D3', 'F3'], F: ['F2', 'C3', 'A3'] };
  accompany(b, 1, 'C G7 G7 C C F', figure(shapes, [[0, 0, 3, 54]]));
  accompany(b, 7, 'C', figure({ C: ['G2'] }, [[0, 0, 2, 54]]));
  b.note('L', 'B2', b.bar(7) + 2, 0.94, 52);
  accompany(b, 8, 'C', figure(shapes, [[0, 0, 3, 54]]));
  const waltz = figure(shapes, [[0, 0, 1, 60], [[1, 2], 1, 0.7, 46], [[1, 2], 2, 0.7, 46]]);
  accompany(b, 9, 'C G7 G7 C C F', waltz);
  accompany(b, 15, 'C', figure({ C: ['G2', 'E3', 'G3'] }, [[0, 0, 1, 60], [[1, 2], 1, 0.7, 46]]));
  b.note('L', 'G2', b.bar(15) + 2, 0.7, 50).note('L', 'F3', b.bar(15) + 2, 0.7, 46);
  accompany(b, 16, 'C', figure(shapes, [[[0, 1], 0, 3, 54]]));
  return close(b, [['Happy birthday', 5], ['The octave', 4], ['With a waltz', 4], ['The octave again', 4]]);
}

function greensleeves(): Song {
  const b = make({ id: 'greensleeves', title: 'Greensleeves', stars: 3, bpm: 66, meter: { num: 6, den: 8 }, keyName: 'E minor',
    credit: 'English, sixteenth century. Arrangement: AlterLab, checked against the Mutopia Project edition.',
    description: 'A lilting six in a bar over broken chords. The dotted figure is long, short, medium: say it before you play it.' });
  const a = 'G4:1 A4:0.5 B4:0.75 C5:0.25 B4:0.5 | A4:1 F#4:0.5 D4:0.75 E4:0.25 F#4:0.5';
  const half = 'G4:1 E4:0.5 E4:0.75 D#4:0.25 E4:0.5';
  const fall = 'G4:0.75 F#4:0.25 E4:0.5 D#4:0.75 C#4:0.25 D#4:0.5';
  const top = 'D5:1.5 D5:0.75 C#5:0.25 B4:0.5 | A4:1 F#4:0.5 D4:0.75 E4:0.25 F#4:0.5';
  b.seq('R', 2.5, line(`E4:0.5 | ${a} | ${half} | F#4:1 D#4:0.5 B3:1 E4:0.5 | ${a} | ${fall} | E4:1.5 E4 | ${top} | ${half} | F#4:1 D#4:0.5 B3:1.5 | ${top} | ${fall} | E4:3`, 3, 0.5), { vel: 74 });
  const shapes: Shapes = { Em: ['E2', 'B2', 'G3'], D: ['D3', 'F#3', 'A3'], C: ['C3', 'E3', 'G3'], B7: ['B2', 'F#3', 'A3'], G: ['G2', 'D3', 'B3'] };
  const roll = figure(shapes, [[0, 0, 0.5, 58], [1, 0.5, 0.5, 48], [2, 1, 0.5, 48], [1, 1.5, 0.5, 50], [2, 2, 0.5, 46], [1, 2.5, 0.5, 46]]);
  const tri = figure(shapes, [[0, 0, 0.5, 58], [1, 0.5, 0.5, 48], [2, 1, 0.5, 48]]);
  accompany(b, 1, 'Em D C B7 Em D', roll);
  accompany(b, 7, 'C/B7', tri);
  accompany(b, 8, 'Em G D C B7 G D', roll);
  accompany(b, 15, 'C/B7', tri);
  accompany(b, 16, 'Em', figure(shapes, [[[0, 1], 0, 3, 52]]));
  return close(b, [['Alas, my love', 5], ['The answer', 4], ['Greensleeves', 4], ['The last line', 4]]);
}

function auldLangSyne(): Song {
  const b = make({ id: 'auld-lang-syne', title: 'Auld Lang Syne', stars: 2, bpm: 88, meter: four, keyName: 'F major',
    credit: 'Scottish melody, words by Robert Burns (1788). Arranged for Cadenza.',
    description: 'For midnight on New Year’s Eve. Five black-and-white notes, one flat, and a dotted rhythm that walks.' });
  const v = 'F4:1.5 F4:0.5 F4:1 A4 | G4:1.5 F4:0.5 G4:1 A4 | F4:1.5 F4:0.5 A4:1 C5 | D5:3 D5:1 | C5:1.5 A4:0.5 A4:1 F4 | G4:1.5 F4:0.5 G4:1 A4 | F4:1.5 D4:0.5 D4:1 C4 | F4:3';
  const c = 'C5:1.5 A4:0.5 A4:1 F4 | G4:1.5 F4:0.5 G4:1 D5 | C5:1.5 A4:0.5 A4:1 C5 | D5:3 D5:1 | C5:1.5 A4:0.5 A4:1 F4 | G4:1.5 F4:0.5 G4:1 A4 | F4:1.5 D4:0.5 D4:1 C4 | F4:4';
  b.seq('R', 3, line(`C4:1 | ${v} D5:1 | ${c}`, 4, 1), { vel: 80 });
  const shapes: Shapes = { F: ['F2', 'C3', 'A3'], C7: ['C3', 'E3', 'Bb3'], Bb: ['Bb2', 'D3', 'F3'], Dm: ['D3', 'F3', 'A3'] };
  const halves = figure(shapes, [[0, 0, 2, 58], [[1, 2], 2, 2, 46]]);
  const quick = figure(shapes, [[0, 0, 1, 58], [[1, 2], 1, 1, 46]]);
  accompany(b, 1, 'F C7 F Bb F C7', halves);
  accompany(b, 7, 'Bb/C7', quick);
  accompany(b, 8, 'F F C7 F Bb F C7', halves);
  accompany(b, 15, 'Bb/C7', quick);
  accompany(b, 16, 'F', figure(shapes, [[[0, 1, 2], 0, 4, 52]]));
  return close(b, [['Should old friends', 5], ['Be forgotten', 4], ['For auld lang syne', 4], ['A cup of kindness', 4]]);
}

function brahmsLullaby(): Song {
  const b = make({ id: 'brahms-lullaby', title: 'Brahms’ Lullaby', stars: 2, bpm: 72, meter: three, keyName: 'C major',
    composer: 'Johannes Brahms', credit: '“Wiegenlied”, Op. 49 No. 4 (1868). Arrangement: AlterLab.',
    description: 'A rocking left hand and a tune that leans on the third beat. As soft as you can keep it even.' });
  b.seq('R', 2, line('E4:0.5 E4 | G4:1.5 E4:0.5 E4:1 | G4:2 E4:0.5 G4 | C5:1 B4:1.5 A4:0.5 | A4:1 G4 D4:0.5 E4 | F4:1 D4 D4:0.5 E4 | F4:2 D4:0.5 F4 | B4 A4 G4:1 B4 | C5:2 C4:0.5 C4 | C5:2 A4:0.5 F4 | G4:2 E4:0.5 C4 | F4:1 G4 A4 | G4:2 C4:0.5 C4 | C5:2 A4:0.5 F4 | G4:2 E4:0.5 C4 | F4 G4:0.25 F4 E4:1 D4 | C4:3', 3, 1), { vel: 66 });
  const shapes: Shapes = { C: ['C3', 'G3', 'E3'], G7: ['G2', 'D3', 'F3'], F: ['F2', 'C3', 'A3'] };
  accompany(b, 1, 'C C C G7 G7 G7 G7 C F C G7 C F C G7', figure(shapes, [[0, 0, 1, 50], [[1, 2], 1, 2, 42]]));
  accompany(b, 16, 'C', figure(shapes, [[[0, 1], 0, 3, 44]]));
  for (let i = 1; i < 17; i++) b.pedal(b.bar(i) + 0.08, b.bar(i) + 2.98);
  return close(b, [['Lullaby', 5], ['Good night', 4], ['Tomorrow morning', 4], ['Wake again', 4]]);
}

function ohSusanna(): Song {
  const b = make({ id: 'oh-susanna', title: 'Oh! Susanna', stars: 2, bpm: 120, meter: four, keyName: 'C major',
    composer: 'Stephen Foster', credit: 'Published in 1848. Arrangement: AlterLab, checked against the Nottingham Music Database.',
    description: 'A banjo tune for two hands. The left hand strides from bass note to chord like a slow ragtime.' });
  const a = 'E4:1 G4 G4:1.5 A4:0.5 | G4:1 E4 C4 D4 | E4 E4 D4 C4 | D4:3 C4:0.5 D4 | E4:1 G4 G4:1.5 A4:0.5 | G4:1 E4 C4 D4 | E4 E4 D4 D4';
  b.seq('R', 3, line(`C4:0.5 D4 | ${a} | C4:3 C4:0.5 D4 | ${a} | C4:4 | F4:2 F4 | A4:1 A4:2 A4:1 | G4 G4 E4 C4 | D4:3 C4:0.5 D4 | E4:1 G4 G4:1.5 A4:0.5 | G4:1 E4 C4 D4 | E4 E4 D4 D4 | C4:4`, 4, 1), { vel: 82 });
  const shapes: Shapes = { C: ['C3', 'E3', 'G3'], G7: ['G2', 'D3', 'F3'], F: ['F2', 'C3', 'A3'] };
  const stride = figure(shapes, [[0, 0, 0.9, 62], [[1, 2], 1, 0.6, 48], [0, 2, 0.9, 58], [[1, 2], 3, 0.6, 48]]);
  const half = figure(shapes, [[0, 0, 0.9, 62], [[1, 2], 1, 0.6, 48]]);
  accompany(b, 1, 'C C C G7 C C', stride); accompany(b, 7, 'C/G7', half); accompany(b, 8, 'C', stride);
  accompany(b, 9, 'C C C G7 C C', stride); accompany(b, 15, 'C/G7', half); accompany(b, 16, 'C', stride);
  accompany(b, 17, 'F F C G7 C C', stride); accompany(b, 23, 'C/G7', half);
  accompany(b, 24, 'C', figure(shapes, [[[0, 1, 2], 0, 4, 56]]));
  b.backing('pop', { bass: false, pad: false, bandFromBar: 9, intensity: [[0, 0.2], [9, 0.4], [17, 0.62]] });
  return close(b, [['From Alabama', 5], ['To Louisiana', 4], ['It rained all night', 4], ['The sun so hot', 4], ['Oh! Susanna', 4], ['Banjo on my knee', 4]]);
}

function katibim(): Song {
  const b = make({ id: 'uskudar', title: 'Üsküdar’a Gider İken', stars: 2, bpm: 108, meter: four, keyName: 'A minor',
    credit: 'Istanbul folk song, also called Kâtibim. Melody after the SymbTr transcription; arrangement: AlterLab.',
    description: 'A clerk, a long coat and the rain on the way to Üsküdar. The G sharp near the end of the line gives the tune its colour.' });
  const a = 'A4:1.5 E5:0.5 E5:1 E5 | F5:0.5 E5 F5 G5 E5:1 E5 | D5:0.5 D5 C5:1 D5 E5:0.5 r';
  const walk = 'A4:1.5 B4:0.5 C5:1 D5 | E5:0.5 F5 E5 D5 C5 B4 A4:1 | B4:0.5 D5 C5 B4 B4 A4';
  const k = 'A4:1.5 E5:0.5 E5:1 E5 | F5:0.5 E5 F5 G5 E5:1 E5 | D5 C5 D5 E5:0.5 r';
  b.seq('R', 0, line(`${a} | ${a}`, 4), { vel: 80 });
  b.seq('R', 24, line(`${walk} G#4 A4 | B4:2 r:2 | ${walk} A4 G#4 | A4:3 r:1`, 4), { vel: 76 });
  b.seq('R', 56, line(`${k} | ${k}`, 4), { vel: 86 });
  b.seq('R', 80, line(`${walk} G#4 A4 | B4:2 r:2 | ${walk} A4 G#4 | A4:4`, 4), { vel: 78 });
  const shapes: Shapes = { Am: ['A2', 'E3', 'C4'], Dm: ['D3', 'F3', 'A3'], E7: ['E3', 'G#3', 'D4'], G: ['G2', 'D3', 'B3'], C: ['C3', 'E3', 'G3'] };
  const beat = figure(shapes, [[0, 0, 1, 62], [[1, 2], 1, 0.6, 48], [0, 2, 1, 56], [[1, 2], 3, 0.6, 48]]);
  const half = figure(shapes, [[0, 0, 1, 62], [[1, 2], 1, 0.6, 48]]);
  accompany(b, 0, 'Am/Am Dm/Am Am/Am Am/Am Dm/Am Am/Am', half);
  accompany(b, 6, 'Am Am Dm E7 Am Am E7 Am', beat);
  accompany(b, 14, 'Am/Am Dm/Am G/Am Am/Am Dm/Am G/Am', half);
  accompany(b, 20, 'Am Am Dm E7 Am Am E7', beat);
  accompany(b, 27, 'Am', figure(shapes, [[[0, 1], 0, 4, 54]]));
  return close(b, [['On the way to Üsküdar', 3], ['The rain', 3], ['The clerk’s long coat', 4], ['Muddy at the hem', 4], ['He is mine', 3], ['And I am his', 3], ['How well it suits him', 4], ['The starched shirt', 4]]);
}

function canonInD(): Song {
  const b = make({ id: 'canon-in-d', title: 'Canon in D', stars: 3, bpm: 72, meter: four, keyName: 'D major',
    composer: 'Johann Pachelbel', credit: 'Composed around 1690 for three violins and bass. Piano arrangement: AlterLab.',
    description: 'Eight chords, round and round. Each time through, the right hand moves twice as fast; the left hand never needs to hurry.' });
  const slow = 'F#5:2 E5 | D5 C#5 | B4 A4 | B4 C#5';
  const sixths = 'D5+F#5:2 C#5+E5 | B4+D5 A4+C#5 | G4+B4 F#4+A4 | G4+B4 A4+C#5';
  const walk = 'D5:1 F#5 A5 G5 | F#5 D5 F#5 E5 | D5 B4 D5 A4 | G4 B4 A4 G4';
  const run = 'D5:0.5 C#5 D5 D4 C#4 A4 E4 F#4 | D4 D5 C#5 B4 C#5 F#5 A5 B5 | G5 F#5 E5 G5 F#5 E5 D5 C#5 | B4 A4 G4 F#4 E4 G4 F#4 E4';
  b.seq('R', 16, line(slow, 4), { vel: 68 });
  b.seq('R', 32, line(sixths, 4), { vel: 72 });
  b.seq('R', 48, line(walk, 4), { vel: 78 });
  b.seq('R', 64, line(run, 4), { vel: 80 });
  b.seq('R', 80, line(sixths, 4), { vel: 74 });
  b.seq('R', 96, line('F#4+A4+D5:4', 4), { vel: 62 });
  b.seq('R', 0, line('r:4 | r | r | r:2 A4+C#5', 4), { vel: 52 });
  const roots: [string, string, string, string][] = [
    ['D', 'D3', 'A3', 'F#3'], ['A', 'A2', 'E3', 'C#3'], ['Bm', 'B2', 'F#3', 'D3'], ['F#m', 'F#2', 'C#3', 'A2'],
    ['G', 'G2', 'D3', 'B2'], ['D', 'D3', 'A3', 'F#3'], ['G', 'G2', 'D3', 'B2'], ['A', 'A2', 'E3', 'C#3'],
  ];
  for (let round = 0; round < 6; round++) {
    roots.forEach(([name, root, fifth, third], i) => {
      const q = round * 16 + i * 2;
      b.chord(q, 2, name);
      if (round === 0) b.note('L', root, q, 1.9, 58);
      else if (round === 1 || round === 5) b.note('L', root, q, 0.95, 58).note('L', fifth, q + 1, 0.95, 48);
      else [root, third, fifth, third].forEach((p, k) => b.note('L', p, q + k * 0.5, 0.47, k ? 46 : 58));
      b.pedal(q + 0.08, q + 1.98);
    });
  }
  b.chord(96, 4, 'D').note('L', 'D3', 96, 3.8, 54).note('L', 'A3', 96, 3.8, 46).pedal(96.08, 99.9);
  return close(b, [['The bass alone', 4], ['Long notes', 4], ['Two voices', 4], ['Quarter notes', 4], ['Running', 4], ['Two voices again', 5]]);
}

function korobeiniki(): Song {
  const b = make({ id: 'korobeiniki', title: 'Korobeiniki', stars: 3, bpm: 100, meter: four, keyName: 'A minor',
    credit: 'Russian folk song from the 1860s about a pedlar. Arranged for Cadenza.',
    description: 'You know it from a puzzle game. It starts at a walk, and every time round it goes a little faster.' });
  const tune = 'E5:1 B4:0.5 C5 D5:1 C5:0.5 B4 | A4:1 A4:0.5 C5 E5:1 D5:0.5 C5 | B4:1.5 C5:0.5 D5:1 E5 | C5 A4 A4:2 | D5:1.5 F5:0.5 A5:1 G5:0.5 F5 | E5:1.5 C5:0.5 E5:1 D5:0.5 C5 | B4:1 B4:0.5 C5 D5:1 E5 | C5 A4 A4:2';
  const thirds = 'E5:1 B4:0.5 C5 D5:1 C5:0.5 B4 | A4:1 A4:0.5 C5 E5:1 D5:0.5 C5 | B4:1.5 C5:0.5 D5:1 E5 | C5 A4 A4:2 | F4+D5:1.5 F5:0.5 C5+A5:1 G5:0.5 F5 | C5+E5:1.5 C5:0.5 C5+E5:1 D5:0.5 C5 | G#4+B4:1 B4:0.5 C5 B4+D5:1 G#4+E5 | A4+C5 A4 A4:2';
  b.seq('R', 0, line(tune, 4), { vel: 74 });
  b.seq('R', 32, line(tune, 4), { vel: 82 });
  b.seq('R', 64, line(thirds, 4), { vel: 90 });
  const shapes: Shapes = { E7: ['E3', 'B3', 'E2'], Am: ['A2', 'E3', 'A3'], Dm: ['D3', 'A3', 'F3'], C: ['C3', 'G3', 'E3'] };
  const chords = 'E7 Am E7 Am Dm C E7 Am';
  accompany(b, 0, chords, figure(shapes, [[0, 0, 2, 58], [1, 2, 2, 50]]));
  accompany(b, 8, chords, figure(shapes, [[0, 0, 1, 62], [1, 1, 0.7, 50], [0, 2, 1, 58], [1, 3, 0.7, 50]]));
  accompany(b, 16, chords, figure(shapes, [[0, 0, 0.45, 66], [1, 0.5, 0.45, 50], [0, 1, 0.45, 58], [1, 1.5, 0.45, 50], [0, 2, 0.45, 62], [1, 2.5, 0.45, 50], [0, 3, 0.45, 58], [1, 3.5, 0.45, 50]]));
  b.seq('R', 96, line('E5+A5:1 r r:2', 4), { vel: 92 });
  b.seq('L', 96, line('A2+A3:1 r r:2', 4), { vel: 74 });
  b.tempo(32, 116).tempo(64, 132);
  return close(b, [['Walking', 4], ['The pedlar calls', 4], ['Quicker', 4], ['Quicker, second half', 4], ['Running', 4], ['To the end', 5]]);
}

function carolOfTheBells(): Song {
  const b = make({ id: 'carol-of-the-bells', title: 'Carol of the Bells', stars: 3, bpm: 144, meter: three, keyName: 'A minor',
    composer: 'Mykola Leontovych', credit: '“Shchedryk” (1916), built on a Ukrainian New Year chant. Piano arrangement: AlterLab.',
    description: 'Four notes, over and over, while everything around them changes. Keep the bell even and let the left hand tell the story.' });
  const bell = 'C5:1 B4:0.5 C5 A4:1';
  const high = 'E5:1 D5:0.5 E5 C5:1';
  const pair = 'A4+C5:1 B4:0.5 C5 A4:1';
  const rep = (s: string, n: number) => Array.from({ length: n }, () => s).join(' | ');
  b.seq('R', 0, line(rep(bell, 12), 3), { vel: 62 });
  b.seq('R', 36, line(rep(pair, 4), 3), { vel: 76 });
  b.seq('R', 48, line(rep(high, 8), 3), { vel: 88 });
  b.seq('R', 72, line(rep(pair, 4), 3), { vel: 80 });
  b.seq('R', 84, line(rep(bell, 4), 3), { vel: 58 });
  b.seq('R', 96, line('A4:3', 3), { vel: 46 });
  b.seq('L', 12, line('A3:3 | G3 | F3 | E3 | A3 | G3 | F3 | E3', 3), { vel: 56 });
  b.seq('L', 36, line('A2+A3:3 | G2+G3 | F2+F3 | E2+E3', 3), { vel: 66 });
  b.seq('L', 48, line('A2:1 E3 A3 | A2 E3 C4 | F2 C3 F3 | F2 C3 A3 | D3 F3 A3 | D3 A3 F3 | E2 B2 E3 | E2 E3 G#3', 3), { vel: 70 });
  b.seq('L', 72, line('A2+A3:3 | G2+G3 | F2+F3 | E2+E3', 3), { vel: 62 });
  b.seq('L', 84, line('A3:3 | G3 | F3 | E3 | A2', 3), { vel: 46 });
  return close(b, [['One bell', 4], ['The bass comes down', 4], ['Again', 4], ['More bells', 4], ['Ringing out', 4], ['Ringing higher', 4], ['More bells again', 4], ['Far away', 5]]);
}

function mountainKing(): Song {
  const b = make({ id: 'mountain-king', title: 'In the Hall of the Mountain King', stars: 3, bpm: 104, meter: four, keyName: 'A minor',
    composer: 'Edvard Grieg', credit: 'From “Peer Gynt”, Op. 23 (1875). Piano arrangement in A minor: AlterLab, checked against the Mutopia Project edition.',
    description: 'It tiptoes in the left hand, then the right hand joins, and it speeds up until it runs away. Start slower than you want to.' });
  const theme = (o: number) => `A${o}:0.5 B${o} C${o + 1} D${o + 1} E${o + 1} C${o + 1} E${o + 1}:1 | Eb${o + 1}:0.5 B${o} Eb${o + 1}:1 D${o + 1}:0.5 Bb${o} D${o + 1}:1 | A${o}:0.5 B${o} C${o + 1} D${o + 1} E${o + 1} C${o + 1} E${o + 1} A${o + 1} | G${o + 1} E${o + 1} C${o + 1} E${o + 1} G${o + 1}:2`;
  const second = (o: number) => `E${o}:0.5 F#${o} G#${o} A${o} B${o} G#${o} B${o}:1 | C${o + 1}:0.5 G#${o} C${o + 1}:1 B${o}:0.5 G#${o} B${o}:1 | E${o}:0.5 F#${o} G#${o} A${o} B${o} G#${o} B${o}:1 | C${o + 1}:0.5 G#${o} C${o + 1}:1 B${o}:2`;
  b.seq('L', 0, line(theme(2), 4), { vel: 48, legato: 0.6 });
  b.seq('R', 0, line('r:4 | r | r | r:3 E4+G4:1', 4), { vel: 40 });
  b.seq('L', 16, line(second(3), 4), { vel: 54, legato: 0.6 });
  b.seq('R', 16, line('r:1 E4+G#4 r E4+G#4 | r E4+G#4 r E4+G#4 | r E4+G#4 r E4+G#4 | r E4+G#4 r:2', 4), { vel: 42, legato: 0.5 });
  const oom = 'A2:1 E3 A2 E3 | A2 E3 G2 D3 | A2 E3 A2 E3 | C3 G3 C3 G3';
  const oomE = 'E2:1 B2 E2 B2 | A2 E3 E2 B2 | E2 B2 E2 B2 | A2 E3 E2 B2';
  b.seq('R', 32, line(theme(4), 4), { vel: 70, legato: 0.7 });
  b.seq('L', 32, line(oom, 4), { vel: 58, legato: 0.6 });
  b.seq('R', 48, line(second(4), 4), { vel: 78, legato: 0.7 });
  b.seq('L', 48, line(oomE, 4), { vel: 62, legato: 0.6 });
  b.seq('R', 64, line(theme(4), 4), { vel: 92, legato: 0.75 });
  b.seq('L', 64, line(oom, 4), { vel: 76, legato: 0.6 });
  b.seq('R', 80, line('C5+E5+A5:0.5 r r:1 C5+E5+A5:0.5 r r:1 | A4:0.5 B4 C5 D5 E5 C5 E5 A5 | C5+E5+A5:1 r r:2', 4), { vel: 100 });
  b.seq('L', 80, line('A2+A3:0.5 r r:1 A2+A3:0.5 r r:1 | A2:1 E3 A2 E3 | A2+A3:1 r r:2', 4), { vel: 88 });
  b.tempo(16, 112).tempo(32, 122).tempo(48, 134).tempo(64, 148).tempo(80, 160);
  return close(b, [['On tiptoe', 4], ['Closer', 4], ['The right hand joins', 4], ['Faster', 4], ['Running', 4], ['Caught', 3]]);
}

export const TUNES: (() => Song)[] = [
  hotCrossBuns, maryLamb, auClair, oldMacDonald, happyBirthday, jingleBells, rowYourBoat, auldLangSyne, silentNight, ohSusanna,
  brahmsLullaby, weWishYou, katibim, greensleeves, canonInD, korobeiniki, carolOfTheBells, mountainKing,
];
