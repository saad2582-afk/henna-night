// Saved progress (best stars per level, bonus unlock) and the ad cadence rule.
import type { Storage } from '../storage/storage.ts';
import { BONUS_AFTER_LEVEL, BONUS_LEVEL_ID, LEVEL_COUNT } from './levels.ts';

const KEY = 'henna-night.progress.v1';

export interface ProgressData {
  bestStars: Record<number, number>;
  bonusUnlocked: boolean;
}

export class Progress {
  private data: ProgressData = { bestStars: {}, bonusUnlocked: false };
  private readonly storage: Storage;

  constructor(storage: Storage) {
    this.storage = storage;
  }

  async load(): Promise<void> {
    const raw = await this.storage.get(KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<ProgressData>;
      this.data = { bestStars: parsed.bestStars ?? {}, bonusUnlocked: !!parsed.bonusUnlocked };
    } catch {
      /* corrupt save: start fresh */
    }
  }

  private save(): Promise<void> {
    return this.storage.set(KEY, JSON.stringify(this.data));
  }

  stars(id: number): number {
    return this.data.bestStars[id] ?? 0;
  }

  isUnlocked(id: number): boolean {
    if (id === BONUS_LEVEL_ID) return this.data.bonusUnlocked;
    if (id < 1 || id > LEVEL_COUNT) return false;
    return id === 1 || this.stars(id - 1) > 0;
  }

  /** Stars across the journey levels and the bonus. */
  totalStars(): number {
    let n = 0;
    for (const v of Object.values(this.data.bestStars)) n += v;
    return n;
  }

  /** Journey levels passed so far. */
  levelsPassed(): number {
    let n = 0;
    for (let id = 1; id <= LEVEL_COUNT; id++) if (this.stars(id) > 0) n++;
    return n;
  }

  /** The first journey level not passed yet, or null when all are done. */
  nextLevel(): number | null {
    for (let id = 1; id <= LEVEL_COUNT; id++) if (this.stars(id) === 0) return id;
    return null;
  }

  /** The bonus is offered (behind a rewarded ad) once level 10 is passed. */
  isBonusOffered(): boolean {
    return this.stars(BONUS_AFTER_LEVEL) > 0;
  }

  get bonusUnlocked(): boolean {
    return this.data.bonusUnlocked;
  }

  async recordPass(id: number, stars: number): Promise<void> {
    if (stars > this.stars(id)) this.data.bestStars[id] = stars;
    await this.save();
  }

  async unlockBonus(): Promise<void> {
    this.data.bonusUnlocked = true;
    await this.save();
  }
}

/**
 * Interstitial after the result card's "Next": every 2nd completed level from
 * level 4 (4, 6, 8, …). Never in the first 3 levels and never after a fail
 * (the result card, and so "Next", only exists after a pass).
 */
export function shouldShowInterstitial(completedLevelId: number): boolean {
  return completedLevelId >= 4 && completedLevelId <= LEVEL_COUNT && completedLevelId % 2 === 0;
}
