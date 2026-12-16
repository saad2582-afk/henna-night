import { describe, expect, it } from 'vitest';
import type { Point } from './geometry.ts';
import { accuracyPercent, FULL_CREDIT_FACTOR, isPass, levelAccuracy, pointCredit, scoreStroke, starsFor } from './scoring.ts';

const line = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y1],
];
const curve: Point[] = Array.from({ length: 80 }, (_, i) => [200 + i * 5, 600 + 60 * Math.sin(i / 9)] as Point);

describe('scoreStroke', () => {
  it('scores an empty player stroke as 0', () => {
    expect(scoreStroke(curve, [], 28)).toEqual({ coverage: 0, precision: 0, score: 0 });
  });

  it('scores a perfect trace as 100%', () => {
    const s = scoreStroke(curve, curve, 20);
    expect(s.coverage).toBe(1);
    expect(s.precision).toBe(1);
    expect(s.score).toBe(1);
  });

  it('scores a trace shifted by 2 × tolerance as ≈ 0%', () => {
    for (const tol of [28, 20, 14]) {
      const target = line(100, 500, 600, 500);
      const shifted = line(100, 500 + 2 * tol, 600, 500 + 2 * tol);
      expect(scoreStroke(target, shifted, tol).score).toBeLessThan(0.02);
    }
  });

  it('weights coverage 0.6 and precision 0.4', () => {
    // Player traces only the first half exactly: precision 1, coverage ≈ 0.5.
    const target = line(0, 0, 600, 0);
    const half = line(0, 0, 300, 0);
    const s = scoreStroke(target, half, 20);
    expect(s.precision).toBe(1);
    expect(s.coverage).toBeGreaterThan(0.5);
    expect(s.coverage).toBeLessThan(0.55);
    expect(s.score).toBeCloseTo(0.6 * s.coverage + 0.4, 10);
  });

  it('a trace far longer than the target loses precision, not coverage', () => {
    const target = line(0, 0, 300, 0);
    const long = line(0, 0, 900, 0);
    const s = scoreStroke(target, long, 20);
    expect(s.coverage).toBe(1);
    expect(s.precision).toBeLessThan(0.4);
  });

  it('a single-point tap near the start scores almost nothing', () => {
    expect(scoreStroke(curve, [curve[0]], 28).score).toBeLessThan(0.45);
  });
});

describe('graded credit', () => {
  it('is full near the line, falls linearly, and is zero at the tolerance', () => {
    const tol = 20;
    expect(pointCredit(0, tol)).toBe(1);
    expect(pointCredit(FULL_CREDIT_FACTOR * tol, tol)).toBe(1);
    expect(pointCredit(tol, tol)).toBe(0);
    expect(pointCredit(tol * 2, tol)).toBe(0);
    const mid = (FULL_CREDIT_FACTOR * tol + tol) / 2;
    expect(pointCredit(mid, tol)).toBeCloseTo(0.5, 10);
  });

  it('a trace offset by half the tolerance scores well below 100%', () => {
    const target = line(100, 500, 600, 500);
    const s = scoreStroke(target, line(100, 510, 600, 510), 20).score;
    expect(s).toBeGreaterThan(0.6);
    expect(s).toBeLessThan(0.75);
  });
});

describe('levelAccuracy', () => {
  it('weights stroke scores by target length', () => {
    const short = line(0, 0, 100, 0);
    const long = line(0, 0, 300, 0);
    expect(levelAccuracy([short, long], [1, 0])).toBeCloseTo(0.25, 10);
    expect(levelAccuracy([short, long], [0, 1])).toBeCloseTo(0.75, 10);
  });

  it('is 0 for no strokes', () => {
    expect(levelAccuracy([], [])).toBe(0);
  });
});

describe('stars and pass', () => {
  it('maps accuracy to stars at 60 / 75 / 90%', () => {
    expect(starsFor(0.59)).toBe(0);
    expect(starsFor(0.6)).toBe(1);
    expect(starsFor(0.749)).toBe(2); // displays as 75%
    expect(starsFor(0.74)).toBe(1);
    expect(starsFor(0.9)).toBe(3);
    expect(starsFor(1)).toBe(3);
  });

  it('passes at ≥ 60% as displayed', () => {
    expect(isPass(0.594)).toBe(false);
    expect(isPass(0.596)).toBe(true);
    expect(accuracyPercent(0.856)).toBe(86);
  });
});
