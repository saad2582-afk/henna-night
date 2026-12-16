// The "come back tomorrow" layer: daily streak, daily gift, free hints, the
// chosen ink, personal bests, and stars earned outside the 30 journey levels.
// Pure logic over the Storage interface (days are passed in), so it is unit-tested.
import type { Storage } from '../storage/storage.ts';

const KEY = 'henna-night.meta.v1';

/** Free hints handed out by the daily gift over a 7-day cycle. */
export const GIFT_HINTS = [1, 1, 2, 1, 2, 2, 3] as const;
export const STARTING_HINTS = 3;

export interface MetaData {
  streak: number;
  bestStreak: number;
  /** Last day (YYYY-MM-DD) on which a design was completed. */
  lastPlayDay: string | null;
  giftDay: string | null;
  /** Gifts claimed so far (position in the 7-day cycle = giftCount % 7). */
  giftCount: number;
  hints: number;
  ink: string;
  /** Stars from daily and endless designs (added to the journey's stars). */
  extraStars: number;
  /** Endless designs completed. */
  endless: number;
  dailyDay: string | null;
  dailyStars: number;
  bestPct: Record<string, number>;
  perfectStrokes: number;
}

const FRESH: MetaData = {
  streak: 0,
  bestStreak: 0,
  lastPlayDay: null,
  giftDay: null,
  giftCount: 0,
  hints: STARTING_HINTS,
  ink: 'classic',
  extraStars: 0,
  endless: 0,
  dailyDay: null,
  dailyStars: 0,
  bestPct: {},
  perfectStrokes: 0,
};

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Whole days from day a to day b (b − a). */
export function dayDiff(a: string, b: string): number {
  const ms = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

/** Milliseconds until the next local midnight (when the daily design changes). */
export function msToNextDay(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return next.getTime() - now.getTime();
}

export class Meta {
  private data: MetaData = { ...FRESH, bestPct: {} };
  private readonly storage: Storage;

  constructor(storage: Storage) {
    this.storage = storage;
  }

  async load(): Promise<void> {
    const raw = await this.storage.get(KEY);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as Partial<MetaData>;
      this.data = { ...FRESH, ...parsed, bestPct: { ...(parsed.bestPct ?? {}) } };
    } catch {
      /* corrupt save: start fresh */
    }
  }

  private save(): Promise<void> {
    return this.storage.set(KEY, JSON.stringify(this.data));
  }

  // ------------------------------------------------------------- streak

  /** The live streak: it lapses once a whole day is missed. */
  streak(today: string): number {
    const last = this.data.lastPlayDay;
    if (!last) return 0;
    return dayDiff(last, today) <= 1 ? this.data.streak : 0;
  }

  get bestStreak(): number {
    return this.data.bestStreak;
  }

  playedToday(today: string): boolean {
    return this.data.lastPlayDay === today;
  }

  /** Call when a design is completed. Returns the streak and whether today extended it. */
  async recordPlay(today: string): Promise<{ streak: number; extended: boolean }> {
    const last = this.data.lastPlayDay;
    if (last === today) return { streak: this.data.streak, extended: false };
    this.data.streak = last && dayDiff(last, today) === 1 ? this.data.streak + 1 : 1;
    this.data.bestStreak = Math.max(this.data.bestStreak, this.data.streak);
    this.data.lastPlayDay = today;
    await this.save();
    return { streak: this.data.streak, extended: true };
  }

  // ------------------------------------------------------------- gift + hints

  giftAvailable(today: string): boolean {
    return this.data.giftDay !== today;
  }

  /** Hints the next gift will give. */
  get nextGift(): number {
    return GIFT_HINTS[this.data.giftCount % GIFT_HINTS.length];
  }

  /** 1-based position in the 7-day gift cycle. */
  get giftStep(): number {
    return (this.data.giftCount % GIFT_HINTS.length) + 1;
  }

  /** Claims today's gift; returns the hints given (0 if already claimed). */
  async claimGift(today: string): Promise<number> {
    if (!this.giftAvailable(today)) return 0;
    const n = this.nextGift;
    this.data.hints += n;
    this.data.giftDay = today;
    this.data.giftCount++;
    await this.save();
    return n;
  }

  get hints(): number {
    return this.data.hints;
  }

  /** Spends one free hint; false if there are none. */
  async useHint(): Promise<boolean> {
    if (this.data.hints <= 0) return false;
    this.data.hints--;
    await this.save();
    return true;
  }

  // ------------------------------------------------------------- ink

  get ink(): string {
    return this.data.ink;
  }

  async setInk(id: string): Promise<void> {
    this.data.ink = id;
    await this.save();
  }

  // ------------------------------------------------------------- stars + bests

  get extraStars(): number {
    return this.data.extraStars;
  }

  get endless(): number {
    return this.data.endless;
  }

  dailyStars(today: string): number {
    return this.data.dailyDay === today ? this.data.dailyStars : 0;
  }

  /** Records today's daily design; only an improvement adds stars. Returns stars gained. */
  async recordDaily(today: string, stars: number): Promise<number> {
    const before = this.dailyStars(today);
    const gained = Math.max(0, stars - before);
    this.data.dailyDay = today;
    this.data.dailyStars = Math.max(before, stars);
    this.data.extraStars += gained;
    await this.save();
    return gained;
  }

  /** Records a completed endless design and moves on to the next one. */
  async recordEndless(stars: number): Promise<void> {
    this.data.endless++;
    this.data.extraStars += stars;
    await this.save();
  }

  bestPct(id: string | number): number {
    return this.data.bestPct[String(id)] ?? 0;
  }

  /** Stores a result; returns true when it beats an earlier result for this design. */
  async recordPct(id: string | number, pct: number): Promise<boolean> {
    const prev = this.data.bestPct[String(id)];
    if (prev !== undefined && pct <= prev) return false;
    this.data.bestPct[String(id)] = pct;
    await this.save();
    return prev !== undefined;
  }

  get perfectStrokes(): number {
    return this.data.perfectStrokes;
  }

  async addPerfectStrokes(n: number): Promise<void> {
    if (n <= 0) return;
    this.data.perfectStrokes += n;
    await this.save();
  }
}
