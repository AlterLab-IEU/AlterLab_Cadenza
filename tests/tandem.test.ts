// Tandem, the hands-together trainer: the ladder as written, the coach's decisions, and the real song controller
// driven by bots that play cleanly, drop one hand, drop both, or let one hand trail the other.
import { beforeEach, describe, expect, it } from 'vitest';
import { baseCfg, clock, frame, rig, songTime, start, store, tap, type Run } from './helpers/harness';
import { Game, app } from '../src/game/game';
import { settings } from '../src/core/settings';
import { LearnController, type LearnConfig } from '../src/modes/learn';
import { HAND_SPLIT, LEFT_KEYS, PATTERN, RIGHT_KEYS, RUNGS, RUNG_BARS, TPQ, composite, fingerFor, period, sayIt, tandemSong } from '../src/music/tandem';
import { TandemSession, tandemBest, tandemCleared, tandemHud, tandemNext, type TandemStage } from '../src/modes/tandem';
import { learnHud, type PassStats } from '../src/modes/learn';
import { arcadeBest } from '../src/core/progress';
import { TUNING } from '../src/game/tuning';
import { barNumber, type Hand, type Note } from '../src/music/song';

beforeEach(() => {
  store.clear();
});

const T = TUNING.tandem;
const rungOf = (id: string) => RUNGS.findIndex((r) => r.id === id);

describe('the ladder', () => {
  it('is twelve rungs, each two bars for two hands that stay in the C five-finger position', () => {
    expect(RUNGS).toHaveLength(12);
    expect(new Set(RUNGS.map((r) => r.id)).size).toBe(12);
    expect(new Set(RUNGS.map((r) => r.title)).size).toBe(12);
    for (const r of RUNGS) {
      expect(r.goal, r.id).toBeGreaterThanOrEqual(60);
      expect(r.goal, r.id).toBeLessThanOrEqual(100);
      for (const hand of [r.left, r.right]) {
        expect(hand.length, r.id).toBeGreaterThan(0);
        let free = 0;
        for (const [t, len, deg] of hand) {
          // one note at a time in each hand, inside the two bars, on one of the five keys
          expect(t, r.id).toBeGreaterThanOrEqual(free);
          expect(len, r.id).toBeGreaterThan(0);
          expect(t + len, r.id).toBeLessThanOrEqual(PATTERN);
          expect([0, 1, 2, 3, 4], r.id).toContain(deg);
          free = t + len;
        }
      }
    }
    expect(Math.max(...LEFT_KEYS)).toBeLessThan(HAND_SPLIT);
    expect(Math.min(...RIGHT_KEYS)).toBeGreaterThanOrEqual(HAND_SPLIT);
  });

  it('orders the relations between the hands from the same fingers to three against two', () => {
    const kinds = (id: string) => composite(RUNGS[rungOf(id)]).map((s) => s.kind).join('');
    expect(kinds('mirror')).toBe('TTTTTTTT');
    expect(kinds('parallel')).toBe('TTTTTTTT');
    expect(kinds('hold-walk')).toBe('TRRRTRRR');
    expect(kinds('two-for-one')).toBe('TR'.repeat(8));
    // the hands never meet
    expect(kinds('hand-to-hand')).not.toContain('T');
    expect(kinds('off-the-beat')).not.toContain('T');
    // three against two: in every half bar, both, right, left, right at ticks 0, 4, 6, 8 of 12
    const three = composite(RUNGS[rungOf('three-two')]);
    expect(three.slice(0, 4)).toEqual([{ tick: 0, kind: 'T' }, { tick: 4, kind: 'R' }, { tick: 6, kind: 'L' }, { tick: 8, kind: 'R' }]);
    expect(period(RUNGS[rungOf('three-two')])).toBe(TPQ * 2);
    expect(sayIt(RUNGS[rungOf('three-two')])).toBe('both, right, left, right');
    expect(sayIt(RUNGS[rungOf('two-three')])).toBe('both, left, right, left');
    expect(sayIt(RUNGS[rungOf('two-for-one')])).toBe('both, right');
    expect(sayIt(RUNGS[rungOf('hand-to-hand')])).toBe('left, right');
    expect(sayIt(RUNGS[rungOf('tresillo')])).toBe('both, left, right, left, both');
    // the mirror is the same fingers in both hands at every moment; in parallel they add up to six
    const song = tandemSong();
    for (const [id, same] of [['mirror', true], ['parallel', false]] as const) {
      const ns = song.notes.filter((n) => n.phrase === rungOf(id));
      for (const l of ns.filter((n) => n.hand === 'L')) {
        const r = ns.find((n) => n.hand === 'R' && Math.abs(n.t - l.t) < 1e-6) as Note;
        if (same) expect(l.finger).toBe(r.finger);
        else expect((l.finger ?? 0) + (r.finger ?? 0)).toBe(6);
      }
    }
  });

  it('is one song: a phrase a rung, four bars each, a bar of rest between them, a finger on every note', () => {
    const song = tandemSong();
    expect(song.phrases).toHaveLength(RUNGS.length);
    song.phrases.forEach((p, k) => {
      expect(p.name).toBe(RUNGS[k].title);
      expect(p.end - p.start).toBeCloseTo(RUNG_BARS * song.barDur, 6);
      expect(p.start).toBeCloseTo(k * (RUNG_BARS + 1) * song.barDur, 6);
      const ns = song.notes.filter((n) => n.phrase === k);
      expect(ns).toHaveLength((RUNGS[k].left.length + RUNGS[k].right.length) * 2);
      for (const n of ns) {
        expect(n.t).toBeGreaterThanOrEqual(p.start - 1e-6);
        expect(n.t + n.dur).toBeLessThanOrEqual(p.end + 1e-6);
        expect(n.finger).toBe(fingerFor(n.hand, n.midi));
        expect(n.finger).toBeGreaterThanOrEqual(1);
      }
    });
    // any keyboard from 25 keys up holds it, and nothing is named as a chord over the highway
    expect(song.range).toEqual([48, 67]);
    expect(song.chordLabels).toHaveLength(0);
    // every rung counts its own bars 1 to 4, the bar of rest between two rungs has no number; a piece counts on
    expect([0, 1, 2, 3, 4, 5, 8, 9].map((b) => barNumber(song, b))).toEqual([1, 2, 3, 4, 0, 1, 4, 0]);
    expect(barNumber({ barBase: 1 }, 7)).toBe(8);
    expect(barNumber({ barBase: 0 }, 0)).toBe(0);
    expect(song.tuplets).toBe(true);
  });

  it('keeps its numbers where they were set', () => {
    expect(T).toEqual({
      start: 0.6, floor: 0.5, step: 0.1, leap: 0.2, revisit: 0.8, listen: 0.8, clean: 0.88, hand: 0.8, rough: 0.6, flying: 0.97, walk: 0.85,
      spread: 0.07, roughPasses: 2, stalePasses: 4, goalPasses: 2, minBpm: 40,
    });
  });
});

/** A pass as the controller reports it, for asking the coach directly. */
function pass(from: TandemSession, over: { l?: [number, number]; r?: [number, number]; spread?: number | null; wrongKeys?: number[]; lagL?: number; lagR?: number; speed?: number } = {}): PassStats {
  const l = over.l ?? [16, 0];
  const r = over.r ?? [16, 0];
  const wrongKeys = over.wrongKeys ?? [];
  const hits = l[0] + r[0];
  const misses = l[1] + r[1];
  return {
    // played at the tempo the coach asked for, unless the player changed it
    pass: 1, speed: over.speed ?? from.shape().speed, mode: 'fixed', hands: 'both', loop: { from: 0, to: 0 }, hits, misses, wrong: wrongKeys.length, wrongKeys,
    acc: hits + misses + wrongKeys.length ? hits / (hits + misses + wrongKeys.length) : 0,
    byHand: { L: { hits: l[0], misses: l[1], lag: over.lagL ?? 0 }, R: { hits: r[0], misses: r[1], lag: over.lagR ?? 0 } },
    spread: over.spread === undefined ? 0.01 : over.spread,
  };
}

describe('the coach', () => {
  it('walks a new rung note by note, then raises the tempo on clean passes and clears it after two at the goal', () => {
    const s = new TandemSession(0);
    expect(tandemHud.get()).toMatchObject({ active: true, rung: 0, stage: 'walk', bpm: 58, goal: 96 });
    expect(s.shape()).toMatchObject({ mode: 'wait', hands: 'both', metronome: false, loop: { from: 0, to: 0 } });
    let m = s.next(pass(s));
    expect(m).toMatchObject({ mode: 'fixed', hands: 'both', metronome: true });
    expect(m.speed).toBeCloseTo(0.576, 6);
    expect(tandemHud.get().stage).toBe('time');
    // 90%: clean, a step; 100%: clean, a leap
    m = s.next(pass(s, { l: [14, 2], r: [15, 1] }));
    expect(tandemHud.get().bpm).toBe(67);
    m = s.next(pass(s));
    expect(tandemHud.get().bpm).toBe(86);
    m = s.next(pass(s));
    expect(tandemHud.get()).toMatchObject({ bpm: 96, atGoal: 0 });
    m = s.next(pass(s));
    expect(m.banner?.text).toBe('Once more');
    expect(tandemHud.get()).toMatchObject({ rung: 0, atGoal: 1 });
    m = s.next(pass(s));
    expect(m.banner).toMatchObject({ text: 'Rung cleared', kind: 'clean' });
    expect(m.loop).toEqual({ from: 1, to: 1 });
    expect(tandemHud.get()).toMatchObject({ rung: 1, stage: 'walk' });
    expect(tandemCleared().slice(0, 2)).toEqual([true, false]);
    expect(tandemBest()[0]).toBe(96);
    expect(arcadeBest('tandem')).toBe(1);
    expect(tandemNext()).toBe(1);
    expect(s.summary()).toMatchObject({ cleared: 1, total: 1, rung: 1, finished: false, record: true });
  });

  it('plays a rung with a new rhythm once before asking for it, and starts a cleared rung with the click', () => {
    const k = rungOf('hand-to-hand');
    const s = new TandemSession(k);
    expect(s.shape()).toMatchObject({ mode: 'listen', hands: 'both' });
    expect(s.shape().speed).toBeCloseTo((RUNGS[k].goal * T.listen) / 100, 6);
    const m = s.next({ ...pass(s), acc: 0, hits: 0 });
    expect(m).toMatchObject({ mode: 'wait', metronome: false });
    expect(m.banner?.sub).toContain('Left, right');
    // cleared before: no listening, no walking, four fifths of the goal
    store.set('cadenza.tandem.v1', JSON.stringify({ cleared: [RUNGS[k].id], bpm: { [RUNGS[k].id]: RUNGS[k].goal } }));
    const again = new TandemSession(k);
    expect(again.shape()).toMatchObject({ mode: 'fixed', metronome: true });
    expect(tandemHud.get().bpm).toBe(Math.round(RUNGS[k].goal * T.revisit));
  });

  it('does not count a pass as clean when the hands land apart, however right the notes', () => {
    const s = new TandemSession(0);
    s.next(pass(s));
    const m = s.next(pass(s, { spread: 0.11, lagL: 0.1, lagR: -0.01 }));
    expect(m.banner?.text).toBe('Land together');
    expect(m.banner?.sub).toContain('110 ms apart, the left late');
    expect(tandemHud.get()).toMatchObject({ bpm: 58, last: { spreadMs: 110, leftLagMs: 110 } });
    // and after four passes without a clean one the tempo eases
    s.next(pass(s, { spread: 0.11 }));
    s.next(pass(s, { spread: 0.11 }));
    const eased = s.next(pass(s, { spread: 0.11 }));
    expect(eased.banner).toMatchObject({ kind: 'down' });
    expect(tandemHud.get().bpm).toBe(48);
  });

  it('sends the hand that falls apart in the combination off alone, then brings the hands back together', () => {
    const s = new TandemSession(0);
    s.next(pass(s));
    expect(s.next(pass(s, { l: [8, 8] })).banner?.text).toBe('Again');
    const m = s.next(pass(s, { l: [8, 8] }));
    expect(m).toMatchObject({ hands: 'L', mode: 'fixed' });
    expect(m.banner?.text).toBe('Left hand alone');
    expect(tandemHud.get()).toMatchObject({ stage: 'solo', solo: 'L', bpm: 58 });
    // the left alone and still rough: again; clean: together at the same tempo
    expect(s.next(pass(s, { l: [10, 6], r: [0, 0], spread: null })).banner?.text).toBe('Again');
    const back = s.next(pass(s, { l: [16, 0], r: [0, 0], spread: null }));
    expect(back).toMatchObject({ hands: 'both', mode: 'fixed' });
    expect(back.banner?.text).toBe('Together again');
    expect(tandemHud.get()).toMatchObject({ stage: 'time', solo: null, bpm: 58 });
    // a wrong key counts against the hand whose position it lies in
    s.next(pass(s, { wrongKeys: [49, 51, 49, 51, 49, 51, 49, 51, 49, 51, 49, 51, 49, 51, 49, 51] }));
    expect(tandemHud.get().last).toMatchObject({ left: 0.5, right: 1 });
  });

  it('eases the tempo when both hands struggle, and goes back to note by note at the slowest', () => {
    const s = new TandemSession(0);
    s.next(pass(s));
    const rough = { l: [8, 8] as [number, number], r: [8, 8] as [number, number] };
    s.next(pass(s, rough));
    expect(s.next(pass(s, rough)).banner).toMatchObject({ text: '48 BPM', kind: 'down' });
    s.next(pass(s, rough));
    const m = s.next(pass(s, rough));
    expect(m).toMatchObject({ mode: 'wait', metronome: false });
    expect(m.banner?.text).toBe('Note by note');
    expect(tandemHud.get().stage).toBe('walk');
  });

  it('takes a tempo the player set by hand as the tempo from there on', () => {
    const s = new TandemSession(0);
    s.next(pass(s));
    // asked for 58; the player pressed = until 72, and played that cleanly: the next step up starts from 72
    s.next(pass(s, { speed: 0.72, l: [15, 1], r: [15, 1] }));
    expect(tandemHud.get().bpm).toBe(82);
    // slower than the floor is the floor
    s.next(pass(s, { speed: 0.3, l: [12, 4], r: [12, 4] }));
    expect(tandemHud.get().bpm).toBe(48);
  });

  it('never asks for a tempo too slow to feel, and ends the run on the last rung', () => {
    const k = rungOf('three-two');
    const s = new TandemSession(k);
    // goal 66: the floor is 40 BPM, the start a step above it
    expect(tandemHud.get().bpm).toBe(Math.round(66 * (40 / 66 + T.step)));
    const last = new TandemSession(RUNGS.length - 1);
    last.next({ ...pass(last), acc: 0 });
    last.next(pass(last));
    let m = last.next(pass(last));
    for (let i = 0; i < 6 && !m.finish; i++) m = last.next(pass(last));
    expect(m.finish).toBe(true);
    expect(m.banner?.text).toBe('Ladder complete');
    expect(last.summary()).toMatchObject({ finished: true, cleared: 1 });
    void s;
  });
});

interface Bot {
  /** Seconds a hand presses after the note is due. */
  lag?: Partial<Record<Hand, number>>;
  /** Leave this note out (never while the song waits for it). */
  skip?: (n: Note, stage: TandemStage) => boolean;
  /** A wrong key struck just before this note. */
  stray?: (n: Note, stage: TandemStage) => number | null;
}

function begin(rung = 0): { session: TandemSession; run: Run; seen: string[] } {
  const session = new TandemSession(rung);
  const seen: string[] = [];
  const log = () => {
    const h = tandemHud.get();
    const line = `${h.rung}:${h.stage}${h.solo ?? ''}:${h.bpm}`;
    if (seen[seen.length - 1] !== line) seen.push(line);
  };
  log();
  tandemHud.subscribe(log);
  const run = start(baseCfg(tandemSong(), { ...session.shape(), tandem: true, coach: (s) => session.next(s) }));
  return { session, run, seen };
}

/** Play what is asked for, as the bot would, until `stop` or the run ends. */
function playUntil(run: Run, stop: () => boolean, bot: Bot = {}, maxSeconds = 600): void {
  const notes = run.peek.notes;
  const due: { at: number; midi: number }[] = [];
  const done = new Map<number, number>();
  const t0 = clock.t;
  while (!stop() && !run.results && clock.t - t0 < maxSeconds) {
    frame(run);
    const s = songTime(run);
    const stage = tandemHud.get().stage;
    for (let i = 0; i < notes.length && notes[i].t <= s + 0.003; i++) {
      if (run.peek.st[i] !== 0 || done.get(i) === run.peek.pass) continue;
      done.set(i, run.peek.pass);
      const n = notes[i];
      if (stage !== 'walk' && bot.skip?.(n, stage)) continue;
      const wrong = bot.stray?.(n, stage) ?? null;
      if (wrong !== null) tap(run, wrong);
      due.push({ at: clock.t + (stage === 'walk' ? 0 : bot.lag?.[n.hand] ?? 0), midi: n.midi });
    }
    for (let k = due.length - 1; k >= 0; k--) {
      if (due[k].at > clock.t + 1e-9) continue;
      tap(run, due[k].midi);
      due.splice(k, 1);
    }
  }
}

describe('on the highway', () => {
  it('a clean player walks the first rung, climbs to its tempo and is moved on to the second', () => {
    const { run, seen } = begin();
    playUntil(run, () => tandemHud.get().rung === 1);
    expect(seen).toEqual(['0:walk:58', '0:time:58', '0:time:77', '0:time:96', '1:walk:58']);
    expect(learnHud.get()).toMatchObject({ mode: 'wait', hands: 'both', loop: { from: 1, to: 1 } });
    expect(learnHud.get().banner?.text).toBe('Rung cleared');
    expect(tandemCleared()[0]).toBe(true);
    // nothing of this is a performance of a piece: no results yet, no wrong keys, hands together to the frame
    expect(run.results).toBeNull();
    expect(run.peek.wrongs).toBe(0);
    run.ctl.dispose();
  });

  it('a clean player climbs the whole ladder: every rung cleared, new rhythms heard first, then the run ends', () => {
    const { run, seen, session } = begin();
    playUntil(run, () => false, {}, 4000);
    expect(run.results).not.toBeNull();
    expect(tandemCleared().every(Boolean)).toBe(true);
    expect(arcadeBest('tandem')).toBe(RUNGS.length);
    expect(session.summary()).toMatchObject({ cleared: RUNGS.length, total: RUNGS.length, finished: true });
    RUNGS.forEach((r, k) => {
      const first = seen.find((x) => x.startsWith(`${k}:`)) as string;
      expect(first.split(':')[1], r.id).toBe(r.hear ? 'listen' : 'walk');
      expect(seen, r.id).toContain(`${k}:time:${r.goal}`);
    });
    // a run on the ladder leaves no best or mastery behind as a piece would
    expect(run.results).toMatchObject({ counted: false, newBest: false, wrong: 0 });
    run.ctl.dispose();
  });

  it('a left hand that drops half its notes once the right joins is sent off alone, then brought back', () => {
    const { run, seen } = begin();
    let k = 0;
    const bot: Bot = { skip: (n, stage) => stage === 'time' && n.hand === 'L' && k++ % 2 === 0 };
    playUntil(run, () => tandemHud.get().stage === 'solo', bot);
    expect(tandemHud.get()).toMatchObject({ stage: 'solo', solo: 'L', bpm: 58 });
    expect(tandemHud.get().last).toMatchObject({ left: 0.5, right: 1 });
    expect(learnHud.get()).toMatchObject({ hands: 'L', mode: 'fixed' });
    expect(learnHud.get().banner?.text).toBe('Left hand alone');
    // alone the left is fine (the piano has the right hand's part), so it is back to both hands at the same tempo
    playUntil(run, () => tandemHud.get().stage === 'time', bot);
    expect(learnHud.get()).toMatchObject({ hands: 'both', mode: 'fixed' });
    expect(seen).toEqual(['0:walk:58', '0:time:58', '0:soloL:58', '0:time:58']);
    run.ctl.dispose();
  });

  it('measures how far apart the hands land: right notes with the left 100 ms behind do not raise the tempo', () => {
    const { run } = begin();
    const bot: Bot = { lag: { L: 0.1 } };
    playUntil(run, () => tandemHud.get().stage === 'time', bot);
    playUntil(run, () => tandemHud.get().last?.spreadMs != null, bot);
    const last = tandemHud.get().last;
    expect(last?.acc).toBe(1);
    // six or seven frames of the bot's 60 frames a second
    expect(last?.spreadMs).toBeGreaterThanOrEqual(95);
    expect(last?.spreadMs).toBeLessThanOrEqual(120);
    expect(last?.leftLagMs).toBe(last?.spreadMs);
    expect(tandemHud.get()).toMatchObject({ stage: 'time', bpm: 58 });
    expect(learnHud.get().banner?.text).toBe('Land together');
    run.ctl.dispose();
  });

  it('counts a stray key against the hand whose keys it lies among', () => {
    const { run } = begin();
    const bot: Bot = { stray: (n, stage) => (stage === 'time' && n.hand === 'L' ? 49 : null) };
    playUntil(run, () => tandemHud.get().stage === 'solo', bot);
    expect(tandemHud.get()).toMatchObject({ stage: 'solo', solo: 'L' });
    expect(tandemHud.get().last).toMatchObject({ left: 0.5, right: 1 });
    run.ctl.dispose();
  });

  it('both hands dropping notes ease the tempo to its floor, then the rung is walked again', () => {
    const { run, seen } = begin();
    // every other note of each hand
    const k: Record<Hand, number> = { L: 0, R: 0 };
    const bot: Bot = { skip: (n, stage) => stage === 'time' && k[n.hand]++ % 2 === 0 };
    playUntil(run, () => seen.length >= 4, bot);
    expect(seen).toEqual(['0:walk:58', '0:time:58', '0:time:48', '0:walk:48']);
    expect(learnHud.get()).toMatchObject({ mode: 'wait' });
    run.ctl.dispose();
  });
});

type GameSelf = Record<string, unknown>;
const proto = Game.prototype as unknown as Record<string, (this: GameSelf, ...a: unknown[]) => unknown>;

describe('from the Training page', () => {
  it('starts on the chosen rung with the coach in charge of the loop, and leaves with what was done', () => {
    const played: LearnConfig[] = [];
    const went: string[] = [];
    const self: GameSelf = {
      tandem: null, sfx: null, lastArcade: null, leaveTandem: proto.leaveTandem,
      playSong: (c: LearnConfig) => void played.push(c),
      go: (screen: string) => void went.push(screen),
    };
    proto.startArcade.call(self, 'tandem', { rung: rungOf('two-for-one') });
    expect(played).toHaveLength(1);
    expect(played[0]).toMatchObject({ tandem: true, mode: 'wait', hands: 'both', fixedPct: 1, metronome: false, loop: { from: 4, to: 4 } });
    expect(played[0].song.id).toBe('tandem');
    expect(typeof played[0].coach).toBe('function');
    expect(self.tandem).toBeInstanceOf(TandemSession);
    expect(tandemHud.get()).toMatchObject({ active: true, rung: 4, stage: 'walk' });
    // "Start this rung again" is the same rung from its first step; a sitting under way ends first
    const first = self.tandem as TandemSession;
    proto.restartRung.call({ ...self, startArcade: (...a: unknown[]) => proto.startArcade.call(self, ...a) });
    expect(played).toHaveLength(2);
    expect(self.tandem).not.toBe(first);
    expect(tandemHud.get()).toMatchObject({ active: true, rung: 4 });
    // leaving: back to Training, with the sitting on its chip
    proto.quitSong.call(self);
    expect(went).toEqual(['arcade']);
    expect(app.get().tandemRun).toMatchObject({ cleared: 0, rung: 4, finished: false });
    // with no rung named it starts on the first one not yet cleared
    store.set('cadenza.tandem.v1', JSON.stringify({ cleared: ['mirror', 'parallel'], bpm: {} }));
    proto.startArcade.call(self, 'tandem', {});
    expect(played[2].loop).toEqual({ from: 2, to: 2 });
  });

  it('is played as written, with its own fingers, unless the keyboard is too small to hold it', () => {
    const made: LearnController[] = [];
    let fitted = 0;
    const self = (): GameSelf => ({
      ...rig().ctx, tandem: null, onResults: () => {}, toast: () => {},
      prepare: (song: unknown) => {
        fitted++;
        return song;
      },
      setController: (c: LearnController) => void made.push(c),
    });
    const session = new TandemSession(0);
    const cfg = { song: tandemSong(), fixedPct: 1, accelerator: false, levelUpInLoop: false, ...session.shape(), tandem: true, coach: (p: PassStats) => session.next(p) };
    settings.set({ lowNote: 36, highNote: 96 });
    proto.playSong.call(self(), cfg);
    expect(fitted).toBe(0);
    expect((made[0] as unknown as { notes: Note[] }).notes.slice(0, 4).map((n) => n.finger)).toEqual([1, 1, 2, 2]);
    expect(app.get()).toMatchObject({ screen: 'play', tandemRun: null });
    settings.set({ lowNote: 60, highNote: 84 });
    proto.playSong.call(self(), cfg);
    expect(fitted).toBe(1);
    settings.set({ lowNote: 36, highNote: 96 });
    for (const c of made) c.dispose();
  });

  it('keeps the Riff Repeater out: the coach owns the loop', () => {
    const { run } = begin();
    app.set({ lastConfig: { tandem: true } as LearnConfig, overlay: 'none' });
    proto.onAction.call({ controller: run.ctl }, 'riff', 1);
    expect(app.get().overlay).toBe('none');
    app.set({ lastConfig: { tandem: false } as LearnConfig });
    proto.onAction.call({ controller: run.ctl }, 'riff', 1);
    expect(app.get().overlay).toBe('riff');
    app.set({ lastConfig: null, overlay: 'none' });
    run.ctl.dispose();
  });
});
