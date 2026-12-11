import { useRef, useState } from 'react';
import { useStore } from '../core/store';
import { ACTION_LABELS, RANGE_PRESETS, settings, type ActionId } from '../core/settings';
import { downloadBackup, parseBackup, restoreBackup } from '../core/backup';
import { game } from '../game/instance';
import { noteName } from '../music/theory';
import { BackButton, MidiChip, Seg, Slider, Toggle } from './kit';

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function SettingsScreen() {
  const s = useStore(settings, (x) => x);
  const st = useStore(game().input.status, (x) => x);
  const set = settings.set;
  const preset = RANGE_PRESETS.find((p) => p.lo === s.lowNote && p.hi === s.highNote);
  const seen = st.seenLo !== null && st.seenHi !== null ? [st.seenLo, st.seenHi] : null;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ text: string; saved: string; entries: number; midis: number } | null>(null);
  const save = () => {
    void downloadBackup().then(
      (n) => game().toast(`Backup saved: ${n.entries} entries${n.midis ? `, ${n.midis} MIDI file${n.midis > 1 ? 's' : ''}` : ''}`),
      () => game().toast('Could not save the backup'),
    );
  };
  const pick = (f: File | undefined) => {
    if (!f) return;
    void f.text().then((text) => {
      try {
        const b = parseBackup(text);
        setPending({ text, saved: b.saved.slice(0, 10), entries: Object.keys(b.store).length, midis: b.midis.length });
      } catch (err) {
        game().toast(`${f.name}: ${(err as Error).message}`);
      }
    });
  };
  const restore = () => {
    if (!pending) return;
    void restoreBackup(pending.text).then(
      () => {
        game().toast('Backup restored: reloading');
        window.setTimeout(() => location.reload(), 700);
      },
      () => game().toast('Could not restore the backup'),
    );
  };
  return (
    <div className="page interactive">
      <div className="page-head">
        <div>
          <BackButton onClick={() => game().go('home')} />
          <h1>Settings</h1>
        </div>
        <MidiChip />
      </div>
      <div className="settings">
        <div className="panel">
          <h3>Keyboard</h3>
          <div className="field">
            <span className="label">MIDI input</span>
            <select value={s.midiInput} onChange={(e) => set({ midiInput: e.target.value })}>
              <option value="all">All inputs</option>
              {st.devices.map((d) => (
                <option key={d.id} value={d.id}>{d.name}{d.manufacturer ? ` (${d.manufacturer})` : ''}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="label">Range {preset ? '' : `(custom: ${noteName(s.lowNote)} to ${noteName(s.highNote)})`}</span>
            <select value={preset ? `${preset.lo}-${preset.hi}` : 'custom'} onChange={(e) => { const [lo, hi] = e.target.value.split('-').map(Number); if (!Number.isNaN(lo)) set({ lowNote: lo, highNote: hi }); }}>
              {!preset && <option value="custom">Custom</option>}
              {RANGE_PRESETS.map((p) => (
                <option key={p.label} value={`${p.lo}-${p.hi}`}>{p.label}</option>
              ))}
            </select>
            <span style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
              The Oxygen 61 spans C2 to C7 with octave buttons centred. If you shift octaves on the keyboard, play its lowest and highest keys, then match the range to what was seen.
            </span>
            <div className="row">
              <span className="mono muted" style={{ fontSize: 13 }}>Seen: {seen ? `${noteName(seen[0])} to ${noteName(seen[1])}` : 'nothing yet'}</span>
              {seen && seen[1] - seen[0] >= 23 && (
                <button className="btn small" onClick={() => set({ lowNote: seen[0], highNote: seen[1] })}>Use seen range</button>
              )}
            </div>
          </div>
          <div className="field">
            <span className="label">Last note</span>
            <div className="row" style={{ alignItems: 'baseline' }}>
              <span className="note-big">{st.lastNote !== null ? noteName(st.lastNote) : '—'}</span>
              <span className="mono muted">velocity {st.lastVel}</span>
              {st.sustain && <span className="chip">Sustain pedal down</span>}
            </div>
          </div>
          <Slider label="Velocity curve" min={0.5} max={1.8} step={0.05} value={s.velocityCurve} onChange={(v) => set({ velocityCurve: v })} format={(v) => (v < 0.95 ? `${v.toFixed(2)} · louder for light hands` : v > 1.05 ? `${v.toFixed(2)} · needs a firmer touch` : 'linear')} />
          <Toggle checked={s.padsOnChannel10} onChange={(v) => set({ padsOnChannel10: v })}>Pads on channel 10 are drums and controls, not notes</Toggle>
        </div>

        <div className="panel">
          <h3>Sound</h3>
          <Slider label="Master" min={0} max={1} step={0.01} value={s.master} onChange={(v) => set({ master: v })} format={pct} />
          <Slider label="Your piano" min={0} max={1} step={0.01} value={s.piano} onChange={(v) => set({ piano: v })} format={pct} />
          <div className="field">
            <Slider label="Assist piano" min={0} max={1} step={0.01} value={s.assist} onChange={(v) => set({ assist: v })} format={pct} />
            <span className="hint">Plays the notes above your level and the other hand.</span>
          </div>
          <Slider label="Band" min={0} max={1} step={0.01} value={s.band} onChange={(v) => set({ band: v })} format={pct} />
          <Slider label="Metronome" min={0} max={1} step={0.01} value={s.metronome} onChange={(v) => set({ metronome: v })} format={pct} />
          <div className="field">
            <Slider label="Calibration" min={-150} max={300} step={5} value={s.calibrationMs} onChange={(v) => set({ calibrationMs: v, calibrated: true })} format={(v) => `${v > 0 ? '+' : ''}${v} ms`} />
            <span className="hint">How late your key presses arrive after the sound. Measure it, then nudge it here if hits still read early or late.</span>
            <div className="row">
              <button className="btn small" onClick={() => game().go('calibrate')}>Measure</button>
              {s.calibrationMs !== 0 && <button className="btn ghost small" onClick={() => set({ calibrationMs: 0 })}>Back to 0</button>}
            </div>
          </div>
          <div className="field data">
            <span className="label">Your data</span>
            <span className="hint">Levels, bests, the course, the practice log, these settings and imported files live in this browser. Save them to a file before you change machine or browser.</span>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            {pending ? (
              <div className="row">
                <span className="hint" style={{ flexBasis: '100%' }}>Replace everything here with the backup{pending.saved ? ` of ${pending.saved}` : ''} ({pending.entries} entries{pending.midis ? `, ${pending.midis} MIDI` : ''})?</span>
                <button className="btn small armed" onClick={restore}>Replace</button>
                <button className="btn ghost small" onClick={() => setPending(null)}>Cancel</button>
              </div>
            ) : (
              <div className="row">
                <button className="btn small" onClick={save}>Save a backup</button>
                <button className="btn small" onClick={() => fileRef.current?.click()}>Restore</button>
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <h3>Display and play</h3>
          <Slider label="Note speed" min={8} max={22} step={0.5} value={s.noteSpeed} onChange={(v) => set({ noteSpeed: v })} format={(v) => `${v} · ${(72 / v).toFixed(1)} s ahead`} />
          <div className="field">
            <span className="label">Key names</span>
            <Seg value={s.labels} onChange={(v) => set({ labels: v })} options={[{ value: 'off', label: 'Off' }, { value: 'c', label: 'C keys' }, { value: 'all', label: 'All white keys' }]} />
          </div>
          <div className="field">
            <span className="label">Graphics</span>
            <Seg value={s.quality} onChange={(v) => set({ quality: v })} options={[{ value: 'high', label: 'High' }, { value: 'medium', label: 'Medium' }, { value: 'low', label: 'Low' }]} />
          </div>
          <Toggle checked={s.staff} onChange={(v) => set({ staff: v })}>Staff above the highway, following the playhead</Toggle>
          <Toggle checked={s.fingering} onChange={(v) => set({ fingering: v })}>Fingering numbers beside the notes and on the staff</Toggle>
          <Toggle checked={s.relaxedTiming} onChange={(v) => set({ relaxedTiming: v })}>Relaxed timing: every window 50% wider</Toggle>
          <Toggle checked={s.reduceMotion} onChange={(v) => set({ reduceMotion: v })}>Reduce motion: no camera sway</Toggle>
          <Toggle checked={s.lockCamera} onChange={(v) => set({ lockCamera: v })}>No camera movement: the whole keyboard stays in view</Toggle>
          <div className="row">
            <label className="field" style={{ gap: 6 }}>
              <span className="label">Right hand ink</span>
              <input type="color" value={s.rightColor} onChange={(e) => set({ rightColor: e.target.value })} aria-label="Right hand colour" />
            </label>
            <label className="field" style={{ gap: 6 }}>
              <span className="label">Left hand ink</span>
              <input type="color" value={s.leftColor} onChange={(e) => set({ leftColor: e.target.value })} aria-label="Left hand colour" />
            </label>
          </div>
        </div>

        <div className="panel">
          <h3>Controller mapping</h3>
          <span style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
            Press Learn, then move a fader or knob, or hit a pad or button, on the Oxygen. Faders and knobs suit the volume and intensity rows.
          </span>
          {(Object.keys(ACTION_LABELS) as ActionId[]).map((a) => {
            const b = s.bindings[a];
            const learning = st.learning === a;
            return (
              <div className="bind" key={a}>
                <span>{ACTION_LABELS[a].label}</span>
                <span className="mono muted" style={{ fontSize: 12 }}>{b ? `${b.kind === 'cc' ? 'CC' : 'Note'} ${b.number} · ch ${b.channel + 1}` : '—'}</span>
                <span className="row" style={{ gap: 4 }}>
                  <button className="btn small" onClick={() => game().input.learn(learning ? null : a)} aria-pressed={learning}>{learning ? 'Move a control…' : 'Learn'}</button>
                  {b && <button className="btn ghost small" onClick={() => set({ bindings: { ...s.bindings, [a]: undefined } })}>Clear</button>}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
