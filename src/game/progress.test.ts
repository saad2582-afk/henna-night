import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../storage/storage.ts';
import { BONUS_LEVEL_ID } from './levels.ts';
import { Progress, shouldShowInterstitial } from './progress.ts';

describe('progress', () => {
  it('unlocks a level when the previous one is passed, keeps best stars, and persists', async () => {
    const storage = new MemoryStorage();
    const p = new Progress(storage);
    expect(p.isUnlocked(1)).toBe(true);
    expect(p.isUnlocked(2)).toBe(false);
    await p.recordPass(1, 2);
    await p.recordPass(1, 1);
    expect(p.stars(1)).toBe(2);
    expect(p.isUnlocked(2)).toBe(true);
    const again = new Progress(storage);
    await again.load();
    expect(again.stars(1)).toBe(2);
  });

  it('offers the bonus after level 10 and unlocks it', async () => {
    const p = new Progress(new MemoryStorage());
    expect(p.isBonusOffered()).toBe(false);
    await p.recordPass(10, 1);
    expect(p.isBonusOffered()).toBe(true);
    expect(p.isUnlocked(BONUS_LEVEL_ID)).toBe(false);
    await p.unlockBonus();
    expect(p.isUnlocked(BONUS_LEVEL_ID)).toBe(true);
  });

  it('shows an interstitial on every 2nd completed level from level 4', () => {
    const shown = Array.from({ length: 30 }, (_, i) => i + 1).filter(shouldShowInterstitial);
    expect(shown).toEqual([4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30]);
  });
});
