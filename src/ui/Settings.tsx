import { useRef, useState } from 'react';
import { useStore } from '../core/store';
import { ACTION_LABELS, settings, type ActionId } from '../core/settings';
import { selectRange } from '../input/range';
import { downloadBackup, parseBackup, restoreBackup, type ParsedBackup } from '../core/backup';
import { game } from '../game/instance';
import { noteName } from '../music/theory';
import { BackButton, KeyboardRange, MidiChip, Seg, Slider, Toggle } from './kit';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const entryCount = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
const midiCount = (n: number) => `${n} MIDI ${n === 1 ? 'file' : 'files'}`;

export function SettingsScreen() {
  const s = useStore(settings, (x) => x);
  const st = useStore(game().input.status, (x) => x);
  const set = settings.set;
  const seen = st.seenLo !== null && st.seenHi !== null ? [st.seenLo, st.seenHi] : null;
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ParsedBackup | null>(null);
  const [restoring, setRestoring] = useState(false);
  const save = () => {
    void downloadBackup().then(
      (n) => game().toast(`Backup saved with ${entryCount(n.entries)}${n.midis ? `, ${midiCount(n.midis)}` : ''}`),
      () => game().toast('Could not save the backup'),
    );
  };
  const pick = (f: File | undefined) => {
    if (!f) return;
    void f.text().then(parseBackup).then(setPending, (err) => game().toast(`${f.name}: ${err.message}`));
  };
  const restore = () => {
    if (!pending || restoring) return;
    setRestoring(true);
    void restoreBackup(pending).then(
      () => location.reload(),
      () => {
        setRestoring(false);
        game().toast('Could not restore the backup. Check available browser storage.');
      },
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
            {st.supported && st.permission !== 'granted' && (
              <button className="btn small" onClick={() => void game().input.initMidi()}>Connect MIDI keyboard</button>
            )}
            <select aria-label="MIDI input" value={s.midiInput} onChange={(e) => set({ midiInput: e.target.value })}>
              <option value="all">All inputs</option>
              {s.midiInput !== 'all' && !st.devices.some(d => d.id === s.midiInput) && <option value={s.midiInput}>Selected input offline</option>}
              {st.devices.map((d) => (
                <option key={d.id} value={d.id}>{d.name}{d.manufacturer ? ` (${d.manufacturer})` : ''}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="label">Keyboard range</span>
            <KeyboardRange />
            <span style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Use A0 to C8 for a full piano or C2 to C7 for an Oxygen 61. Auto checks the device name and recognises a full piano when you play both end keys. A manual choice is saved for the active MIDI input.
            </span>
            <div className="row">
              <span className="mono muted" style={{ fontSize: 13 }}>{seen ? `Seen ${noteName(seen[0])} to ${noteName(seen[1])} · ${seen[1] - seen[0] + 1} keys` : 'Play the lowest and highest MIDI keys.'}</span>
              {seen && seen[1] - seen[0] >= 23 && (
                <button className="btn small" onClick={() => selectRange(game().input, [seen[0], seen[1]])}>Use seen range</button>
              )}
              {seen && <button className="btn small ghost" onClick={() => game().input.resetSeen()}>Measure again</button>}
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
                <span className="hint" style={{ flexBasis: '100%' }}>
                  Replace all progress, settings and imports with this backup{pending.saved ? ` from ${pending.saved.slice(0, 10)}` : ''}?
                  {' '}It contains {entryCount(Object.keys(pending.store).length)} and {midiCount(pending.midis.length)}.
                </span>
                <button className="btn small armed" disabled={restoring} onClick={restore}>{restoring ? 'Restoring…' : 'Replace'}</button>
                <button className="btn ghost small" disabled={restoring} onClick={() => setPending(null)}>Cancel</button>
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
