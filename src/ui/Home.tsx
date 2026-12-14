import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { Art } from './art';
import { KeyboardRange, MidiChip, Stars } from './kit';
import { COURSE } from '../lessons/course';
import { courseProgress } from '../lessons/progress';
import { PIANO_SOURCES } from '../audio/piano';
import { practice, streak, week } from '../core/practice';
import { songOverall } from '../core/progress';
import { settings } from '../core/settings';
import { lessonStart } from '../lessons/progress';
import { Incipit } from './Incipit';
import { useState } from 'react';

export function Wordmark({ size }: { size?: 'boot' | 'home' }) {
  return (
    <div className={`lockup lk-${size ?? 'home'}`}>
      <h1 className="wordmark">Cadenza</h1>
      <div className="byline">a piano stage by AlterLab</div>
    </div>
  );
}

export function Boot() {
  const booting = useStore(app, (s) => s.booting);
  const failed = useStore(app, s => s.audioFailed);
  const [midi, setMidi] = useState(true);
  const start = (requestMidi: boolean) => {
    setMidi(requestMidi);
    void game().boot(requestMidi);
  };
  return (
    <div className="screen boot interactive">
      <div className="inner">
        <Wordmark size="boot" />
        <p className="tagline">Real piano, on a stage that listens.</p>
        <button className="btn primary" style={{ padding: '16px 36px', fontSize: 13 }} disabled={booting} onClick={() => start(failed ? midi : true)} autoFocus>
          {booting ? 'Tuning…' : failed ? 'Try again' : 'Lift the fallboard'}
        </button>
        {failed ? (
          <div className="hint" role="alert">Audio could not start. Allow sound in your browser, then try again.</div>
        ) : (
          <>
            <div className="hint">Connect a MIDI piano and allow access when prompted.</div>
            <button className="btn small" disabled={booting} onClick={() => start(false)}>Use computer keys</button>
          </>
        )}
      </div>
    </div>
  );
}

const ITEMS: { art: string; n: string; t: string; d: string; go: () => void }[] = [
  { art: 'emb-lessons', n: 'i', t: 'Lessons', d: 'Start here: from your first key to your first piece', go: () => game().go('lessons') },
  { art: 'emb-learn', n: 'ii', t: 'Learn a song', d: 'The highway, with difficulty that grows with you', go: () => game().go('songs') },
  { art: 'emb-session', n: 'iii', t: 'Session', d: 'Jam with a band that follows your hands', go: () => game().go('sessionSetup') },
  { art: 'emb-training', n: 'iv', t: 'Training', d: 'Drills for notes, chords, touch, scales and your ear', go: () => game().go('arcade') },
  { art: 'emb-calibrate', n: 'v', t: 'Calibrate', d: 'Line up what you hear with what you play', go: () => game().go('calibrate') },
  { art: 'emb-settings', n: 'vi', t: 'Settings', d: 'Range, sound, display, controller mapping', go: () => game().go('settings') },
];

/** The piece the home screen features: the launch film's, with its opening engraved. */
const FEATURED = 'rach-prelude-3-2';

function Desk() {
  const songs = useStore(app, (s) => s.songs);
  const log = useStore(practice, (s) => s);
  const course = useStore(courseProgress, (s) => s);
  const days = week(log);
  const today = days[days.length - 1].minutes;
  const run = streak(log);
  const max = Math.max(10, ...days.map((d) => d.minutes));
  const featured = songs.find((s) => s.id === FEATURED);
  const nextLesson = COURSE.find((l) => !course.done.includes(l.id));
  const doneCount = COURSE.filter((l) => course.done.includes(l.id)).length;
  // Continue: the last thing practised, or the first lesson
  const last = log.last;
  const lastSong = last?.kind === 'song' ? songs.find((s) => s.id === last.id) : undefined;
  const lastLesson = last?.kind === 'lesson' ? COURSE.find((l) => l.id === last.id) : undefined;
  let cont: { eyebrow: string; title: string; sub: string; pct: number; go: () => void; cta: string };
  if (lastSong) {
    const p = songOverall(lastSong.id);
    cont = {
      eyebrow: 'Continue', title: lastSong.title, sub: `${lastSong.composer} · ${Math.round(p.bestMastery * 100)}% mastered · ${p.plays} ${p.plays === 1 ? 'play' : 'plays'}`,
      pct: p.bestMastery, cta: 'Play', go: () => { app.set({ selected: lastSong.id }); game().go('songs'); },
    };
  } else if (lastLesson || doneCount > 0) {
    const l = lastLesson && !course.done.includes(lastLesson.id) ? lastLesson : nextLesson;
    cont = l
      ? { eyebrow: 'Continue the course', title: l.title, sub: `Lesson ${COURSE.indexOf(l) + 1} of ${COURSE.length} · ${l.part}`, pct: doneCount / COURSE.length, cta: 'Open the lesson', go: () => game().startLesson(l.id, lessonStart(l)) }
      : { eyebrow: 'The course', title: 'Every lesson done', sub: `${COURSE.length} of ${COURSE.length}. Pick a piece.`, pct: 1, cta: 'Learn a song', go: () => game().go('songs') };
  } else {
    const l = COURSE[0];
    cont = { eyebrow: 'Start here', title: l.title, sub: `Lesson 1 of ${COURSE.length} · a few minutes, no theory needed`, pct: 0, cta: 'Begin', go: () => game().startLesson(l.id, 0) };
  }
  return (
    <aside className="desk" aria-label="Your practice">
      <section className="panel desk-continue">
        <div>
          <div className="eyebrow">{cont.eyebrow}</div>
          <h2>{cont.title}</h2>
          <div className="sub">{cont.sub}</div>
          {cont.pct > 0 && <div className="meter" aria-hidden><i style={{ width: `${Math.round(cont.pct * 100)}%` }} /></div>}
        </div>
        <button className="btn primary" onClick={() => { game().sfx?.tick(); cont.go(); }}>{cont.cta}</button>
      </section>
      <div className="desk-row">
        <section className="panel desk-week" aria-label="This week">
          <div className="eyebrow">This week</div>
          <div className="figures">
            <div><span className="big">{Math.round(today)}</span><span className="unit">min today</span></div>
            <div><span className="big">{run}</span><span className="unit">{run === 1 ? 'day' : 'days'} in a row</span></div>
          </div>
          <div className="wk-bars" role="img" aria-label={`Minutes played each day: ${days.map((d) => Math.round(d.minutes)).join(', ')}`}>
            {days.map((d, i) => (
              <div key={d.day} className={`wk-bar ${i === days.length - 1 ? 'today' : ''}`}>
                <i style={{ height: `${Math.max(d.minutes > 0 ? 6 : 2, (d.minutes / max) * 100)}%` }} />
                <span>{d.label}</span>
              </div>
            ))}
          </div>
          <div className="foot-note">{log.notes.toLocaleString('en-GB')} {log.notes === 1 ? 'note' : 'notes'} played since you started</div>
        </section>
        {featured && (
          <section className="panel desk-featured" aria-label="Featured piece">
            <div className="eyebrow">Featured · {featured.composer}</div>
            <h3>{featured.title}</h3>
            <Incipit song={featured} height={150} />
            <div className="row">
              <button className="btn primary small" onClick={() => { app.set({ selected: featured.id }); game().go('songs'); }}>Learn it</button>
              <button className="btn small" onClick={() => game().playSong({ song: featured, hands: 'both', mode: 'listen', fixedPct: 1, speed: 1, loop: null, accelerator: false, levelUpInLoop: false, metronome: false })}>Listen</button>
              <Stars n={featured.stars} />
            </div>
          </section>
        )}
      </div>
    </aside>
  );
}

export function Home() {
  const samples = useStore(app, (s) => s.samples);
  const calibrated = useStore(settings, (s) => s.calibrated);
  const course = useStore(courseProgress, (s) => s);
  const doneCount = COURSE.filter((l) => course.done.includes(l.id)).length;
  const nextLesson = COURSE.find((l) => !course.done.includes(l.id));
  const started = doneCount > 0 || Object.keys(course.at).length > 0;
  const lessonsLine = !started ? null : nextLesson ? `Next: ${nextLesson.title} · ${doneCount} of ${COURSE.length} done` : `All ${COURSE.length} lessons done`;
  return (
    <div className="screen home interactive">
      <div className="col">
        <Wordmark />
        <nav className="menu" aria-label="Main menu">
          {ITEMS.map((it) => (
            <button key={it.n} onClick={() => { game().sfx?.tick(); it.go(); }}>
              <Art name={it.art} fallback={it.n} />
              <span>
                <span className="t">{it.t}</span>
                <span className="d">{it.n === 'i' && lessonsLine ? lessonsLine : it.d}</span>
              </span>
            </button>
          ))}
        </nav>
        <div className="foot">
          <MidiChip />
          <KeyboardRange connectedOnly />
          {!calibrated && (
            <button className="chip-btn" onClick={() => game().go('calibrate')} title="Line up what you hear with what you play: about fifteen seconds">
              Not calibrated yet: do it once
            </button>
          )}
          {!samples.ready && !samples.failed && samples.total > 0 && (
            <span className="chip">
              Piano {Math.round((samples.done / samples.total) * 100)}%
              <span className="loading-bar">
                <i style={{ width: `${(samples.done / samples.total) * 100}%` }} />
              </span>
            </span>
          )}
          {samples.failed && <span className="chip"><span className="dot warn" />Using synth piano. Reload to retry the recordings.</span>}
        </div>
      </div>
      <div className="practice-column">
        <Desk />
        <div className="credit">
          Play anywhere with <kbd>A</kbd> through <kbd>K</kbd> · Octave <kbd>Z</kbd> <kbd>X</kbd>
          <br />
          {!samples.failed && (PIANO_SOURCES.find((p) => p.id === samples.source) ?? PIANO_SOURCES[0]).credit}
          {import.meta.env.MODE === 'release' && <div><a href="./CREDITS.txt" target="_blank" rel="noopener">Credits and licences</a></div>}
        </div>
      </div>
    </div>
  );
}
