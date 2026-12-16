// Pointer input processing: point thinning and 3-point moving-average smoothing.
import { dist, type Point } from './geometry.ts';

export const MIN_POINT_SPACING = 4;

/**
 * Collects one stroke. Raw points closer than 4 px to the previous kept point are
 * dropped; the kept points are smoothed with a centred 3-point moving average.
 * The newest point has no right neighbour yet, so the live path ends on the raw
 * finger position (no visible lag).
 */
export class StrokeRecorder {
  private raw: Point[] = [];

  begin(p: Point): void {
    this.raw = [p];
  }

  /** Returns true if the point was kept. */
  add(p: Point): boolean {
    const last = this.raw[this.raw.length - 1];
    if (last && dist(last, p) < MIN_POINT_SPACING) return false;
    this.raw.push(p);
    return true;
  }

  get rawPoints(): readonly Point[] {
    return this.raw;
  }

  /** Smoothed polyline: endpoints kept, interior points averaged with their neighbours. */
  smoothed(): Point[] {
    return smooth3(this.raw);
  }
}

export function smooth3(pts: readonly Point[]): Point[] {
  if (pts.length < 3) return pts.map((p) => [p[0], p[1]] as Point);
  const out: Point[] = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length - 1; i++) {
    out.push([(pts[i - 1][0] + pts[i][0] + pts[i + 1][0]) / 3, (pts[i - 1][1] + pts[i][1] + pts[i + 1][1]) / 3]);
  }
  const last = pts[pts.length - 1];
  out.push([last[0], last[1]]);
  return out;
}
