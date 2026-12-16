import { describe, expect, it } from 'vitest';
import { deriveSeed, gaussian, mulberry32 } from './rng.ts';

describe('mulberry32', () => {
  it('gives the same sequence for the same seed', () => {
    const a = mulberry32(1448);
    const b = mulberry32(1448);
    for (let i = 0; i < 1000; i++) expect(a()).toBe(b());
  });

  it('gives different sequences for different seeds', () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    const same = Array.from({ length: 20 }, () => a() === b()).filter(Boolean).length;
    expect(same).toBeLessThan(2);
  });

  it('stays in [0, 1) and looks uniform', () => {
    const r = mulberry32(42);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 20000).toBeCloseTo(0.5, 1);
  });

  it('known first value (guards against accidental algorithm changes)', () => {
    expect(mulberry32(1448)()).toMatchInlineSnapshot(`0.6525117822457105`);
  });

  it('gaussian has mean ≈ 0 and sd ≈ 1', () => {
    const r = mulberry32(7);
    const xs = Array.from({ length: 20000 }, () => gaussian(r));
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
    expect(Math.abs(mean)).toBeLessThan(0.05);
    expect(sd).toBeCloseTo(1, 1);
  });

  it('deriveSeed is deterministic and spreads', () => {
    expect(deriveSeed(1448, 3)).toBe(deriveSeed(1448, 3));
    expect(deriveSeed(1448, 3)).not.toBe(deriveSeed(1448, 4));
  });
});
