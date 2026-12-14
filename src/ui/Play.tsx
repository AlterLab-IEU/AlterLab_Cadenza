import { useEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { settings } from '../core/settings';
import { scoreStrip } from './scoreStrip';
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
    <div className="phrases" aria-label="Phrase levels">
      {phrases.map((p, i) => {
        const h = p.max === 0 ? 100 : (p.level / p.max) * 100;
        const inLoop = loopFrom !== undefined && loopTo !== undefined && i >= loopFrom && i <= loopTo;
        return (
          <div
            key={i}
            className={`cell ${i === cur ? 'cur' : ''} ${p.mark} ${inLoop ? 'loop' : ''}`}
            style={{ flex: Math.max(0.2, (p.end - p.start) / total) }}
            title={`Level ${p.level} of ${p.max}${p.acc !== null ? ` · ${Math.round(p.acc * 100)}%` : ''}`}
          >
            <i style={{ height: `${Math.max(8, h)}%` }} />
            {names?.[i]?.name && <span className="nm">{names[i].name}</span>}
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
      <canvas ref={ref} role="img" aria-label="Score: the grand staff following the playhead" />
    </div>
  );
}

/** Where your last note sat between pp and ff; a bracket marks the level asked for when the piece has dynamics. */
function TouchMeter() {
  const t = useStore(learnHud, (s) => s.touch);
  const pos = (v: number) => `${Math.max(2, Math.min(98, (v / 127) * 100))}%`;
  const off = t && t.target !== null && Math.abs(t.vel - t.target) > 20;
  return (
    <div className="touch-wrap" title="Touch: how hard you played the last note">
      <span className="k">Touch</span>
      <div className="touch" aria-label={t ? `Last note velocity ${t.vel}` : 'Touch meter'}>
        {LEVELS.map((l) => <span key={l} aria-hidden="true">{GLYPH[l]}</span>)}
        {t && t.target !== null && <b className="ask" style={{ left: pos(t.target), width: 30 }} />}
        {t && <i className={`you ${off ? 'off' : ''}`} style={{ left: pos(t.vel) }} />}
      </div>
    </div>
  );
}

export function PlayHud() {
  const h = useStore(learnHud, (s) => s);
  const overlay = useStore(app, (s) => s.overlay);
  const scaleRun = useStore(app, (s) => !!s.lastConfig?.scaleRun);
  const tandem = useStore(app, (s) => !!s.lastConfig?.tandem);
  const modeLabel = h.mode === 'dd' ? 'Dynamic difficulty' : h.mode === 'fixed' ? 'Fixed level' : h.mode === 'wait' ? 'Note by note' : 'Listening';
  const staff = useStore(settings, (s) => s.staff);
  const dur = useStore(app, (s) => s.lastConfig?.song.duration ?? 0);
  return (
    <div className={`screen hud${tandem ? ' tandem' : ''}`} style={{ ['--strip' as string]: staff ? 'clamp(150px, 21vh, 210px)' : '0px' }}>
      {staff && <StaffStrip />}
      <div className="tl">
        <div className="title">{h.title}</div>
        <div className="sub">{tandem ? <TandemCue /> : h.subtitle}</div>
        {h.section && <div className="section">◆ {h.section}</div>}
        {tandem && <TandemCard />}
      </div>
      {h.chord && (
        <div className="chordname">
          Chord<b>{h.chord}</b>
        </div>
      )}
      <div className="tr">
        <div className="score">{scaleRun || tandem ? `${h.bpm}` : Math.round(h.score).toLocaleString('en-GB')}</div>
        {(scaleRun || tandem) && <div className="eyebrow" style={{ marginTop: 2 }}>BPM</div>}
        {tandem ? <TandemCoach /> : (
          <div className="meta">
            {h.streak > 2 && <span className="mono">{h.streak} streak</span>}
            <span className="mono">{Math.round(h.acc * 100)}%</span>
            <span className={`mult m${h.mult}`}>×{h.mult}</span>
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
      {h.countdown !== null && h.countdown > 0 && overlay === 'none' && (
        <div key={`count-${h.countdown}`} className="countdown">
          {h.countdown}
        </div>
      )}
      {h.waiting && <div className="waiting">Waiting for you</div>}
      <div className="bottom">
        {tandem ? <TandemLadder /> : <PhraseStrip loopFrom={h.loop?.from} loopTo={h.loop?.to} />}
        <div className="progress"><i style={{ width: `${h.progress * 100}%` }} /></div>
        <div className="bl-row" style={{ alignItems: 'flex-end' }}>
          {tandem ? <TandemLine pass={h.loop?.pass} /> : (
            <span>
              <span className="clock">{clock(h.progress * dur)} / {clock(dur)}</span>
              {modeLabel} · {h.hands === 'both' ? 'both hands' : h.hands === 'R' ? 'right hand' : 'left hand'} · {Math.round(h.speed * 100)}%
              {h.loop && ` · Riff Repeater pass ${h.loop.pass}${h.loop.lastAcc !== null ? ` · last ${Math.round(h.loop.lastAcc * 100)}%` : ''}`}
            </span>
          )}
          {tandem ? (
            <span>
              <kbd>Space</kbd> pause · <kbd>R</kbd> this pass again · <kbd>-</kbd> <kbd>=</kbd> tempo
            </span>
          ) : (
            <span>
              <kbd>Space</kbd> pause · <kbd>R</kbd> restart phrase · <kbd>Q</kbd> Riff Repeater · <kbd>-</kbd> <kbd>=</kbd> speed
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
  if (tandem) {
    // the coach owns the loop here: no Riff Repeater, and a restart is a restart of the rung
    return (
      <div className="overlay interactive">
        <div className="panel pause">
          <div className="eyebrow">Paused</div>
          <h2>Tandem</h2>
          <button className="btn primary" autoFocus onClick={() => game().pauseToggle()}>Resume</button>
          <button className="btn" onClick={() => { game().learn()?.restartPhrase(); app.set({ overlay: 'none' }); }}>This pass again</button>
          <button className="btn" onClick={() => game().restartRung()}>Start this rung again</button>
          <button className="btn ghost" onClick={() => game().quitSong()}>End the sitting</button>
        </div>
      </div>
    );
  }
  return (
    <div className="overlay interactive">
      <div className="panel pause">
        <div className="eyebrow">Paused</div>
        <h2>{learnHud.get().title}</h2>
        <button className="btn primary" autoFocus onClick={() => game().pauseToggle()}>Resume</button>
        {!scaleRun && <button className="btn" onClick={() => app.set({ overlay: 'riff' })}>Riff Repeater…</button>}
        <button className="btn" onClick={() => { game().learn()?.restartPhrase(); app.set({ overlay: 'none' }); }}>Restart this phrase</button>
        <button className="btn" onClick={() => { const c = app.get().lastConfig; if (c) game().playSong(c, true); }}>Restart from the top</button>
        <button className="btn ghost" onClick={() => game().quitSong()}>{scaleRun ? 'End run' : inLesson ? 'Back to the lesson' : 'Quit to songs'}</button>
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
  const [pct, setPct] = useState(cfg?.loop && cfg.mode !== 'dd' ? cfg.fixedPct : 1);
  const [accel, setAccel] = useState(cfg?.accelerator ?? true);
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
      fixedPct: adaptive ? 0 : pct,
      accelerator: accel,
      levelUpInLoop: adaptive,
    }, true);
  };
  return (
    <div className="overlay interactive">
      <div className="panel riff">
        <div className="spread">
          <div>
            <div className="eyebrow">Riff Repeater</div>
            <h2>{song.title}</h2>
          </div>
          <button className="btn ghost small" onClick={() => app.set({ overlay: learnHud.get().paused ? 'pause' : 'none' })}>Close <kbd>Esc</kbd></button>
        </div>
        <div className="field">
          <span className="label">Section: click a phrase, then another to set the span ({song.phrases[from]?.name}{to !== from ? ` to ${song.phrases[to]?.name}` : ''})</span>
          <div className="riff-strip">
            {phrases.map((p, i) => (
              <button key={i} aria-pressed={i >= from && i <= to} onClick={() => pick(i)} title={song.phrases[i]?.name}>
                <i style={{ height: `${p.max === 0 ? 100 : (p.level / p.max) * 100}%` }} />
                <span>{i + 1}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="grid2">
          <div style={{ display: 'grid', gap: 16 }}>
            <Slider label="Speed" min={0.25} max={1.5} step={0.05} value={speed} onChange={setSpeed} format={(v) => `${Math.round(v * 100)}% · ${Math.round(song.bpm * v)} BPM`} />
            <Toggle checked={accel} onChange={setAccel}>Accelerator: +5% after each pass at 90% or better</Toggle>
          </div>
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="field">
              <span className="label">Difficulty</span>
              <Seg value={adaptive ? 'dd' : 'fixed'} onChange={(v) => setAdaptive(v === 'dd')} label="Difficulty" options={[{ value: 'dd', label: 'Level up as I go' }, { value: 'fixed', label: 'Set level' }]} />
            </div>
            {!adaptive && <Slider label="Arrangement" min={0} max={1} step={0.05} value={pct} onChange={setPct} format={(v) => (v >= 1 ? 'Full' : `${Math.round(v * 100)}%`)} />}
            <Toggle checked={wait} onChange={setWait}>Note by note (wait for me)</Toggle>
          </div>
        </div>
        <div className="row">
          <button className="btn primary" onClick={start} style={{ padding: '13px 26px' }}>Loop it</button>
          {cfg.loop && <button className="btn" onClick={() => game().playSong({ ...cfg, lessonPasses: undefined, loop: null, speed: 1, accelerator: false }, true)}>Back to the full song</button>}
        </div>
      </div>
    </div>
  );
}
