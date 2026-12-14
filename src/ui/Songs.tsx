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

const fmtTime = (s: number) => {
  const t = Math.round(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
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
  const [pct, setPct] = useState(1);
  const [speed, setSpeed] = useState(1);
  const [metro, setMetro] = useState(false);
  const [over, setOver] = useState(false);
  const [, bump] = useState(0);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('book');
  const fileRef = useRef<HTMLInputElement>(null);

  const q = searchable(query.trim());
  const shown = songs.filter((s) => {
    if (filter === 'lesson' ? !lessonForSong(s.id) : filter !== 'all' && s.category !== filter) return false;
    return !q || searchable(`${s.title} ${s.composer} ${s.keyName} ${s.description}`).includes(q);
  });
  const sorted = sort === 'book' ? shown : [...shown].sort(SORTS[sort]);
  const selected = sorted.find((s) => s.id === selectedId) ?? sorted[0];
  const groups: [string, Song[]][] = sort === 'book' && filter === 'all' && !q
    ? [
        ['Songs', songs.filter((s) => s.category === 'song')],
        ['Classical', songs.filter((s) => s.category === 'classical')],
        ['Jazz & ragtime', songs.filter((s) => s.category === 'jazz')],
        ['Exercises', songs.filter((s) => s.category === 'exercise')],
        ['Your MIDI files', songs.filter((s) => s.category === 'imported')],
      ]
    : [[`${sorted.length} ${sorted.length === 1 ? 'piece' : 'pieces'}`, sorted]];

  const prog = selected ? loadSong(selected.id, hands) : null;
  const lessonFor = selected ? lessonForSong(selected.id) : undefined;
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected?.id, filter, q, sort, showDetail]);

  const play = (m: LearnMode) => {
    if (!selected) return;
    if (m !== 'listen' && hands !== 'both' && !selected.notes.some((n) => n.hand === hands)) {
      game().toast(`This piece has nothing for the ${hands === 'R' ? 'right' : 'left'} hand: choose the other hand, or both`);
      return;
    }
    game().playSong({ song: selected, hands, mode: m, fixedPct: m === 'dd' ? 0 : pct, speed, loop: null, accelerator: false, levelUpInLoop: true, metronome: metro });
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
          <h1>Learn a song <span className="library-size">{songs.length} pieces</span></h1>
        </div>
        <div className="row">
          <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} />
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Import MIDI file
          </button>
        </div>
      </div>
      <div className={`songs${showDetail && selected ? ' show-detail' : ''}`}>
        <div className="song-col">
          <div className="song-tools">
            <input className="search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title, composer or key" aria-label="Search the library" />
            <div className="filters" role="group" aria-label="Show">
              {FILTERS.map(([v, label]) => (
                <button key={v} className="chip-btn" aria-pressed={filter === v} onClick={() => setFilter(v)}>{label}</button>
              ))}
              <span style={{ flex: 1 }} />
              <label className="sort">
                <span>Sort</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
                  <option value="book">As in the book</option>
                  <option value="level">Easiest first</option>
                  <option value="az">A to Z</option>
                  <option value="recent">Recently played</option>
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
              list.length === 0 && name !== 'Your MIDI files' ? null : (
                <div key={name} style={{ display: 'grid', gap: 8, marginBottom: 12 }}>
                  <div className="eyebrow" style={{ margin: '6px 4px' }}>{name}</div>
                  {list.map((s) => {
                    const p = loadSong(s.id, hands);
                    return (
                      <button key={s.id} className="song-row" aria-selected={s.id === selected?.id} onClick={() => { game().sfx?.tick(); app.set({ selected: s.id }); setShowDetail(true); }}>
                        <div>
                          <div className="title">
                            {s.title}
                            {lessonForSong(s.id) && <span className="tag" title="There is a step-by-step lesson for this piece">Lesson</span>}
                          </div>
                          <div className="by">{s.composer} · {s.keyName || `${s.bpm} BPM`} · {fmtTime(s.duration)}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          <Stars n={s.stars} />
                          <div className="mono muted" style={{ fontSize: 12, marginTop: 4 }}>{Math.round(p.bestMastery * 100)}%</div>
                        </div>
                        <div className="mastery"><i style={{ width: `${p.bestMastery * 100}%` }} /></div>
                      </button>
                    );
                  })}
                  {name === 'Your MIDI files' && (
                    <div className={`drop ${over ? 'over' : ''}`}>
                      Drop .mid files here. Two-track files become right and left hand; one track splits at middle C.
                    </div>
                  )}
                </div>
              ),
            )}
            {sorted.length === 0 && (
              <div>
                <p className="empty" role="status">{filter === 'imported' && !q ? 'Import a MIDI file to start your collection.' : 'No matches. Try a title, composer or key.'}</p>
                <button className="btn small" onClick={() => { setQuery(''); setFilter('all'); }}>Show all pieces</button>
              </div>
            )}
          </div>
        </div>
        {selected && prog && (
          <div className="panel detail" key={selected.id}>
            <button className="btn ghost small to-list" onClick={() => setShowDetail(false)}>← All results</button>
            <div>
              <div className="eyebrow">{selected.composer}</div>
              <h2>{selected.title}</h2>
              <div className="level-line"><Stars n={selected.stars} /> <span>{LEVEL[selected.stars - 1]} · {selected.keyName} · {fmtTime(selected.duration)}</span></div>
            </div>
            <Incipit song={selected} height={122} />
            <p>{selected.description}</p>
            <div className="field">
              <span className="label">Hands</span>
              <Seg value={hands} onChange={setHands} label="Hands" options={[{ value: 'both', label: 'Both hands' }, { value: 'R', label: 'Right hand' }, { value: 'L', label: 'Left hand' }]} />
            </div>
            <div className="field">
              <span className="label">Difficulty</span>
              <Seg value={mode} onChange={setMode} label="Difficulty" options={[{ value: 'dd', label: 'Dynamic' }, { value: 'fixed', label: 'Fixed level' }, { value: 'wait', label: 'Note by note' }]} />
              <span style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5 }}>
                {mode === 'dd' && 'Each phrase starts where you left it and levels up when you play it cleanly. The piano fills in the notes above your level.'}
                {mode === 'fixed' && 'Every phrase at the same share of the full arrangement.'}
                {mode === 'wait' && 'The song waits on each note until you find it. No timing pressure, and wrong keys are counted. Practice only: it does not count toward mastery.'}
              </span>
            </div>
            {mode !== 'dd' && <Slider label="Arrangement" min={0} max={1} step={0.05} value={pct} onChange={setPct} format={(v) => (v >= 1 ? 'Full' : `${Math.round(v * 100)}%`)} />}
            <Slider label="Speed" min={0.4} max={1.2} step={0.05} value={speed} onChange={setSpeed} format={(v) => `${Math.round(v * 100)}% · ${Math.round(selected.bpm * v)} BPM`} />
            {speed < 0.995 && mode !== 'wait' && (
              <span style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.5, marginTop: -6 }}>Below tempo, score and mastery count for {Math.round(speed * 100)}%.</span>
            )}
            <Toggle checked={metro} onChange={setMetro}>Metronome</Toggle>
            <div className="stats">
              <div className="stat"><div className="v">{Math.round(prog.bestMastery * 100)}%</div><div className="k">Mastery</div></div>
              <div className="stat"><div className="v">{Math.round(prog.bestScore).toLocaleString('en-GB')}</div><div className="k">Best score</div></div>
              <div className="stat"><div className="v">{selected.phrases.length}</div><div className="k">Phrases</div></div>
              <div className="stat"><div className="v">{prog.plays}</div><div className="k">Plays</div></div>
            </div>
            <div className="facts" aria-label="Reading this piece">
              {[keyFact(selected), meterFact(selected), rangeFact(selected), selected.barBase === 0 ? 'It opens with a pickup before the first full bar.' : null]
                .filter(Boolean)
                .map((f) => <p key={f as string}>{f}</p>)}
            </div>
            <p style={{ fontSize: 13, color: 'var(--ink-2)' }}>{selected.credit}</p>
            <div className="row">
              <ConfirmButton label="Reset progress" confirm="Really reset?" hint="Clears this piece's levels and bests" onConfirm={() => { resetSong(selected.id); bump((x) => x + 1); }} />
              {selected.category === 'imported' && <ConfirmButton label="Remove" confirm="Really?" hint="Removes this imported file" onConfirm={() => void game().removeImported(selected.id)} />}
            </div>
            <div className="row actions">
              <button className="btn primary" onClick={() => play(mode)}>Play</button>
              <button className="btn" onClick={() => play('listen')}>Listen first</button>
              {lessonFor && (
                <button className="btn open-lesson" onClick={() => game().startLesson(lessonFor.id, lessonStart(lessonFor))}>
                  Open lesson
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
