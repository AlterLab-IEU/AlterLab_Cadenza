import { createRoot } from 'react-dom/client';
import '@fontsource-variable/eb-garamond/index.css';
import '@fontsource-variable/inter/index.css';
import '@fontsource/bravura/index.css';
import '@fontsource-variable/eb-garamond/wght-italic.css';
import './styles.css';
import { Game, app } from './game/game';
import { setGame } from './game/instance';
import { practice } from './core/practice';
import { t } from './core/i18n';
import { App } from './ui/App';

const canvas = document.getElementById('stage') as HTMLCanvasElement;
const fx = document.getElementById('fx-layer') as HTMLElement;
const root = createRoot(document.getElementById('root')!);
function start() {
  let g: Game;
  try {
    g = new Game(canvas, fx);
  } catch (error) {
    console.error('Cadenza could not start', error);
    const graphics = error instanceof Error && /webgl|graphics context/i.test(error.message);
    root.render(
      <main className="screen boot interactive" role="alert">
        <div className="inner">
          <h1 className="wordmark">Cadenza</h1>
          <p className="tagline">{t(graphics ? 'The piano needs WebGL 2.' : 'The piano could not start.')}</p>
          <p>{t(graphics ? 'Enable graphics acceleration in your browser and restart it, or try another device.' : 'Reload the page or try a current version of Chrome or Edge.')}</p>
          <button className="btn primary" onClick={() => location.reload()}>{t('Reload')}</button>
        </div>
      </main>,
    );
    return;
  }
  mount(g);
}

function mount(g: Game) {
  setGame(g);

  // Test and demo hooks: drive the game without hardware (Playwright smoke test, screenshots).
  if (import.meta.env.MODE !== 'release') {
    window.cadenza = {
      game: g,
      app,
      practice,
      inject: (midi, vel = 90, on = true) => g.inject(midi, vel, on),
      describe: () => g.describe(),
    };
    // Offline audio measurement for QA, split into its own chunk and loaded only when asked for.
    if (new URLSearchParams(location.search).get('probe') === 'audio') {
      window.cadenzaAudioProbe = () => import('./qa/audioProbe').then((m) => m.run());
    }
    // Offline loudness of the jam's instruments, the soloist's and the band's.
    if (new URLSearchParams(location.search).get('probe') === 'voices') {
      window.cadenzaVoiceProbe = () => import('./qa/voiceProbe').then((m) => m.run());
    }
    // Offline song render (films, listening checks): the song as Play mode plays it, sample-accurate on the song clock.
    if (new URLSearchParams(location.search).get('render') === 'song') {
      window.cadenzaRenderSong = (id, tail, seconds) => import('./qa/renderSong').then((m) => m.run(id, tail, seconds));
    }
  }

  // Canvas labels draw with these faces, so load them before the stage paints its first text. The Turkish letters
  // (ğ ı İ ş) sit in the extended Latin files, which a browser only fetches when it is asked for one of them.
  const sample = 'aC4 ğıİş';
  void Promise.all([
    document.fonts.load('italic 500 40px "EB Garamond Variable"', sample),
    document.fonts.load('600 64px "EB Garamond Variable"', sample),
    document.fonts.load('500 32px "Inter Variable"', sample),
    document.fonts.load('48px Bravura'),
  ]).then(() => g.stage.clearLabels(), () => g.stage.clearLabels());
  root.render(<App />);
}

declare global {
  interface Window {
    cadenza?: { game: Game; app: typeof app; practice: typeof practice; inject: (midi: number, vel?: number, on?: boolean) => void; describe: () => Record<string, unknown> };
    cadenzaAudioProbe?: () => Promise<import('./qa/audioProbe').ProbeResult>;
    cadenzaVoiceProbe?: () => Promise<import('./qa/voiceProbe').VoiceProbeResult>;
    cadenzaRenderSong?: (id: string, tail?: number, seconds?: number) => Promise<import('./qa/renderSong').RenderResult>;
  }
}

start();
