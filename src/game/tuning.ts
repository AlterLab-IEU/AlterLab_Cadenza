// Every gameplay number in one place, with the range it may move in. Tests pin these: changing a value to make
// a test pass is a defect, not a fix (GameForge game-designer rule).

export const TUNING = {
  /** Judge windows in seconds, half-width. Range: perfect 0.03..0.06, great 0.07..0.11, good 0.11..0.18. */
  window: { perfect: 0.045, great: 0.09, good: 0.14 },
  /** "Relaxed timing" accessibility option multiplies every window. Range 1..1.8. */
  relaxedScale: 1.5,
  points: { perfect: 100, great: 70, good: 40, chordBonus: 50, sustainPerSecond: 40 },
  /** Multiplier: x1, then +1 every `multStep` notes, capped. Range step 8..20, cap 3..5. */
  multStep: 12,
  multCap: 4,
  /** Dynamic difficulty. Up: one pass at or above `up`. Down: `downPasses` consecutive passes below `down`. */
  dd: { up: 0.88, down: 0.55, downPasses: 2 },
  /** Riff Repeater accelerator: pass at or above `pass` adds `step` speed up to 1. */
  accelerator: { pass: 0.9, step: 0.05 },
  /** Notes held longer than this (seconds at current speed) score sustain. */
  sustainMin: 0.32,
  /**
   * Note length. A note written `min` seconds or longer (at full tempo, and no further than the hand's next note) has
   * to be held for `share` of that; let go earlier it counts for `credit`. Range: min 0.6..1, share 0.5..0.75.
   */
  hold: { min: 0.7, share: 0.6, credit: 0.5 },
  /**
   * The score's pedalling, reported after a run. A span counts when the pedal was down for `cover` of it and came up
   * within `lift` seconds of where the harmony changes.
   */
  pedal: { cover: 0.6, lift: 0.4 },
  /** Max hit-feedback flashes per second before bursts are thinned (accessibility: 3 per second for big flashes). */
  bigFlashPerSecond: 3,
  /**
   * Tandem (hands together). Tempo is a share of the rung's goal tempo. A new rung starts at `start`; a clean pass
   * (`clean` overall and `hand` in each hand, the hands within `spread` seconds of each other where they play
   * together) adds `step`, or `leap` when it was at `flying` or better; `goalPasses` clean passes at the goal clear
   * the rung. `roughPasses` passes in a row under `rough` (overall or in one hand) bring help: the weak hand alone,
   * a slower tempo down to `floor`, then note by note. `stalePasses` passes without a clean one also ease the tempo.
   * Ranges: start 0.5..0.75, floor 0.4..0.6, step 0.05..0.15, clean 0.85..0.92, spread 0.05..0.1.
   */
  tandem: {
    start: 0.6, floor: 0.5, step: 0.1, leap: 0.2, revisit: 0.8, listen: 0.8,
    clean: 0.88, hand: 0.8, rough: 0.6, flying: 0.97, walk: 0.85, spread: 0.07,
    roughPasses: 2, stalePasses: 4, goalPasses: 2, minBpm: 40,
  },
} as const;
