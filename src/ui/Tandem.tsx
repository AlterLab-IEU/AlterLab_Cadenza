// Tandem on the page: the card beside the highway (the rung as one rhythm, what the coach is asking for, the last
// pass hand by hand), the ladder along the bottom, and the rung picker on the Training page.
import { pct, t } from '../core/i18n';
import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { learnHud } from '../modes/learn';
import { tandemBest, tandemCleared, tandemHud, type TandemHud, type TandemStage } from '../modes/tandem';
import { BASE_BPM, PATTERN, RUNGS, TPQ, composite, period, sayIt, type Rung } from '../music/tandem';
import { TUNING } from '../game/tuning';

const STAGE: Record<TandemStage, string> = { listen: 'Listen', walk: 'Note by note', time: 'In time', solo: 'One hand' };

const stageName = (h: Pick<TandemHud, 'stage' | 'solo'>): string => (h.stage === 'solo' && h.solo ? t(h.solo === 'L' ? 'Left hand alone' : 'Right hand alone') : t(STAGE[h.stage]));


/**
 * The rung as one rhythm: the right hand's notes above the rule (solid), the left hand's below (open), a stem where
 * the two land together. One bar when the second repeats it. `at` is the tick being played, for the blue pencil.
 */
export function Composite({ rung, at = null }: { rung: Rung; at?: number | null }) {
  const span = period(rung) <= PATTERN / 2 ? PATTERN / 2 : PATTERN;
  const slots = composite(rung).filter((s) => s.tick < span);
  const W = 268;
  const x0 = 34;
  const x = (tick: number) => x0 + (tick / span) * (W - x0 - 10);
  let cur = -1;
  if (at !== null) {
    const t = at % span;
    slots.forEach((s, i) => {
      if (s.tick <= t + 0.5) cur = i;
    });
  }
  return (
    <svg className="composite" viewBox={`0 0 ${W} 56`} role="img" aria-label={t('The two hands as one rhythm: {words}', { words: sayIt(rung) })}>
      <text x="2" y="17" className="lbl">{t('R')}</text>
      <text x="2" y="47" className="lbl">{t('L')}</text>
      <line x1={x0 - 8} x2={W - 2} y1="28" y2="28" className="rule" />
      {Array.from({ length: span / TPQ + 1 }, (_, b) => (
        <line key={b} x1={x(b * TPQ)} x2={x(b * TPQ)} y1={b % 4 === 0 ? 21 : 25} y2={b % 4 === 0 ? 35 : 31} className="beat" />
      ))}
      {slots.map((s, i) => (
        <g key={s.tick} className={`ev${i === cur ? ' now' : ''}`}>
          {s.kind === 'T' && <line x1={x(s.tick)} x2={x(s.tick)} y1="13" y2="43" className="stem" />}
          {s.kind !== 'L' && <circle cx={x(s.tick)} cy="13" r="4.2" className="r" />}
          {s.kind !== 'R' && <circle cx={x(s.tick)} cy="43" r="3.7" className="l" />}
        </g>
      ))}
    </svg>
  );
}

/** Under the title while a rung is played: what each hand does. */
export function TandemCue() {
  const rung = useStore(tandemHud, (s) => s.rung);
  return <>{t(RUNGS[rung].cue)}</>;
}

/** Under the title: the rung as one rhythm, with the blue pencil on the moment being played. */
export function TandemCard() {
  const h = useStore(tandemHud, (s) => s);
  const progress = useStore(learnHud, (s) => s.progress);
  const counting = useStore(learnHud, (s) => s.countdown !== null);
  const song = useStore(app, (s) => s.lastConfig?.song);
  if (!h.active || !song) return null;
  const rung = RUNGS[h.rung];
  const ph = song.phrases[h.rung];
  const tick = ph && !counting ? ((progress * song.duration - ph.start) / (60 / BASE_BPM)) * TPQ : -1;
  const words = sayIt(rung);
  return (
    <div className="tandem-card">
      <Composite rung={rung} at={tick >= 0 ? tick % PATTERN : null} />
      <div className="say">{rung.say ? <>{words} <i>“{t(rung.say)}”</i></> : words.split(', ').length > 8 ? t('the left runs; the right joins on the stems') : words}</div>
    </div>
  );
}

/** Under the tempo: what the coach is asking for, how far the tempo has come, and the last pass hand by hand. */
export function TandemCoach() {
  const h = useStore(tandemHud, (s) => s);
  if (!h.active) return null;
  const last = h.last;
  const timed = h.stage === 'time' || h.stage === 'solo';
  return (
    <div className="tandem-coach" aria-live="polite">
      <div className="stage">
        <b>{stageName(h)}</b> · {h.stage === 'walk' ? t('no clock') : h.stage === 'listen' ? t('once through') : t('goal {n}', { n: h.goal })}
      </div>
      <div className="tempo" title={t('The tempo against the goal; the marks are the clean passes at the goal that clear the rung')}>
        <span className="bar"><i style={{ width: `${timed ? Math.min(100, (h.bpm / h.goal) * 100) : 0}%` }} /></span>
        {Array.from({ length: TUNING.tandem.goalPasses }, (_, k) => <b key={k} className={timed && h.bpm >= h.goal && k < h.atGoal ? 'on' : ''} />)}
      </div>
      <div className="last">
        {last && last.left !== null && last.right !== null ? (
          <>{t('Left {a} · right {b}', { a: pct(last.left), b: pct(last.right) })}{last.spreadMs !== null && <> · <span className={last.spreadMs > TUNING.tandem.spread * 1000 ? 'bad' : ''}>{t('{n} ms apart', { n: last.spreadMs })}</span></>}</>
        ) : last && last.left !== null ? (
          <>{t('Left hand')} {pct(last.left)}</>
        ) : last && last.right !== null ? (
          <>{t('Right hand')} {pct(last.right)}</>
        ) : last ? (
          <>{t('Last pass')} {pct(last.acc)}</>
        ) : (
          <>{t('Thumbs on C and G. Nothing moves.')}</>
        )}
      </div>
    </div>
  );
}

/** Along the bottom, where a piece shows its phrases: the twelve rungs, the cleared ones hatched, this one filling with its tempo. */
export function TandemLadder() {
  const h = useStore(tandemHud, (s) => s);
  return (
    <div className="phrases ladder" aria-label={t('The ladder')}>
      {RUNGS.map((r, k) => {
        const cur = k === h.rung;
        const done = h.cleared[k];
        const fill = cur && (h.stage === 'time' || h.stage === 'solo') ? (h.bpm / h.goal) * 100 : done ? 100 : 0;
        return (
          <div key={r.id} className={`cell${cur ? ' cur' : ''}${done ? ' clean' : ''}`} title={`${t(r.title)}${done ? ` · ${t('cleared')}` : ''}`}>
            <i style={{ height: `${fill}%` }} />
            <span className="nm">{k + 1}<span className="ttl"> {t(r.title)}</span></span>
          </div>
        );
      })}
    </div>
  );
}

/** The line under the ladder. */
export function TandemLine({ pass }: { pass?: number }) {
  const h = useStore(tandemHud, (s) => s);
  const cleared = h.cleared.filter(Boolean).length;
  return (
    <span>
      {[t('Rung {a} of {b}', { a: h.rung + 1, b: RUNGS.length }), stageName(h), h.stage === 'time' || h.stage === 'solo' ? t('{a} of {b} BPM', { a: h.bpm, b: h.goal }) : null, pass ? t('pass {n}', { n: pass }) : null, t('{n} cleared', { n: cleared })].filter(Boolean).join(' · ')}
    </span>
  );
}

/** On the Training page: where to start, and what each rung is. */
export function TandemPicker({ rung, onChange }: { rung: number; onChange: (k: number) => void }) {
  const cleared = tandemCleared();
  const best = tandemBest();
  const r = RUNGS[rung];
  return (
    <div className="rung-pick">
      <div className="rungs" role="listbox" aria-label={t('Start on rung')}>
        {RUNGS.map((x, k) => (
          <button key={x.id} role="option" aria-selected={rung === k} className={cleared[k] ? 'done' : ''} title={t(x.title)} onClick={() => { game().sfx?.tick(); onChange(k); }}>
            {k + 1}
          </button>
        ))}
      </div>
      <div className="rung-info">
        <div>
          <div className="t">{t(r.title)}</div>
          <p>{t(r.cue)}</p>
          <span className="mono muted">{cleared[rung] ? t('Cleared at {n} BPM', { n: r.goal }) : best[rung] ? t('Best clean tempo {a} of {b} BPM', { a: best[rung], b: r.goal }) : t('Goal {n} BPM', { n: r.goal })}</span>
        </div>
        <Composite rung={r} />
      </div>
    </div>
  );
}
