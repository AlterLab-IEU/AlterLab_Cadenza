import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { Ring, startHere } from './kit';
import { Art } from './art';
import type { LearnResults } from '../modes/learn';
import type { LearnConfig } from '../modes/learn';
import { num, pct, t, tn } from '../core/i18n';

const heatColor = (acc: number | null): string => {
  if (acc === null) return 'transparent';
  if (acc >= 0.95) return 'repeating-linear-gradient(135deg, #2F5DA8 0 1.4px, transparent 1.4px 3.4px)';
  if (acc >= 0.85) return 'repeating-linear-gradient(135deg, #4A4740 0 1.2px, transparent 1.2px 3.6px)';
  if (acc >= 0.65) return 'repeating-linear-gradient(135deg, #8E8676 0 1px, transparent 1px 4.5px)';
  return 'repeating-linear-gradient(135deg, #C2362B 0 1.4px, transparent 1.4px 3.4px)';
};

/** The run marked up bar by bar: red circles where notes were missed or wrong keys struck, blue ticks on clean bars. Click a bar to loop it. */
function BarReview({ r, cfg }: { r: LearnResults; cfg: LearnConfig }) {
  const { bars, missesByBar, shortByBar, phraseOfBar } = r.review;
  if (bars.length < 2) return null;
  const base = cfg.song.barBase;
  const played = new Set(r.phrases.map((p, i) => (p.acc !== null ? i : -1)).filter((i) => i >= 0));
  const worst = missesByBar
    .map((m, i) => ({ m, i }))
    .filter((x) => x.m > 0)
    .sort((a, b) => b.m - a.m)
    .slice(0, 3)
    .sort((a, b) => a.i - b.i);
  const loopBar = (i: number) => {
    const p = Math.max(0, phraseOfBar[i] ?? 0);
    game().playSong({ ...cfg, lessonPasses: undefined, loop: { from: p, to: p }, speed: 0.75, mode: 'dd', accelerator: true, levelUpInLoop: true }, true);
  };
  return (
    <div className="field">
      <span className="label">{t('Bar by bar · click a bar to practise it')}</span>
      <div className="bars" role="list">
        {bars.map((_, i) => {
          const m = missesByBar[i];
          const cut = shortByBar[i];
          const clean = m === 0 && cut === 0 && played.has(phraseOfBar[i]);
          const note = [
            t('Bar {n}', { n: i + base }),
            m ? tn(m, '{n} mistake', '{n} mistakes') : null,
            cut ? tn(cut, '{n} note let go early', '{n} notes let go early') : null,
          ].filter(Boolean).join(' · ');
          return (
            <button key={i} role="listitem" className={`bar ${m ? 'miss' : cut ? 'cut' : clean ? 'clean' : ''} ${m >= 3 ? 'many' : ''}`} onClick={() => loopBar(i)} title={note}>
              {i + base}
            </button>
          );
        })}
      </div>
      {worst.length > 0 && (
        <div className="row" style={{ marginTop: 4 }}>
          <span className="muted" style={{ fontSize: 13 }}>{t('Most marks in')}</span>
          {worst.map((w) => (
            <button key={w.i} className="btn small" onClick={() => loopBar(w.i)} title={t('Loop the phrase this bar is in')}>{t('Bar {n}', { n: w.i + base })} · {tn(w.m, '{n} mark', '{n} marks')}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Your velocity note by note (blue) against the velocity the piece asks for (dashed), on a pp to ff scale. */
function TouchGraph({ r }: { r: LearnResults }) {
  const touch = r.review.touch;
  if (touch.length < 6) return null;
  const W = 900;
  const H = 120;
  const x = (i: number) => (i / Math.max(1, touch.length - 1)) * W;
  const y = (v: number) => H - 8 - (v / 127) * (H - 16);
  const you = touch.map((p, i) => `${x(i).toFixed(1)},${y(p.played).toFixed(1)}`).join(' ');
  const asked = r.review.dynamics ? touch.map((p, i) => `${x(i).toFixed(1)},${y(p.asked ?? 0).toFixed(1)}`).join(' ') : null;
  const levels = [36, 52, 68, 84, 100];
  return (
    <div className="field">
      <span className="label">{t('Touch')}</span>
      <svg className="touch-graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={t('Velocity of each note you played')}>
        {levels.map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="#CFC6B3" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {asked && <polyline points={asked} fill="none" stroke="#8E8676" strokeWidth="1.6" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />}
        <polyline points={you} fill="none" stroke="#2F5DA8" strokeWidth="1.4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className="legend">
        <span><i className="you" />{t('You')}</span>
        {asked ? <span><i />{t('Asked for')}</span> : <span>{t('This edition has no dynamics: the line shows how even your touch was.')}</span>}
        {r.review.touchScore !== null && <span><b>{pct(r.review.touchScore)}</b> {t('within a level of the marking')}</span>}
        {r.review.evenness !== null && <span><b>{pct(r.review.evenness)}</b> {t('evenness')}</span>}
      </div>
    </div>
  );
}

/** Where the mistakes are: bars that hold at least half of them, or, when none do, the single worst bar and its share. */
export function trouble(missesByBar: readonly number[]): { kind: 'most'; bars: number[] } | { kind: 'worst'; bar: number; marks: number; total: number } | { kind: 'spread'; total: number } | null {
  const total = missesByBar.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const top = missesByBar.map((m, i) => ({ m, i })).filter((x) => x.m >= 2).sort((a, b) => b.m - a.m || a.i - b.i);
  for (const n of [1, 2]) {
    const some = top.slice(0, n);
    if (some.length === n && some.reduce((a, x) => a + x.m, 0) / total >= 0.5) return { kind: 'most', bars: some.map((x) => x.i).sort((a, b) => a - b) };
  }
  if (top.length && (top.length === 1 || top[0].m > top[1].m)) return { kind: 'worst', bar: top[0].i, marks: top[0].m, total };
  return { kind: 'spread', total };
}

/** One or two plain sentences on what to do next, from what the run shows. */
function coach(r: LearnResults, cfg: LearnConfig): string[] {
  const out: string[] = [];
  const base = cfg.song.barBase;
  const where = trouble(r.review.missesByBar);
  const slower = r.accuracy < 0.6 && r.mode !== 'wait';
  if (slower) out.push(t('Take it slower: lower the speed with ↓, or choose Note by note, where every note waits for you.'));
  if (r.wrong >= 4 && r.wrong > r.counts.miss) {
    out.push(`${t('{n} keys were not in the music: look at the hand before it moves.', { n: r.wrong })}${r.mode === 'wait' ? ` ${t('The song waits, so there is no hurry.')}` : ''}`);
  }
  if (where?.kind === 'most') {
    out.push(where.bars.length === 1
      ? t('Most of the mistakes are in bar {a}: click it above to loop just that phrase.', { a: where.bars[0] + base })
      : t('Most of the mistakes are in bars {a} and {b}: click one above to loop just that phrase.', { a: where.bars[0] + base, b: where.bars[1] + base }));
  } else if (where?.kind === 'worst') {
    out.push(t('Bar {a} went worst, with {m} of the {n} mistakes: click it above to loop its phrase.', { a: where.bar + base, m: where.marks, n: where.total }));
  } else if (where && where.total >= 8 && r.accuracy >= 0.6) out.push(t('The mistakes are spread through the piece: a slower run-through will help more than looping one bar.'));
  if (r.short >= 3 && r.short >= (r.counts.perfect + r.counts.great + r.counts.good) * 0.04) out.push(tn(r.short, '{n} long note was let go early: keep the key down until the next note is due.', '{n} long notes were let go early: keep the key down until the next note is due.'));
  if (r.review.dynamics && r.review.touchScore !== null && r.review.touchScore < 0.5) out.push(t('Your notes were right but the loudness was not: follow the pp to ff marks; the touch graph shows where.'));
  if (r.pedal?.used && r.pedal.smeared > r.pedal.clean) out.push(t('The pedal stayed down through the changes: lift it as each new harmony sounds, then put it straight back.'));
  if (cfg.lessonPasses && r.accuracy >= 0.9) out.push(t(cfg.hands === 'both' ? 'Both hands, clean: continue the lesson, or play the whole piece from Songs.' : 'Clean with one hand: continue the lesson for the next part.'));
  else if (r.accuracy >= 0.9 && cfg.speed < 1) out.push(t('Clean at this speed: raise it a step.'));
  else if (r.accuracy >= 0.9 && cfg.hands !== 'both') out.push(t('Clean with one hand: try the other hand, then both.'));
  return out.slice(0, 2);
}

export function Results() {
  const r = useStore(app, (s) => s.results);
  const cfg = useStore(app, (s) => s.lastConfig);
  const fromLesson = useStore(app, (s) => s.fromLesson);
  const resume = useStore(app, (s) => s.lessonResume);
  const lessonStep = useStore(app, (s) => s.lessonStep);
  if (!r || !cfg) return null;
  const inLesson = fromLesson !== null;
  const phraseName = (i: number) => t(cfg.song.phrases[i]?.name ?? '');
  const stretch = cfg.loop ? (cfg.loop.from === cfg.loop.to ? phraseName(cfg.loop.from) : `${phraseName(cfg.loop.from)} – ${phraseName(cfg.loop.to)}`) : null;
  const tips = r.mode === 'listen' ? [] : coach(r, cfg);
  const listen = r.mode === 'listen';
  const weakName = r.weakest !== null ? phraseName(r.weakest) : null;
  const take = r.take;
  return (
    <div className="screen results interactive">
      <div className="panel card">
        <div className="spread">
          <div>
            <div className="eyebrow">{listen ? t('Listened') : stretch ? t('Practised: {what}', { what: stretch }) : t('Song complete')}</div>
            <h1>{t(r.title)}</h1>
          </div>
          {r.newBest && !listen && <span className="newbest"><Art name="badge-mastered" fallback="✓" />{t('New best')}</span>}
        </div>
        {!listen && (
          <div className="row" style={{ gap: 32, alignItems: 'center' }}>
            {!stretch && r.counted && <Ring value={r.mastery} label={t('Mastery')} />}
            <div style={{ display: 'grid', gap: 14, flex: 1, minWidth: 260 }}>
              <div className="stats">
                <div className="stat"><div className="v">{num(r.score)}</div><div className="k">{t('Score')}</div></div>
                <div className="stat"><div className="v">{pct(r.accuracy)}</div><div className="k">{t('Accuracy')}</div></div>
                <div className="stat"><div className="v">{r.bestStreak}</div><div className="k">{t('Best streak')}</div></div>
                <div className="stat"><div className="v">{r.levelUps}</div><div className="k">{t('Level ups')}</div></div>
              </div>
              <div className="row mono" style={{ fontSize: 13, gap: 18 }}>
                <span style={{ color: 'var(--blue)' }}>{t('Perfect')} {r.counts.perfect}</span>
                <span>{t('Great')} {r.counts.great}</span>
                <span className="muted">{t('Good')} {r.counts.good}</span>
                <span className={r.counts.miss ? 'bad' : 'muted'}>{t('Missed')} {r.counts.miss}</span>
                <span className={r.wrong ? 'bad' : 'muted'}>{t('Wrong keys')} {r.wrong}</span>
                {r.short > 0 && <span className="bad" title={t(r.mode === 'wait' ? 'Long notes let go too soon. Note by note only tells you; in time they count for half.' : 'Long notes let go too soon: each counts for half')}>{t('Let go early')} {r.short}</span>}
              </div>
              {r.mode === 'wait' && !stretch && <p className="results-note">{t('Note by note is practice: it does not count toward mastery or your best.')}</p>}
              {r.counted && r.tempo < 0.995 && <p className="results-note">{t('Played at {pct} of the tempo: score and mastery count for that share.', { pct: pct(r.tempo) })}</p>}
              {r.pedal && (
                <p className="results-note">
                  {r.pedal.used
                    ? t('Pedal: {a} of {b} changes clean{more}.', { a: r.pedal.clean, b: r.pedal.asked, more: r.pedal.smeared ? t(', {n} smeared', { n: r.pedal.smeared }) : '' })
                    : t('This piece is written with pedal ({n} changes), and you played it without. It does not cost points.', { n: r.pedal.asked })}
                </p>
              )}
            </div>
          </div>
        )}
        {!listen && <BarReview r={r} cfg={cfg} />}
        {!listen && (
          <div className="field">
            <span className="label">{t('Phrase by phrase')}</span>
            <div className="heat">
              {r.phrases.map((p, i) => (
                <div key={i} style={{ background: heatColor(p.acc), flex: Math.max(0.2, p.end - p.start) }} title={`${phraseName(i)}: ${p.acc === null ? t('not played') : pct(p.acc)}, ${t('Level {a} of {b}', { a: p.level, b: p.max })}`} />
              ))}
            </div>
          </div>
        )}
        {!listen && <TouchGraph r={r} />}
        {tips.length > 0 && (
          <div className="coach">
            <span className="label">{t('Next time')}</span>
            {tips.map((x) => <p key={x}>{x}</p>)}
          </div>
        )}
        {take && (
          <div className="field takes">
            <span className="label">{t('Hear yourself')}</span>
            <div className="row">
              <button className="btn" onClick={() => game().playTake(take)}>{t('Play my take')}</button>
              <button className="btn" onClick={() => game().playSong({ ...cfg, mode: 'listen', loop: null, span: [take.from, take.to], speed: take.speed, replay: { back: { results: r, config: cfg }, own: false } }, true)}>{t('Play it as written')}</button>
              <button className="btn ghost" onClick={() => game().saveTakeMidi(take)}>{t('Save as MIDI')}</button>
            </div>
            <span className="hint">{t('What you played, with the band, exactly as it was. The last twenty takes are kept with their pieces.')}</span>
          </div>
        )}
        <div className="row">
          {inLesson && (
            <button className="btn primary" ref={startHere} onClick={() => game().completeLessonStep()}>{t(resume === null ? 'Finish the lesson' : 'Continue the lesson')}</button>
          )}
          <button className={`btn ${inLesson ? '' : 'primary'}`} ref={inLesson ? undefined : startHere} onClick={() => game().playSong({ ...cfg, mode: listen ? 'dd' : cfg.mode }, true)}>{t(listen ? 'Now play it' : 'Play again')}</button>
          {weakName && r.weakest !== null && !listen && !stretch && (
            <button className="btn" onClick={() => game().playSong({ ...cfg, lessonPasses: undefined, loop: { from: r.weakest as number, to: r.weakest as number }, speed: 0.75, mode: 'dd', accelerator: true, levelUpInLoop: true }, true)}>
              {t('Practise “{phrase}” in Riff Repeater', { phrase: weakName })}
            </button>
          )}
          {fromLesson && cfg.hands !== 'both' && (
            <button className="btn" onClick={() => game().playFromLesson(fromLesson, cfg.song.id, 'both', cfg.speed, { phrases: cfg.loop ? [cfg.loop.from, cfg.loop.to] : undefined, passes: cfg.lessonPasses, resume, step: lessonStep })}>{t('Now both hands')}</button>
          )}
          {fromLesson ? (
            <button className="btn ghost" onClick={() => game().go('lessons')}>{t('Lessons')}</button>
          ) : (
            <button className="btn ghost" onClick={() => game().go('songs')}>{t('Songs')}</button>
          )}
        </div>
      </div>
    </div>
  );
}
