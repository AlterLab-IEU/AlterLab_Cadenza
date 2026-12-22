import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { Art } from './art';
import { KeyboardRange, MidiChip, Stars } from './kit';
import { COURSE } from '../lessons/course';
import { courseProgress } from '../lessons/progress';
import { PIANO_SOURCES } from '../audio/piano';
import { practice, streak, week } from '../core/practice';
import { loadSong, songOverall } from '../core/progress';
import { settings } from '../core/settings';
import { ensurePlan, plan, suggestPiece, type PlanInput, type PlanItem } from '../core/plan';
import { locale, num, pct, t, tn } from '../core/i18n';
import { lessonStart } from '../lessons/progress';
import { ARCADE_INFO } from '../modes/arcade/common';
import type { Song } from '../music/song';
import { Incipit } from './Incipit';
import { useEffect, useMemo, useState } from 'react';

export function Wordmark({ size }: { size?: 'boot' | 'home' }) {
  return (
    <div className={`lockup lk-${size ?? 'home'}`}>
      <h1 className="wordmark">Cadenza</h1>
      <div className="byline">{t('a piano stage by AlterLab')}</div>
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
        <p className="tagline">{t('Real piano, on a stage that listens.')}</p>
        <button className="btn primary" style={{ padding: '16px 36px', fontSize: 13 }} disabled={booting} onClick={() => start(failed ? midi : true)} autoFocus>
          {t(booting ? 'Tuning…' : failed ? 'Try again' : 'Lift the fallboard')}
        </button>
        {failed ? (
          <div className="hint" role="alert">{t('Audio could not start. Allow sound in your browser, then try again.')}</div>
        ) : (
          <>
            <div className="hint">{'requestMIDIAccess' in navigator ? t('Connect a MIDI piano and allow access when prompted.') : t('This browser has no Web MIDI. Use Chrome or Edge.')}</div>
            <button className="btn small" disabled={booting} onClick={() => start(false)}>{t('Use computer keys')}</button>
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

const HAND_LABEL = { both: 'both hands', R: 'right hand', L: 'left hand' } as const;

interface Line {
  item: PlanItem;
  kind: string;
  title: string;
  detail: string;
  cta: string;
  go: () => void;
}

/** What a line of the plan says, and what its button does. */
function describe(item: PlanItem, songs: Song[]): Line | null {
  if (item.kind === 'warmup') {
    const g = ARCADE_INFO[item.game];
    return {
      item, kind: t('Warm up'), title: t(g.title), detail: t(g.skill), cta: t('Start'),
      go: () => game().startArcade(item.game, item.game === 'notehunt' ? { tier: 'names' } : {}),
    };
  }
  if (item.kind === 'lesson') {
    const l = COURSE.find((x) => x.id === item.lessonId);
    if (!l) return null;
    return { item, kind: t('Lesson {n}', { n: COURSE.indexOf(l) + 1 }), title: t(l.title), detail: t(l.blurb), cta: t('Open'), go: () => game().startLesson(l.id, lessonStart(l)) };
  }
  const song = songs.find((x) => x.id === item.songId);
  if (!song) return null;
  const open = () => {
    app.set({ selected: song.id });
    game().go('songs');
  };
  if (item.kind === 'weak') {
    const phrase = t(song.phrases[item.phrase]?.name ?? '');
    const hands = item.hands === 'both' ? '' : `, ${t(HAND_LABEL[item.hands])}`;
    return {
      item, kind: t('Mend'), title: t(song.title),
      detail: item.acc !== null ? t('“{phrase}”{hands}: {pct} last time. Looped at 75%, faster as it comes clean.', { phrase, hands, pct: pct(item.acc) }) : t('“{phrase}”{hands}, looped at 75% and faster as it comes clean.', { phrase, hands }),
      cta: t('Loop it'),
      go: () => game().playSong({ song, hands: item.hands, mode: 'dd', fixedPct: 0, speed: 0.75, loop: { from: item.phrase, to: item.phrase }, accelerator: true, levelUpInLoop: true, metronome: false }),
    };
  }
  if (item.kind === 'review') return { item, kind: t('Keep'), title: t(song.title), detail: tn(item.days, 'Not played for {n} day. Once through, before it fades.', 'Not played for {n} days. Once through, before it fades.'), cta: t('Open'), go: open };
  return { item, kind: t('New'), title: t(song.title), detail: `${t(song.composer)} · ${t('at your level')}`, cta: t('Open'), go: open };
}

const planInput = (songs: Song[], done: string[]): PlanInput => ({ songs, load: loadSong, lessons: COURSE.map((l) => ({ id: l.id, done: done.includes(l.id) })), now: new Date() });

/** Today's practice: a short list that ticks itself off. */
function Today({ songs }: { songs: Song[] }) {
  const day = useStore(plan, (s) => s);
  const lines = day.items.map((it) => describe(it, songs)).filter((x): x is Line => x !== null);
  if (!lines.length) return null;
  const left = lines.filter((x) => !day.done.includes(x.item.key));
  const minutes = left.reduce((n, x) => n + x.item.minutes, 0);
  const next = left[0];
  const first = lines.length === 1 && lines[0].item.kind === 'lesson' && !day.done.length;
  if (first) {
    return (
      <section className="panel desk-today start">
        <div>
          <div className="eyebrow">{t('Start here')}</div>
          <h2>{lines[0].title}</h2>
          <div className="sub">{lines[0].detail}</div>
          <div className="sub">{t('A few minutes, no theory needed. You play a tune before the lesson is over.')}</div>
        </div>
        <button className="btn primary" onClick={() => { game().sfx?.tick(); lines[0].go(); }}>{t('Begin')}</button>
      </section>
    );
  }
  return (
    <section className="panel desk-today" aria-label={t('Today’s practice')}>
      <div className="spread">
        <div className="eyebrow">{t('Today’s practice')}</div>
        <span className="when">{left.length ? t('about {n} minutes', { n: minutes }) : t('all done')}</span>
      </div>
      <ol>
        {lines.map((x) => {
          const done = day.done.includes(x.item.key);
          return (
            <li key={x.item.key} className={done ? 'done' : x === next ? 'next' : ''}>
              <span className="box" aria-hidden="true">{done ? '✓' : ''}</span>
              <span className="kind">{x.kind}</span>
              <span className="what">
                <b>{x.title}</b>
                <span>{done ? t('Done') : x.detail}</span>
              </span>
              <button className={`btn small ${x === next ? 'primary' : ''}`} onClick={() => { game().sfx?.tick(); x.go(); }}>{done ? t('Again') : x.cta}</button>
            </li>
          );
        })}
      </ol>
      {!left.length && <p className="foot-note">{t('That is today’s practice. Anything more is for pleasure.')}</p>}
    </section>
  );
}

function Desk() {
  const songs = useStore(app, (s) => s.songs);
  const log = useStore(practice, (s) => s);
  const course = useStore(courseProgress, (s) => s);
  const day = useStore(plan, (s) => s);
  useEffect(() => {
    ensurePlan(planInput(app.get().songs, courseProgress.get().done));
  }, [songs]);
  const days = week(log);
  const today = days[days.length - 1].minutes;
  const run = streak(log);
  const max = Math.max(10, ...days.map((d) => d.minutes));
  // a piece at the player's level, never one that is already on today's list
  const planned = new Set(day.items.flatMap((x) => ('songId' in x ? [x.songId] : [])));
  const offered = useMemo(() => suggestPiece(planInput(songs, course.done), planned), [songs, course.done, day.items]);
  const last = log.last?.kind === 'song' ? songs.find((s) => s.id === log.last?.id) : undefined;
  return (
    <aside className="desk" aria-label={t('Your practice')}>
      <Today songs={songs} />
      <div className="desk-row">
        <section className="panel desk-week" aria-label={t('This week')}>
          <div className="eyebrow">{t('This week')}</div>
          <div className="figures">
            <div><span className="big">{Math.round(today)}</span><span className="unit">{t('min today')}</span></div>
            <div><span className="big">{run}</span><span className="unit">{t(run === 1 ? 'day in a row' : 'days in a row')}</span></div>
          </div>
          <div className="wk-bars" role="img" aria-label={t('Minutes played each day: {list}', { list: days.map((d) => Math.round(d.minutes)).join(', ') })}>
            {days.map((d, i) => (
              <div key={d.day} className={`wk-bar ${i === days.length - 1 ? 'today' : ''}`}>
                <i style={{ height: `${Math.max(d.minutes > 0 ? 6 : 2, (d.minutes / max) * 100)}%` }} />
                <span>{weekday(d.day)}</span>
              </div>
            ))}
          </div>
          <div className="foot-note">{t(log.notes === 1 ? '{n} note played since you started' : '{n} notes played since you started', { n: num(log.notes) })}</div>
        </section>
        {offered && (
          <section className="panel desk-featured" aria-label={t('A piece to try')}>
            <div className="eyebrow">{t('A piece to try')}</div>
            <h3>{t(offered.title)}</h3>
            <div className="sub">{t(offered.composer)}</div>
            <Incipit song={offered} height={132} />
            <div className="row">
              <button className="btn small" onClick={() => { app.set({ selected: offered.id }); game().go('songs'); }}>{t('Open')}</button>
              <button className="btn small" onClick={() => game().playSong({ song: offered, hands: 'both', mode: 'listen', fixedPct: 1, speed: 1, loop: null, accelerator: false, levelUpInLoop: false, metronome: false })}>{t('Listen')}</button>
              <Stars n={offered.stars} />
            </div>
          </section>
        )}
      </div>
      {last && (
        <button className="desk-last" onClick={() => { app.set({ selected: last.id }); game().go('songs'); }}>
          {t('Last played')}: <b>{t(last.title)}</b> · {t('{pct} mastered', { pct: pct(songOverall(last.id).bestMastery) })}
        </button>
      )}
    </aside>
  );
}

const weekday = (key: string): string => new Date(`${key}T12:00:00`).toLocaleDateString(locale(), { weekday: 'narrow' });

export function Home() {
  const samples = useStore(app, (s) => s.samples);
  const calibrated = useStore(settings, (s) => s.calibrated);
  const course = useStore(courseProgress, (s) => s);
  const doneCount = COURSE.filter((l) => course.done.includes(l.id)).length;
  const nextLesson = COURSE.find((l) => !course.done.includes(l.id));
  const started = doneCount > 0 || Object.keys(course.at).length > 0;
  const lessonsLine = !started ? null : nextLesson ? `${t('Next: {title}', { title: t(nextLesson.title) })} · ${t('{a} of {b} done', { a: doneCount, b: COURSE.length })}` : t('All {n} lessons done', { n: COURSE.length });
  return (
    <div className="screen home interactive">
      <div className="col">
        <Wordmark />
        <nav className="menu" aria-label={t('Main menu')}>
          {ITEMS.map((it) => (
            <button key={it.n} onClick={() => { game().sfx?.tick(); it.go(); }}>
              <Art name={it.art} fallback={it.n} />
              <span>
                <span className="t">{t(it.t)}</span>
                <span className="d">{it.n === 'i' && lessonsLine ? lessonsLine : t(it.d)}</span>
              </span>
            </button>
          ))}
        </nav>
        <div className="foot">
          <MidiChip />
          <KeyboardRange connectedOnly />
          {!calibrated && (
            <button className="chip-btn" onClick={() => game().go('calibrate')} title={t('Line up what you hear with what you play: about fifteen seconds')}>
              {t('Not calibrated yet: do it once')}
            </button>
          )}
          {!samples.ready && !samples.failed && samples.total > 0 && (
            <span className="chip">
              {t('Piano {pct}', { pct: pct(samples.done / samples.total) })}
              <span className="loading-bar">
                <i style={{ width: `${(samples.done / samples.total) * 100}%` }} />
              </span>
            </span>
          )}
          {samples.failed && <span className="chip"><span className="dot warn" />{t('Using synth piano. Reload to retry the recordings.')}</span>}
        </div>
      </div>
      <div className="practice-column">
        <Desk />
        <div className="credit">
          {t('Computer keys play too')}: <kbd>A</kbd>–<kbd>K</kbd> · {t('octave')} <kbd>Z</kbd> <kbd>X</kbd>
          <br />
          {!samples.failed && <span lang="en">{(PIANO_SOURCES.find((p) => p.id === samples.source) ?? PIANO_SOURCES[0]).credit}</span>}
          {import.meta.env.MODE === 'release' && <div><a href="./CREDITS.txt" target="_blank" rel="noopener">{t('Credits and licences')}</a></div>}
        </div>
      </div>
    </div>
  );
}
