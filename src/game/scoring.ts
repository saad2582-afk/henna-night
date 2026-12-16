// Stroke and level scoring, exactly as specified in the brief (§3).
import { dist2, polylineLength, resample, type Point, type Polyline } from './geometry.ts';

export const RESAMPLE_STEP = 6;
export const COVERAGE_WEIGHT = 0.6;
export const PRECISION_WEIGHT = 0.4;
export const PASS_ACCURACY = 0.6;
export const STAR_THRESHOLDS = [0.6, 0.75, 0.9] as const;

export interface StrokeScore {
  coverage: number;
  precision: number;
  score: number;
}

/** Fraction of points in `from` that have some point in `to` within `tol`. */
function fractionNear(from: readonly Point[], to: readonly Point[], tol: number): number {
  if (from.length === 0) return 0;
  const t2 = tol * tol;
  let hit = 0;
  for (const p of from) {
    for (const q of to) {
      if (dist2(p, q) <= t2) {
        hit++;
        break;
      }
    }
  }
  return hit / from.length;
}

export function scoreStroke(target: Polyline, player: Polyline, tolerance: number): StrokeScore {
  const T = resample(target, RESAMPLE_STEP);
  const P = resample(player, RESAMPLE_STEP);
  if (P.length === 0 || T.length === 0) return { coverage: 0, precision: 0, score: 0 };
  const coverage = fractionNear(T, P, tolerance);
  const precision = fractionNear(P, T, tolerance);
  return { coverage, precision, score: COVERAGE_WEIGHT * coverage + PRECISION_WEIGHT * precision };
}

/** Mean of stroke scores weighted by each target stroke's length (0–1). */
export function levelAccuracy(targets: readonly Polyline[], scores: readonly number[]): number {
  let wsum = 0;
  let total = 0;
  for (let i = 0; i < targets.length; i++) {
    const w = polylineLength(targets[i]);
    wsum += w * (scores[i] ?? 0);
    total += w;
  }
  return total === 0 ? 0 : wsum / total;
}

/** Whole-number percentage as shown to the player. */
export function accuracyPercent(accuracy: number): number {
  return Math.round(accuracy * 100);
}

/** Stars from a 0–1 accuracy. Uses the displayed percentage so the UI never disagrees with itself. */
export function starsFor(accuracy: number): 0 | 1 | 2 | 3 {
  const pct = accuracyPercent(accuracy);
  if (pct >= 90) return 3;
  if (pct >= 75) return 2;
  if (pct >= 60) return 1;
  return 0;
}

export function isPass(accuracy: number): boolean {
  return accuracyPercent(accuracy) >= 60;
}
