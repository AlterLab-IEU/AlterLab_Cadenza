import { t } from '../core/i18n';
import { useStore } from '../core/store';
import { settings } from '../core/settings';
import { game } from '../game/instance';
import { calibHud } from '../modes/calibrate';
import { BackButton } from './kit';
import { Art } from './art';

export function Calibrate() {
  const h = useStore(calibHud, (s) => s);
  const current = useStore(settings, (s) => s.calibrationMs);
  return (
    <div className="screen calib interactive">
      <div className="panel card">
        <div>
          <BackButton onClick={() => game().go('home')} />
          <Art name="emb-calibrate" fallback="v" />
          <div className="eyebrow" style={{ marginTop: 10 }}>{t('Calibrate')}</div>
          <h2>{t('Play along with the click')}</h2>
        </div>
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          {t('Four clicks to count in, then press any key on each of the next twelve. Listen rather than watch: the number this gives you is the delay between your speakers and your fingers.')}
        </p>
        <div className="dots" aria-label={t('Beats')}>
          {Array.from({ length: h.total }, (_, i) => (
            <i key={i} className={h.hits.includes(i) ? 'hit' : h.beat - h.countIn === i ? 'beat' : ''} />
          ))}
        </div>
        {!h.active && !h.done && (
          <button className="btn primary" onClick={() => game().startCalibration()}>{t('Start')}</button>
        )}
        {h.active && !h.done && <div className="muted">{h.beat < h.countIn ? t('Count-in {a} of {b}', { a: Math.max(0, h.beat + 1), b: h.countIn }) : t('Play on every click')}</div>}
        {h.done && (
          <div style={{ display: 'grid', gap: 14 }}>
            {h.resultMs !== null ? (
              <>
                <div className="note-big">{h.resultMs > 0 ? '+' : ''}{h.resultMs} ms</div>
                <div className="muted" style={{ fontSize: 13 }}>
                  {t(h.resultMs > 0 ? 'You land after the click' : 'You land before the click')}
                  {h.spreadMs !== null && ` · ${t('spread ±{n} ms', { n: h.spreadMs })}`}
                </div>
                <div className="row" style={{ justifyContent: 'center' }}>
                  <button className="btn primary" onClick={() => { settings.set({ calibrationMs: h.resultMs ?? 0, calibrated: true }); game().toast(t('Calibration saved: {n} ms', { n: h.resultMs ?? 0 })); game().go('home'); }}>{t('Use this')}</button>
                  <button className="btn" onClick={() => game().startCalibration()}>{t('Again')}</button>
                </div>
              </>
            ) : (
              <>
                <div className="muted">{t('Not enough hits to measure. Try again and play on every click.')}</div>
                <button className="btn primary" onClick={() => game().startCalibration()}>{t('Again')}</button>
              </>
            )}
          </div>
        )}
        <div className="muted" style={{ fontSize: 12 }}>{t('Current setting: {n} ms', { n: current })}</div>
      </div>
    </div>
  );
}
