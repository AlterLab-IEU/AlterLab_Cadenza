import { useEffect, useState } from 'react';
import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { ARCADE_INFO, arcadeHud, type ArcadeId } from '../modes/arcade/common';
import type { HuntTier } from '../modes/arcade/noteHunt';
import { arcadeBest } from '../core/progress';
import { DYNAMICS, MAJOR_ROOT_NAMES, MINOR_ROOT_NAMES, SCALES, type ScaleId } from '../music/theory';
import { GLYPH, type Level } from '../music/dynamics';
import type { Hand } from '../music/song';
import { BackButton, Seg, Toggle } from './kit';
import { Art } from './art';
import { TandemPicker } from './Tandem';
import { tandemCleared, tandemNext } from '../modes/tandem';
import { RUNGS } from '../music/tandem';
import { num, t, tn } from '../core/i18n';

/** The order of the training list: reading, harmony, touch, technique, the two hands, ear. */
const GAMES: ArcadeId[] = ['notehunt', 'chordsiege', 'updraft', 'scalerunner', 'tandem', 'echo'];

const CARD_ART: Record<ArcadeId, [string, string]> = {
  notehunt: ['game-notehunt', '♩'],
  chordsiege: ['game-chordsiege', '♮'],
  updraft: ['game-updraft', 'ƒ'],
  scalerunner: ['game-scalerunner', '♯'],
  tandem: ['game-tandem', '♫'],
  echo: ['game-echo', '♪'],
};

export function ArcadeMenu() {
  const scaleRun = useStore(app, (s) => s.scaleRun);
  const tandemRun = useStore(app, (s) => s.tandemRun);
  const [rung, setRung] = useState(tandemNext);
  const [tier, setTier] = useState<HuntTier>('names');
  const [hints, setHints] = useState(false);
  const [wave, setWave] = useState(1);
  const [root, setRoot] = useState(0);
  const [scale, setScale] = useState<ScaleId>('major');
  const [hand, setHand] = useState<Hand>('R');
  const [sel, setSel] = useState<ArcadeId>(() => (app.get().arcade === 'tandem' ? 'tandem' : 'notehunt'));
  const controls: Record<ArcadeId, React.ReactNode> = {
    notehunt: (
      <Seg value={tier} onChange={setTier} label={t('Tier')} options={[{ value: 'lanes', label: t('In lane') }, { value: 'names', label: t('Names') }, { value: 'octaves', label: t('With octave') }, { value: 'staff', label: t('On the staff') }]} />
    ),
    chordsiege: (
      <>
        <Seg value={wave} onChange={setWave} label={t('Start wave')} options={[{ value: 1, label: t('C major') }, { value: 2, label: t('All triads') }, { value: 3, label: t('Sevenths') }, { value: 4, label: t('Colours') }]} />
        <Toggle checked={hints} onChange={setHints}>{t('Show chord tones')}</Toggle>
      </>
    ),
    updraft: null,
    scalerunner: (
      <>
        <div className="keys12">
          {(SCALES[scale].family === 'minor' ? MINOR_ROOT_NAMES : MAJOR_ROOT_NAMES).map((n, i) => (
            <button key={n} className={[1, 3, 6, 8, 10].includes(i) ? 'blk' : ''} aria-pressed={root === i} onClick={() => setRoot(i)}>{n}</button>
          ))}
        </div>
        <Seg value={scale} onChange={setScale} label={t('Scale')} options={(['major', 'minor', 'harmMinor', 'majPent', 'minPent', 'blues'] as ScaleId[]).map((s) => ({ value: s, label: t(SCALES[s].name) }))} />
        <Seg value={hand} onChange={setHand} label={t('Hand')} options={[{ value: 'R', label: t('Right') }, { value: 'L', label: t('Left') }]} />
      </>
    ),
    tandem: <TandemPicker rung={rung} onChange={setRung} />,
    echo: null,
  };
  const start: Record<ArcadeId, () => void> = {
    notehunt: () => game().startArcade('notehunt', { tier }),
    chordsiege: () => game().startArcade('chordsiege', { hints, wave }),
    updraft: () => game().startArcade('updraft', {}),
    scalerunner: () => game().startArcade('scalerunner', { root: (hand === 'R' ? 60 : 48) + root, scale, hand }),
    tandem: () => game().startArcade('tandem', { rung }),
    echo: () => game().startArcade('echo', {}),
  };
  const info = ARCADE_INFO[sel];
  // Tandem's number is the rungs cleared, read from the ladder; the other games keep a best score
  const bestOf = (id: ArcadeId): number => (id === 'tandem' ? tandemCleared().filter(Boolean).length : arcadeBest(id));
  const best = bestOf(sel);
  return (
    <div className="page interactive">
      <div className="page-head">
        <div>
          <BackButton onClick={() => game().go('home')} />
          <h1>{t('Training')}</h1>
        </div>
        {scaleRun && (
          <span className="chip">{t('Last Scale Runner: best clean tempo {n} BPM', { n: scaleRun.bestBpm || '—' })}{scaleRun.record ? ` · ${t('new best')}` : ''}</span>
        )}
        {tandemRun && (
          <span className="chip">
            {tandemRun.finished ? t('Tandem: the whole ladder cleared') : `${tn(tandemRun.cleared, 'Last Tandem: {n} rung cleared, stopped on {rung}', 'Last Tandem: {n} rungs cleared, stopped on {rung}', { rung: t(RUNGS[tandemRun.rung].title) })}${tandemRun.bpm ? ` · ${tandemRun.bpm} BPM` : ''}`}
            {tandemRun.record ? ` · ${t('new best')}` : ''}
          </span>
        )}
      </div>
      <div className="training">
        <div className="game-list" role="listbox" aria-label={t('Games')}>
          {GAMES.map((id) => {
            const g = ARCADE_INFO[id];
            const b = bestOf(id);
            return (
              <button key={id} role="option" aria-selected={sel === id} className="game-row" onClick={() => { game().sfx?.tick(); setSel(id); }} onDoubleClick={start[id]}>
                <Art name={CARD_ART[id][0]} fallback={CARD_ART[id][1]} className="art" />
                <span className="txt">
                  <span className="t">{t(g.title)}</span>
                  <span className="skill">{t(g.skill)}</span>
                </span>
                <span className="best">{b > 0 ? <><b>{num(b)}</b><span>{id === 'scalerunner' ? 'BPM' : id === 'tandem' ? t('of {n}', { n: RUNGS.length }) : t('best')}</span></> : <span>{t('new')}</span>}</span>
              </button>
            );
          })}
        </div>
        <div className="panel game-detail" key={sel}>
          <div className="top">
            <Art name={CARD_ART[sel][0]} fallback={CARD_ART[sel][1]} className="art" />
            <div>
              <h2>{t(info.title)}</h2>
              <div className="skill">{t(info.skill)}</div>
            </div>
          </div>
          <p className="blurb">{t(info.blurb)}</p>
          <ul className="does">{info.does.map((d) => <li key={d}>{t(d)}</li>)}</ul>
          {controls[sel] && <div className="controls">{controls[sel]}</div>}
          <div className="spread">
            <span className="mono muted" style={{ fontSize: 12 }}>{sel === 'scalerunner' ? (best > 0 ? t('Best clean run {n} BPM', { n: best }) : t('No clean run yet')) : sel === 'tandem' ? t('{a} of {b} rungs cleared', { a: best, b: RUNGS.length }) : best > 0 ? t('Best {n}', { n: num(best) }) : t('Not played yet')}</span>
          </div>
          <div className="actions">
            <button className="btn primary" onClick={start[sel]}>{t('Play {title}', { title: t(info.title) })}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The start card: what the game trains and what to do, held for three seconds, then gone. */
function StartCard({ game: id, run, prompt }: { game: ArcadeId; run: number; prompt: string }) {
  const [shown, setShown] = useState(run);
  useEffect(() => {
    setShown(run);
    const t = window.setTimeout(() => setShown(-1), 3400);
    return () => window.clearTimeout(t);
  }, [run]);
  if (shown !== run) return null;
  const info = ARCADE_INFO[id];
  return (
    <div className="start-card" key={run} aria-live="polite">
      <div className="eyebrow">{t(info.skill)}</div>
      <div className="title">{t(info.title)}</div>
      <div className="say">{prompt}</div>
      <div className="ready">{t('Get ready')}</div>
    </div>
  );
}

/** What you have hit so far, kept the way you would on paper: four strokes and one across. */
function Tally({ n }: { n: number }) {
  const shown = Math.min(n, 100);
  const groups = Math.ceil(shown / 5);
  const cols = 5;
  // hand-drawn, but the same every time: each stroke leans by an amount fixed by its place
  const lean = (i: number) => (((i * 7919) % 11) - 5) * 0.32;
  return (
    <svg className="tally" viewBox={`0 0 ${cols * 38} ${Math.max(1, Math.ceil(groups / cols)) * 34}`} width={cols * 38} aria-hidden="true">
      {Array.from({ length: shown }, (_, i) => {
        const g = Math.floor(i / 5);
        const x = (g % cols) * 38 + 5;
        const y = Math.floor(g / cols) * 34 + 4;
        const k = i % 5;
        return k < 4
          ? <path key={i} d={`M${x + k * 6 + lean(i)} ${y} L${x + k * 6 - lean(i)} ${y + 22}`} />
          : <path key={i} d={`M${x - 4} ${y + 17} L${x + 23} ${y + 5 + lean(i)}`} />;
      })}
    </svg>
  );
}

export function ArcadeHudView() {
  const h = useStore(arcadeHud, (s) => s);
  const overlay = useStore(app, (s) => s.overlay);
  const listening = h.game === 'echo' && h.prompt === t('Listen…');
  return (
    <div className="screen hud">
      {h.game && !h.over && <StartCard game={h.game} run={h.run} prompt={h.prompt} />}
      <div className="tl">
        <div className="title">{h.title}</div>
        <div className="sub">{h.prompt}</div>
        <div className="section">{t(h.game === 'chordsiege' ? 'Wave {n}' : 'Level {n}', { n: h.level })}</div>
        {h.tally !== null && h.tally !== undefined && <Tally n={h.tally} />}
      </div>
      <div className="tr">
        <div className="score">{num(h.score)}</div>
        <div className="meta">
          {h.combo > 1 && <span className="mono">{t('{n} in a row', { n: h.combo })}</span>}
          {h.time !== null && <span className="mono">{t('{n} s', { n: h.time })}</span>}
          <span className="mono muted">{t('best')} {num(h.best)}</span>
        </div>
        {h.maxLives > 0 && (
          <div className="lives" style={{ marginTop: 10 }}>
            {Array.from({ length: h.maxLives }, (_, i) => <i key={i} className={i < h.lives ? 'on' : ''} />)}
          </div>
        )}
      </div>
      {h.meter !== null && (
        <div className="dyn-wrap">
          <div className="eyebrow" style={{ marginBottom: 10 }}>{t('Your touch')}</div>
          <div className="dyn" aria-label={t('Touch meter')}>
            {DYNAMICS.map((d) => {
              const on = h.meter !== null && h.meter * 127 >= d.lo && h.meter * 127 <= d.hi;
              return (
                <div key={d.mark} className={on ? 'on' : ''}>
                  <span style={{ height: `${20 + ((d.lo + d.hi) / 254) * 80}px` }} />
                  <span aria-label={d.mark}>{GLYPH[d.mark as Level] ?? d.mark}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {h.slots && (
        <div className={`echo-card ${listening ? 'listening' : 'turn'}`}>
          <div className="eyebrow">{t('{n} notes', { n: h.slots.n })} · {t('Level {n}', { n: h.level })}</div>
          <div className="state">{t(listening ? 'Listen' : 'Your turn')}</div>
          <div className="echo-slots" aria-label={t('{a} of {b}', { a: h.slots.done, b: h.slots.n })}>
            {Array.from({ length: h.slots.n }, (_, i) => (
              <i key={i} className={i < (h.slots?.done ?? 0) ? 'on' : h.slots?.wrong && i === h.slots.done ? 'bad' : ''} />
            ))}
          </div>
          <div className="hint">{t(listening ? 'The piano plays the phrase once' : 'Play it back, note for note')}</div>
        </div>
      )}
      {h.flash && (
        <div key={h.flash.id} className={`flash ${h.flash.kind}`}>
          {h.flash.text}
        </div>
      )}
      {h.over && (
        <div className="overlay interactive">
          <div className="panel pause" style={{ textAlign: 'center' }}>
            <div className="eyebrow">{t('Game over')}</div>
            <div className="score" style={{ fontSize: 56 }}>{num(h.over.score)}</div>
            <div className="muted">{h.over.detail}</div>
            {h.over.record && <div><span className="newbest">{t('New best')}</span></div>}
            <button className="btn primary" autoFocus onClick={() => game().restartArcade()}>{t('Again')}</button>
            <button className="btn ghost" onClick={() => game().go('arcade')}>{t('Training menu')}</button>
          </div>
        </div>
      )}
      {overlay === 'pause' && !h.over && (
        <div className="overlay interactive">
          <div className="panel pause">
            <div className="eyebrow">{t('Paused')}</div>
            <h2>{h.title}</h2>
            <button className="btn primary" autoFocus onClick={() => game().arcadePauseToggle()}>{t('Resume')}</button>
            <button className="btn" onClick={() => game().restartArcade()}>{t('Start again')}</button>
            <button className="btn ghost" onClick={() => game().go('arcade')}>{t('Quit to training')}</button>
          </div>
        </div>
      )}
      <div className="bottom">
        <div className="bl-row">
          <span />
          <span><kbd>{t('Esc')}</kbd>{' '}{t('pause')}</span>
        </div>
      </div>
    </div>
  );
}
