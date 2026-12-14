import * as THREE from 'three';
import { createStore } from '../../core/store';
import { arcadeBest, arcadeRecord } from '../../core/progress';
import type { GameCtx } from '../../game/context';

export type ArcadeId = 'notehunt' | 'chordsiege' | 'updraft' | 'scalerunner' | 'tandem' | 'echo';

export interface ArcadeHud {
  active: boolean;
  game: ArcadeId | null;
  title: string;
  score: number;
  best: number;
  lives: number;
  maxLives: number;
  level: number;
  combo: number;
  time: number | null;
  prompt: string;
  meter: number | null;
  over: { score: number; record: boolean; detail: string } | null;
  flash: { text: string; kind: 'good' | 'bad' | 'info'; id: number } | null;
  /** Echo: the phrase's notes as empty heads, filled as you get them. */
  slots?: { n: number; done: number; wrong: boolean } | null;
  /** Counts game starts, so the start card shows again on "Again". */
  run: number;
}

export const arcadeHud = createStore<ArcadeHud>({
  active: false, game: null, title: '', score: 0, best: 0, lives: 0, maxLives: 0, level: 1, combo: 0, time: null, prompt: '',
  meter: null, over: null, flash: null, run: 0,
});

/** Far targets are drawn larger, so one is legible the moment it appears and still lands at its true size. */
export function farScale(z: number, from: number, k = 1.25): number {
  return 1 + Math.max(0, Math.min(1, -z / from)) * k;
}

export const ARCADE_INFO: Record<ArcadeId, { title: string; skill: string; blurb: string; after: string }> = {
  notehunt: {
    title: 'Note Hunt',
    skill: 'Keyboard geography and sight-reading',
    blurb: 'Crystals drift toward the keys carrying a note name, then a pitch with its octave, then a note on a staff. Play it to shoot it down before it lands.',
    after: 'After Ducks ReDux',
  },
  chordsiege: {
    title: 'Chord Siege',
    skill: 'Chord shapes in any inversion',
    blurb: 'Monoliths carrying chord symbols march down the highway. Play every tone of the chord, any inversion, any octave, nothing extra, and it shatters.',
    after: 'After Return to Castle Chordead and Star Chords',
  },
  updraft: {
    title: 'Updraft',
    skill: 'Dynamic control (velocity)',
    blurb: 'How hard you play is how high you fly. Thread the gates marked pp to ff by matching the dynamic, and keep playing to stay aloft.',
    after: "After Gone Wailin'",
  },
  echo: {
    title: 'Echo',
    skill: 'Playing by ear',
    blurb: 'The piano plays a short phrase; play it back by ear, note for note. Phrases grow longer and leave the pentatonic for the major scale, then any key.',
    after: 'After the call-and-response of every music lesson',
  },
  scalerunner: {
    title: 'Scale Runner',
    skill: 'Scales, evenly, faster',
    blurb: 'Up and back down a scale on the highway. Every clean run raises the tempo six percent; a rough one eases it. Chase your best clean BPM.',
    after: 'After Scale Racer and Scale Warriors',
  },
  tandem: {
    title: 'Tandem',
    skill: 'Hands together',
    blurb: 'Each hand alone is easy; together they are one rhythm, and that is what this trains. Twelve short patterns for five fingers a hand, from mirrored fingers to three against two. Each is walked note by note, then played with the click, slowly, and clean passes raise the tempo. After every pass it says which hand slipped and how far apart the hands landed.',
    after: 'After the teacher who counts both hands as one rhythm',
  },
};

let flashId = 0;

/** How long the start card stays up; play begins when it has gone. */
export const READY_MS = 3400;

export abstract class ArcadeBase {
  protected score = 0;
  protected lives: number;
  protected combo = 0;
  protected level = 1;
  protected over = false;
  protected tmp = new THREE.Vector3();
  protected tmp2 = new THREE.Vector3();
  private hudAt = 0;
  /** Paused by the player (or because the window was hidden): nothing moves, nothing is judged. */
  paused = false;
  /** performance.now() at which the start card has gone and the game begins. */
  protected readyAt = performance.now() + READY_MS;
  /** Geometries shared by every target of a game: kept when one target is thrown away. */
  protected shared = new Set<THREE.BufferGeometry>();

  constructor(protected ctx: GameCtx, readonly game: ArcadeId, maxLives: number) {
    this.lives = maxLives;
    arcadeHud.set({
      active: true, game, title: ARCADE_INFO[game].title, score: 0, best: arcadeBest(game), lives: maxLives, maxLives, level: 1, combo: 0,
      time: null, prompt: '', meter: null, over: null, flash: null, run: arcadeHud.get().run + 1,
    });
    ctx.stage.setCameraMode('arcade');
    ctx.stage.focusAll();
  }

  protected flash(text: string, kind: 'good' | 'bad' | 'info'): void {
    arcadeHud.set({ flash: { text, kind, id: ++flashId } });
  }

  protected hud(now: number, extra: Partial<ArcadeHud> = {}): void {
    if (now - this.hudAt < 66) return;
    this.hudAt = now;
    arcadeHud.set({ score: Math.round(this.score), lives: this.lives, combo: this.combo, level: this.level, ...extra });
  }

  get isOver(): boolean {
    return this.over;
  }

  setPaused(p: boolean): void {
    if (this.over || p === this.paused) return;
    this.paused = p;
    if (p) this.onPause();
    else this.onResume();
  }

  protected onPause(): void {}
  protected onResume(): void {}

  /** The time to simulate this frame: none while paused, and none while the start card is still up. */
  protected step(dt: number, now: number): number {
    return this.paused || now < this.readyAt ? 0 : dt;
  }

  /** Leaving a game that is not over: the score stands if it is a best. */
  quit(): void {
    if (!this.over && this.score > 0) arcadeRecord(this.game, Math.round(this.score));
  }

  /** Take a target out of the scene and free what was made for it (its materials and label textures). */
  protected discard(obj: THREE.Object3D): void {
    this.ctx.stage.world.remove(obj);
    obj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && !this.shared.has(m.geometry)) m.geometry.dispose();
      const mats = m.material as THREE.Material | THREE.Material[] | undefined;
      for (const mat of Array.isArray(mats) ? mats : mats ? [mats] : []) {
        (mat as THREE.Material & { map?: THREE.Texture | null }).map?.dispose();
        mat.dispose();
      }
    });
  }

  protected gameOver(detail: string): void {
    if (this.over) return;
    this.over = true;
    const record = arcadeRecord(this.game, Math.round(this.score));
    this.ctx.sfx.fanfare();
    arcadeHud.set({ over: { score: Math.round(this.score), record, detail }, best: Math.max(arcadeHud.get().best, Math.round(this.score)) });
  }

  protected disposeBase(): void {
    for (const c of [...this.ctx.stage.world.children]) this.discard(c);
    arcadeHud.set({ active: false, over: null, flash: null });
  }
}
