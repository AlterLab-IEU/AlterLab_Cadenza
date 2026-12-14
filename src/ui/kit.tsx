import { useEffect, useState, type ReactNode } from 'react';
import { useStore } from '../core/store';
import { game } from '../game/instance';
import { RANGE_PRESETS, settings } from '../core/settings';
import { selectRange } from '../input/range';
import { noteName } from '../music/theory';

export function Seg<T extends string | number>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={String(o.value)} aria-pressed={o.value === props.value} onClick={() => props.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Slider(props: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; format?: (v: number) => string }) {
  const p = ((props.value - props.min) / (props.max - props.min)) * 100;
  return (
    <div className="field">
      <div className="spread">
        <span className="label">{props.label}</span>
        <span className="mono muted" style={{ fontSize: 12 }}>
          {props.format ? props.format(props.value) : props.value}
        </span>
      </div>
      <input
        type="range"
        aria-label={props.label}
        min={props.min}
        max={props.max}
        step={props.step ?? 1}
        value={props.value}
        style={{ ['--p' as string]: `${p}%` }}
        onChange={(e) => props.onChange(parseFloat(e.target.value))}
      />
    </div>
  );
}

export function Toggle(props: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <button type="button" className="toggle" role="switch" aria-checked={props.checked} onClick={() => props.onChange(!props.checked)} style={{ background: 'none', border: 0, padding: 0 }}>
      <span className="sw" />
      <span>{props.children}</span>
    </button>
  );
}

/** For actions that cannot be undone: the first press arms it and asks, the second within a few seconds does it. */
/**
 * A destructive action that takes two presses. The armed label is kept about as long as the idle one, so the button
 * stays under the pointer for the second press; `hint` says what will be lost.
 */
export function ConfirmButton({ label, confirm, hint, onConfirm, className = 'btn ghost small' }: { label: string; confirm: string; hint?: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(t);
  }, [armed]);
  return (
    <button
      className={`${className}${armed ? ' armed' : ''}`}
      title={hint}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (!armed) setArmed(true);
        else {
          setArmed(false);
          onConfirm();
        }
      }}
    >
      {armed ? confirm : label}
    </button>
  );
}

export function Stars({ n }: { n: number }) {
  return (
    <span className="stars" role="img" aria-label={`Difficulty ${n} of 5`} title={`Difficulty ${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= n ? '' : 'off'}>
          {i <= n ? '◆' : '◇'}
        </span>
      ))}
    </span>
  );
}

export function KeyboardRange({ connectedOnly = false }: { connectedOnly?: boolean }) {
  const hub = game().input;
  const id = useStore(hub.status, s => s.activeInputId);
  const s = useStore(settings, s => s);
  if (connectedOnly && !id) return null;
  const preset = RANGE_PRESETS.find(p => p.lo === s.lowNote && p.hi === s.highNote);
  const auto = id && !s.keyboardRanges?.[id];
  const label = preset?.label ?? `${noteName(s.lowNote)} to ${noteName(s.highNote)}`;
  return (
    <select aria-label="Keyboard range" value={auto ? 'auto' : preset?.label ?? 'custom'} onChange={e => {
      const p = RANGE_PRESETS.find(p => p.label === e.target.value);
      if (p) selectRange(hub, [p.lo, p.hi]);
      else if (e.target.value === 'auto') selectRange(hub, null);
    }}>
      {id && <option value="auto">{auto ? `Auto · ${label}` : 'Auto'}</option>}
      {!preset && !auto && <option value="custom">{label}</option>}
      {RANGE_PRESETS.map(p => <option key={p.label}>{p.label}</option>)}
    </select>
  );
}

export function MidiChip() {
  const st = useStore(game().input.status, (s) => s);
  const input = useStore(settings, s => s.midiInput);
  let dot = '';
  let text = 'Computer keys: A to ; plays C4 up, Z and X shift octaves';
  if (st.permission === 'granted' && st.devices.length > 0) {
    const active = st.devices.find(d => d.id === st.activeInputId);
    dot = active ? 'on' : 'warn';
    text = active?.name ?? (input === 'all' ? 'Play a key to choose a MIDI keyboard.' : 'Selected keyboard offline. Choose an input in Settings.');
  } else if (st.permission === 'granted') {
    dot = 'warn';
    text = 'MIDI ready, no device. Plug in the keyboard.';
  } else if (st.permission === 'denied') {
    dot = 'warn';
    text = 'MIDI blocked. Allow MIDI for this site in Chrome.';
  } else if (st.permission === 'unsupported') {
    dot = 'warn';
    text = 'This browser has no Web MIDI. Use Chrome or Edge.';
  }
  return (
    <span className="chip" title={st.lastNote !== null ? `Last note ${st.lastNote} at velocity ${st.lastVel}` : undefined}>
      <span className={`dot ${dot}`} />
      {text}
    </span>
  );
}

export function BackButton({ onClick, label = 'Back' }: { onClick: () => void; label?: string }) {
  return (
    <button className="btn ghost small" onClick={onClick}>
      ← {label} <kbd>Esc</kbd>
    </button>
  );
}

export function Ring({ value, size = 170, label }: { value: number; size?: number; label: string }) {
  const r = size / 2 - 8;
  const c = 2 * Math.PI * r;
  return (
    <div className="big-ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="#CFC6B3" strokeWidth="1" fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r + 6} stroke="#1B1A17" strokeWidth="1" fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="#1B1A17"
          strokeWidth="5"
          fill="none"
          strokeLinecap="butt"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))}
          style={{ transition: 'stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)' }}
        />
      </svg>
      <div className="lbl">
        <div>
          <div className="v">{Math.round(value * 100)}%</div>
          <div className="k">{label}</div>
        </div>
      </div>
    </div>
  );
}
