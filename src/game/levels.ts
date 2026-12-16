// Level loader: the generated levels.json is bundled with the app.
import data from '../content/levels.json';
import type { RegionName } from '../content/hand.ts';
import type { Point } from './geometry.ts';

export type Band = 'easy' | 'medium' | 'hard';

export interface Stroke {
  id: string;
  region: RegionName;
  points: Point[];
}

export interface Level {
  id: number;
  band: Band;
  tolerance: number;
  difficulty: number;
  /** Motifs used, main motif first (generator bookkeeping). */
  motifs?: string[];
  /** Design style (generator bookkeeping). */
  style?: string;
  strokes: Stroke[];
}

interface LevelsFile {
  version: number;
  seed: number;
  levels: Level[];
  bonus: Level;
}

const file = data as unknown as LevelsFile;

export const LEVEL_COUNT = file.levels.length;
export const BONUS_LEVEL_ID = file.bonus.id;
/** The bonus pattern is offered once this level has been passed. */
export const BONUS_AFTER_LEVEL = 10;

export function getLevel(id: number): Level | undefined {
  if (id === BONUS_LEVEL_ID) return file.bonus;
  return file.levels.find((l) => l.id === id);
}

export function allLevels(): readonly Level[] {
  return file.levels;
}
