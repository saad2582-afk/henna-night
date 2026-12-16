import { describe, expect, it } from 'vitest';
import { validateLevel } from '../../tools/pattern-gen/validator.ts';
import type { LevelData } from '../../tools/pattern-gen/types.ts';
import { dailyBand, dailyId, dailyLevel, endlessLevel, isDailyId, isEndlessId } from './daily.ts';
import { BONUS_LEVEL_ID } from './levels.ts';

describe('generated designs', () => {
  it('daily designs are deterministic per day and differ between days', () => {
    const a = dailyLevel('2026-12-16', 'medium');
    const b = dailyLevel('2026-12-17', 'medium');
    expect(a.id).toBe(20261216);
    expect(JSON.stringify(dailyLevel('2026-12-16', 'medium'))).toBe(JSON.stringify(a));
    expect(JSON.stringify(a.strokes)).not.toBe(JSON.stringify(b.strokes));
  });

  it('a month of daily designs in every band passes the level validator', () => {
    for (const band of ['easy', 'medium', 'hard'] as const) {
      for (let d = 1; d <= 30; d++) {
        const level = dailyLevel(`2027-04-${String(d).padStart(2, '0')}`, band);
        expect(level.band).toBe(band);
        expect(validateLevel(level as LevelData), `${band} day ${d}`).toEqual([]);
      }
    }
  });

  it('the first 40 endless designs are valid and neighbours differ', () => {
    let prev = '';
    for (let n = 0; n < 40; n++) {
      const level = endlessLevel(n);
      expect(validateLevel(level as LevelData), `endless ${n}`).toEqual([]);
      const sig = JSON.stringify(level.strokes);
      expect(sig).not.toBe(prev);
      prev = sig;
    }
  });

  it('ids never collide with journey or bonus ids', () => {
    expect(isDailyId(dailyId('2026-01-01'))).toBe(true);
    expect(isEndlessId(endlessLevel(0).id)).toBe(true);
    expect(isEndlessId(BONUS_LEVEL_ID)).toBe(false);
    expect(isDailyId(endlessLevel(500).id)).toBe(false);
  });

  it('the daily band follows journey progress', () => {
    expect(dailyBand(0)).toBe('easy');
    expect(dailyBand(12)).toBe('medium');
    expect(dailyBand(30)).toBe('hard');
  });
});
