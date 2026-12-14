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
      <Seg value={tier} onChange={setTier} label="Tier" options={[{ value: 'lanes', label: 'In lane' }, { value: 'names', label: 'Names' }, { value: 'octaves', label: 'With octave' }, { value: 'staff', label: 'On the staff' }]} />
    ),
    chordsiege: (
      <>
        <Seg value={wave} onChange={setWave} label="Start wave" options={[{ value: 1, label: 'C major' }, { value: 2, label: 'All triads' }, { value: 3, label: 'Sevenths' }, { value: 4, label: 'Colours' }]} />
        <Toggle checked={hints} onChange={setHints}>Show chord tones</Toggle>
      </>
    ),
    updraft: <p className="note">90 seconds. Any key, any octave: only how hard you play matters.</p>,
    scalerunner: (
      <>
        <div className="keys12">
          {(SCALES[scale].family === 'minor' ? MINOR_ROOT_NAMES : MAJOR_ROOT_NAMES).map((n, i) => (
            <button key={n} className={[1, 3, 6, 8, 10].includes(i) ? 'blk' : ''} aria-pressed={root === i} onClick={() => setRoot(i)}>{n}</button>
          ))}
        </div>
        <Seg value={scale} onChange={setScale} label="Scale" options={(['major', 'minor', 'harmMinor', 'majPent', 'minPent', 'blues'] as ScaleId[]).map((s) => ({ value: s, label: SCALES[s].name }))} />
        <Seg value={hand} onChange={setHand} label="Hand" options={[{ value: 'R', label: 'Right' }, { value: 'L', label: 'Left' }]} />
      </>
    ),
    tandem: <TandemPicker rung={rung} onChange={setRung} />,
    echo: <p className="note">Three lives. The first levels light the keys as they sound; after that it is your ears alone.</p>,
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
          <h1>Training</h1>
        </div>
        {scaleRun && (
          <span className="chip">Last Scale Runner: best clean tempo {scaleRun.bestBpm || '—'} BPM{scaleRun.record ? ' · new record' : ''}</span>
        )}
        {tandemRun && (
          <span className="chip">
            {tandemRun.finished ? 'Tandem: the whole ladder cleared' : `Last Tandem: ${tandemRun.cleared} rung${tandemRun.cleared === 1 ? '' : 's'} cleared, stopped on ${RUNGS[tandemRun.rung].title}${tandemRun.bpm ? ` at ${tandemRun.bpm} BPM` : ''}`}
            {tandemRun.record ? ' · new best' : ''}
          </span>
        )}
      </div>
      <div className="training">
        <div className="game-list" role="listbox" aria-label="Games">
          {GAMES.map((id) => {
            const g = ARCADE_INFO[id];
            const b = bestOf(id);
            return (
              <button key={id} role="option" aria-selected={sel === id} className="game-row" onClick={() => { game().sfx?.tick(); setSel(id); }} onDoubleClick={start[id]}>
                <Art name={CARD_ART[id][0]} fallback={CARD_ART[id][1]} className="art" />
                <span className="txt">
                  <span className="skill">{g.skill}</span>
                  <span className="t">{g.title}</span>
                </span>
                <span className="best">{b > 0 ? <><b>{b.toLocaleString('en-GB')}</b><span>{id === 'scalerunner' ? 'BPM' : id === 'tandem' ? `of ${RUNGS.length}` : 'best'}</span></> : <span>new</span>}</span>
              </button>
            );
          })}
        </div>
        <div className="panel game-detail" key={sel}>
          <div className="top">
            <Art name={CARD_ART[sel][0]} fallback={CARD_ART[sel][1]} className="art" />
            <div>
              <div className="skill">{info.skill}</div>
              <h2>{info.title}</h2>
            </div>
          </div>
          <p className="blurb">{info.blurb}</p>
          <div className="controls">{controls[sel]}</div>
          <div className="spread">
            <span className="after">{info.after}</span>
            <span className="mono muted" style={{ fontSize: 12 }}>{sel === 'scalerunner' ? (best > 0 ? `Best clean run ${best} BPM` : 'No clean run yet') : sel === 'tandem' ? `${best} of ${RUNGS.length} rungs cleared` : `Best ${best.toLocaleString('en-GB')}`}</span>
          </div>
          <div className="actions">
            <button className="btn primary" onClick={start[sel]}>Play {info.title}</button>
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
      <div className="eyebrow">{info.skill}</div>
      <div className="title">{info.title}</div>
      <div className="say">{prompt}</div>
      <div className="ready">Get ready</div>
    </div>
  );
}

export function ArcadeHudView() {
  const h = useStore(arcadeHud, (s) => s);
  const overlay = useStore(app, (s) => s.overlay);
  const listening = h.game === 'echo' && /^Listen/.test(h.prompt);
  return (
    <div className="screen hud">
      {h.game && !h.over && <StartCard game={h.game} run={h.run} prompt={h.prompt} />}
      <div className="tl">
        <div className="title">{h.title}</div>
        <div className="sub">{h.prompt}</div>
        <div className="section">◆ Level {h.level}</div>
      </div>
      <div className="tr">
        <div className="score">{Math.round(h.score).toLocaleString('en-GB')}</div>
        <div className="meta">
          {h.combo > 1 && <span className="mono">{h.combo} combo</span>}
          {h.time !== null && <span className="mono">{h.time}s</span>}
          <span className="mono muted">best {h.best.toLocaleString('en-GB')}</span>
        </div>
        {h.maxLives > 0 && (
          <div className="lives" style={{ marginTop: 10 }}>
            {Array.from({ length: h.maxLives }, (_, i) => <i key={i} className={i < h.lives ? 'on' : ''} />)}
          </div>
        )}
      </div>
      {h.meter !== null && (
        <div className="dyn-wrap">
          <div className="eyebrow" style={{ marginBottom: 10 }}>Your touch</div>
          <div className="dyn" aria-label="Touch meter">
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
          <div className="eyebrow">{h.slots.n} notes · level {h.level}</div>
          <div className="state">{listening ? 'Listen' : 'Your turn'}</div>
          <div className="echo-slots" aria-label={`${h.slots.done} of ${h.slots.n} notes`}>
            {Array.from({ length: h.slots.n }, (_, i) => (
              <i key={i} className={i < (h.slots?.done ?? 0) ? 'on' : h.slots?.wrong && i === h.slots.done ? 'bad' : ''} />
            ))}
          </div>
          <div className="hint">{listening ? 'The piano plays the phrase once' : 'Play it back, note for note'}</div>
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
            <div className="eyebrow">Game over</div>
            <div className="score" style={{ fontSize: 56 }}>{h.over.score.toLocaleString('en-GB')}</div>
            <div className="muted">{h.over.detail}</div>
            {h.over.record && <div><span className="newbest">New best</span></div>}
            <button className="btn primary" autoFocus onClick={() => game().restartArcade()}>Again</button>
            <button className="btn ghost" onClick={() => game().go('arcade')}>Training menu</button>
          </div>
        </div>
      )}
      {overlay === 'pause' && !h.over && (
        <div className="overlay interactive">
          <div className="panel pause">
            <div className="eyebrow">Paused</div>
            <h2>{h.title}</h2>
            <button className="btn primary" autoFocus onClick={() => game().arcadePauseToggle()}>Resume</button>
            <button className="btn" onClick={() => game().restartArcade()}>Start again</button>
            <button className="btn ghost" onClick={() => game().go('arcade')}>Quit to training</button>
          </div>
        </div>
      )}
      <div className="bottom">
        <div className="bl-row">
          <span />
          <span><kbd>Esc</kbd> pause</span>
        </div>
      </div>
    </div>
  );
}
