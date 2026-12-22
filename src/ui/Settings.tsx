import { LANGS, pct, t, tn } from '../core/i18n';
import { useRef, useState } from 'react';
import { useStore } from '../core/store';
import { ACTION_LABELS, settings, type ActionId } from '../core/settings';
import { selectRange } from '../input/range';
import { downloadBackup, parseBackup, restoreBackup, type ParsedBackup } from '../core/backup';
import { game } from '../game/instance';
import { noteName } from '../music/theory';
import { BackButton, KeyboardRange, MidiChip, Seg, Slider, Toggle } from './kit';

const entryCount = (n: number) => tn(n, '{n} entry', '{n} entries');
const midiCount = (n: number) => tn(n, '{n} MIDI file', '{n} MIDI files');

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
      (n) => game().toast(`${t('Backup saved')}: ${entryCount(n.entries)}${n.midis ? `, ${midiCount(n.midis)}` : ''}`),
      () => game().toast(t('Could not save the backup')),
    );
  };
  const pick = (f: File | undefined) => {
    if (!f) return;
    void f.text().then(parseBackup).then(setPending, (err) => game().toast(`${f.name}: ${t(err.message)}`));
  };
  const restore = () => {
    if (!pending || restoring) return;
    setRestoring(true);
    void restoreBackup(pending).then(
      () => location.reload(),
      () => {
        setRestoring(false);
        game().toast(t('Could not restore the backup. Check available browser storage.'));
      },
    );
  };
  return (
    <div className="page interactive">
      <div className="page-head">
        <div>
          <BackButton onClick={() => game().go('home')} />
          <h1>{t('Settings')}</h1>
        </div>
        <MidiChip />
      </div>
      <div className="settings">
        <div className="panel">
          <h3>{t('Keyboard')}</h3>
          <div className="field">
            <span className="label">{t('MIDI input')}</span>
            {st.supported && st.permission !== 'granted' && (
              <button className="btn small" onClick={() => void game().input.initMidi()}>{t('Connect MIDI keyboard')}</button>
            )}
            <select aria-label={t('MIDI input')} value={s.midiInput} onChange={(e) => set({ midiInput: e.target.value })}>
              <option value="all">{t('All inputs')}</option>
              {s.midiInput !== 'all' && !st.devices.some(d => d.id === s.midiInput) && <option value={s.midiInput}>{t('Selected input offline')}</option>}
              {st.devices.map((d) => (
                <option key={d.id} value={d.id}>{d.name}{d.manufacturer ? ` (${d.manufacturer})` : ''}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <span className="label">{t('Keyboard range')}</span>
            <KeyboardRange />
            <span style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
              {t('Use A0 to C8 for a full piano or C2 to C7 for an Oxygen 61. Auto checks the device name and recognises a full piano when you play both end keys. A manual choice is saved for the active MIDI input.')}
            </span>
            <div className="row">
              <span className="mono muted" style={{ fontSize: 13 }}>{seen ? t('Seen {lo} to {hi} · {n} keys', { lo: noteName(seen[0]), hi: noteName(seen[1]), n: seen[1] - seen[0] + 1 }) : t('Play the lowest and highest MIDI keys.')}</span>
              {seen && seen[1] - seen[0] >= 23 && (
                <button className="btn small" onClick={() => selectRange(game().input, [seen[0], seen[1]])}>{t('Use seen range')}</button>
              )}
              {seen && <button className="btn small ghost" onClick={() => game().input.resetSeen()}>{t('Measure again')}</button>}
            </div>
          </div>
          <div className="field">
            <span className="label">{t('Last note')}</span>
            <div className="row" style={{ alignItems: 'baseline' }}>
              <span className="note-big">{st.lastNote !== null ? noteName(st.lastNote) : '—'}</span>
              <span className="mono muted">{t('velocity {n}', { n: st.lastVel })}</span>
              {st.sustain && <span className="chip">{t('Sustain pedal down')}</span>}
            </div>
          </div>
          <Slider label={t('Velocity curve')} min={0.5} max={1.8} step={0.05} value={s.velocityCurve} onChange={(v) => set({ velocityCurve: v })} format={(v) => (v < 0.95 ? `${v.toFixed(2)} · ${t('louder for light hands')}` : v > 1.05 ? `${v.toFixed(2)} · ${t('needs a firmer touch')}` : t('linear'))} />
          <Toggle checked={s.padsOnChannel10} onChange={(v) => set({ padsOnChannel10: v })}>{t('Pads on channel 10 are drums and controls, not notes')}</Toggle>
        </div>

        <div className="panel">
          <h3>{t('Sound')}</h3>
          <Slider label={t('Master')} min={0} max={1} step={0.01} value={s.master} onChange={(v) => set({ master: v })} format={pct} />
          <Slider label={t('Your piano')} min={0} max={1} step={0.01} value={s.piano} onChange={(v) => set({ piano: v })} format={pct} />
          <div className="field">
            <Slider label={t('Assist piano')} min={0} max={1} step={0.01} value={s.assist} onChange={(v) => set({ assist: v })} format={pct} />
            <span className="hint">{t('Plays the notes above your level and the other hand.')}</span>
          </div>
          <Slider label={t('Band')} min={0} max={1} step={0.01} value={s.band} onChange={(v) => set({ band: v })} format={pct} />
          <Slider label={t('Metronome')} min={0} max={1} step={0.01} value={s.metronome} onChange={(v) => set({ metronome: v })} format={pct} />
          <div className="field">
            <Slider label={t('Calibration')} min={-150} max={300} step={5} value={s.calibrationMs} onChange={(v) => set({ calibrationMs: v, calibrated: true })} format={(v) => `${v > 0 ? '+' : ''}${v} ms`} />
            <span className="hint">{t('How late your key presses arrive after the sound. Measure it, then nudge it here if hits still read early or late.')}</span>
            <div className="row">
              <button className="btn small" onClick={() => game().go('calibrate')}>{t('Measure')}</button>
              {s.calibrationMs !== 0 && <button className="btn ghost small" onClick={() => set({ calibrationMs: 0 })}>{t('Back to 0')}</button>}
            </div>
          </div>
          <div className="field data">
            <span className="label">{t('Your data')}</span>
            <span className="hint">{t('Levels, bests, the course, the practice log, these settings and imported files live in this browser. Save them to a file before you change machine or browser.')}</span>
            <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            {pending ? (
              <div className="row">
                <span className="hint" style={{ flexBasis: '100%' }}>
                  {pending.saved ? t('Replace all progress, settings and imports with this backup from {date}?', { date: pending.saved.slice(0, 10) }) : t('Replace all progress, settings and imports with this backup?')}
                  {' '}{t('It contains {a} and {b}.', { a: entryCount(Object.keys(pending.store).length), b: midiCount(pending.midis.length) })}
                </span>
                <button className="btn small armed" disabled={restoring} onClick={restore}>{t(restoring ? 'Restoring…' : 'Replace')}</button>
                <button className="btn ghost small" disabled={restoring} onClick={() => setPending(null)}>{t('Cancel')}</button>
              </div>
            ) : (
              <div className="row">
                <button className="btn small" onClick={save}>{t('Save a backup')}</button>
                <button className="btn small" onClick={() => fileRef.current?.click()}>{t('Restore')}</button>
              </div>
            )}
          </div>
        </div>

        <div className="panel">
          <h3>{t('Display and play')}</h3>
          <div className="field">
            <span className="label">{t('Language')}</span>
            <Seg value={s.lang} onChange={(v) => set({ lang: v })} label={t('Language')} options={LANGS.map((l) => ({ ...l, lang: l.value }))} />
          </div>
          <Slider label={t('Note speed')} min={8} max={22} step={0.5} value={s.noteSpeed} onChange={(v) => set({ noteSpeed: v })} format={(v) => `${v} · ${t('{n} s ahead', { n: (72 / v).toFixed(1) })}`} />
          <div className="field">
            <span className="label">{t('Key names')}</span>
            <Seg value={s.labels} onChange={(v) => set({ labels: v })} options={[{ value: 'off', label: t('Off') }, { value: 'c', label: t('C keys') }, { value: 'all', label: t('All white keys') }]} />
          </div>
          <div className="field">
            <span className="label">{t('Graphics')}</span>
            <Seg value={s.quality} onChange={(v) => set({ quality: v })} options={[{ value: 'high', label: t('High') }, { value: 'medium', label: t('Medium') }, { value: 'low', label: t('Low') }]} />
          </div>
          <Toggle checked={s.staff} onChange={(v) => set({ staff: v })}>{t('Staff above the highway, following the playhead')}</Toggle>
          <Toggle checked={s.fingering} onChange={(v) => set({ fingering: v })}>{t('Fingering numbers beside the notes and on the staff')}</Toggle>
          <Toggle checked={s.judgeLength} onChange={(v) => set({ judgeLength: v })}>{t('Judge note length: a long note let go early counts for half')}</Toggle>
          <Toggle checked={s.relaxedTiming} onChange={(v) => set({ relaxedTiming: v })}>{t('Relaxed timing: every window 50% wider')}</Toggle>
          <Toggle checked={s.reduceMotion} onChange={(v) => set({ reduceMotion: v })}>{t('Reduce motion: no camera sway')}</Toggle>
          <Toggle checked={s.lockCamera} onChange={(v) => set({ lockCamera: v })}>{t('No camera movement: the whole keyboard stays in view')}</Toggle>
          <div className="row">
            <label className="field" style={{ gap: 6 }}>
              <span className="label">{t('Right hand ink')}</span>
              <input type="color" value={s.rightColor} onChange={(e) => set({ rightColor: e.target.value })} aria-label={t('Right hand colour')} />
            </label>
            <label className="field" style={{ gap: 6 }}>
              <span className="label">{t('Left hand ink')}</span>
              <input type="color" value={s.leftColor} onChange={(e) => set({ leftColor: e.target.value })} aria-label={t('Left hand colour')} />
            </label>
          </div>
        </div>

        <div className="panel">
          <h3>{t('Controller mapping')}</h3>
          <span style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
            {t('Press Learn, then move a fader or knob, or hit a pad or button, on the Oxygen. Faders and knobs suit the volume and intensity rows.')}
          </span>
          {(Object.keys(ACTION_LABELS) as ActionId[]).map((a) => {
            const b = s.bindings[a];
            const learning = st.learning === a;
            return (
              <div className="bind" key={a}>
                <span>{t(ACTION_LABELS[a].label)}</span>
                <span className="mono muted" style={{ fontSize: 12 }}>{b ? `${b.kind === 'cc' ? 'CC' : t('Note')} ${b.number} · ${t('ch {n}', { n: b.channel + 1 })}` : '—'}</span>
                <span className="row" style={{ gap: 4 }}>
                  <button className="btn small" onClick={() => game().input.learn(learning ? null : a)} aria-pressed={learning}>{t(learning ? 'Move a control…' : 'Learn')}</button>
                  {b && <button className="btn ghost small" onClick={() => set({ bindings: { ...s.bindings, [a]: undefined } })}>{t('Clear')}</button>}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
