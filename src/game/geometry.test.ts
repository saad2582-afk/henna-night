import { describe, expect, it } from 'vitest';
import { dist, insideMargin, polylineLength, resample, totalTurningAngle, type Point } from './geometry.ts';

describe('geometry', () => {
  it('resamples at even spacing', () => {
    const r = resample(
      [
        [0, 0],
        [60, 0],
        [60, 30],
      ],
      6,
    );
    expect(r.length).toBe(16);
    for (let i = 1; i < r.length; i++) expect(dist(r[i - 1], r[i])).toBeLessThanOrEqual(6 + 1e-9);
    expect(r[r.length - 1]).toEqual([60, 30]);
  });

  it('resample of one point is that point', () => {
    expect(resample([[5, 5]], 6)).toEqual([[5, 5]]);
    expect(resample([], 6)).toEqual([]);
  });

  it('measures length and turning', () => {
    const sq: Point[] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];
    expect(polylineLength(sq)).toBe(40);
    expect(totalTurningAngle(sq)).toBeCloseTo((3 * Math.PI) / 2, 10);
  });

  it('signed margin is positive inside and negative outside', () => {
    const box: Point[] = [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ];
    expect(insideMargin([50, 50], box)).toBe(50);
    expect(insideMargin([10, 50], box)).toBe(10);
    expect(insideMargin([-5, 50], box)).toBe(-5);
  });
});
