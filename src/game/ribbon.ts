// Notes the player plays, drawn as light bars flowing away from the keyboard into the distance.

import type { Stage } from '../stage/stage';
import { HIGHWAY_LEN } from '../stage/highway';
import { BLACK_TOP } from '../stage/keyboard3d';
import { isBlack } from '../music/theory';

interface Trail {
  midi: number;
  on: number;
  off: number | null;
  vel: number;
  color: [number, number, number];
}

export class Ribbon {
  private trails: Trail[] = [];

  add(midi: number, perf: number, vel: number, color: [number, number, number]): void {
    this.trails.push({ midi, on: perf, off: null, vel, color });
    if (this.trails.length > 600) this.trails.shift();
  }

  release(midi: number, perf: number): void {
    for (const t of this.trails) if (t.midi === midi && t.off === null) t.off = perf;
  }

  releaseAll(perf: number): void {
    for (const t of this.trails) if (t.off === null) t.off = perf;
  }

  clear(): void {
    this.trails = [];
  }

  draw(stage: Stage, now: number, speed: number): void {
    const L = stage.layout;
    const keep: Trail[] = [];
    for (const t of this.trails) {
      const zBack = -((now - t.on) / 1000) * speed;
      const zFront = t.off === null ? 0 : -((now - t.off) / 1000) * speed;
      if (zFront < -HIGHWAY_LEN) continue;
      keep.push(t);
      if (!L.inRange(t.midi)) continue;
      const black = isBlack(t.midi);
      const k = 0.55 + 0.7 * (t.vel / 127);
      stage.highway.pushNote(
        L.x(t.midi), L.laneWidth(t.midi) * 0.9, zFront, zBack, black ? BLACK_TOP - 0.5 : 0.12, 0.16,
        t.color[0] * k, t.color[1] * k, t.color[2] * k, 0, 1,
      );
    }
    this.trails = keep;
  }
}
