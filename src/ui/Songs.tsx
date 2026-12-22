import { useEffect, useRef, useState } from 'react';
import { useStore } from '../core/store';
import { app } from '../game/game';
import { game } from '../game/instance';
import { loadSong, resetSong, songOverall } from '../core/progress';
import { keyFact, meterFact, rangeFact } from '../music/describe';
import { lessonForSong } from '../lessons/course';
import { lessonStart } from '../lessons/progress';
import type { HandSel, Song } from '../music/song';
import type { LearnMode } from '../modes/learn';
import { BackButton, ConfirmButton, Seg, Slider, Stars, Toggle } from './kit';
import { Incipit } from './Incipit';
import { Takes } from './Takes';
import { num, pct, t, tn } from '../core/i18n';

const fmtTime = (s: number) => {
  const x = Math.round(s);
  return `${Math.floor(x / 60)}:${String(x % 60).padStart(2, '0')}`;
};

type Filter = 'all' | Song['category'] | 'lesson';
type Sort = 'book' | 'level' | 'az' | 'recent';
const FILTERS: [Filter, string][] = [['all', 'All'], ['classical', 'Classical'], ['jazz', 'Jazz & ragtime'], ['song', 'Songs'], ['lesson', 'With a lesson'], ['imported', 'Your files']];
const LEVEL = ['Beginner', 'Early', 'Intermediate', 'Advanced', 'Concert'];
const searchable = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const SORTS: Record<Exclude<Sort, 'book'>, (a: Song, b: Song) => number> = {
  level: (a, b) => a.stars - b.stars || a.duration - b.duration,
  az: (a, b) => a.title.localeCompare(b.title),
  recent: (a, b) => songOverall(b.id).lastPlayed - songOverall(a.id).lastPlayed,
};

export function Songs() {
  const songs = useStore(app, (s) => s.songs).filter((s) => !s.hidden);
  const selectedId = useStore(app, (s) => s.selected);
  const [showDetail, setShowDetail] = useState(!!selectedId);
  const [hands, setHands] = useState<HandSel>('both');
  const [mode, setMode] = useState<LearnMode>('dd');
  const [share, setShare] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [metro, setMetro] = useState(false);
  const [over, setOver] = useState(false);
  const [, bump] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('book');
  const [stars, setStars] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const q = searchable(query.trim());
  const shown = songs.filter((s) => {
    if (filter === 'lesson' ? !lessonForSong(s.id) : filter !== 'all' && s.category !== filter) return false;
    if (stars && s.stars !== stars) return false;
    return !q || searchable(`${s.title} ${t(s.title)} ${s.composer} ${t(s.composer)} ${s.keyName} ${t(s.keyName)} ${t(s.description)}`).includes(q);
  });
  const sorted = sort === 'book' ? shown : [...shown].sort(SORTS[sort]);
  const selected = sorted.find((s) => s.id === selectedId) ?? sorted[0];
  const groups: [string, Song[]][] = sort === 'book' && filter === 'all' && !q && !stars
    ? [
        [t('Songs'), songs.filter((s) => s.category === 'song')],
        [t('Classical'), songs.filter((s) => s.category === 'classical')],
        [t('Jazz & ragtime'), songs.filter((s) => s.category === 'jazz')],
        [t('Exercises'), songs.filter((s) => s.category === 'exercise')],
        [t('Your MIDI files'), songs.filter((s) => s.category === 'imported')],
      ]
    : [[tn(sorted.length, '{n} piece', '{n} pieces'), sorted]];

  const prog = selected ? loadSong(selected.id, hands) : null;
  const lessonFor = selected ? lessonForSong(selected.id) : undefined;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected?.id, filter, q, sort, stars, showDetail]);

  const play = (m: LearnMode) => {
    if (!selected) return;
    if (m !== 'listen' && hands !== 'both' && !selected.notes.some((n) => n.hand === hands)) {
      game().toast(t(hands === 'R' ? 'This piece has nothing for the right hand: choose the other hand, or both' : 'This piece has nothing for the left hand: choose the other hand, or both'));
      return;
    }
    game().playSong({ song: selected, hands, mode: m, fixedPct: m === 'dd' ? 0 : share, speed, loop: null, accelerator: false, levelUpInLoop: true, metronome: metro });
  };

  const onFiles = (files: FileList | null) => {
    if (!files) return;
    for (const f of Array.from(files)) if (/\.(mid|midi)$/i.test(f.name)) {
      setFilter('imported');
      setQuery('');
      setShowDetail(false);
      void game().importMidi(f);
    }
  };

  return (
    <div className="page interactive library">
      <div className="page-head">
        <div>
          <BackButton onClick={() => game().go('home')} />
          <h1>{t('Learn a song')} <span className="library-size">{t('{n} pieces', { n: songs.length })}</span></h1>
        </div>
        <div className="row">
          <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
          <button className="btn" onClick={() => fileRef.current?.click()}>
            {t('Import MIDI file')}
          </button>
        </div>
      </div>
      <div className={`songs${showDetail && selected ? ' show-detail' : ''}`}>
        <div className="song-col">
          <div className="song-tools">
            <input className="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('Search by title, composer or key')} aria-label={t('Search the library')} />
            <div className="filters" role="group" aria-label={t('Show')}>
              {FILTERS.map(([v, label]) => (
                <button key={v} className="chip-btn" aria-pressed={filter === v} onClick={() => setFilter(v)}>{t(label)}</button>
              ))}
              <span style={{ flex: 1 }} />
              <label className="sort">
                <span>{t('Level')}</span>
                <select value={stars} onChange={(e) => setStars(Number(e.target.value))} aria-label={t('Level')}>
                  <option value={0}>{t('All levels')}</option>
                  {LEVEL.map((l, i) => <option key={l} value={i + 1}>{t(l)}</option>)}
                </select>
              </label>
              <label className="sort">
                <span>{t('Sort')}</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label={t('Sort')}>
                  <option value="book">{t('As in the book')}</option>
                  <option value="level">{t('Easiest first')}</option>
                  <option value="az">{t('A to Z')}</option>
                  <option value="recent">{t('Recently played')}</option>
                </select>
              </label>
            </div>
          </div>
          <div
            ref={list}
            className="song-list"
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              onFiles(e.dataTransfer.files);
            }}
          >
            {groups.map(([name, list]) =>
              list.length === 0 && name !== t('Your MIDI files') ? null : (
                <div key={name} style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
                  <div className="eyebrow" style={{ margin: '6px 4px' }}>{name}</div>
                  {list.map((s) => {
                    const p = loadSong(s.id, hands);
                    return (
                      <button key={s.id} className="song-row" aria-selected={s.id === selected?.id} onClick={() => { game().sfx?.tick(); app.set({ selected: s.id }); setShowDetail(true); }}>
                        <div>
                          <div className="title">
                            {t(s.title)}
                            {lessonForSong(s.id) && <span className="tag" title={t('There is a step-by-step lesson for this piece')}>{t('Lesson')}</span>}
                          </div>
                          <div className="by">{t(s.composer)} · {s.keyName ? t(s.keyName) : `${s.bpm} BPM`} · {fmtTime(s.duration)}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <Stars n={s.stars} />
                          <div className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>{p.plays ? pct(p.bestMastery) : ''}</div>
                        </div>
                        <div className="mastery"><i style={{ width: `${p.bestMastery * 100}%` }} /></div>
                      </button>
                    );
                  })}
                  {name === t('Your MIDI files') && (
                    <div className={`drop ${over ? 'over' : ''}`}>
                      {t('Drop .mid files here. You choose which track belongs to which hand.')}
                    </div>
                  )}
                </div>
              ),
            )}
            {sorted.length === 0 && (
              <div>
                <p className="empty" role="status">{t(filter === 'imported' && !q ? 'Import a MIDI file to start your collection.' : 'No matches. Try a title, composer or key.')}</p>
                <button className="btn small" onClick={() => { setQuery(''); setFilter('all'); setStars(0); }}>{t('Show all pieces')}</button>
              </div>
            )}
          </div>
        </div>
        {selected && prog && (
          <div className="panel detail" key={selected.id}>
            <button className="btn ghost small to-list" onClick={() => setShowDetail(false)}>{t('← All results')}</button>
            <div>
              <div className="eyebrow" lang={t(selected.composer) === selected.composer ? 'en' : undefined}>{t(selected.composer)}</div>
              <h2>{t(selected.title)}</h2>
              <div className="level-line"><Stars n={selected.stars} /> <span>{t(LEVEL[selected.stars - 1])} · {t(selected.keyName)} · {fmtTime(selected.duration)}</span></div>
            </div>
            <Incipit song={selected} height={122} />
            <p>{selected.category === 'imported' ? `${tn(selected.notes.length, '{n} note', '{n} notes')} · ${selected.description}` : t(selected.description)}</p>
            <div className="field">
              <span className="label">{t('Hands')}</span>
              <Seg value={hands} onChange={setHands} label={t('Hands')} options={[{ value: 'both', label: t('Both hands') }, { value: 'R', label: t('Right hand') }, { value: 'L', label: t('Left hand') }]} />
            </div>
            <div className="field">
              <span className="label">{t('Difficulty')}</span>
              <Seg value={mode} onChange={setMode} label={t('Difficulty')} options={[{ value: 'dd', label: t('Dynamic') }, { value: 'fixed', label: t('Fixed level') }, { value: 'wait', label: t('Note by note') }]} />
              <span style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
                {mode === 'dd' && t('Each phrase starts where you left it and levels up when you play it cleanly. The piano fills in the notes above your level.')}
                {mode === 'fixed' && t('Every phrase at the same share of the full arrangement.')}
                {mode === 'wait' && t('The song waits on each note until you find it. No timing pressure, and wrong keys are counted. Practice only: it does not count toward mastery.')}
              </span>
            </div>
            {mode !== 'dd' && <Slider label={t('Arrangement')} min={0} max={1} step={0.05} value={share} onChange={setShare} format={(v) => (v >= 1 ? t('Full') : pct(v))} />}
            <Slider label={t('Speed')} min={0.4} max={1.2} step={0.05} value={speed} onChange={setSpeed} format={(v) => `${pct(v)} · ${Math.round(selected.bpm * v)} BPM`} />
            {speed < 0.995 && mode !== 'wait' && (
              <span style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, marginTop: -6 }}>{t('Below tempo, score and mastery count for {pct}.', { pct: pct(speed) })}</span>
            )}
            <Toggle checked={metro} onChange={setMetro}>{t('Metronome')}</Toggle>
            <div className="stats">
              <div className="stat"><div className="v">{pct(prog.bestMastery)}</div><div className="k">{t('Mastery')}</div></div>
              <div className="stat"><div className="v">{num(prog.bestScore)}</div><div className="k">{t('Best score')}</div></div>
              <div className="stat"><div className="v">{selected.phrases.length}</div><div className="k">{t('Phrases')}</div></div>
              <div className="stat"><div className="v">{prog.plays}</div><div className="k">{t('Plays')}</div></div>
            </div>
            <Takes songId={selected.id} />
            <div className="facts" aria-label={t('Reading this piece')}>
              {[keyFact(selected), meterFact(selected), rangeFact(selected), selected.barBase === 0 ? t('It opens with a pickup before the first full bar.') : null]
                .filter(Boolean)
                .map((f) => <p key={f as string}>{f}</p>)}
            </div>
            <p lang="en" style={{ fontSize: 13, color: 'var(--ink-2)' }}>{selected.credit}</p>
            <div className="row">
              <ConfirmButton label={t('Reset progress')} confirm={t('Really reset?')} hint={t("Clears this piece's levels and bests")} onConfirm={() => { resetSong(selected.id); bump((x) => x + 1); }} />
              {selected.category === 'imported' && <button className="btn small" onClick={() => void game().rechooseHands(selected.id)}>{t('Change the hands')}</button>}
              {selected.category === 'imported' && <ConfirmButton label={t('Remove')} confirm={t('Really?')} hint={t('Removes this imported file')} onConfirm={() => void game().removeImported(selected.id)} />}
            </div>
            <div className="row actions">
              <button className="btn primary" onClick={() => play(mode)}>{t('Play')}</button>
              <button className="btn" onClick={() => play('listen')}>{t('Listen first')}</button>
              {lessonFor && (
                <button className="btn open-lesson" onClick={() => game().startLesson(lessonFor.id, lessonStart(lessonFor))}>
                  {t('Open lesson')}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
