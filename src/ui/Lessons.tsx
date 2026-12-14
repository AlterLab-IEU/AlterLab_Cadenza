// The course: a contents page (parts, lessons, what you have finished, the words used) and the lesson view, one
// step at a time with its figure and a task the keyboard answers.

import { useEffect, useState } from 'react';
import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { COURSE, GLOSSARY, type Lesson, type Step } from '../lessons/course';
import { courseProgress, lessonStart, resetCourse } from '../lessons/progress';
import { lessonHud } from '../modes/lesson';
import { noteName } from '../music/theory';
import { BackButton, ConfirmButton } from './kit';
import { Incipit } from './Incipit';
import { DynamicsFigure, HandFigure, KeysFigure, RhythmFigure, StaffFigure, ValuesFigure } from './figures';

// Arabic numbers: past lesson 19 Roman numerals read as a placeholder ("LESSON XX") in the small-caps header.
export const lessonNo = (n: number): string => String(n);

export function LessonsMenu() {
  const prog = useStore(courseProgress, (s) => s);
  const fromLesson = useStore(app, (s) => s.fromLesson);
  const parts = [...new Set(COURSE.map((l) => l.part))];
  const [part, setPart] = useState('All');
  const doneCount = COURSE.filter((l) => prog.done.includes(l.id)).length;
  const next = COURSE.find((l) => !prog.done.includes(l.id));
  return (
    <div className="page interactive lessons-page">
      <div className="page-head">
        <div>
          <BackButton onClick={() => game().go('home')} />
          <h1>Lessons</h1>
        </div>
        <div className="row" style={{ gap: 14, alignItems: 'center' }}>
          <span className="chip">{doneCount} of {COURSE.length} done</span>
          {next && (
            <button className="btn primary" onClick={() => game().startLesson(next.id, Math.min(prog.at[next.id] ?? 0, next.steps.length - 1))}>
              {doneCount === 0 && !prog.at[next.id] ? 'Start the first lesson' : `Continue: ${next.title}`}
            </button>
          )}
        </div>
      </div>
      <div className="lessons-grid">
        <div className="course-index">
          <nav className="course-parts" aria-label="Course sections">
            {['All', ...parts].map((p) => (
              <button className="chip-btn" key={p} aria-pressed={part === p} onClick={() => setPart(p)}>{p}</button>
            ))}
          </nav>
          <div className="lesson-list" key={part}>
            {part === 'All' && fromLesson === null && doneCount === 0 && (
              <p className="lede">
                Start with the keyboard or pick a piece you know. You can play on the diagrams, too.
              </p>
            )}
            {parts.filter((p) => part === 'All' || part === p).map((part) => (
              <section key={part}>
                <div className="eyebrow">{part}</div>
                {COURSE.filter((l) => l.part === part).map((l) => {
                  const i = COURSE.indexOf(l);
                  const done = prog.done.includes(l.id);
                  const at = prog.at[l.id];
                  return (
                    <button key={l.id} className={`lesson-row ${done ? 'done' : ''}`} aria-current={l === next ? 'step' : undefined} onClick={() => game().startLesson(l.id, lessonStart(l))}>
                      <span className="num">{lessonNo(i + 1)}</span>
                      <span className="txt">
                        <span className="t">{l.title}</span>
                        <span className="d">{l.blurb}</span>
                      </span>
                      <span className="state">
                        {done ? <span className="tick" aria-label="Done">✓</span> : at !== undefined && at > 0 ? `Step ${at + 1} of ${l.steps.length}` : `${l.steps.length} steps`}
                      </span>
                    </button>
                  );
                })}
              </section>
            ))}
            {doneCount > 0 && part === 'All' && (
              <div style={{ marginTop: 18 }}>
                <ConfirmButton label="Start the course again" confirm="Really start again?" hint="Clears every lesson's progress" onConfirm={() => resetCourse()} />
              </div>
            )}
          </div>
        </div>
        <aside className="side">
          <div className="panel note">
            <div className="eyebrow">Before you start</div>
            <p>Connect your MIDI keyboard and allow MIDI when Chrome asks. The keyboards drawn in the lessons can be clicked too.</p>
            <p>
              No keyboard? The computer keys play: <kbd>A</kbd> is middle C, the row <kbd>A</kbd>–<kbd>K</kbd> the white keys, <kbd>W</kbd> <kbd>E</kbd> <kbd>T</kbd> <kbd>Y</kbd> <kbd>U</kbd> the black keys.{' '}
              <kbd>Z</kbd> and <kbd>X</kbd> move an octave. Hold <kbd>Alt</kbd> to play softly, <kbd>Shift</kbd> to play loud.
            </p>
            <p>Press the sustain pedal, <kbd>Enter</kbd> or <kbd>→</kbd> to turn the page once a step is done.</p>
          </div>
          <div className="panel glossary">
            <div className="eyebrow">Words</div>
            <dl>
              {GLOSSARY.map((g) => (
                <div key={g.term}>
                  <dt>{g.term}</dt>
                  <dd>{g.def}</dd>
                </div>
              ))}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}

function StepFigure({ step }: { step: Step }) {
  const hud = useStore(lessonHud, (s) => s);
  const t = step.task;
  const excerpt = step.listen ?? (t?.kind === 'song' ? t : undefined);
  const song = useStore(app, (s) => s.songs.find((song) => song.id === excerpt?.songId));
  if (t?.kind === 'read') {
    // The note to read, with the ones already read greyed to its left.
    const shown = t.notes.slice(Math.max(0, hud.readIdx - 3), hud.readIdx + 1).map((m, i, arr) => ({
      midi: m,
      at: i,
      state: (i < arr.length - 1 || hud.readIdx >= t.notes.length ? 'done' : 'current') as 'done' | 'current',
    }));
    return <StaffFigure clef={t.clef} notes={shown} fifths={t.fifths} big />;
  }
  if (t?.kind === 'rhythm') {
    const f = step.figure?.kind === 'rhythm' ? step.figure : { kind: 'rhythm' as const, pattern: t.pattern, beats: t.beats };
    const beat = hud.rhythm ? (hud.rhythm.beat - hud.rhythm.countIn) % t.beats : undefined;
    return <RhythmFigure pattern={f.pattern} rests={t.rests} beats={f.beats} meter={t.meter} marks={hud.rhythm?.marks} beat={beat !== undefined && beat >= 0 ? beat : undefined} caption={f.caption} />;
  }
  const f = step.figure;
  if (!f) {
    if (t?.kind === 'velocity') return <DynamicsFigure vel={hud.lastVel} />;
    if (song && excerpt) {
      const phrase = excerpt.phrases?.[0] ?? 0;
      const hand = excerpt.hands === 'L' ? 'Left hand' : excerpt.hands === 'R' ? 'Right hand' : 'Both hands';
      return (
        <figure className="fig">
          <Incipit song={song} height={120} phrase={phrase} hands={excerpt.hands} label={`${song.title}, phrase ${phrase + 1}, ${hand}`} />
          <figcaption>{song.phrases[phrase]?.name} · {hand}</figcaption>
        </figure>
      );
    }
    return null;
  }
  switch (f.kind) {
    case 'keys':
      return <KeysFigure f={f} found={hud.found} wrong={hud.wrong?.midi} next={t?.kind === 'sequence' ? t.notes[hud.progress] : undefined} />;
    case 'staff':
      return <StaffFigure clef={f.clef} notes={f.notes} names={f.names} fifths={f.fifths} minor={f.minor} time={f.time} caption={f.caption} />;
    case 'hand':
      return <HandFigure caption={f.caption} />;
    case 'values':
      return <ValuesFigure caption={f.caption} />;
    case 'dynamics':
      return <DynamicsFigure caption={f.caption} vel={hud.lastVel} />;
    case 'rhythm':
      return <RhythmFigure pattern={f.pattern} beats={f.beats} caption={f.caption} />;
  }
}

export function LessonView() {
  const hud = useStore(lessonHud, (s) => s);
  const ctl = game().lesson();
  const lesson: Lesson | undefined = ctl?.lesson;
  const step = lesson?.steps[hud.step];
  const canNext = !!step && (!step.task || hud.done || step.task.kind === 'song' || step.task.kind === 'session');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const c = game().lesson();
      if (!c) return;
      if ((e.code === 'Enter' || e.code === 'ArrowRight' || e.code === 'NumpadEnter') && (lessonHud.get().done || !c.task)) {
        e.preventDefault();
        c.next();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        c.prev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  if (!ctl || !lesson || !step) return null;
  const idx = COURSE.indexOf(lesson);
  const t = step.task;
  const last = hud.step === lesson.steps.length - 1;
  return (
    <div className="screen lesson-screen">
      <div className="lesson-card panel interactive" role="region" aria-label={`Lesson: ${lesson.title}`}>
        <header>
          <div>
            <div className="eyebrow">
              Lesson {lessonNo(idx + 1)} · {lesson.part}
            </div>
            <h2>{lesson.title}</h2>
          </div>
          <div className="steps">
            <span>Step {hud.step + 1} of {lesson.steps.length}</span>
            {lesson.steps.map((_, i) => (
              <i key={i} className={i < hud.step ? 'past' : i === hud.step ? 'now' : ''} />
            ))}
          </div>
          <button className="btn ghost small" onClick={() => game().go('lessons')} aria-label="Close lesson">
            Contents
          </button>
        </header>
        <div className="lesson-body" key={hud.step}>
          <div className="text">
            <h3>{step.title}</h3>
            {step.body.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          {(step.figure || step.listen || t?.kind === 'song' || t?.kind === 'read' || t?.kind === 'rhythm' || t?.kind === 'velocity') && (
            <div className="figure"><StepFigure step={step} /></div>
          )}
        </div>
        {t && (
          <div className={`task ${hud.done ? 'done' : ''}`}>
            <div>
              <div className="k">{hud.done ? 'Done' : 'Your turn'}{hud.total > 1 && t.kind !== 'rhythm' && ` · ${hud.progress} of ${hud.total}`}</div>
              <div className="say">{t.say}</div>
            </div>
            {t.kind === 'sequence' && t.notes.length > 1 && (
              <div className="note-run" aria-label="Notes in order">
                {t.notes.map((m, i) => {
                  const flat = noteName(m, { flats: true, octave: false });
                  return (
                    <span key={i} aria-current={i === hud.progress ? 'step' : undefined} className={i < hud.progress ? 'played' : ''}>
                      {noteName(m, { flats: t.say.includes(flat) })}
                      {t.fingers && <small aria-label={`Finger ${t.fingers[i]}`}>{t.fingers[i]}</small>}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}
        <footer>
          <div className={`msg ${hud.tone}`} role="status" aria-live="polite">
            {t ? hud.message : ' '}
          </div>
          <div className="row" style={{ gap: 10 }}>
            {hud.step > 0 && (
              <button className="btn ghost" onClick={() => ctl.prev()}>
                Back
              </button>
            )}
            {!hud.rhythm?.running && (step.demo || step.listen || t?.kind === 'sequence' || t?.kind === 'rhythm') && (
              <button className="btn" onClick={() => ctl.hear()}>
                Hear it
              </button>
            )}
            {t?.kind === 'rhythm' && !hud.rhythm?.running && !hud.done && (
              <button className="btn" onClick={() => ctl.startRhythm()}>
                {hud.rhythm?.marks.some((m) => m) ? 'Try again' : 'Start the clicks'}
              </button>
            )}
            {t && t.kind !== 'rhythm' && t.kind !== 'song' && t.kind !== 'session' && hud.progress > 0 && !hud.done && (
              <button className="btn ghost" onClick={() => ctl.retry()}>
                Start over
              </button>
            )}
            {(t?.kind === 'session' || t?.kind === 'song') && !last && (
              <button className="btn ghost" onClick={() => ctl.next()} title="Go on without playing this step">
                Skip
              </button>
            )}
            {t?.kind === 'session' ? (
              <button
                className="btn primary"
                onClick={() => {
                  // the step counts when the jam has been played, not on this click
                  const resume = hud.step + 1 < lesson.steps.length ? hud.step + 1 : null;
                  game().sessionFromLesson(lesson.id, t.preset, resume, hud.step);
                }}
              >
                Count the band in
              </button>
            ) : t?.kind === 'song' ? (
              <button
                className="btn primary"
                onClick={() => {
                  // the step counts when the piece's results come back, not on this click
                  const resume = hud.step + 1 < lesson.steps.length ? hud.step + 1 : null;
                  game().playFromLesson(lesson.id, t.songId, t.hands, t.speed, { phrases: t.phrases, passes: t.passes, resume, step: hud.step });
                }}
              >
                {t.phrases ? 'Practise it' : 'Play it'}
              </button>
            ) : (
              <button className="btn primary" disabled={!canNext} onClick={() => ctl.next()}>
                {last ? 'Finish lesson' : t && !hud.done ? 'Play it to go on' : 'Next'}
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
