import type * as THREE from 'three';
import type { AudioEngine } from '../audio/engine';
import type { Piano } from '../audio/piano';
import type { Band } from '../audio/band';
import type { Sfx } from '../audio/sfx';
import type { Stage } from '../stage/stage';
import type { InputHub, NoteEvent } from '../input/hub';
import type { ActionId } from '../core/settings';

/** What every mode controller gets: the shared engine, instruments, stage and input. */
export interface GameCtx {
  eng: AudioEngine;
  piano: Piano;
  band: Band;
  sfx: Sfx;
  stage: Stage;
  input: InputHub;
  popup(text: string, at: THREE.Vector3, cls?: string): void;
  toast(text: string): void;
}

export interface ModeController {
  readonly kind: string;
  update(dt: number, now: number): void;
  noteOn(e: NoteEvent): void;
  noteOff(e: NoteEvent): void;
  pedal?(down: boolean, perf: number): void;
  action?(a: ActionId, value: number): void;
  pad?(pad: number, vel: number, perf: number): void;
  dispose(): void;
}
