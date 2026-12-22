// The pedal against the score: for every written span (down here, up there), was the foot down through it, and did it
// come up where the harmony changes? Reported after a run, never part of the score: pedalling is taste as well as
// rule, and most players have no pedal under the desk.

import { TUNING } from './tuning';

export interface PedalReport {
  /** Spans the score asks for inside the part played. */
  asked: number;
  /** Spans held through and cleared in time. */
  clean: number;
  /** Spans held through but not cleared: the old harmony rings into the new one. */
  smeared: number;
  /** Did the player touch the pedal at all? */
  used: boolean;
}

/** `foot` is the player's pedal: [song seconds, down], in time order. Spans outside [from, to] are left out. */
export function pedalReport(spans: readonly [number, number][], foot: readonly [number, boolean][], from: number, to: number, speed = 1): PedalReport {
  const down: [number, number][] = [];
  let since: number | null = null;
  for (const [s, d] of foot) {
    if (d && since === null) since = s;
    else if (!d && since !== null) {
      down.push([since, s]);
      since = null;
    }
  }
  if (since !== null) down.push([since, to]);
  const lift = TUNING.pedal.lift * speed;
  let asked = 0;
  let clean = 0;
  let smeared = 0;
  for (const [a, z] of spans) {
    if (a < from - 0.05 || z > to + 0.5 || z - a < 0.1) continue;
    asked++;
    const covered = down.reduce((sum, [p, q]) => sum + Math.max(0, Math.min(q, z) - Math.max(p, a)), 0);
    if (covered < (z - a) * TUNING.pedal.cover) continue;
    // the last span may ring on: nothing follows that it could smear
    const last = z >= to - 0.05;
    if (last || down.some(([, q]) => Math.abs(q - z) <= lift)) clean++;
    else smeared++;
  }
  return { asked, clean, smeared, used: down.length > 0 };
}
