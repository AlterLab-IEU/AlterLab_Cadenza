import type { Game } from './game';

let current: Game | null = null;

export function setGame(g: Game): void {
  current = g;
}

export function game(): Game {
  if (!current) throw new Error('Game not created yet');
  return current;
}
