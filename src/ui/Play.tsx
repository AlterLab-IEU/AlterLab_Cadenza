import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { settings } from '../core/settings';
import { scoreStrip, stripHeight } from './scoreStrip';
import { num, pct, t } from '../core/i18n';
import { GLYPH, LEVELS } from '../music/dynamics';
import { app } from '../game/game';
import { game } from '../game/instance';
import { learnHud } from '../modes/learn';
import { Seg, Slider, Toggle } from './kit';
import { artUrl } from './art';
import { TandemCard, TandemCoach, TandemCue, TandemLadder, TandemLine } from './Tandem';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function PhraseStrip({ loopFrom, loopTo }: { loopFrom?: number; loopTo?: number }) {
  const phrases = useStore(learnHud, (s) => s.phrases);
  const cur = useStore(learnHud, (s) => s.current);
  const names = useStore(app, (s) => s.lastConfig?.song.phrases);
  const total = phrases.length ? phrases[phrases.length - 1].end - phrases[0].start : 1;
  return (
    <div className="phrases" aria-label={t('Phrase levels')}>
      {phrases.map((p, i) => {
        const h = p.max === 0 ? 100 : (p.level / p.max) * 100;
        const inLoop = loopFrom !== undefined && loopTo !== undefined && i >= loopFrom && i <= loopTo;
        return (
          <div
            key={i}
            className={`cell ${i === cur ? 'cur' : ''} ${p.mark} ${inLoop ? 'loop' : ''}`}
            style={{ flex: Math.max(0.2, (p.end - p.start) / total) }}
            title={`${t('Level {a} of {b}', { a: p.level, b: p.max })}${p.acc !== null ? ` · ${pct(p.acc)}` : ''}`}
          >
            <i style={{ height: `${Math.max(8, h)}%` }} />
            {names?.[i]?.name && <span className="nm">{t(names[i].name)}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** The grand staff across the top of the page, drawn by the learn controller every frame. */
function StaffStrip() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    scoreStrip.attach(c);
    return () => scoreStrip.detach(c);
  }, []);
  return (
    <div className="staff-strip">
      <canvas ref={ref} role="img" aria-label={t('Score: the grand staff following the playhead')} />
    </div>
  );
}

/** Where your last note sat between pp and ff; a bracket marks the level asked for when the piece has dynamics. */
function TouchMeter() {
  const hit = useStore(learnHud, (s) => s.touch);
  const pos = (v: number) => `${Math.max(2, Math.min(98, (v / 127) * 100))}%`;
  const off = hit && hit.target !== null && Math.abs(hit.vel - hit.target) > 20;
  return (
    <div className="touch-wrap" title={t('Touch: how hard you played the last note')}>
      <span className="k">{t('Touch')}</span>
      <div className="touch" aria-label={hit ? t('Last note velocity {n}', { n: hit.vel }) : t('Touch meter')}>
        {LEVELS.map((l) => <span key={l} aria-hidden="true">{GLYPH[l]}</span>)}
        {hit && hit.target !== null && <b className="ask" style={{ left: pos(hit.target), width: 30 }} />}
        {hit && <i className={`you ${off ? 'off' : ''}`} style={{ left: pos(hit.vel) }} />}
      </div>
    </div>
  );
}

/** The strip's height for this piece: taller when its notes climb far above or below the staves. */
function useStripHeight(on: boolean): number {
  const song = useStore(app, (s) => s.lastConfig?.song);
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const fit = () => setVh(window.innerHeight);
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);
  return useMemo(() => (on && song ? stripHeight(song, vh) : 0), [on, song, vh]);
}

/** One slip of paper over the phrases: the count-in, or that the song is waiting. Nothing else is ever under it. */
function Slip({ countdown, waiting }: { countdown: number | null; waiting: boolean }) {
  if (countdown !== null && countdown > 0) {
    return (
      <div className="slip" role="status">
        <span>{t('Count-in')}</span>
        <b key={countdown}>{countdown}</b>
      </div>
    );
  }
  return waiting ? <div className="slip" role="status"><span>{t('Waiting for you')}</span></div> : null;
}

export function PlayHud() {
  const h = useStore(learnHud, (s) => s);
  const overlay = useStore(app, (s) => s.overlay);
  const scaleRun = useStore(app, (s) => !!s.lastConfig?.scaleRun);
  const tandem = useStore(app, (s) => !!s.lastConfig?.tandem);
  const replay = useStore(app, (s) => !!s.lastConfig?.replay);
  const own = useStore(app, (s) => !!s.lastConfig?.replay?.own);
  const modeLabel = t(own ? 'Your take' : h.mode === 'dd' ? 'Dynamic difficulty' : h.mode === 'fixed' ? 'Fixed level' : h.mode === 'wait' ? 'Note by note' : 'Listening');
  const staff = useStore(settings, (s) => s.staff);
  const dur = useStore(app, (s) => s.lastConfig?.song.duration ?? 0);
  // a take is shown as it was played: engraving your own timing to the thirty-second note would only be noise
  const engraved = staff && !own;
  const strip = useStripHeight(engraved);
  return (
    <div className={`screen hud${tandem ? ' tandem' : ''}`} style={{ ['--strip' as string]: `${strip}px` }}>
      {engraved && <StaffStrip />}
      <div className="tl">
        <div className="title">{h.title}</div>
        <div className="sub">{tandem ? <TandemCue /> : h.subtitle}</div>
        {h.section && <div className="section">{h.section}</div>}
        {h.chord && !tandem && (
          <div className="chordname" aria-label={t('Chord {name}', { name: h.chord })}>{h.chord}</div>
        )}
        {tandem && <TandemCard />}
      </div>
      <div className="tr">
        <div className="score">{scaleRun || tandem ? `${h.bpm}` : replay || h.mode === 'listen' ? '' : num(h.score)}</div>
        {(scaleRun || tandem) && <div className="eyebrow" style={{ marginTop: 2 }}>BPM</div>}
        {tandem ? <TandemCoach /> : (
          <div className="meta">
            {h.streak > 2 && <span className="mono">{t('{n} in a row', { n: h.streak })}</span>}
            {h.mode !== 'listen' && <span className="mono">{pct(h.acc)}</span>}
            {h.mode !== 'listen' && <span className={`mult m${h.mult}`}>×{h.mult}</span>}
          </div>
        )}
      </div>
      {h.banner && (
        <div key={`banner-${h.banner.id}`} className={`banner ${h.banner.kind}`}>
          {(h.banner.kind === 'up' || h.banner.kind === 'clean') && artUrl(h.banner.kind === 'up' ? 'badge-levelup' : 'badge-mastered') && (
            <img src={artUrl(h.banner.kind === 'up' ? 'badge-levelup' : 'badge-mastered') ?? ''} alt="" />
          )}
          <div className="t">{h.banner.text}</div>
          <div className="s">{h.banner.sub}</div>
        </div>
      )}
      <div className="bottom">
        {overlay === 'none' && <Slip countdown={h.countdown} waiting={h.waiting} />}
        {tandem ? <TandemLadder /> : <PhraseStrip loopFrom={h.loop?.from} loopTo={h.loop?.to} />}
        <div className="progress"><i style={{ width: `${h.progress * 100}%` }} /></div>
        <div className="bl-row" style={{ alignItems: 'flex-end' }}>
          {tandem ? <TandemLine pass={h.loop?.pass} /> : (
            <span>
              <span className="clock">{clock(h.progress * dur)} / {clock(dur)}</span>
              {[
                modeLabel,
                replay ? null : t(h.hands === 'both' ? 'both hands' : h.hands === 'R' ? 'right hand' : 'left hand'),
                pct(h.speed),
                h.loop ? t('Riff Repeater, pass {n}', { n: h.loop.pass }) : null,
                h.loop && h.loop.lastAcc !== null ? t('last {pct}', { pct: pct(h.loop.lastAcc) }) : null,
              ].filter(Boolean).join(' · ')}
            </span>
          )}
          {tandem ? (
            <span>
              <kbd>{t('Space')}</kbd> {t('pause')} · <kbd>R</kbd> {t('this pass again')} · <kbd>↓</kbd> <kbd>↑</kbd> {t('tempo')}
            </span>
          ) : (
            <span>
              <kbd>{t('Space')}</kbd> {t('pause')} · <kbd>R</kbd> {t('restart phrase')} · {!replay && <><kbd>Q</kbd>{' '}{t('Riff Repeater')} · </>}<kbd>↓</kbd> <kbd>↑</kbd> {t('speed')}
            </span>
          )}
          {h.mode !== 'listen' && <TouchMeter />}
        </div>
      </div>
      {overlay === 'pause' && <PauseMenu />}
      {overlay === 'riff' && <RiffPanel />}
    </div>
  );
}

function PauseMenu() {
  const scaleRun = useStore(app, (s) => !!s.lastConfig?.scaleRun);
  const inLesson = useStore(app, (s) => s.fromLesson !== null);
  const tandem = useStore(app, (s) => !!s.lastConfig?.tandem);
  const replay = useStore(app, (s) => !!s.lastConfig?.replay);
  if (tandem) {
    // the coach owns the loop here: no Riff Repeater, and a restart is a restart of the rung
    return (
      <div className="overlay interactive">
        <div className="panel pause">
          <div className="eyebrow">{t('Paused')}</div>
          <h2>{t('Tandem')}</h2>
          <button className="btn primary" autoFocus onClick={() => game().pauseToggle()}>{t('Resume')}</button>
          <button className="btn" onClick={() => { game().learn()?.restartPhrase(); app.set({ overlay: 'none' }); }}>{t('This pass again')}</button>
          <button className="btn" onClick={() => game().restartRung()}>{t('Start this rung again')}</button>
          <button className="btn ghost" onClick={() => game().quitSong()}>{t('End the sitting')}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="overlay interactive">
      <div className="panel pause">
        <div className="eyebrow">{t('Paused')}</div>
        <h2>{learnHud.get().title}</h2>
        <button className="btn primary" autoFocus onClick={() => game().pauseToggle()}>{t('Resume')}</button>
        {!scaleRun && !replay && <button className="btn" onClick={() => app.set({ overlay: 'riff' })}>{t('Riff Repeater')}…</button>}
        <button className="btn" onClick={() => { game().learn()?.restartPhrase(); app.set({ overlay: 'none' }); }}>{t('Restart this phrase')}</button>
        <button className="btn" onClick={() => { const c = app.get().lastConfig; if (c) game().playSong(c, true); }}>{t('Restart from the top')}</button>
        <button className="btn ghost" onClick={() => game().quitSong()}>{t(replay ? 'Back' : scaleRun ? 'End run' : inLesson ? 'Back to the lesson' : 'Quit to songs')}</button>
      </div>
    </div>
  );
}

function RiffPanel() {
  const cfg = app.get().lastConfig;
  const phrases = useStore(learnHud, (s) => s.phrases);
  const cur = useStore(learnHud, (s) => s.current);
  const [from, setFrom] = useState(cfg?.loop?.from ?? cur);
  const [to, setTo] = useState(cfg?.loop?.to ?? cur);
  const [anchor, setAnchor] = useState<number | null>(null);
  const [speed, setSpeed] = useState(cfg?.loop ? cfg.speed : 0.7);
  const [adaptive, setAdaptive] = useState(cfg?.loop ? cfg.mode === 'dd' : false);
  const [share, setShare] = useState(cfg?.loop && cfg.mode !== 'dd' ? cfg.fixedPct : 1);
  // on unless you are changing a loop that had it off: slowing down is only half of the exercise
  const [accel, setAccel] = useState(cfg?.loop ? cfg.accelerator : true);
  const [wait, setWait] = useState(cfg?.mode === 'wait');
  if (!cfg) return null;
  const song = cfg.song;
  const pick = (i: number) => {
    if (anchor === null) {
      setAnchor(i);
      setFrom(i);
      setTo(i);
    } else {
      setFrom(Math.min(anchor, i));
      setTo(Math.max(anchor, i));
      setAnchor(null);
    }
  };
  const start = () => {
    // a loop of your own choosing never ends itself the way a lesson's two-pass loop does
    game().playSong({
      ...cfg,
      lessonPasses: undefined,
      loop: { from, to },
      speed,
      mode: wait ? 'wait' : adaptive ? 'dd' : 'fixed',
      fixedPct: adaptive ? 0 : share,
      accelerator: accel,
      levelUpInLoop: adaptive,
    }, true);
  };
  return (
    <div className="overlay interactive">
      <div className="panel riff">
        <div className="spread">
          <div>
            <div className="eyebrow">{t('Riff Repeater')}</div>
            <h2>{t(song.title)}</h2>
          </div>
          <button className="btn ghost small" onClick={() => app.set({ overlay: learnHud.get().paused ? 'pause' : 'none' })}>{t('Close')}{' '}<kbd>{t('Esc')}</kbd></button>
        </div>
        <div className="field">
          <span className="label">{t('Section: click a phrase, then another to set the span')} ({t(song.phrases[from]?.name ?? '')}{to !== from ? ` – ${t(song.phrases[to]?.name ?? '')}` : ''})</span>
          <div className="riff-strip">
            {phrases.map((p, i) => (
              <button key={i} aria-pressed={i >= from && i <= to} onClick={() => pick(i)} title={t(song.phrases[i]?.name ?? '')}>
                <i style={{ height: `${p.max === 0 ? 100 : (p.level / p.max) * 100}%` }} />
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="grid2">
          <div style={{ display: 'grid', gap: 16 }}>
            <Slider label={t('Speed')} min={0.25} max={1.5} step={0.05} value={speed} onChange={setSpeed} format={(v) => `${pct(v)} · ${Math.round(song.bpm * v)} BPM`} />
            <Toggle checked={accel} onChange={setAccel}>{t('Accelerator: +5% after each pass at 90% or better')}</Toggle>
          </div>
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="field">
              <span className="label">{t('Difficulty')}</span>
              <Seg value={adaptive ? 'dd' : 'fixed'} onChange={(v) => setAdaptive(v === 'dd')} label={t('Difficulty')} options={[{ value: 'dd', label: t('Level up as I go') }, { value: 'fixed', label: t('Set level') }]} />
            </div>
            {!adaptive && <Slider label={t('Arrangement')} min={0} max={1} step={0.05} value={share} onChange={setShare} format={(v) => (v >= 1 ? t('Full') : pct(v))} />}
            <Toggle checked={wait} onChange={setWait}>{t('Note by note (wait for me)')}</Toggle>
          </div>
        </div>
        <div className="row">
          <button className="btn primary" onClick={start} style={{ padding: '13px 26px' }}>{t('Loop it')}</button>
          {cfg.loop && <button className="btn" onClick={() => game().playSong({ ...cfg, lessonPasses: undefined, loop: null, speed: 1, accelerator: false }, true)}>{t('Back to the full song')}</button>}
        </div>
      </div>
    </div>
  );
}
