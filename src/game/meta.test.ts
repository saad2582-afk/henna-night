import { describe, expect, it } from 'vitest';
import { MemoryStorage } from '../storage/storage.ts';
import { INKS, newlyUnlocked, nextInk } from './inks.ts';
import { dayDiff, dayKey, GIFT_HINTS, Meta, msToNextDay, STARTING_HINTS } from './meta.ts';

describe('days', () => {
  it('formats local days and counts the days between them', () => {
    expect(dayKey(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dayDiff('2026-02-28', '2026-03-01')).toBe(1);
    expect(dayDiff('2026-12-31', '2027-01-01')).toBe(1);
    expect(dayDiff('2026-03-10', '2026-03-10')).toBe(0);
  });

  it('counts down to local midnight', () => {
    expect(msToNextDay(new Date(2026, 5, 1, 23, 0, 0))).toBe(3_600_000);
  });
});

describe('streak', () => {
  it('grows on consecutive days, ignores repeat plays, and restarts after a missed day', async () => {
    const m = new Meta(new MemoryStorage());
    expect(m.streak('2026-05-01')).toBe(0);
    expect(await m.recordPlay('2026-05-01')).toEqual({ streak: 1, extended: true });
    expect(await m.recordPlay('2026-05-01')).toEqual({ streak: 1, extended: false });
    expect(await m.recordPlay('2026-05-02')).toEqual({ streak: 2, extended: true });
    expect(m.streak('2026-05-03')).toBe(2); // still alive until the day ends
    expect(m.streak('2026-05-04')).toBe(0); // a whole day missed
    expect(await m.recordPlay('2026-05-05')).toEqual({ streak: 1, extended: true });
    expect(m.bestStreak).toBe(2);
  });
});

describe('gift and hints', () => {
  it('gives one gift a day through the 7-day cycle and persists', async () => {
    const storage = new MemoryStorage();
    const m = new Meta(storage);
    expect(m.hints).toBe(STARTING_HINTS);
    let total = STARTING_HINTS;
    for (let d = 1; d <= 8; d++) {
      const day = `2026-05-0${d}`;
      expect(m.giftAvailable(day)).toBe(true);
      expect(m.giftStep).toBe(((d - 1) % 7) + 1);
      const n = await m.claimGift(day);
      expect(n).toBe(GIFT_HINTS[(d - 1) % 7]);
      expect(await m.claimGift(day)).toBe(0);
      total += n;
    }
    expect(m.hints).toBe(total);
    const again = new Meta(storage);
    await again.load();
    expect(again.hints).toBe(total);
  });

  it('spends hints until none are left', async () => {
    const m = new Meta(new MemoryStorage());
    for (let i = 0; i < STARTING_HINTS; i++) expect(await m.useHint()).toBe(true);
    expect(await m.useHint()).toBe(false);
    expect(m.hints).toBe(0);
  });
});

describe('stars and bests', () => {
  it('daily stars count once per day, by improvement', async () => {
    const m = new Meta(new MemoryStorage());
    expect(await m.recordDaily('2026-05-01', 2)).toBe(2);
    expect(await m.recordDaily('2026-05-01', 1)).toBe(0);
    expect(await m.recordDaily('2026-05-01', 3)).toBe(1);
    expect(m.dailyStars('2026-05-02')).toBe(0);
    expect(await m.recordDaily('2026-05-02', 1)).toBe(1);
    expect(m.extraStars).toBe(4);
  });

  it('endless designs advance and add stars', async () => {
    const m = new Meta(new MemoryStorage());
    await m.recordEndless(3);
    await m.recordEndless(2);
    expect(m.endless).toBe(2);
    expect(m.extraStars).toBe(5);
  });

  it('reports a new best only when an earlier result is beaten', async () => {
    const m = new Meta(new MemoryStorage());
    expect(await m.recordPct(4, 70)).toBe(false);
    expect(await m.recordPct(4, 65)).toBe(false);
    expect(await m.recordPct(4, 82)).toBe(true);
    expect(m.bestPct(4)).toBe(82);
  });
});

describe('inks', () => {
  it('unlock in rising star order, starting with a free one', () => {
    expect(INKS[0].stars).toBe(0);
    for (let i = 1; i < INKS.length; i++) expect(INKS[i].stars).toBeGreaterThan(INKS[i - 1].stars);
  });

  it('finds the next ink and the inks just unlocked', () => {
    expect(nextInk(0)?.id).toBe(INKS[1].id);
    expect(nextInk(10_000)).toBeNull();
    expect(newlyUnlocked(5, 6).map((i) => i.id)).toEqual([INKS[1].id]);
    expect(newlyUnlocked(6, 8)).toEqual([]);
  });
});
