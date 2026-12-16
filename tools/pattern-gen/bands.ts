import type { MotifName } from './motifs.ts';
import type { Band } from './types.ts';

export interface BandSpec {
  band: Band;
  /** Level numbers (1-based, inclusive). */
  levels: [number, number];
  strokes: [number, number];
  tolerance: number;
  motifs: MotifName[];
  /** Motifs this band adds over the previous one (the first motif of a level is drawn from these). */
  newMotifs: MotifName[];
  /** Fewest distinct motifs (regions) a level must use, for variety. */
  minMotifs: number;
  /** Preferred difficulty range; keeps the band means clearly apart (§5.4). */
  difficultyWindow: [number, number];
}

export const BANDS: Record<Band, BandSpec> = {
  easy: {
    band: 'easy',
    levels: [1, 10],
    strokes: [2, 4],
    tolerance: 28,
    motifs: ['vine', 'dotRow', 'petalFlower'],
    newMotifs: [],
    minMotifs: 1,
    difficultyWindow: [0, 120],
  },
  medium: {
    band: 'medium',
    levels: [11, 20],
    strokes: [4, 7],
    tolerance: 20,
    motifs: ['vine', 'dotRow', 'petalFlower', 'paisley', 'leafCluster'],
    newMotifs: ['paisley', 'leafCluster'],
    minMotifs: 2,
    difficultyWindow: [120, 280],
  },
  hard: {
    band: 'hard',
    levels: [21, 30],
    strokes: [7, 12],
    tolerance: 14,
    motifs: ['vine', 'dotRow', 'petalFlower', 'paisley', 'leafCluster', 'mandalaRing', 'fingerBand'],
    newMotifs: ['mandalaRing', 'fingerBand'],
    minMotifs: 3,
    difficultyWindow: [280, Infinity],
  },
};

export const BAND_ORDER: Band[] = ['easy', 'medium', 'hard'];

export function bandForLevel(n: number): BandSpec {
  for (const b of BAND_ORDER) {
    const spec = BANDS[b];
    if (n >= spec.levels[0] && n <= spec.levels[1]) return spec;
  }
  throw new Error(`No band for level ${n}`);
}
