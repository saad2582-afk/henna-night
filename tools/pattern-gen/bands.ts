import type { RegionName } from '../../src/content/hand.ts';
import type { StyleName } from './compose.ts';
import type { MotifName } from './motifs.ts';
import type { Band } from './types.ts';

export interface BandSpec {
  band: Band;
  /** Level numbers (1-based, inclusive). */
  levels: [number, number];
  strokes: [number, number];
  /** Tolerance of the band's first level (the brief's band value). */
  tolerance: number;
  /** Tolerance of the band's last level; levels in between shrink linearly (M5). */
  toleranceEnd: number;
  motifs: MotifName[];
  /** Main motifs the band's levels rotate through (each level is built around one). */
  mainMotifs: MotifName[];
  /** Design styles the band's levels rotate through (C3). */
  styles: StyleName[];
  /** How many motifs a region may hold (default 1). */
  regionCapacity: Partial<Record<RegionName, number>>;
  /** Fewest distinct motifs (regions) a level must use, for variety. */
  minMotifs: number;
  /** Preferred difficulty range; keeps the band means clearly apart (§5.4). */
  difficultyWindow: [number, number];
}

export const BANDS: Record<Band, BandSpec> = {
  easy: {
    band: 'easy',
    levels: [1, 10],
    strokes: [3, 6],
    tolerance: 28,
    toleranceEnd: 22,
    motifs: ['vine', 'dotRow', 'petalFlower', 'fingertipCap', 'swirl'],
    mainMotifs: ['vine', 'petalFlower', 'dotRow', 'fingertipCap', 'swirl'],
    styles: ['khaleeji', 'arabic', 'free', 'free'],
    regionCapacity: {},
    minMotifs: 1,
    difficultyWindow: [70, 130],
  },
  medium: {
    band: 'medium',
    levels: [11, 20],
    strokes: [6, 10],
    tolerance: 20,
    toleranceEnd: 15,
    motifs: ['vine', 'dotRow', 'petalFlower', 'fingertipCap', 'swirl', 'paisley', 'leafCluster', 'loopChain', 'wristCuff'],
    mainMotifs: ['paisley', 'leafCluster', 'loopChain', 'wristCuff', 'petalFlower', 'swirl'],
    styles: ['khaleeji', 'arabic', 'free'],
    regionCapacity: { palm: 2, index: 2, middle: 2, ring: 2 },
    minMotifs: 2,
    difficultyWindow: [130, 300],
  },
  hard: {
    band: 'hard',
    levels: [21, 30],
    strokes: [10, 16],
    tolerance: 14,
    toleranceEnd: 11,
    motifs: [
      'vine', 'dotRow', 'petalFlower', 'fingertipCap', 'swirl', 'paisley', 'leafCluster', 'loopChain',
      'wristCuff', 'mandalaRing', 'fingerBand', 'lattice',
    ],
    mainMotifs: ['mandalaRing', 'lattice', 'loopChain', 'paisley', 'leafCluster', 'petalFlower'],
    styles: ['khaleeji', 'arabic', 'indian', 'free'],
    regionCapacity: { palm: 3, thumb: 2, index: 2, middle: 2, ring: 2, pinky: 2, wrist: 2 },
    minMotifs: 3,
    difficultyWindow: [300, Infinity],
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

/** Onboarding: the first levels keep the full easy tolerance. */
export const ONBOARDING_LEVELS = 3;
/** Onboarding levels aim below the rest of the easy band so the difficulty sort keeps them first. */
export const ONBOARDING_WINDOW: [number, number] = [0, 70];

export function difficultyWindowForLevel(n: number): [number, number] {
  return n <= ONBOARDING_LEVELS ? ONBOARDING_WINDOW : bandForLevel(n).difficultyWindow;
}

/**
 * Per-level tolerance (M5): levels 1–3 stay at 28 for learning, then each band
 * tightens linearly from its `tolerance` to its `toleranceEnd`.
 */
export function toleranceForLevel(n: number): number {
  const spec = bandForLevel(n);
  const [first, last] = spec.levels;
  const start = spec.band === 'easy' ? first + ONBOARDING_LEVELS : first;
  if (n < start) return spec.tolerance;
  const from = spec.band === 'easy' ? spec.tolerance - 2 : spec.tolerance;
  const f = last === start ? 1 : (n - start) / (last - start);
  return Math.round(from + (spec.toleranceEnd - from) * f);
}
