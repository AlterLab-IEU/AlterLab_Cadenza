// Which hand plays what: shown when an imported file is not simply two tracks, and again from the piece's page.
import { useState } from 'react';
import { useStore } from '../core/store';
import { t, tn } from '../core/i18n';
import type { HandChoice } from '../core/midiStore';
import { app, type ImportDraft } from '../game/game';
import { game } from '../game/instance';
import { noteName } from '../music/theory';
import { Seg, Slider } from './kit';

type Part = 'R' | 'L' | 'both' | 'off';

const partOf = (h: HandChoice, i: number): Part => {
  const r = h.right.includes(i);
  const l = h.left.includes(i);
  return r && l ? 'both' : r ? 'R' : l ? 'L' : 'off';
};

export function ImportDialog() {
  const draft = useStore(app, (s) => s.importing);
  return draft ? <Chooser key={`${draft.id}:${draft.name}`} draft={draft} /> : null;
}

function Chooser({ draft }: { draft: ImportDraft }) {
  const [parts, setParts] = useState<Part[]>(() => draft.tracks.map((x) => partOf(draft.hands, x.index)));
  const [split, setSplit] = useState(draft.hands.split ?? 60);
  const choice: HandChoice = {
    right: draft.tracks.filter((_, k) => parts[k] === 'R' || parts[k] === 'both').map((x) => x.index),
    left: draft.tracks.filter((_, k) => parts[k] === 'L' || parts[k] === 'both').map((x) => x.index),
    ...(parts.includes('both') ? { split } : {}),
  };
  const none = parts.every((x) => x === 'off');
  const oneHand = !none && (choice.right.length === 0 || choice.left.length === 0);
  return (
    <div className="overlay interactive">
      <div className="panel import-card" role="dialog" aria-modal="true" aria-label={t('Which hand plays what?')}>
        <div>
          <div className="eyebrow" lang="en">{draft.name}</div>
          <h2>{t('Which hand plays what?')}</h2>
          <p>
            {draft.tracks.length === 1
              ? t('This file has one track. Say where the hands divide: keys from the split up go to the right hand.')
              : tn(draft.tracks.length, 'This file has {n} pitched track.', 'This file has {n} pitched tracks. Give each one to a hand, or leave it out.')}
          </p>
        </div>
        <div className="tracks">
          {draft.tracks.map((x, k) => (
            <div className={`track ${parts[k] === 'off' ? 'off' : ''}`} key={x.index}>
              <div>
                <b>{x.name}</b>
                <span>{tn(x.notes, '{n} note', '{n} notes')} · {noteName(x.low)}–{noteName(x.high)}{x.instrument && x.instrument !== x.name ? ` · ${x.instrument}` : ''}</span>
              </div>
              <Seg
                value={parts[k]}
                onChange={(v) => setParts((was) => was.map((y, j) => (j === k ? v : y)))}
                label={x.name}
                options={[{ value: 'R', label: t('Right') }, { value: 'L', label: t('Left') }, { value: 'both', label: t('Both') }, { value: 'off', label: t('Leave out') }]}
              />
            </div>
          ))}
        </div>
        {parts.includes('both') && (
          <Slider label={t('The hands divide at')} min={36} max={84} value={split} onChange={setSplit} format={(v) => t('{note} and up: right hand', { note: noteName(v) })} />
        )}
        {oneHand && <p className="hint">{t('One hand only: the piece can be played, but not with both hands.')}</p>}
        <div className="row">
          <button className="btn primary" disabled={none} onClick={() => void game().answerImport(choice)}>{draft.id ? t('Use these hands') : t('Add to the library')}</button>
          <button className="btn ghost" onClick={() => void game().answerImport(null)}>{t('Cancel')}</button>
          {draft.id && <span className="hint">{t('Changing the hands starts this piece’s progress again.')}</span>}
        </div>
      </div>
    </div>
  );
}
