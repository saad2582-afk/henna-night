// Stroke and level scoring, exactly as specified in the brief (§3).
import { dist2, polylineLength, resample, type Point, type Polyline } from './geometry.ts';

export const RESAMPLE_STEP = 6;
/**
 * Graded credit (M5, owner-approved change to §3): a point earns full credit
 * within FULL_CREDIT_FACTOR × tolerance of the other path, falling linearly to
 * zero at the tolerance. The brief's binary "within tolerance" scored almost
 * every honest attempt 98–100%, so careful and sloppy play looked the same.
 */
export const FULL_CREDIT_FACTOR = 0.25;
/** Live feedback (sparkles, solid ink) while the finger earns at least ~2/3 credit. */
export const ON_PATH_FACTOR = 0.5;
export const COVERAGE_WEIGHT = 0.6;
export const PRECISION_WEIGHT = 0.4;
export const PASS_ACCURACY = 0.6;
export const STAR_THRESHOLDS = [0.6, 0.75, 0.9] as const;

export interface StrokeScore {
  /** Mean credit of target points (how much of the pattern was traced). */
  coverage: number;
  /** Mean credit of player points (how closely the ink stayed on the pattern). */
  precision: number;
  score: number;
}

/** Credit for one point at distance d: 1 up to `full`, linear down to 0 at `tol`. */
export function pointCredit(d: number, tol: number): number {
  const full = FULL_CREDIT_FACTOR * tol;
  if (d <= full) return 1;
  if (d >= tol) return 0;
  return (tol - d) / (tol - full);
}

function nearestDist(p: Point, to: readonly Point[]): number {
  let best = Infinity;
  for (const q of to) {
    const d = dist2(p, q);
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Mean credit of the points in `from`, measured against the path `to`. */
function meanCredit(from: readonly Point[], to: readonly Point[], tol: number): number {
  if (from.length === 0) return 0;
  let sum = 0;
  for (const p of from) sum += pointCredit(nearestDist(p, to), tol);
  return sum / from.length;
}

/** Average distance (px) of the player's ink from the target: a tuning metric. */
export function meanErrorPx(target: Polyline, player: Polyline): number {
  const T = resample(target, RESAMPLE_STEP);
  const P = resample(player, RESAMPLE_STEP);
  if (P.length === 0 || T.length === 0) return 0;
  let sum = 0;
  for (const p of P) sum += nearestDist(p, T);
  return sum / P.length;
}

export function scoreStroke(target: Polyline, player: Polyline, tolerance: number): StrokeScore {
  const T = resample(target, RESAMPLE_STEP);
  const P = resample(player, RESAMPLE_STEP);
  if (P.length === 0 || T.length === 0) return { coverage: 0, precision: 0, score: 0 };
  const coverage = meanCredit(T, P, tolerance);
  const precision = meanCredit(P, T, tolerance);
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
