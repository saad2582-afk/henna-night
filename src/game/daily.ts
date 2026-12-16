// Designs made on the device with the same seeded generator that built the 30
// journey levels: one new "daily design" per calendar day (the same for every
// player in a band), and an endless run of designs after the journey.
import { BANDS } from '../../tools/pattern-gen/bands.ts';
import type { StyleName } from '../../tools/pattern-gen/compose.ts';
import { generateLevel } from '../../tools/pattern-gen/generator.ts';
import { getLevel, type Band, type Level } from './levels.ts';

export const ENDLESS_ID_BASE = 1000;
const DAILY_SEED = 77_000_000;
const ENDLESS_SEED = 55_000_000;
/** Tolerances a little kinder than each band's end, so generated designs feel fair. */
const TOLERANCE: Record<Band, number> = { easy: 24, medium: 18, hard: 13 };
/** Endless rhythm: mostly medium and hard, with an easy breather. */
const ENDLESS_BANDS: Band[] = ['medium', 'hard', 'medium', 'hard', 'easy'];

const cache = new Map<string, Level>();

function generate(key: string, id: number, band: Band, seed: number, n: number): Level {
  const hit = cache.get(key);
  if (hit) return hit;
  const spec = BANDS[band];
  const style: StyleName = spec.styles[n % spec.styles.length];
  const main = style === 'free' ? spec.mainMotifs[n % spec.mainMotifs.length] : undefined;
  let level: Level | undefined;
  for (let k = 0; k < 4 && !level; k++) {
    try {
      level = { ...generateLevel(band, seed + k * 7919, { tolerance: TOLERANCE[band], style, main }), id };
    } catch {
      /* no valid design for this seed: try the next one */
    }
  }
  // Last resort (never seen in testing): replay a journey level of the band.
  if (!level) level = { ...getLevel((n % 10) + spec.levels[0])!, id };
  cache.set(key, level);
  return level;
}

/** Number id for a day (YYYY-MM-DD → YYYYMMDD). */
export function dailyId(day: string): number {
  return Number(day.replaceAll('-', ''));
}

/** The daily design's band follows the player's place in the journey. */
export function dailyBand(levelsPassed: number): Band {
  if (levelsPassed < 8) return 'easy';
  if (levelsPassed < 20) return 'medium';
  return 'hard';
}

export function dailyLevel(day: string, band: Band): Level {
  const id = dailyId(day);
  return generate(`d:${day}:${band}`, id, band, DAILY_SEED + id * 3 + ['easy', 'medium', 'hard'].indexOf(band), id);
}

/** The n-th endless design (0-based). */
export function endlessLevel(n: number): Level {
  const band = ENDLESS_BANDS[n % ENDLESS_BANDS.length];
  return generate(`e:${n}`, ENDLESS_ID_BASE + n, band, ENDLESS_SEED + n * 101, n);
}

export function isEndlessId(id: number): boolean {
  return id >= ENDLESS_ID_BASE && id < 10_000_000;
}

export function isDailyId(id: number): boolean {
  return id >= 10_000_000;
}

