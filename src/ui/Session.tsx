import { useEffect, useState } from 'react';
import { useStore } from '../core/store';
import { game } from '../game/instance';
import { DEFAULT_SESSION, MARK_ORDER, SESSION_KEY, SESSION_PRESETS, sessionHud, type SessionConfig } from '../modes/session';
import { LEAD_NAMES, LEAD_NOTES, LEAD_ORDER } from '../audio/live';
import { MARK_NAMES } from '../music/scaleMarks';
import { GROOVES, GROOVE_ORDER } from '../audio/grooves';
import { BASS_NAMES, DEFAULT_VOICES, KEYS_NAMES, KIT_NAMES, type BassVoiceId, type KeysVoiceId, type KitId } from '../audio/voices';
import { MAJOR_ROOT_NAMES, MINOR_ROOT_NAMES, SCALES, SCALE_ORDER } from '../music/theory';
import { BackButton, Slider, Toggle } from './kit';
import './session.css';

const loadCfg = (): SessionConfig => {
  try {
    const raw = localStorage.getItem(SESSION_KEY) ?? localStorage.getItem('cadenza.session.v1');
    if (raw) {
      const saved = JSON.parse(raw) as Partial<SessionConfig>;
      const cfg = { ...DEFAULT_SESSION, ...saved, voices: { ...DEFAULT_VOICES, ...(saved.voices ?? {}) } };
      if (!GROOVES[cfg.style]) cfg.style = DEFAULT_SESSION.style;
      if (!SCALES[cfg.scale]) cfg.scale = DEFAULT_SESSION.scale;
      if (!cfg.instrument || !LEAD_NAMES[cfg.instrument]) cfg.instrument = 'grand';
      if (!cfg.marks || !MARK_ORDER.includes(cfg.marks)) cfg.marks = 'names';
      // a voice saved by a newer or older build that this one does not have falls back to the house band's
      if (!KIT_NAMES[cfg.voices.kit]) cfg.voices.kit = DEFAULT_VOICES.kit;
      if (!BASS_NAMES[cfg.voices.bass]) cfg.voices.bass = DEFAULT_VOICES.bass;
      if (!KEYS_NAMES[cfg.voices.keys]) cfg.voices.keys = DEFAULT_VOICES.keys;
      if (cfg.voices.comp !== 'none' && !KEYS_NAMES[cfg.voices.comp]) cfg.voices.comp = 'none';
      return cfg;
    }
  } catch {
    /* defaults */
  }
  return { ...DEFAULT_SESSION, voices: { ...DEFAULT_VOICES } };
};

interface SlotProps<T extends string> {
  label: string;
  on: boolean;
  onToggle?: (v: boolean) => void;
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
}

function BandSlot<T extends string>(p: SlotProps<T>) {
  const name = p.options.find(([v]) => v === p.value)?.[1] ?? '';
  return (
    <div className={`band-slot ${p.on ? 'on' : 'off'}`}>
      <div className="slot-head">
        <span className="label">{p.label}</span>
        {p.onToggle && (
          <button type="button" className="lamp" aria-pressed={p.on} aria-label={`${p.label} ${p.on ? 'on' : 'off'}`} onClick={() => p.onToggle?.(!p.on)} />
        )}
      </div>
      <div className="slot-name">{p.on ? name : 'Resting'}</div>
      <div className="slot-opts" role="radiogroup" aria-label={p.label}>
        {p.options.map(([v, n]) => (
          <button key={v} type="button" role="radio" aria-checked={p.on && p.value === v} onClick={() => { p.onChange(v); p.onToggle?.(true); }}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

const KEYS_OPTS = (Object.keys(KEYS_NAMES) as KeysVoiceId[]).map((k) => [k, KEYS_NAMES[k]] as [KeysVoiceId, string]);

export function SessionSetup() {
  const [cfg, setCfg] = useState<SessionConfig>(loadCfg);
  // your keyboard plays the chosen sound on this page too, so it can be tried before the band comes in
  useEffect(() => {
    game().setPlayerVoice(cfg.instrument ?? 'grand');
  }, [cfg.instrument]);
  const set = (p: Partial<SessionConfig>) => setCfg((c) => ({ ...c, ...p }));
  const setVoices = (p: Partial<SessionConfig['voices']>) => setCfg((c) => ({ ...c, voices: { ...c.voices, ...p } }));
  const start = () => {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(cfg));
    } catch {
      /* ignore */
    }
    game().startSession(cfg);
  };
  const g = GROOVES[cfg.style];
  const presetOn = SESSION_PRESETS.find((p) => {
    const c = p.cfg;
    return c.style === cfg.style && c.key === cfg.key && c.scale === cfg.scale && !!c.trade === !!cfg.trade && JSON.stringify(c.voices) === JSON.stringify(cfg.voices);
  })?.id;
  const compOn = cfg.voices.comp !== 'none';
  return (
    <div className="page interactive session-setup">
      <div className="page-head">
        <div>
          <BackButton onClick={() => game().go('home')} />
          <h1>Session</h1>
        </div>
        <button className="btn primary" style={{ padding: '13px 28px' }} onClick={start}>Count the band in</button>
      </div>
      <div className="songs" style={{ overflow: 'auto' }}>
        <div className="panel detail">
          <div className="field">
            <span className="label">Your sound</span>
            <div className="voice-pick" role="radiogroup" aria-label="Your sound">
              {LEAD_ORDER.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={cfg.instrument === id}
                  onClick={() => {
                    set({ instrument: id });
                    game().previewVoice(id);
                  }}
                >
                  <b>{LEAD_NAMES[id]}</b>
                  <span>{LEAD_NOTES[id]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">Bands</span>
            <div className="presets">
              {SESSION_PRESETS.map((p) => (
                <button
                  key={p.id}
                  className="groove"
                  aria-pressed={presetOn === p.id}
                  onClick={() => setCfg((c) => ({ ...c, trade: false, ...p.cfg, voices: { ...DEFAULT_VOICES, ...(p.cfg.voices ?? {}) } }))}
                >
                  <b>{p.name}</b>
                  <span>{p.blurb}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">The band</span>
            <div className="band-slots">
              <BandSlot<KitId>
                label="Drums"
                on={cfg.drums}
                onToggle={(v) => set({ drums: v })}
                value={cfg.voices.kit}
                options={(Object.keys(KIT_NAMES) as KitId[]).map((k) => [k, KIT_NAMES[k]])}
                onChange={(v) => setVoices({ kit: v })}
              />
              <BandSlot<BassVoiceId>
                label="Bass"
                on={cfg.bass}
                onToggle={(v) => set({ bass: v })}
                value={cfg.voices.bass}
                options={(Object.keys(BASS_NAMES) as BassVoiceId[]).map((k) => [k, BASS_NAMES[k]])}
                onChange={(v) => setVoices({ bass: v })}
              />
              <BandSlot<KeysVoiceId>
                label="Keys"
                on={cfg.pad}
                onToggle={(v) => set({ pad: v })}
                value={cfg.voices.keys}
                options={KEYS_OPTS}
                onChange={(v) => setVoices({ keys: v })}
              />
              <BandSlot<KeysVoiceId>
                label="Second comp"
                on={compOn && cfg.pad}
                onToggle={(v) => {
                  setVoices({ comp: v ? (cfg.voices.keys === 'guitar' ? 'strings' : 'guitar') : 'none' });
                  if (v) set({ pad: true });
                }}
                value={compOn ? (cfg.voices.comp as KeysVoiceId) : 'guitar'}
                options={KEYS_OPTS}
                onChange={(v) => setVoices({ comp: v })}
              />
            </div>
          </div>
          <p>
            You are the soloist. The band plays its own changes until your left hand (below middle C) plays a chord or a bass note; then it follows you, beat by beat. Rest for two bars and it drops to a breakdown.
          </p>
        </div>
        <div className="panel detail">
          <div className="field">
            <span className="label">Key</span>
            <div className="keys12">
              {(SCALES[cfg.scale].family === 'minor' ? MINOR_ROOT_NAMES : MAJOR_ROOT_NAMES).map((n, i) => (
                <button key={n} className={[1, 3, 6, 8, 10].includes(i) ? 'blk' : ''} aria-pressed={cfg.key === i} onClick={() => set({ key: i })}>{n}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">Scale</span>
            <div className="seg even" role="group" aria-label="Scale">
              {SCALE_ORDER.map((s) => (
                <button key={s} aria-pressed={cfg.scale === s} onClick={() => set({ scale: s })}>{SCALES[s].name}</button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">On the keys</span>
            <div className="seg even" role="group" aria-label="On the keys">
              {MARK_ORDER.map((m) => (
                <button key={m} aria-pressed={cfg.marks === m} onClick={() => set({ marks: m })}>{MARK_NAMES[m]}</button>
              ))}
            </div>
            <span className="hint">Every key of the scale is marked in red pencil, the tonic filled; a blue rule marks the notes of the band's chord.</span>
          </div>
          <div className="field">
            <span className="label">Groove</span>
            <div className="grooves">
              {GROOVE_ORDER.map((id) => (
                <button key={id} className="groove" aria-pressed={cfg.style === id} onClick={() => set({ style: id, bpm: Math.max(GROOVES[id].tempo[0], Math.min(GROOVES[id].tempo[1], cfg.bpm)) })}>
                  <b>{GROOVES[id].name}</b>
                  <span>{GROOVES[id].blurb}</span>
                </button>
              ))}
            </div>
          </div>
          <Slider label="Tempo" min={g.tempo[0]} max={g.tempo[1]} value={cfg.bpm} onChange={(v) => set({ bpm: v })} format={(v) => `${v} BPM`} />
          <div className="field">
            <span className="label">How the band follows you</span>
            <div style={{ display: 'grid', gap: 14 }}>
              <Toggle checked={cfg.followChords} onChange={(v) => set({ followChords: v })}>Chords: your left hand sets the harmony</Toggle>
              <Toggle checked={cfg.followDynamics} onChange={(v) => set({ followDynamics: v })}>Dynamics: play harder and denser and the band builds</Toggle>
              <Toggle checked={cfg.followKey} onChange={(v) => set({ followKey: v })}>Key: move to a new key and the band moves with you</Toggle>
            </div>
          </div>
          <div className="field">
            <span className="label">Improvise</span>
            <Toggle checked={!!cfg.trade} onChange={(v) => set({ trade: v })}>
              Trade with the band: its piano plays two bars, you answer in the next two, and your answer is read back to you
            </Toggle>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--ink-2)' }}>Oxygen pads on channel 10 play the drum kit live. Map a fader to band intensity in Settings to take manual control.</p>
        </div>
      </div>
    </div>
  );
}

export function SessionHudView() {
  const h = useStore(sessionHud, (s) => s);
  const stateText = h.muted ? 'Band muted' : h.state === 'waiting' ? 'Play to bring the band in' : h.state === 'breakdown' ? 'Breakdown' : 'Playing';
  const nextMarks = MARK_ORDER[(MARK_ORDER.indexOf(h.marks) + 1) % MARK_ORDER.length];
  return (
    <div className={`screen hud session-hud ${h.trade ? 'trading' : ''}`}>
      <div className="tl">
        <div className="title">{h.keyName} {h.scaleName}</div>
        {h.scale.length > 0 && (
          <div className="scale-strip" aria-label={`The scale: ${h.scale.map((n) => n.name).join(' ')}`}>
            {h.scale.map((n) => (
              <span key={n.pc} className={`${n.tonic ? 'tonic' : ''} ${n.chord ? 'chord' : ''}`}>
                <b>{n.name}</b>
                <i>{n.degree}</i>
              </span>
            ))}
          </div>
        )}
        <div className="sub tempo">
          {h.style} · {h.bpm} BPM
          {h.pendingBpm !== null && <span className="pending"> → {h.pendingBpm} {h.trade ? 'at the next call' : 'at the bar'}</span>}
        </div>
        {h.lineup && <div className="sub lineup">{h.you} with {h.lineup}</div>}
        {!h.lineup && h.you && <div className="sub lineup">{h.you}, alone</div>}
        <div className="section" style={{ color: h.state === 'playing' ? 'var(--brass-hi)' : 'var(--ink)' }}>◆ {stateText}</div>
      </div>
      <div className="center">
        <div className="chord">{h.chord}</div>
        <div className={`who ${h.chordSource === 'you' ? 'you' : ''}`}>{h.chordSource === 'you' ? 'Following your chord' : 'Band changes'}</div>
        {h.next && h.next !== h.chord && <div className="next">next <b>{h.next}</b></div>}
        {h.trade && (
          <div className={`trade ${h.trade.phase}`} role="status" aria-live="polite">
            <div className="phase">{h.trade.phase === 'call' ? 'Listen' : 'Your answer'}</div>
            <div className="pips" aria-hidden="true">
              {[2, 1].map((k) => <i key={k} className={h.trade && h.trade.barsLeft >= k ? 'on' : ''} />)}
            </div>
            {h.trade.last && (
              <div className="read">
                <span className="score">{h.trade.last.score}</span>
                <span>{h.trade.last.text}</span>
              </div>
            )}
            {h.trade.count > 0 && <div className="avg">{h.trade.count} answer{h.trade.count === 1 ? '' : 's'} · average {h.trade.avg}</div>}
          </div>
        )}
      </div>
      <div className="tr" style={{ display: 'grid', gap: 12, justifyItems: 'end' }}>
        <div className="beats">
          {Array.from({ length: h.beats }, (_, i) => i + 1).map((b) => <i key={b} className={h.beat === b ? 'on' : ''} />)}
        </div>
        <div className="row" style={{ alignItems: 'flex-end', gap: 14 }}>
          <div style={{ textAlign: 'right' }}>
            <div className="eyebrow">In scale</div>
            <div className="serif brass" style={{ fontSize: 30 }}>{Math.round(h.inScale * 100)}%</div>
          </div>
          <div style={{ display: 'grid', justifyItems: 'center', gap: 6 }}>
            <div className="meter"><i style={{ height: `${h.intensity * 100}%` }} /></div>
            <span className="eyebrow">Band</span>
          </div>
        </div>
      </div>
      <div className="bottom">
        <div className="bl-row">
          <span>Bar {h.bar}</span>
          <span className="keys-hint">
            <kbd>−</kbd> <kbd>=</kbd> tempo · <kbd>N</kbd> {MARK_NAMES[nextMarks].toLowerCase()} · <kbd>1</kbd>–<kbd>7</kbd> your sound · <kbd>Space</kbd> mute band · <kbd>Esc</kbd> end
          </span>
        </div>
      </div>
    </div>
  );
}
