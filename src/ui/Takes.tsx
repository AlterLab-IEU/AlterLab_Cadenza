// Your takes: hear one back on the stage, save it as a MIDI file, or throw it away.
import { useStore } from '../core/store';
import { pct, shortDate, t } from '../core/i18n';
import type { Take } from '../core/takes';
import { app } from '../game/game';
import { game } from '../game/instance';

const HANDS = { both: 'both hands', R: 'right hand', L: 'left hand' } as const;

function line(x: Take): string {
  const parts = [shortDate(x.at)];
  if (x.kind === 'song') {
    if (x.hands !== 'both') parts.push(t(HANDS[x.hands]));
    if (x.speed < 0.995 || x.speed > 1.005) parts.push(pct(x.speed));
    if (x.accuracy !== null) parts.push(t('{pct} right', { pct: pct(x.accuracy) }));
  } else parts.push(`${x.bpm} BPM`);
  return parts.join(' · ');
}

/** The takes of one piece, or of the jams (`songId` null). Nothing when there are none. */
export function Takes({ songId, max = 4 }: { songId: string | null; max?: number }) {
  const all = useStore(app, (s) => s.takes);
  const mine = all.filter((x) => (songId ? x.songId === songId : x.kind === 'session')).slice(0, max);
  if (!mine.length) return null;
  return (
    <div className="field takes">
      <span className="label">{t('Your takes')}</span>
      {mine.map((x) => (
        <div className="take" key={x.id}>
          <button className="btn small" onClick={() => game().playTake(x)}>{t('Hear it')}</button>
          <span>
            {x.kind === 'session' && <b>{x.title}</b>}
            {line(x)}
          </span>
          <button className="btn ghost small" onClick={() => game().saveTakeMidi(x)} title={t('Save this take as a MIDI file')}>MIDI</button>
          <button className="btn ghost small" onClick={() => void game().dropTake(x.id)} aria-label={t('Delete this take')}>✕</button>
        </div>
      ))}
    </div>
  );
}
