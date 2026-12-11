// Draws a single note on a five-line staff (treble at middle C and above, bass below) for sight-reading targets.
// Urtext edition: an engraved card, ink on bright paper with a hairline frame, clef and notehead set in Bravura
// (SMuFL), so the target reads like a flash card cut from a score.

import { pc } from '../music/theory';
import { PALETTE } from '../core/palette';

const LETTER_STEP = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const SHARP = new Set([1, 3, 6, 8, 10]);
const MUSIC = 'Bravura, "Bravura Text", serif';
const G_CLEF = '';
const F_CLEF = '';
const HEAD = '';
const SHARP_GLYPH = '';

/** Diatonic step number: C4 = 28 (octave * 7 + letter). */
const diatonic = (m: number): number => (Math.floor(m / 12) - 1) * 7 + LETTER_STEP[pc(m)];

export function staffCanvas(midi: number, ink: string = PALETTE.ink, paper: string = PALETTE.paperBright): HTMLCanvasElement {
  const W = 300;
  const H = 300;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const treble = midi >= 60;
  const bottomLine = treble ? diatonic(64) : diatonic(43); // E4 or G2
  const gap = 22;
  const yOf = (step: number) => H / 2 + 2 * gap - (step - bottomLine) * (gap / 2);
  const x0 = 30;
  const x1 = W - 30;

  // the card
  g.fillStyle = paper;
  g.fillRect(8, 8, W - 16, H - 16);
  g.strokeStyle = ink;
  g.lineWidth = 2;
  g.strokeRect(9, 9, W - 18, H - 18);
  g.lineWidth = 0.75;
  g.strokeRect(15.5, 15.5, W - 31, H - 31);

  // staff
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const y = Math.round(yOf(bottomLine + i * 2)) + 0.5;
    g.beginPath();
    g.moveTo(x0, y);
    g.lineTo(x1, y);
    g.stroke();
  }
  g.textBaseline = 'alphabetic';
  g.font = `${gap * 4}px ${MUSIC}`;
  // SMuFL glyphs sit on the staff with one staff space = 1/4 em: the G clef's origin is the G line, the F clef's
  // origin the F line.
  g.fillText(treble ? G_CLEF : F_CLEF, x0 + 8, treble ? yOf(bottomLine + 2) : yOf(bottomLine + 6));

  const step = diatonic(midi);
  const nx = W * 0.64;
  const ny = yOf(step);
  g.lineWidth = 2.4;
  for (let s = bottomLine - 2; s >= step; s -= 2) {
    g.beginPath();
    g.moveTo(nx - 22, yOf(s));
    g.lineTo(nx + 38, yOf(s));
    g.stroke();
  }
  for (let s = bottomLine + 10; s <= step; s += 2) {
    g.beginPath();
    g.moveTo(nx - 22, yOf(s));
    g.lineTo(nx + 38, yOf(s));
    g.stroke();
  }
  g.font = `${gap * 4}px ${MUSIC}`;
  g.fillText(HEAD, nx - 8, ny);
  if (SHARP.has(pc(midi))) g.fillText(SHARP_GLYPH, nx - 44, ny);
  return c;
}
