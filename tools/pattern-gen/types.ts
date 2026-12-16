import type { Point } from '../../src/game/geometry.ts';
import type { RegionName } from '../../src/content/hand.ts';

export type Band = 'easy' | 'medium' | 'hard';

export interface StrokeData {
  id: string;
  region: RegionName;
  points: Point[];
}

export interface LevelData {
  id: number;
  band: Band;
  tolerance: number;
  difficulty: number;
  /** Design style (C3): khaleeji, arabic, indian or free. */
  style: string;
  /** Motifs used, main motif first (variety bookkeeping; not used by the game). */
  motifs: string[];
  strokes: StrokeData[];
}

export interface LevelsFile {
  version: 1;
  seed: number;
  levels: LevelData[];
  /** Rewarded `unlock_bonus` pattern: generated like a medium level with seed + 999. */
  bonus: LevelData;
}
