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
  /** Max hit-feedback flashes per second before bursts are thinned (accessibility: 3 per second for big flashes). */
  bigFlashPerSecond: 3,
} as const;
