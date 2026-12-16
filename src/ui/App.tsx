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
import { MARK_NAMES } from '../music/scaleMarks';
import { LEAD_NAMES, LEAD_ORDER } from '../audio/live';
import { rememberSession } from '../modes/session';

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
      const st = app.get();
      const g = game();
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
        else if (e.code === 'KeyQ' && !st.lastConfig?.tandem) {
          if (!learnHud.get().paused) g.learn()?.togglePause();
          app.set({ overlay: 'riff' });
        } else if (e.code === 'Minus') g.learn()?.setSpeed(learnHud.get().speed - 0.05);
        else if (e.code === 'Equal') g.learn()?.setSpeed(learnHud.get().speed + 0.05);
      } else if (st.screen === 'session') {
        const s = g.session();
        if (!s) return;
        if (e.code === 'Space') {
          e.preventDefault();
          s.toggleMute();
        } else if (e.code === 'Minus' || e.code === 'NumpadSubtract') s.nudgeTempo(-1);
        else if (e.code === 'Equal' || e.code === 'NumpadAdd') s.nudgeTempo(1);
        else if (e.code === 'KeyN' && !e.repeat) {
          const m = s.cycleMarks();
          rememberSession({ marks: m });
          g.toast(`The keys show ${MARK_NAMES[m].toLowerCase()}`);
        } else if (/^Digit[1-7]$/.test(e.code) && !e.repeat) {
          const id = LEAD_ORDER[Number(e.code.slice(5)) - 1];
          s.setInstrument(id);
          g.setPlayerVoice(id);
          rememberSession({ instrument: id });
          g.toast(`Your sound: ${LEAD_NAMES[id]}`);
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
  const t = useStore(app, (s) => s.toast);
  if (!t) return null;
  return (
    <div key={t.id} className="toast" role="status">
      {t.text}
    </div>
  );
}

export function App() {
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
      <Toast />
    </>
  );
}
