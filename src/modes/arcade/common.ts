import * as THREE from 'three';
import { createStore } from '../../core/store';
import { arcadeBest, arcadeRecord } from '../../core/progress';
import type { GameCtx } from '../../game/context';
import { t } from '../../core/i18n';
import { HIGHWAY_LEN } from '../../stage/highway';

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
  /** Targets hit so far, kept as a tally at the side of the page. */
  tally?: number | null;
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

export const ARCADE_INFO: Record<ArcadeId, { title: string; skill: string; blurb: string; does: string[] }> = {
  notehunt: {
    title: 'Note Hunt',
    skill: 'Finding keys and reading notes',
    blurb: 'Cards slide down the lanes towards the keys. First they carry a letter, then a letter with its octave, then a note on a staff. Play it before it reaches you.',
    does: ['Any octave counts on Names; the exact key on the harder tiers', 'Five lives, and a card that lands costs one', 'It speeds up as you get them'],
  },
  chordsiege: {
    title: 'Chord Siege',
    skill: 'Chord shapes in any inversion',
    blurb: 'Chord symbols come down the page, one after another. Play every note of the chord together, in any order and any octave, with nothing extra, and the card is ticked off.',
    does: ['Start with the triads of C major; sevenths and colours come later', 'Show chord tones marks the keys while you learn the shapes', 'Three lives'],
  },
  updraft: {
    title: 'Updraft',
    skill: 'Playing louder and softer on purpose',
    blurb: 'How hard you play is how high you fly. Pass through the gates marked pp to ff by matching the loudness, and keep playing to stay in the air.',
    does: ['Ninety seconds', 'Any key, any octave: only your touch matters', 'The touch meter shows what you just played'],
  },
  echo: {
    title: 'Echo',
    skill: 'Playing by ear',
    blurb: 'The piano plays a short phrase; play it back note for note. The phrases grow longer, move from five notes to the whole major scale, and then to any key.',
    does: ['Three lives', 'The first levels light the keys as they sound', 'After that you have only your ears'],
  },
  scalerunner: {
    title: 'Scale Runner',
    skill: 'Even, faster scales',
    blurb: 'Up a scale and back down, over and over. Every clean run raises the tempo by six percent; a rough one eases it. The number to beat is your best clean tempo.',
    does: ['Any key, six kinds of scale, one hand at a time', 'Fingering is shown on the notes', 'It ends when you stop'],
  },
  tandem: {
    title: 'Tandem',
    skill: 'Hands together',
    blurb: 'Each hand alone is easy; together they are one rhythm, and that is what this trains. Twelve short patterns for five fingers a hand, from mirrored fingers to three against two.',
    does: ['Walked note by note first, then with the click, slowly', 'Clean passes raise the tempo', 'After every pass it says which hand slipped and how far apart the hands landed'],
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
      active: true, game, title: t(ARCADE_INFO[game].title), score: 0, best: arcadeBest(game), lives: maxLives, maxLives, level: 1, combo: 0,
      time: null, prompt: '', meter: null, over: null, flash: null, slots: null, tally: null, run: arcadeHud.get().run + 1,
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

  private ruleAt = 0;

  /** Rules across the page that move down it with the targets, so their speed can be read off the floor. */
  protected rules(dt: number, speed: number, gap = 7): void {
    this.ruleAt = (this.ruleAt + speed * dt) % (gap * 4);
    for (let k = 0; k * gap - this.ruleAt < HIGHWAY_LEN; k++) this.ctx.stage.highway.pushBeat(this.ruleAt - k * gap - 0.4, k % 4 === 0 ? 1 : 0.32);
  }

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
