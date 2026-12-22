import { useEffect } from 'react';
import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { Boot, Home } from './Home';
import { Songs } from './Songs';
import { PlayHud } from './Play';
import { Results } from './Results';
import { SessionHudView, SessionSetup } from './Session';
import { ArcadeHudView, ArcadeMenu } from './Arcade';
import { Calibrate } from './Calibrate';
import { SettingsScreen } from './Settings';
import { LessonView, LessonsMenu } from './Lessons';
import { learnHud } from '../modes/learn';
import { LEAD_NAMES, LEAD_ORDER } from '../audio/live';
import { rememberSession } from '../modes/session';
import { ImportDialog } from './Import';
import { settings } from '../core/settings';
import { t } from '../core/i18n';

/**
 * Slower or faster, from a key press. The sign printed on the key counts, not its place: on a Turkish Q keyboard the
 * key in the US "=" position prints "-". The up and down arrows are the same on every layout.
 */
export function tempoKey(e: Pick<KeyboardEvent, 'key'>): -1 | 0 | 1 {
  if (e.key === '-' || e.key === '_' || e.key === '−' || e.key === 'ArrowDown') return -1;
  if (e.key === '+' || e.key === '=' || e.key === 'ArrowUp') return 1;
  return 0;
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
      const st = app.get();
      const g = game();
      if (st.importing) {
        if (e.code === 'Escape') void g.answerImport(null);
        return;
      }
      if (e.code === 'Escape') {
        e.preventDefault();
        switch (st.screen) {
          case 'play':
            if (st.overlay === 'riff') app.set({ overlay: learnHud.get().paused ? 'pause' : 'none' });
            else g.pauseToggle();
            return;
          case 'session':
            g.endSession();
            return;
          case 'arcadePlay':
            // Esc pauses a game in progress (its card has the way out); a game that is over goes back to the menu
            if (g.arcade()?.isOver) g.go('arcade');
            else g.arcadePauseToggle();
            return;
          case 'results':
            g.go(st.fromLesson ? 'lessons' : 'songs');
            return;
          case 'lesson':
            g.sfx?.back();
            g.go('lessons');
            return;
          case 'home':
          case 'boot':
            return;
          default:
            g.sfx?.back();
            g.go('home');
        }
        return;
      }
      if (st.screen === 'play') {
        if (e.code === 'Space') {
          e.preventDefault();
          if (st.overlay !== 'riff') g.pauseToggle();
        } else if (e.code === 'KeyR' && st.overlay === 'none') g.learn()?.restartPhrase();
        else if (e.code === 'KeyQ' && !st.lastConfig?.tandem && !st.lastConfig?.replay) {
          if (!learnHud.get().paused) g.learn()?.togglePause();
          app.set({ overlay: 'riff' });
        } else if (tempoKey(e) && st.overlay !== 'riff') {
          e.preventDefault();
          g.learn()?.setSpeed(learnHud.get().speed + tempoKey(e) * 0.05);
        }
      } else if (st.screen === 'session') {
        const s = g.session();
        if (!s) return;
        if (e.code === 'Space') {
          e.preventDefault();
          s.toggleMute();
        } else if (tempoKey(e)) {
          e.preventDefault();
          s.nudgeTempo(tempoKey(e) as 1 | -1);
        } else if (e.code === 'KeyN' && !e.repeat) {
          const m = s.cycleMarks();
          rememberSession({ marks: m });
          g.toast(t(m === 'names' ? 'The keys show note names' : m === 'degrees' ? 'The keys show scale degrees' : 'The keys show the scale without names'));
        } else if (/^Digit[1-7]$/.test(e.code) && !e.repeat) {
          const id = LEAD_ORDER[Number(e.code.slice(5)) - 1];
          s.setInstrument(id);
          g.setPlayerVoice(id);
          rememberSession({ instrument: id });
          g.toast(t('Your sound: {name}', { name: t(LEAD_NAMES[id]) }));
        }
      } else if (st.screen === 'arcadePlay' && e.code === 'Space') {
        e.preventDefault();
        g.arcadePauseToggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

function Toast() {
  const msg = useStore(app, (s) => s.toast);
  if (!msg) return null;
  return (
    <div key={msg.id} className="toast" role="status">
      {msg.text}
    </div>
  );
}

/** The graphics driver dropped the page. The sound and the score are safe; without this the stage was just blank. */
function GraphicsLost() {
  const lost = useStore(app, (s) => s.gpuLost);
  if (!lost) return null;
  return (
    <div className="overlay interactive gpu-lost" role="alertdialog" aria-label={t('The graphics stopped')}>
      <div className="panel pause">
        <div className="eyebrow">{t('Paused')}</div>
        <h2>{t('The graphics stopped')}</h2>
        <p>{t('The graphics driver was reset, or another program took the graphics card. Your progress is saved. The picture often comes back by itself in a few seconds; if it does not, reload the page.')}</p>
        <button className="btn primary" autoFocus onClick={() => location.reload()}>{t('Reload')}</button>
      </div>
    </div>
  );
}

export function App() {
  // every sentence on the page is looked up again when the language changes
  const lang = useStore(settings, (s) => s.lang);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return <Screens key={lang} />;
}

function Screens() {
  const screen = useStore(app, (s) => s.screen);
  useShortcuts();
  return (
    <>
      {screen === 'boot' && <Boot />}
      {screen === 'home' && <Home />}
      {screen === 'lessons' && <LessonsMenu />}
      {screen === 'lesson' && <LessonView />}
      {screen === 'songs' && <Songs />}
      {screen === 'play' && <PlayHud />}
      {screen === 'results' && <Results />}
      {screen === 'sessionSetup' && <SessionSetup />}
      {screen === 'session' && <SessionHudView />}
      {screen === 'arcade' && <ArcadeMenu />}
      {screen === 'arcadePlay' && <ArcadeHudView />}
      {screen === 'calibrate' && <Calibrate />}
      {screen === 'settings' && <SettingsScreen />}
      <ImportDialog />
      <GraphicsLost />
      <Toast />
    </>
  );
}
