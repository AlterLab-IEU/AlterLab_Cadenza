// Tandem: the coach for the hand-coordination ladder (src/music/tandem.ts). It runs on the song highway as a loop
// of one rung, and after every pass it decides, as a teacher would, what the next pass is:
//
//   listen        the piano plays a rung whose rhythm is new (once)
//   note by note  both hands, no clock: the song waits at every event, so the combined pattern can be found
//   in time       both hands with the click, slowly; clean passes raise the tempo to the rung's goal
//   one hand      when one hand keeps falling apart in the combination, that hand alone while the piano plays the
//                 other, then together again
//
// "Clean" asks more than right notes: where the hands play together they must land together. The spread between
// the hands is measured between two key presses, so it does not depend on the audio delay or its calibration.

import { pct, t, tn } from '../core/i18n';
import { createStore } from '../core/store';
import { arcadeRecord } from '../core/progress';
import { TUNING } from '../game/tuning';
import { BASE_BPM, HAND_SPLIT, RUNGS, sayIt, type Rung } from '../music/tandem';
import type { Hand } from '../music/song';
import type { CoachMove, PassStats } from './learn';

export type TandemStage = 'listen' | 'walk' | 'time' | 'solo';

/** The last judged pass, for the card beside the highway. */
export interface TandemLast {
  acc: number;
  left: number | null;
  right: number | null;
  /** Mean distance between the hands where they play together, in milliseconds. */
  spreadMs: number | null;
  /** How far the left hand lands after the right on average, in milliseconds (negative: before). */
  leftLagMs: number | null;
}

export interface TandemHud {
  active: boolean;
  rung: number;
  stage: TandemStage;
  solo: Hand | null;
  bpm: number;
  goal: number;
  /** Clean passes at the goal tempo so far. */
  atGoal: number;
  cleared: boolean[];
  last: TandemLast | null;
}

export interface TandemSummary {
  /** Rungs cleared in this sitting, and in all. */
  cleared: number;
  total: number;
  /** The rung the sitting ended on, and the best clean tempo reached on it (0 when none). */
  rung: number;
  bpm: number;
  passes: number;
  finished: boolean;
  record: boolean;
}

export const tandemHud = createStore<TandemHud>({
  active: false, rung: 0, stage: 'walk', solo: null, bpm: 0, goal: 0, atGoal: 0, cleared: RUNGS.map(() => false), last: null,
});

const KEY = 'cadenza.tandem.v1';

interface Saved {
  /** Ids of the rungs cleared at their goal tempo. */
  cleared: string[];
  /** Best clean tempo per rung id. */
  bpm: Record<string, number>;
}

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<Saved>;
      return { cleared: Array.isArray(s.cleared) ? s.cleared.filter((x) => typeof x === 'string') : [], bpm: s.bpm && typeof s.bpm === 'object' ? s.bpm : {} };
    }
  } catch {
    /* ignore */
  }
  return { cleared: [], bpm: {} };
}

function save(s: Saved): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

/** Which rungs have been cleared, in ladder order. */
export const tandemCleared = (): boolean[] => {
  const s = load();
  return RUNGS.map((r) => s.cleared.includes(r.id));
};

/** Best clean tempo on each rung, 0 where there is none. */
export const tandemBest = (): number[] => {
  const s = load();
  return RUNGS.map((r) => s.bpm[r.id] ?? 0);
};

/** Where to start: the first rung not yet cleared (the last one when all are). */
export function tandemNext(): number {
  const i = tandemCleared().indexOf(false);
  return i < 0 ? RUNGS.length - 1 : i;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

type Banner = NonNullable<CoachMove['banner']>;

export class TandemSession {
  private r: number;
  private stage: TandemStage = 'walk';
  private solo: Hand | null = null;
  /** The share of the rung's goal tempo being played. */
  private frac = 1;
  private fails = 0;
  private stale = 0;
  private atGoal = 0;
  private clearedNow = 0;
  private passes = 0;
  private bestHere = 0;
  private record = false;
  private finished = false;

  constructor(start: number) {
    this.r = Math.max(0, Math.min(RUNGS.length - 1, Math.round(start)));
    this.enter();
    this.publish(null);
  }

  get rung(): Rung {
    return RUNGS[this.r];
  }

  get index(): number {
    return this.r;
  }

  /** The lowest and the opening share of the goal tempo: never so slow that the click stops being a pulse. */
  private bounds(): { floor: number; start: number } {
    const T = TUNING.tandem;
    const floor = Math.min(1, Math.max(T.floor, T.minBpm / this.rung.goal));
    return { floor, start: Math.min(1, Math.max(T.start, floor + T.step)) };
  }

  private bpm(): number {
    return Math.round(this.rung.goal * this.frac);
  }

  /** A rung met for the first time is heard (when its rhythm is new) and walked; one already cleared goes straight to the click. */
  private enter(): void {
    const done = load().cleared.includes(this.rung.id);
    const { start } = this.bounds();
    this.stage = done ? 'time' : this.rung.hear ? 'listen' : 'walk';
    this.frac = done ? Math.max(start, TUNING.tandem.revisit) : start;
    this.solo = null;
    this.fails = 0;
    this.stale = 0;
    this.atGoal = 0;
    this.bestHere = 0;
  }

  /** How the next pass is played. */
  shape(): Required<Pick<CoachMove, 'speed' | 'hands' | 'mode' | 'metronome' | 'loop'>> {
    const share = this.stage === 'listen' ? Math.max(this.frac, TUNING.tandem.listen) : this.frac;
    return {
      speed: (this.rung.goal * share) / BASE_BPM,
      hands: this.stage === 'solo' && this.solo ? this.solo : 'both',
      mode: this.stage === 'listen' ? 'listen' : this.stage === 'walk' ? 'wait' : 'fixed',
      metronome: this.stage !== 'walk',
      loop: { from: this.r, to: this.r },
    };
  }

  private publish(last: TandemLast | null): void {
    tandemHud.set({
      active: true, rung: this.r, stage: this.stage, solo: this.stage === 'solo' ? this.solo : null, bpm: this.bpm(), goal: this.rung.goal,
      atGoal: this.atGoal, cleared: tandemCleared(), last,
    });
  }

  /** Accuracy of each hand in a pass; a wrong key counts against the hand whose position it lies in. */
  private hands(s: PassStats): Record<Hand, number | null> {
    const wrongL = s.wrongKeys.filter((m) => m < HAND_SPLIT).length;
    const wrong: Record<Hand, number> = { L: wrongL, R: s.wrongKeys.length - wrongL };
    const of = (h: Hand): number | null => {
      const n = s.byHand[h].hits + s.byHand[h].misses;
      return n === 0 ? null : s.byHand[h].hits / (n + wrong[h]);
    };
    return { L: of('L'), R: of('R') };
  }

  private slower(): Banner | null {
    const { floor } = this.bounds();
    if (this.frac <= floor + 1e-6) return null;
    this.frac = Math.max(floor, this.frac - TUNING.tandem.step);
    this.stale = 0;
    this.fails = 0;
    return { text: `${this.bpm()} BPM`, sub: t('Easing the tempo. One rhythm, not two: {words}.', { words: this.words() }), kind: 'down' };
  }

  /** The combined rhythm in words, or the rung's own phrase for it. */
  private words(): string {
    const w = sayIt(this.rung).split(', ');
    const said = w.length > 8 ? t('{words}, and on', { words: w.slice(0, 4).join(', ') }) : w.join(', ');
    return this.rung.say ? `${said} ("${t(this.rung.say)}")` : said;
  }

  private clear(): { banner: Banner; finish: boolean } {
    const rung = this.rung;
    const s = load();
    if (!s.cleared.includes(rung.id)) s.cleared.push(rung.id);
    s.bpm[rung.id] = Math.max(s.bpm[rung.id] ?? 0, rung.goal);
    save(s);
    const total = RUNGS.filter((x) => s.cleared.includes(x.id)).length;
    this.record = arcadeRecord('tandem', total) || this.record;
    this.clearedNow++;
    if (this.r + 1 >= RUNGS.length) {
      this.finished = true;
      return { banner: { text: t('Ladder complete'), sub: t('{n} rungs. Two hands, one rhythm.', { n: RUNGS.length }), kind: 'clean' }, finish: true };
    }
    this.r++;
    this.enter();
    return { banner: { text: t('Rung cleared'), sub: t('{rung} at {bpm} BPM. Next: {next}.', { rung: t(rung.title), bpm: rung.goal, next: t(this.rung.title) }), kind: 'clean' }, finish: false };
  }

  /** A pass has ended: judge it and say how the next one is played. */
  next(s: PassStats): CoachMove {
    this.passes++;
    const T = TUNING.tandem;
    let banner: Banner;
    let last: TandemLast | null = null;
    let finish = false;
    if (this.stage === 'listen') {
      this.stage = 'walk';
      banner = { text: t('Note by note'), sub: `${t('No clock yet, the song waits for you.')} ${cap(this.words())}.`, kind: 'info' };
    } else if (this.stage === 'walk') {
      if (s.acc >= T.walk) {
        this.stage = 'time';
        banner = { text: `${this.bpm()} BPM`, sub: t('Now with the click, slowly. Count one rhythm, not two.'), kind: 'up' };
      } else banner = { text: t('Again'), sub: t('{pct}. No clock yet: find the keys in both hands before you play.', { pct: pct(s.acc) }), kind: 'info' };
      last = { acc: s.acc, left: null, right: null, spreadMs: null, leftLagMs: null };
    } else {
      // a tempo the player set by hand (the up and down arrows) is the tempo from here on
      const played = (s.speed * BASE_BPM) / this.rung.goal;
      if (Math.abs(played - this.frac) > 0.005) this.frac = Math.min(1, Math.max(this.bounds().floor, played));
      const hand = this.hands(s);
      const lagL = s.byHand.L.lag;
      const lagR = s.byHand.R.lag;
      last = {
        acc: s.acc, left: hand.L, right: hand.R,
        spreadMs: s.spread === null ? null : Math.round(s.spread * 1000),
        leftLagMs: lagL === null || lagR === null ? null : Math.round((lagL - lagR) * 1000),
      };
      if (this.stage === 'solo' && this.solo) {
        const a = hand[this.solo] ?? 0;
        const solo = this.solo;
        if (a >= T.clean) {
          this.stage = 'time';
          this.solo = null;
          this.fails = 0;
          this.stale = 0;
          banner = { text: t('Together again'), sub: t(solo === 'L' ? 'Left hand clean at {pct}. The same tempo, both hands.' : 'Right hand clean at {pct}. The same tempo, both hands.', { pct: pct(a) }), kind: 'up' };
        } else {
          this.fails++;
          const eased = this.fails >= T.roughPasses ? this.slower() : null;
          banner = eased ?? { text: t('Again'), sub: t(solo === 'L' ? 'Left hand {pct}. The piano has the other part.' : 'Right hand {pct}. The piano has the other part.', { pct: pct(a) }), kind: 'info' };
        }
      } else {
        const l = hand.L ?? 0;
        const r = hand.R ?? 0;
        const weak = Math.min(l, r);
        const clean = s.acc >= T.clean && weak >= T.hand;
        const apart = s.spread !== null && s.spread > T.spread;
        const rough = s.acc < T.rough || weak < T.rough;
        const ms = last.spreadMs;
        const lead = last.leftLagMs !== null && Math.abs(last.leftLagMs) >= 25 ? t(last.leftLagMs > 0 ? ', the left late' : ', the right late') : '';
        const within = ms === null ? '' : t(', hands within {ms} ms', { ms });
        const detail = `${t('{pct}. Left {left}, right {right}', { pct: pct(s.acc), left: pct(l), right: pct(r) })}${s.wrong ? tn(s.wrong, ', {n} wrong key', ', {n} wrong keys') : ''}.`;
        if (clean && !apart) {
          this.fails = 0;
          this.stale = 0;
          this.bestHere = Math.max(this.bestHere, this.bpm());
          const sv = load();
          if (this.bpm() > (sv.bpm[this.rung.id] ?? 0)) {
            sv.bpm[this.rung.id] = this.bpm();
            save(sv);
          }
          if (this.frac >= 1 - 1e-6) {
            this.atGoal++;
            if (this.atGoal >= T.goalPasses) {
              const c = this.clear();
              banner = c.banner;
              finish = c.finish;
              // the next rung starts with nothing said about it yet
              if (!finish) last = null;
            } else banner = { text: t('Once more'), sub: t('{pct} at {bpm} BPM{within}. One more clean pass clears the rung.', { pct: pct(s.acc), bpm: this.rung.goal, within }), kind: 'up' };
          } else {
            this.frac = Math.min(1, this.frac + (s.acc >= T.flying ? T.leap : T.step));
            banner = { text: `${this.bpm()} BPM`, sub: t('Clean at {pct}{within}. Faster.', { pct: pct(s.acc), within }), kind: 'up' };
          }
        } else {
          this.atGoal = 0;
          this.stale++;
          let help: Banner | null = null;
          if (rough) {
            this.fails++;
            if (this.fails >= T.roughPasses) {
              this.fails = 0;
              const one: Hand = l <= r ? 'L' : 'R';
              if (weak < T.rough && Math.max(l, r) >= T.hand) {
                this.stage = 'solo';
                this.solo = one;
                this.stale = 0;
                help = { text: t(one === 'L' ? 'Left hand alone' : 'Right hand alone'), sub: t(one === 'L' ? 'It slips when the right joins ({pct}). The piano plays the other part: one clean pass, then together.' : 'It slips when the left joins ({pct}). The piano plays the other part: one clean pass, then together.', { pct: pct(weak) }), kind: 'info' };
              } else {
                help = this.slower();
                if (!help) {
                  this.stage = 'walk';
                  this.stale = 0;
                  help = { text: t('Note by note'), sub: `${t('Out of time again.')} ${cap(this.words())}.`, kind: 'info' };
                }
              }
            }
          } else this.fails = 0;
          if (!help && this.stale >= T.stalePasses) help = this.slower();
          banner = help ?? (clean && apart
            ? { text: t('Land together'), sub: t('Right notes, but the hands fell {ms} ms apart{lead}. Same tempo: drop both fingers as one.', { ms: ms ?? 0, lead }), kind: 'info' }
            : { text: t('Again'), sub: detail, kind: 'info' });
        }
      }
    }
    this.publish(last);
    return finish ? { banner, finish: true } : { ...this.shape(), banner };
  }

  summary(): TandemSummary {
    return {
      cleared: this.clearedNow, total: tandemCleared().filter(Boolean).length, rung: this.r, bpm: this.bestHere, passes: this.passes,
      finished: this.finished, record: this.record,
    };
  }

  close(): void {
    tandemHud.set({ active: false, last: null });
  }
}
