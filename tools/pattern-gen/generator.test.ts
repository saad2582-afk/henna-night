import { describe, expect, it } from 'vitest';
import levelsFile from '../../src/content/levels.json';
import { REGION_ORDER } from '../../src/content/hand.ts';
import { BANDS, ONBOARDING_LEVELS, toleranceForLevel } from './bands.ts';
import { difficulty } from './difficulty.ts';
import { bandMeans, DEFAULT_SEED, generateAll, generateLevel, looksAlike, mainRotation, toJson } from './generator.ts';
import { mulberry32 } from './rng.ts';
import type { LevelsFile } from './types.ts';
import { validateLevel } from './validator.ts';

const shipped = levelsFile as unknown as LevelsFile;

describe('generator', () => {
  it('same seed → same level', () => {
    expect(generateLevel('medium', 1234)).toEqual(generateLevel('medium', 1234));
  });

  it('different seeds → different levels', () => {
    expect(generateLevel('easy', 1)).not.toEqual(generateLevel('easy', 2));
  });

  it('shipped levels.json is exactly what `npm run gen` produces (not stale)', () => {
    expect(JSON.parse(toJson(generateAll(DEFAULT_SEED)))).toEqual(shipped);
  }, 30_000);
});

describe('mainRotation', () => {
  it('never repeats a motif next to itself and uses each motif evenly', () => {
    const r = mainRotation(mulberry32(3), ['a', 'b', 'c'] as never[], 10);
    for (let i = 1; i < r.length; i++) expect(r[i]).not.toBe(r[i - 1]);
    const counts = r.reduce<Record<string, number>>((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {});
    expect(Math.max(...Object.values(counts)) - Math.min(...Object.values(counts))).toBeLessThanOrEqual(1);
  });
});

describe('tolerance schedule', () => {
  it('holds 28 for onboarding, then tightens to 11 by level 30', () => {
    const t = Array.from({ length: 30 }, (_, i) => toleranceForLevel(i + 1));
    expect(t.slice(0, 3)).toEqual([28, 28, 28]);
    expect(t[29]).toBe(11);
    for (let i = 1; i < 30; i++) expect(t[i]).toBeLessThanOrEqual(t[i - 1]);
  });
});

describe('shipped levels.json', () => {
  const levels = shipped.levels;

  it('has 30 levels with ids 1–30 in three bands', () => {
    expect(shipped.version).toBe(1);
    expect(shipped.seed).toBe(DEFAULT_SEED);
    expect(levels.map((l) => l.id)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    for (const l of levels) {
      const spec = BANDS[l.band];
      expect(l.id).toBeGreaterThanOrEqual(spec.levels[0]);
      expect(l.id).toBeLessThanOrEqual(spec.levels[1]);
      expect(l.tolerance).toBeLessThanOrEqual(spec.tolerance);
      expect(l.tolerance).toBeGreaterThanOrEqual(spec.toleranceEnd);
    }
  });

  it('keeps the onboarding levels at the full easy tolerance', () => {
    for (const l of levels.slice(0, ONBOARDING_LEVELS)) expect(l.tolerance).toBe(BANDS.easy.tolerance);
  });

  it('every level (and the bonus) passes every validator rule', () => {
    for (const l of [...levels, shipped.bonus]) expect(validateLevel(l), `level ${l.id}`).toEqual([]);
  });

  it('only whole-number coordinates', () => {
    for (const l of levels) for (const s of l.strokes) for (const p of s.points) expect(p.every(Number.isInteger)).toBe(true);
  });

  it('orders strokes palm → fingers left to right → wrist', () => {
    for (const l of levels) {
      const idx = l.strokes.map((s) => REGION_ORDER.indexOf(s.region));
      expect(idx).toEqual([...idx].sort((a, b) => a - b));
    }
  });

  it('stores the §5.4 difficulty of each level', () => {
    for (const l of levels) expect(l.difficulty).toBeCloseTo(difficulty(l), 0);
  });

  it('sorts each band by ascending difficulty and band means strictly rise', () => {
    for (const b of ['easy', 'medium', 'hard'] as const) {
      const ds = levels.filter((l) => l.band === b).map((l) => l.difficulty);
      expect(ds).toEqual([...ds].sort((a, c) => a - c));
    }
    const m = bandMeans(levels);
    expect(m.easy).toBeLessThan(m.medium);
    expect(m.medium).toBeLessThan(m.hard);
  });

  it('neighbouring levels never look alike (same style, or same main motif / motif set)', () => {
    for (let i = 1; i < levels.length; i++) {
      if (levels[i].band !== levels[i - 1].band) continue;
      expect(looksAlike(levels[i], levels[i - 1]), `levels ${i} and ${i + 1}`).toBe(false);
    }
  });

  it('each band uses a variety of motifs', () => {
    for (const b of ['easy', 'medium', 'hard'] as const) {
      const ls = levels.filter((l) => l.band === b);
      // Distinct looks: design style + main motif.
      expect(new Set(ls.map((l) => `${l.style}/${l.motifs[0]}`)).size).toBeGreaterThanOrEqual(6);
      expect(new Set(ls.map((l) => l.style)).size).toBeGreaterThanOrEqual(BANDS[b].styles.filter((x, i, a) => a.indexOf(x) === i).length);
      expect(new Set(ls.flatMap((l) => l.motifs)).size).toBeGreaterThanOrEqual(Math.min(8, BANDS[b].motifs.length));
    }
  });

  it('bonus level is a medium level generated from seed + 999', () => {
    expect(shipped.bonus.band).toBe('medium');
    expect({ ...generateLevel('medium', DEFAULT_SEED + 999), id: shipped.bonus.id }).toEqual(shipped.bonus);
  });
});
