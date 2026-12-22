// Engraved figures for the lessons, in SVG: a keyboard, a staff, the two hands, the note values, dynamics and a
// rhythm line. Ink on paper, blue pencil for what to play, red pencil for a wrong key, Bravura for music.

import { t } from '../core/i18n';
import { useEffect, useState } from 'react';
import { game } from '../game/instance';
import { makeKey, signatureLetters, spell, type Key } from '../music/keys';
import { isBlack, pc } from '../music/theory';
import type { Figure, Mark } from '../lessons/course';
import type { BeatMark } from '../modes/lesson';

const INK = '#1B1A17';
const INK2 = '#646057';
const PAPER = '#FBF8F1';
const PAPER3 = '#E6DFCF';
const BLUE = '#2F5DA8';
const BLUE_WASH = '#DCE5F2';
const RED = '#C2362B';
const SERIF = '"EB Garamond Variable", "EB Garamond", Garamond, Georgia, serif';
const SANS = '"Inter Variable", Inter, system-ui, sans-serif';
const MUSIC = 'Bravura';
const LETTER = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

/** Keys held right now, from any input. */
export function useHeld(): Set<number> {
  const [held, setHeld] = useState<Set<number>>(() => new Set(game().input.held.keys()));
  useEffect(() => game().input.onNote(() => setHeld(new Set(game().input.held.keys()))), []);
  return held;
}

const play = (m: number) => {
  const g = game();
  g.input.emitNote(m, 80, performance.now(), 'keys');
  window.setTimeout(() => g.input.emitNote(m, 0, performance.now(), 'keys'), 380);
};

export function KeysFigure({ f, found, wrong, next }: { f: Extract<Figure, { kind: 'keys' }>; found?: readonly number[]; wrong?: number | null; next?: number }) {
  const held = useHeld();
  const WW = 30;
  const WH = 132;
  const BW = 18;
  const BH = 84;
  // A black key needs a white neighbour on each side, even at the edge of a diagram.
  const from = isBlack(f.from) ? f.from - 1 : f.from;
  const to = isBlack(f.to) ? f.to + 1 : f.to;
  const whites: number[] = [];
  const blacks: number[] = [];
  for (let m = from; m <= to; m++) (isBlack(m) ? blacks : whites).push(m);
  const xw = new Map(whites.map((m, i) => [m, i * WW]));
  const xOf = (m: number): number => (isBlack(m) ? (xw.get(m - 1) ?? 0) + WW - BW / 2 : (xw.get(m) as number));
  const width = whites.length * WW;
  const markOf = (m: number): Mark | 'held' | 'wrong' | undefined => {
    if (wrong === m) return 'wrong';
    if (held.has(m) || next === m) return 'held';
    if (found?.includes(m)) return 'done';
    return f.marks?.[m];
  };
  const fillWhite = (k?: string) => (k === 'held' ? BLUE_WASH : k === 'target' ? BLUE_WASH : k === 'done' ? '#E9EEF6' : k === 'ink' ? PAPER3 : PAPER);
  const fillBlack = (k?: string) => (k === 'held' || k === 'target' ? BLUE : k === 'done' ? '#5877AE' : INK);
  const label = (m: number): string | null => {
    const L = f.labels;
    if (!L) return null;
    if (typeof L === 'object') return L[m] ? t(L[m]) : null;
    if (L === 'all') return LETTER[pc(m)];
    if (L === 'c') return pc(m) === 0 ? `C${Math.floor(m / 12) - 1}` : null;
    return isBlack(m) ? null : LETTER[pc(m)];
  };
  const fingerY = (m: number) => -10 - (isBlack(m) ? 12 * (label(m)?.split(' ').length ?? 0) : 0);
  const top = Math.max(f.groups ? 26 : f.fingers || blacks.some(label) ? 34 : 8,
    ...Object.keys(f.fingers ?? {}).map(m => 18 - fingerY(+m)));
  const H = top + WH + (f.steps ? 34 : 6);
  // groups of two and three black keys
  const groups: { from: number; to: number; n: number }[] = [];
  if (f.groups) {
    for (const m of blacks) {
      const p = pc(m);
      if (p === 1) groups.push({ from: m, to: m + 2, n: 2 });
      if (p === 6) groups.push({ from: m, to: m + 4, n: 3 });
    }
  }
  return (
    <figure className="fig">
      <svg viewBox={`-2 0 ${width + 4} ${H}`} width="100%" style={{ maxWidth: width + 4 }} role="img" aria-label={t('Keyboard diagram')}>
        <g transform={`translate(0 ${top})`}>
          {whites.map((m) => {
            const k = markOf(m);
            const x = xw.get(m) as number;
            const lab = label(m);
            return (
              <g key={m} onPointerDown={() => play(m)} style={{ cursor: 'pointer' }}>
                <rect x={x + 0.5} y={0.5} width={WW - 1} height={WH} rx={2.5} fill={next === m ? BLUE : fillWhite(k)} stroke={k === 'wrong' ? RED : INK} strokeWidth={k === 'wrong' ? 2.2 : 1.1} />
                {(k === 'target' || k === 'held') && <rect x={x + 4} y={WH - 7} width={WW - 8} height={3} fill={BLUE} />}
                {lab && (
                  <text x={x + WW / 2} y={WH - 14} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={15} fill={next === m ? PAPER : k === 'target' ? BLUE : INK}>
                    {lab}
                  </text>
                )}
              </g>
            );
          })}
          {blacks.map((m) => {
            const k = markOf(m);
            const x = xOf(m);
            return (
              <g key={m} onPointerDown={(e) => { e.stopPropagation(); play(m); }} style={{ cursor: 'pointer' }}>
                <rect x={x} y={0} width={BW} height={BH} rx={2} fill={fillBlack(k)} stroke={k === 'wrong' ? RED : INK} strokeWidth={k === 'wrong' ? 2.2 : 1} />
                <rect x={x + 3} y={3} width={2} height={BH - 12} fill={PAPER} opacity={0.18} />
                {next === m && <circle cx={x + BW / 2} cy={BH - 10} r={4} fill={PAPER} />}
              </g>
            );
          })}
          {/* black-key names and fingers sit above the keyboard */}
          {blacks.map((m) => {
            const lab = label(m);
            if (!lab) return null;
            const parts = lab.split(' ');
            return (
              <text key={`l${m}`} x={xOf(m) + BW / 2} y={-6 - (parts.length - 1) * 12} textAnchor="middle" fontFamily={SANS} fontSize={11} fontWeight={600} fill={f.marks?.[m] === 'target' ? BLUE : INK}>
                {parts.map((p, i) => (
                  <tspan key={i} x={xOf(m) + BW / 2} dy={i ? 12 : 0}>{p}</tspan>
                ))}
              </text>
            );
          })}
          {f.fingers &&
            Object.entries(f.fingers).map(([ms, n]) => {
              const m = +ms;
              const x = isBlack(m) ? xOf(m) + BW / 2 : (xw.get(m) ?? 0) + WW / 2;
              return (
                <text key={`f${m}`} x={x} y={fingerY(m)} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontWeight={640} fontSize={18} fill={INK}>
                  {n}
                </text>
              );
            })}
          {groups.map((gr, i) => {
            const x0 = xOf(gr.from);
            const x1 = xOf(gr.to) + BW;
            return (
              <g key={`g${i}`} stroke={INK2} fill="none" strokeWidth={1}>
                <path d={`M${x0} -6 V-12 H${x1} V-6`} />
                <text x={(x0 + x1) / 2} y={-15} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={14} fill={INK2} stroke="none">
                  {gr.n}
                </text>
              </g>
            );
          })}
          {f.steps?.map(([a, b, lab], i) => {
            const cx = (m: number) => (isBlack(m) ? xOf(m) + BW / 2 : (xw.get(m) ?? 0) + WW / 2);
            const x0 = cx(a);
            const x1 = cx(b);
            return (
              <g key={`s${i}`} stroke={INK} fill="none" strokeWidth={1.2}>
                <path d={`M${x0} ${WH + 6} Q${(x0 + x1) / 2} ${WH + 22} ${x1} ${WH + 6}`} />
                <text x={(x0 + x1) / 2} y={WH + 31} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={13} fill={INK} stroke="none">
                  {t(String(lab))}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      {f.caption && <figcaption>{t(f.caption)}</figcaption>}
    </figure>
  );
}

// ---------- staff ----------

const SP = 11; // staff space in px
const G = { gClef: '', fClef: '', brace: '', whole: '', black: '', sharp: '', flat: '', natural: '' };
const ACC: Record<number, string> = { [-1]: G.flat, 0: G.natural, 1: G.sharp };
const SIG = { trebleSharp: [38, 35, 39, 36, 33, 37, 34], trebleFlat: [34, 37, 33, 36, 32, 35, 31], bassSharp: [24, 21, 25, 22, 19, 23, 20], bassFlat: [20, 23, 19, 22, 18, 21, 17] };

/** The key with this many sharps (or flats, negative): major, or its relative minor so that chromatic notes are
 * spelled the minor way (D♯ in E minor, not E♭). */
function keyFromFifths(fifths = 0, minor = false): Key {
  const majorTonic = ((fifths * 7) % 12 + 12) % 12;
  return minor ? makeKey((majorTonic + 9) % 12, 'minor') : makeKey(majorTonic, 'major');
}

interface StaffNote {
  midi: number;
  /** On the grand staff, write this note on the bass staff even if it is middle C or above (a left-hand note). */
  bass?: boolean;
  label?: string;
  at?: number;
  state?: 'done' | 'current' | 'wrong';
}

/** One staff (treble or bass) or the grand staff, with a few notes. */
export function StaffFigure(props: { clef: 'treble' | 'bass' | 'grand'; notes?: StaffNote[]; names?: 'lines' | 'spaces' | 'both'; fifths?: number; minor?: boolean; time?: [number, number]; caption?: string; big?: boolean }) {
  const { clef, fifths = 0, time } = props;
  const key = keyFromFifths(fifths, props.minor);
  const sig = signatureLetters(key);
  const sp = props.big ? SP * 1.35 : SP;
  const grand = clef === 'grand';
  const trebleTop = sp * 4.5;
  const bassTop = grand ? trebleTop + sp * 4 + sp * 6 : trebleTop;
  const yT = (step: number) => trebleTop + sp * 4 - (step - 30) * (sp / 2);
  const yB = (step: number) => bassTop + sp * 4 - (step - 18) * (sp / 2);
  const onTreble = (n: StaffNote) => (clef === 'treble' ? true : clef === 'bass' ? false : n.bass ? false : n.midi >= 60);
  const H = bassTop + sp * 4 + sp * 5;
  const x0 = grand ? 22 : 6;
  const clefX = x0 + 8;
  const sigX = clefX + sp * 3.2;
  const timeX = sigX + sig.length * sp * 1.05 + (sig.length ? sp * 0.6 : 0);
  const notesX = timeX + (time ? sp * 3 : sp * 0.6);
  const notes = props.notes ?? [];
  const spanAt = Math.max(1, ...notes.map((n, i) => n.at ?? i));
  const W = props.names ? notesX + sp * 26 : Math.max(notesX + sp * 9, notesX + sp * 3.6 * (spanAt + 1.6));
  const staffTops = grand ? [trebleTop, bassTop] : [trebleTop];
  const noteX = (n: StaffNote, i: number) => notesX + sp * 2 + (n.at ?? i) * sp * 3.6;
  // accidentals with memory through the figure (one bar)
  const memory = new Map<string, number>();
  const sigAlter = (letter: number) => sig.find((s) => s.letter === letter)?.alter ?? 0;
  const drawn = notes.map((n) => {
    const s = spell(n.midi, key);
    const k = `${onTreble(n) ? 'T' : 'B'}${s.step}`;
    const cur = memory.has(k) ? (memory.get(k) as number) : sigAlter(s.letter);
    memory.set(k, s.alter);
    return { ...n, s, acc: s.alter !== cur ? ACC[s.alter] ?? '' : '' };
  });
  // line and space names
  const nameNotes: { step: number; letter: string; x: number }[] = [];
  if (props.names) {
    const lines = clef === 'bass' ? [18, 20, 22, 24, 26] : [30, 32, 34, 36, 38];
    const spaces = clef === 'bass' ? [19, 21, 23, 25] : [31, 33, 35, 37];
    const L = 'CDEFGAB';
    const letter = (st: number) => L[((st % 7) + 7) % 7];
    let x = notesX + sp * 2;
    if (props.names !== 'spaces') lines.forEach((st) => { nameNotes.push({ step: st, letter: letter(st), x }); x += sp * 2.6; });
    if (props.names === 'both') x += sp * 2;
    if (props.names !== 'lines') spaces.forEach((st) => { nameNotes.push({ step: st, letter: letter(st), x }); x += sp * 2.6; });
  }
  const yOf = (step: number, treble: boolean) => (treble ? yT(step) : yB(step));
  const ledger = (step: number, treble: boolean, x: number) => {
    const out: number[] = [];
    const lo = treble ? 30 : 18;
    const hi = treble ? 38 : 26;
    for (let s = lo - 2; s >= step; s -= 2) out.push(s);
    for (let s = hi + 2; s <= step; s += 2) out.push(s);
    return out.map((s) => <line key={s} x1={x - sp * 0.45} x2={x + sp * 1.65} y1={yOf(s, treble)} y2={yOf(s, treble)} stroke={INK} strokeWidth={1.1} />);
  };
  const digits = (n: number) => String(n).split('').map((d) => String.fromCharCode(0xe080 + +d)).join('');
  return (
    <figure className="fig">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ maxWidth: W * (props.big ? 1 : 1.25) }} role="img" aria-label={t('Staff')}>
        {staffTops.map((top) => [0, 1, 2, 3, 4].map((i) => <line key={`${top}-${i}`} x1={x0} x2={W - 4} y1={top + i * sp} y2={top + i * sp} stroke={INK} strokeWidth={1} opacity={0.85} />))}
        <line x1={x0} x2={x0} y1={trebleTop} y2={bassTop + sp * 4} stroke={INK} strokeWidth={1.4} />
        <line x1={W - 4} x2={W - 4} y1={trebleTop} y2={bassTop + sp * 4} stroke={INK} strokeWidth={1.2} />
        {grand && (
          <text x={x0 - 18} y={bassTop + sp * 4} fontFamily={MUSIC} fontSize={bassTop + sp * 4 - trebleTop} fill={INK}>
            {G.brace}
          </text>
        )}
        {(clef === 'treble' || grand) && <text x={clefX} y={yT(32)} fontFamily={MUSIC} fontSize={sp * 4} fill={INK}>{G.gClef}</text>}
        {(clef === 'bass' || grand) && <text x={clefX} y={yB(24)} fontFamily={MUSIC} fontSize={sp * 4} fill={INK}>{G.fClef}</text>}
        {sig.map((s, i) => (
          <g key={i}>
            {(clef === 'treble' || grand) && <text x={sigX + i * sp * 1.05} y={yT((s.alter > 0 ? SIG.trebleSharp : SIG.trebleFlat)[i])} fontFamily={MUSIC} fontSize={sp * 4} fill={INK}>{s.alter > 0 ? G.sharp : G.flat}</text>}
            {(clef === 'bass' || grand) && <text x={sigX + i * sp * 1.05} y={yB((s.alter > 0 ? SIG.bassSharp : SIG.bassFlat)[i])} fontFamily={MUSIC} fontSize={sp * 4} fill={INK}>{s.alter > 0 ? G.sharp : G.flat}</text>}
          </g>
        ))}
        {time &&
          staffTops.map((top) => (
            <g key={`t${top}`} fontFamily={MUSIC} fontSize={sp * 4} fill={INK}>
              <text x={timeX} y={top + sp}>{digits(time[0])}</text>
              <text x={timeX} y={top + sp * 3}>{digits(time[1])}</text>
            </g>
          ))}
        {nameNotes.map((n, i) => (
          <g key={`n${i}`}>
            {ledger(n.step, clef !== 'bass', n.x)}
            <text x={n.x} y={yOf(n.step, clef !== 'bass')} fontFamily={MUSIC} fontSize={sp * 4} fill={INK}>{G.whole}</text>
            <text x={n.x + sp * 0.62} y={(clef === 'bass' ? yB(16) : yT(28)) + sp * 0.6} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={sp * 1.6} fill={i < (props.names === 'spaces' ? 0 : props.names === 'lines' ? 99 : 5) ? INK : BLUE}>
              {n.letter}
            </text>
          </g>
        ))}
        {drawn.map((n, i) => {
          const treble = onTreble(n);
          const x = noteX(n, i);
          const y = yOf(n.s.step, treble);
          const col = n.state === 'done' ? BLUE : n.state === 'wrong' ? RED : INK;
          const op = n.state === 'done' ? 0.55 : 1;
          const mid = treble ? 34 : 22;
          const up = n.s.step < mid;
          const headW = sp * 1.18;
          return (
            <g key={`d${i}`} opacity={op}>
              {ledger(n.s.step, treble, x)}
              {n.acc && <text x={x - sp * 1.45} y={y} fontFamily={MUSIC} fontSize={sp * 4} fill={col}>{n.acc}</text>}
              <text x={x} y={y} fontFamily={MUSIC} fontSize={sp * 4} fill={col}>{G.black}</text>
              <line x1={up ? x + headW - 0.6 : x + 0.6} x2={up ? x + headW - 0.6 : x + 0.6} y1={up ? y - sp * 0.2 : y + sp * 0.2} y2={up ? y - sp * 3.4 : y + sp * 3.4} stroke={col} strokeWidth={1.2} />
              {n.label && (
                <text x={x + headW / 2} y={H - sp * 0.8} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={sp * 1.5} fill={INK}>
                  {n.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {props.caption && <figcaption>{props.caption}</figcaption>}
    </figure>
  );
}

// ---------- hands ----------

export function HandFigure({ caption }: { caption?: string }) {
  // Two hands drawn as engraved outlines, palms down, numbered from the thumb.
  const hand = (mirror: boolean, ox: number) => {
    const fingers = [
      { n: 1, x: 8, h: 46, w: 25, y: 70, r: -0.5 },
      { n: 2, x: 40, h: 78, w: 22, y: 30, r: -0.06 },
      { n: 3, x: 66, h: 88, w: 22, y: 20, r: 0 },
      { n: 4, x: 92, h: 80, w: 21, y: 28, r: 0.05 },
      { n: 5, x: 116, h: 60, w: 19, y: 48, r: 0.14 },
    ];
    return (
      <g transform={`translate(${ox} 0) ${mirror ? 'translate(150 0) scale(-1 1)' : ''}`}>
        <path d="M18 120 C 12 150, 26 182, 70 188 C 118 192, 138 168, 136 128 L 134 104 L 22 104 Z" fill={PAPER} stroke={INK} strokeWidth={1.3} />
        {fingers.map((f) => (
          <g key={f.n} transform={`rotate(${(f.r * 180) / Math.PI} ${f.x + f.w / 2} ${f.y + f.h})`}>
            <rect x={f.x} y={f.y} width={f.w} height={f.h + 14} rx={f.w / 2} fill={PAPER} stroke={INK} strokeWidth={1.3} />
            <path d={`M${f.x + 5} ${f.y + 12} q${f.w / 2 - 5} -5 ${f.w - 10} 0`} fill="none" stroke={INK2} strokeWidth={0.8} />
          </g>
        ))}
        <path d="M24 108 L 132 108" stroke={PAPER} strokeWidth={4} />
        {fingers.map((f) => (
          <text key={`n${f.n}`} transform={mirror ? `translate(${2 * (f.x + f.w / 2)} 0) scale(-1 1)` : undefined} x={f.x + f.w / 2} y={f.y - 8 + (f.n === 1 ? 4 : 0)} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontWeight={640} fontSize={22} fill={INK}>
            {f.n}
          </text>
        ))}
      </g>
    );
  };
  return (
    <figure className="fig">
      <svg viewBox="0 -6 360 206" width="100%" style={{ maxWidth: 460 }} role="img" aria-label={t('Finger numbers: thumb 1 to little finger 5 on both hands')}>
        {hand(true, 8)}
        {hand(false, 200)}
        <text x={83} y={204} textAnchor="middle" fontFamily={SANS} fontSize={11} fontWeight={600} letterSpacing="0.14em" fill={INK2}>{t('LEFT HAND')}</text>
        <text x={275} y={204} textAnchor="middle" fontFamily={SANS} fontSize={11} fontWeight={600} letterSpacing="0.14em" fill={INK2}>{t('RIGHT HAND')}</text>
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

// ---------- note values ----------

export function ValuesFigure({ caption }: { caption?: string }) {
  const rows: { name: string; beats: string; glyph: string; n: number }[] = [
    { name: 'Whole note', beats: '4 beats', glyph: '', n: 1 },
    { name: 'Half note', beats: '2 beats', glyph: '', n: 2 },
    { name: 'Quarter note', beats: '1 beat', glyph: '', n: 4 },
    { name: 'Eighth note', beats: '½ beat', glyph: '', n: 8 },
  ];
  const X0 = 150;
  const BW = 66; // one beat
  return (
    <figure className="fig">
      <svg viewBox="0 0 430 236" width="100%" style={{ maxWidth: 520 }} role="img" aria-label={t('Note values against four beats')}>
        {[0, 1, 2, 3].map((b) => (
          <g key={b}>
            <line x1={X0 + b * BW} x2={X0 + b * BW} y1={22} y2={228} stroke={INK2} strokeDasharray="2 4" strokeWidth={0.8} />
            <text x={X0 + b * BW + 4} y={16} fontFamily={SERIF} fontStyle="italic" fontSize={15} fill={INK}>{b + 1}</text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = 66 + i * 52;
          return (
            <g key={r.name}>
              <text x={0} y={y - 6} fontFamily={SERIF} fontStyle="italic" fontSize={17} fill={INK}>{t(r.name)}</text>
              <text x={0} y={y + 12} fontFamily={SANS} fontSize={12} fill={INK2}>{t(r.beats)}</text>
              {Array.from({ length: r.n }, (_, k) => (
                <g key={k}>
                  <text x={X0 + 6 + (k * 4 * BW) / r.n} y={y + 4} fontFamily={MUSIC} fontSize={36} fill={INK}>{r.glyph}</text>
                  <line x1={X0 + (k * 4 * BW) / r.n + 2} x2={X0 + ((k + 1) * 4 * BW) / r.n - 4} y1={y + 16} y2={y + 16} stroke={BLUE} strokeWidth={2} opacity={0.5} />
                </g>
              ))}
            </g>
          );
        })}
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

// ---------- dynamics ----------

export function DynamicsFigure({ caption, vel }: { caption?: string; vel?: number | null }) {
  const levels = [
    { g: '', it: 'pianissimo', en: 'very soft', lo: 1, hi: 40 },
    { g: '', it: 'piano', en: 'soft', lo: 41, hi: 56 },
    { g: '', it: 'mezzo piano', en: 'medium soft', lo: 57, hi: 71 },
    { g: '', it: 'mezzo forte', en: 'medium loud', lo: 72, hi: 87 },
    { g: '', it: 'forte', en: 'loud', lo: 88, hi: 103 },
    { g: '', it: 'fortissimo', en: 'very loud', lo: 104, hi: 127 },
  ];
  return (
    <figure className="fig">
      <svg viewBox="0 0 480 200" width="100%" style={{ maxWidth: 560 }} role="img" aria-label={t('Dynamic markings from pianissimo to fortissimo')}>
        {levels.map((l, i) => {
          const x = 10 + i * 78;
          const h = 22 + i * 14;
          const on = vel !== null && vel !== undefined && vel >= l.lo && vel <= l.hi;
          return (
            <g key={l.it}>
              <rect x={x} y={110 - h} width={44} height={h} fill={on ? BLUE_WASH : PAPER} stroke={on ? BLUE : INK} strokeWidth={on ? 2 : 1} />
              <text x={x + 22} y={142} textAnchor="middle" fontFamily={MUSIC} fontSize={30} fill={on ? BLUE : INK}>{l.g}</text>
              <text x={x + 22} y={168} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={13} fill={INK}>{l.it}</text>
              <text x={x + 22} y={184} textAnchor="middle" fontFamily={SANS} fontSize={10.5} fill={INK2}>{t(l.en)}</text>
            </g>
          );
        })}
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}

// ---------- rhythm ----------

/** A one-line rhythm with its counts; marks show how each note landed. */
export function RhythmFigure({ pattern, rests = [], beats, meter = 4, marks, beat, caption }: { pattern: number[]; rests?: number[]; beats: number; meter?: number; marks?: readonly BeatMark[]; beat?: number; caption?: string }) {
  const BW = beats > 4 ? 44 : 78;
  const X0 = 26;
  const W = X0 + beats * BW + 20;
  const glyphFor = (len: number) => (len >= 4 ? '' : len >= 2 ? '' : len >= 1 ? '' : '');
  const repeats = marks ? Math.max(1, Math.round(marks.length / pattern.length)) : 1;
  // the most recent repeat that has any marks
  let rep = 0;
  if (marks) for (let r = 0; r < repeats; r++) if (marks.slice(r * pattern.length, (r + 1) * pattern.length).some((m) => m)) rep = r;
  const counts: string[] = [];
  const events = [...pattern, ...rests, beats].sort((a, b) => a - b);
  const length = (p: number) => events[events.indexOf(p) + 1] - p;
  for (let b = 0; b < beats; b++) counts.push(String((b % meter) + 1));
  return (
    <figure className="fig">
      <svg viewBox={`0 0 ${W} 132`} width="100%" style={{ maxWidth: W * 1.1 }} role="img" aria-label={t('Rhythm')}>
        <line x1={X0 - 10} x2={W - 8} y1={60} y2={60} stroke={INK} strokeWidth={1} />
        {Array.from({ length: Math.floor(beats / meter) + 1 }, (_, b) => (
          <line key={b} x1={X0 - 10 + b * meter * BW} x2={X0 - 10 + b * meter * BW} y1={44} y2={76} stroke={INK} strokeWidth={b === 0 ? 1.6 : 1} />
        ))}
        {rests.map(p => (
          <text key={p} x={X0 + p * BW} y={60} fontFamily={MUSIC} fontSize={34} fill={INK2}>
            {length(p) >= 1 ? '\uE4E5' : '\uE4E6'}
          </text>
        ))}
        {pattern.map((p, j) => {
          const duration = length(p);
          const x = X0 + p * BW;
          const m = marks?.[rep * pattern.length + j] ?? null;
          return (
            <g key={j}>
              <text x={x} y={60} fontFamily={MUSIC} fontSize={34} fill={m === 'miss' ? RED : m ? BLUE : INK}>{glyphFor(duration)}</text>
              {(duration === 1.5 || duration === 3) && <text x={x + 15} y={56} fontFamily={MUSIC} fontSize={34} fill={INK}>{'\uE1E7'}</text>}
              {m === 'hit' && <path d={`M${x - 2} 98 l5 6 l11 -14`} fill="none" stroke={BLUE} strokeWidth={2.2} strokeLinecap="round" />}
              {(m === 'early' || m === 'late' || m === 'short') && (
                <text x={x + 5} y={104} textAnchor="middle" fontFamily={SANS} fontSize={10.5} fontWeight={600} fill={m === 'short' ? RED : INK2}>{t(m === 'early' ? 'early' : m === 'late' ? 'late' : 'too short')}</text>
              )}
              {m === 'miss' && <ellipse cx={x + 6} cy={55} rx={13} ry={10} fill="none" stroke={RED} strokeWidth={1.8} />}
            </g>
          );
        })}
        {counts.map((c, b) => (
          <text key={b} x={X0 + b * BW + 5} y={124} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={15} fill={beat === b ? BLUE : INK2} fontWeight={beat === b ? 700 : 400}>
            {c}
          </text>
        ))}
        {pattern.some((p) => p % 1) &&
          counts.map((_, b) => (
            <text key={`a${b}`} x={X0 + (b + 0.5) * BW + 5} y={124} textAnchor="middle" fontFamily={SERIF} fontStyle="italic" fontSize={13} fill={INK2}>
              &amp;
            </text>
          ))}
      </svg>
      {caption && <figcaption>{caption}</figcaption>}
    </figure>
  );
}
