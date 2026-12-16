import { describe, expect, it } from 'vitest';
import levelsFile from '../../src/content/levels.json';
import { dist, type Point } from '../../src/game/geometry.ts';
import { botTrace, CAREFUL_SIGMA, runBots, SLOPPY_SIGMA } from './bots.ts';
import { mulberry32 } from './rng.ts';
import type { LevelsFile } from './types.ts';

const file = levelsFile as unknown as LevelsFile;
const all = [...file.levels, file.bonus];

describe('bots', () => {
  it('bot runs are deterministic per level', () => {
    expect(runBots(all[0])).toEqual(runBots(all[0]));
  });

  it('every bot touch starts on the start dot (within 2 × tolerance)', () => {
    const rng = mulberry32(9);
    for (const l of all) {
      for (const s of l.strokes) {
        const t = botTrace(s.points, SLOPPY_SIGMA * l.tolerance, rng);
        expect(dist(t[0], s.points[0] as Point)).toBeLessThan(2 * l.tolerance);
      }
    }
  });

  it('careful bot wobble is small, sloppy wobble is large', () => {
    const target: Point[] = [
      [100, 500],
      [900, 500],
    ];
    const dev = (sig: number) => {
      const t = botTrace(target, sig, mulberry32(3));
      return Math.sqrt(t.reduce((a, p) => a + (p[1] - 500) ** 2, 0) / t.length);
    };
    expect(dev(CAREFUL_SIGMA * 20)).toBeLessThan(10);
    expect(dev(SLOPPY_SIGMA * 20)).toBeGreaterThan(20);
  });

  it.each(all.map((l) => [l.id, l] as const))('level %i: careful bot ≥ 90%%, sloppy bot < 60%%', (_id, level) => {
    const { careful, sloppy } = runBots(level);
    expect(careful).toBeGreaterThanOrEqual(0.9);
    expect(sloppy).toBeLessThan(0.6);
  });
});
