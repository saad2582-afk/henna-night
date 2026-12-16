import { polylineLength, totalTurningAngle } from '../../src/game/geometry.ts';
import type { LevelData } from './types.ts';

/** §5.4: Σ over strokes (length × (1 + totalTurningAngle / 2π)) / tolerance. */
export function difficulty(level: Pick<LevelData, 'strokes' | 'tolerance'>): number {
  let sum = 0;
  for (const s of level.strokes) {
    sum += polylineLength(s.points) * (1 + totalTurningAngle(s.points) / (2 * Math.PI));
  }
  return sum / level.tolerance;
}
