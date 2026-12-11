import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { Ring } from './kit';
import { Art } from './art';
import type { LearnResults } from '../modes/learn';
import type { LearnConfig } from '../modes/learn';

const heatColor = (acc: number | null): string => {
  if (acc === null) return 'transparent';
  if (acc >= 0.95) return 'repeating-linear-gradient(135deg, #2F5DA8 0 1.4px, transparent 1.4px 3.4px)';
  if (acc >= 0.85) return 'repeating-linear-gradient(135deg, #4A4740 0 1.2px, transparent 1.2px 3.6px)';
  if (acc >= 0.65) return 'repeating-linear-gradient(135deg, #8E8676 0 1px, transparent 1px 4.5px)';
  return 'repeating-linear-gradient(135deg, #C2362B 0 1.4px, transparent 1.4px 3.4px)';
};

/** The run marked up bar by bar: red circles where notes were missed or wrong keys struck, blue ticks on clean bars. Click a bar to loop it. */
function BarReview({ r, cfg }: { r: LearnResults; cfg: LearnConfig }) {
  const { bars, missesByBar, phraseOfBar } = r.review;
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
      <span className="label">Bar by bar · click a bar to practise it</span>
      <div className="bars" role="list">
        {bars.map((_, i) => {
          const m = missesByBar[i];
          const clean = m === 0 && played.has(phraseOfBar[i]);
          return (
            <button key={i} role="listitem" className={`bar ${m ? 'miss' : clean ? 'clean' : ''} ${m >= 3 ? 'many' : ''}`} onClick={() => loopBar(i)} title={m ? `Bar ${i + base}: ${m} missed` : `Bar ${i + base}`}>
              {i + base}
            </button>
          );
        })}
      </div>
      {worst.length > 0 && (
        <div className="row" style={{ marginTop: 4 }}>
          <span className="muted" style={{ fontSize: 13 }}>Most marks in</span>
          {worst.map((w) => (
            <button key={w.i} className="btn small" onClick={() => loopBar(w.i)} title="Loop the phrase this bar is in">Bar {w.i + base} · {w.m} {w.m === 1 ? 'mark' : 'marks'}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Your velocity note by note (blue) against the velocity the piece asks for (red), on a pp to ff scale. */
function TouchGraph({ r }: { r: LearnResults }) {
  const t = r.review.touch;
  if (t.length < 6) return null;
  const W = 900;
  const H = 120;
  const x = (i: number) => (i / Math.max(1, t.length - 1)) * W;
  const y = (v: number) => H - 8 - (v / 127) * (H - 16);
  const you = t.map((p, i) => `${x(i).toFixed(1)},${y(p.played).toFixed(1)}`).join(' ');
  const asked = r.review.dynamics ? t.map((p, i) => `${x(i).toFixed(1)},${y(p.asked ?? 0).toFixed(1)}`).join(' ') : null;
  const levels = [36, 52, 68, 84, 100];
  return (
    <div className="field">
      <span className="label">Touch</span>
      <svg className="touch-graph" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Velocity of each note you played">
        {levels.map((v) => <line key={v} x1="0" x2={W} y1={y(v)} y2={y(v)} stroke="#CFC6B3" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {asked && <polyline points={asked} fill="none" stroke="#C2362B" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />}
        <polyline points={you} fill="none" stroke="#2F5DA8" strokeWidth="1.4" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      </svg>
      <div className="legend">
        <span><i className="you" />You</span>
        {asked ? <span><i />Asked for</span> : <span>This edition has no dynamics: the line shows how even your touch was.</span>}
        {r.review.touchScore !== null && <span><b style={{ color: '#1B1A17' }}>{Math.round(r.review.touchScore * 100)}%</b> within a level of the marking</span>}
        {r.review.evenness !== null && <span><b style={{ color: '#1B1A17' }}>{Math.round(r.review.evenness * 100)}%</b> evenness</span>}
      </div>
    </div>
  );
}

/** One or two plain sentences on what to do next, from what the run shows. */
function coach(r: LearnResults, cfg: LearnConfig): string[] {
  const out: string[] = [];
  const base = cfg.song.barBase;
  const top = r.review.missesByBar
    .map((m, i) => ({ m, i }))
    .filter((x) => x.m >= 2)
    .sort((a, b) => b.m - a.m)
    .slice(0, 2);
  const total = r.review.missesByBar.reduce((a, b) => a + b, 0);
  // Name the bars only when they really hold the trouble; marks spread through the piece are a tempo question.
  const concentrated = total > 0 && top.reduce((a, x) => a + x.m, 0) / total >= 0.25;
  const worst = top.map((x) => x.i + base).sort((a, b) => a - b);
  const slower = r.accuracy < 0.6 && r.mode !== 'wait';
  if (slower) out.push('Take it slower: press − a few times for a lower speed, or choose Note by note, where every note waits for you.');
  if (r.wrong >= 4 && r.wrong > r.counts.miss) out.push(`${r.wrong} keys were not in the music: look at the hand before it moves${r.mode === 'wait' ? '; the song waits, so there is no hurry' : slower ? '' : ', and let each note wait in Note by note if you need to'}.`);
  if (worst.length && concentrated) out.push(`Most of the red is in bar${worst.length > 1 ? 's' : ''} ${worst.join(' and ')}: click ${worst.length > 1 ? 'them' : 'it'} above to loop just that phrase.`);
  else if (total >= 8 && r.accuracy >= 0.6) out.push('The red marks are spread through the piece: a slower run-through will help more than looping one bar.');
  if (r.review.dynamics && r.review.touchScore !== null && r.review.touchScore < 0.5) out.push('Your notes were right but the loudness was not: follow the pp to ff marks; the touch graph shows where.');
  if (cfg.lessonPasses && r.accuracy >= 0.9) out.push(cfg.hands === 'both' ? 'Both hands, clean: continue the lesson, or play the whole piece from Songs.' : 'Clean with one hand: continue the lesson for the next part.');
  else if (r.accuracy >= 0.9 && cfg.speed < 1) out.push('Clean at this speed: raise it a step.');
  else if (r.accuracy >= 0.9 && cfg.hands !== 'both') out.push('Clean with one hand: try the other hand, then both.');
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
  const stretch = cfg.loop ? (cfg.loop.from === cfg.loop.to ? cfg.song.phrases[cfg.loop.from]?.name : `${cfg.song.phrases[cfg.loop.from]?.name} to ${cfg.song.phrases[cfg.loop.to]?.name}`) : null;
  const tips = r.mode === 'listen' ? [] : coach(r, cfg);
  const listen = r.mode === 'listen';
  const weakName = r.weakest !== null ? cfg.song.phrases[r.weakest]?.name : null;
  return (
    <div className="screen results interactive">
      <div className="panel card">
        <div className="spread">
          <div>
            <div className="eyebrow">{listen ? 'Listened' : stretch ? `Practised: ${stretch}` : 'Song complete'}</div>
            <h1>{r.title}</h1>
          </div>
          {r.newBest && !listen && <span className="newbest"><Art name="badge-mastered" fallback="✓" />New best</span>}
        </div>
        {!listen && (
          <div className="row" style={{ gap: 32, alignItems: 'center' }}>
            {!stretch && r.counted && <Ring value={r.mastery} label="Mastery" />}
            <div style={{ display: 'grid', gap: 14, flex: 1, minWidth: 260 }}>
              <div className="stats">
                <div className="stat"><div className="v">{Math.round(r.score).toLocaleString('en-GB')}</div><div className="k">Score</div></div>
                <div className="stat"><div className="v">{Math.round(r.accuracy * 100)}%</div><div className="k">Accuracy</div></div>
                <div className="stat"><div className="v">{r.bestStreak}</div><div className="k">Best streak</div></div>
                <div className="stat"><div className="v">{r.levelUps}</div><div className="k">Level ups</div></div>
              </div>
              <div className="row mono" style={{ fontSize: 13, gap: 18 }}>
                <span style={{ color: '#2F5DA8' }}>Perfect {r.counts.perfect}</span>
                <span>Great {r.counts.great}</span>
                <span className="muted">Good {r.counts.good}</span>
                <span style={{ color: '#C2362B' }}>Missed {r.counts.miss}</span>
                <span style={{ color: '#C2362B' }}>Wrong keys {r.wrong}</span>
              </div>
              {r.mode === 'wait' && !stretch && <p className="results-note">Note by note is practice: it does not count toward mastery or your best.</p>}
              {r.counted && r.tempo < 0.995 && <p className="results-note">Played at {Math.round(r.tempo * 100)}% of the tempo: score and mastery count for that share.</p>}
            </div>
          </div>
        )}
        {!listen && <BarReview r={r} cfg={cfg} />}
        {!listen && (
          <div className="field">
            <span className="label">Phrase by phrase</span>
            <div className="heat">
              {r.phrases.map((p, i) => (
                <div key={i} style={{ background: heatColor(p.acc), flex: Math.max(0.2, p.end - p.start) }} title={`${cfg.song.phrases[i]?.name}: ${p.acc === null ? 'not played' : `${Math.round(p.acc * 100)}%`}, level ${p.level} of ${p.max}`} />
              ))}
            </div>
          </div>
        )}
        {!listen && <TouchGraph r={r} />}
        {tips.length > 0 && (
          <div className="coach">
            <span className="label">Next time</span>
            {tips.map((t) => <p key={t}>{t}</p>)}
          </div>
        )}
        <div className="row">
          {inLesson && (
            <button className="btn primary" autoFocus onClick={() => game().completeLessonStep()}>{resume === null ? 'Finish the lesson' : 'Continue the lesson'}</button>
          )}
          <button className={`btn ${inLesson ? '' : 'primary'}`} autoFocus={!inLesson} onClick={() => game().playSong({ ...cfg, mode: listen ? 'dd' : cfg.mode }, true)}>{listen ? 'Now play it' : 'Play again'}</button>
          {weakName && r.weakest !== null && !listen && !stretch && (
            <button className="btn" onClick={() => game().playSong({ ...cfg, lessonPasses: undefined, loop: { from: r.weakest as number, to: r.weakest as number }, speed: 0.75, mode: 'dd', accelerator: true, levelUpInLoop: true }, true)}>
              Practise “{weakName}” in Riff Repeater
            </button>
          )}
          {fromLesson && cfg.hands !== 'both' && (
            <button className="btn" onClick={() => game().playFromLesson(fromLesson, cfg.song.id, 'both', cfg.speed, { phrases: cfg.loop ? [cfg.loop.from, cfg.loop.to] : undefined, passes: cfg.lessonPasses, resume, step: lessonStep })}>Now both hands</button>
          )}
          {fromLesson ? (
            <button className="btn ghost" onClick={() => game().go('lessons')}>Lessons</button>
          ) : (
            <button className="btn ghost" onClick={() => game().go('songs')}>Songs</button>
          )}
        </div>
      </div>
    </div>
  );
}
