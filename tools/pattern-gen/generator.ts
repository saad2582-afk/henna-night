// Level generator (§5.2): seeded, deterministic, validated.
import { REGION_ORDER, REGIONS, type RegionName } from '../../src/content/hand.ts';
import { resample, type Point } from '../../src/game/geometry.ts';
import { BAND_ORDER, BANDS, bandForLevel, difficultyWindowForLevel, toleranceForLevel, type BandSpec } from './bands.ts';
import { difficulty } from './difficulty.ts';
import { MOTIF_REGIONS, MOTIFS, type MotifName, type Stroke } from './motifs.ts';
import { deriveSeed, mulberry32, pick, randInt, type Rng } from './rng.ts';
import type { Band, LevelData, LevelsFile, StrokeData } from './types.ts';
import { validateLevel, type Failure } from './validator.ts';

export const DEFAULT_SEED = 1448;
export const MAX_TRIES = 50;
export const LEVEL_COUNT = 30;
/** Spacing of exported points along each stroke. */
export const EXPORT_STEP = 6;
export const BONUS_SEED_OFFSET = 999;
export const BONUS_ID = 100;

interface Placed {
  motif: MotifName;
  region: RegionName;
  strokes: Stroke[];
}

/** Round to whole pixels on an even spacing, dropping repeated points. */
export function exportPoints(pts: Stroke): Point[] {
  const out: Point[] = [];
  for (const [x, y] of resample(pts, EXPORT_STEP)) {
    const p: Point = [Math.round(x), Math.round(y)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
}

/** One unvalidated attempt at a level for a band. Returns null when the motifs did not add up. */
export function composeLevel(rng: Rng, spec: BandSpec, tolerance = spec.tolerance): Placed[] | null {
  const [lo, hi] = spec.strokes;
  const target = randInt(rng, lo, hi);
  const used = new Set<RegionName>();
  const placed: Placed[] = [];
  let count = 0;
  for (let guard = 0; count < target && guard < 40; guard++) {
    // The first motif showcases the band: its new motifs (medium/hard), or a palm
    // motif half the time (easy) so early levels are not only finger vines.
    const showcase =
      spec.newMotifs.length > 0 ? spec.newMotifs : rng() < 0.5 ? (['petalFlower', 'dotRow'] as MotifName[]) : spec.motifs;
    const pool = placed.length === 0 ? showcase : spec.motifs;
    const motif = pick(rng, pool);
    const regions = MOTIF_REGIONS[motif].filter((r) => !used.has(r));
    if (regions.length === 0) continue;
    const region = pick(rng, regions);
    const remaining = target - count;
    // Leave room for the motifs still needed so no single motif fills a level.
    const stillNeeded = Math.max(placed.length === 0 && target >= 4 ? 1 : 0, spec.minMotifs - placed.length - 1);
    const budget = remaining - stillNeeded;
    if (budget < 1) break;
    const strokes = MOTIFS[motif]({ rng, region: REGIONS[region], tolerance, maxStrokes: budget });
    if (!strokes || strokes.length === 0 || strokes.length > remaining) continue;
    placed.push({ motif, region, strokes });
    used.add(region);
    count += strokes.length;
  }
  return count >= lo && count <= hi && placed.length >= spec.minMotifs ? placed : null;
}

/** Flatten placed motifs into the trace order: palm, fingers left → right, wrist. */
export function toLevel(placed: Placed[], band: Band, tolerance: number, id = 0): LevelData {
  const ordered = [...placed].sort((a, b) => REGION_ORDER.indexOf(a.region) - REGION_ORDER.indexOf(b.region));
  const strokes: StrokeData[] = [];
  for (const p of ordered) {
    for (const s of p.strokes) strokes.push({ id: `s${strokes.length + 1}`, region: p.region, points: exportPoints(s) });
  }
  const level: LevelData = { id, band, tolerance, difficulty: 0, strokes };
  level.difficulty = Math.round(difficulty(level) * 10) / 10;
  return level;
}

export interface GenStats {
  tries: number;
  rejections: Partial<Record<Failure['rule'] | 'compose' | 'window', number>>;
}

/**
 * Generate one valid level (§5.3: up to MAX_TRIES attempts). Returns the first
 * valid candidate inside the band's difficulty window, else the valid candidate
 * closest to it. Throws if no attempt validates.
 */
export function generateLevel(
  band: Band,
  seed: number,
  stats?: GenStats,
  tolerance = BANDS[band].tolerance,
  window: [number, number] = BANDS[band].difficultyWindow,
): LevelData {
  const spec = BANDS[band];
  const [wLo, wHi] = window;
  const off = (d: number) => (d < wLo ? wLo - d : d > wHi ? d - wHi : 0);
  let best: LevelData | null = null;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    if (stats) stats.tries++;
    const rng = mulberry32(deriveSeed(seed, attempt));
    const placed = composeLevel(rng, spec, tolerance);
    if (!placed) {
      if (stats) stats.rejections.compose = (stats.rejections.compose ?? 0) + 1;
      continue;
    }
    const level = toLevel(placed, band, tolerance);
    const failures = validateLevel(level);
    if (failures.length === 0) {
      if (off(level.difficulty) === 0) return level;
      if (stats) stats.rejections.window = (stats.rejections.window ?? 0) + 1;
      if (!best || off(level.difficulty) < off(best.difficulty)) best = level;
      continue;
    }
    if (stats) {
      for (const rule of new Set(failures.map((f) => f.rule))) stats.rejections[rule] = (stats.rejections[rule] ?? 0) + 1;
    }
  }
  if (best) return best;
  throw new Error(`No valid ${band} level for seed ${seed} after ${MAX_TRIES} tries`);
}

export function bandMeans(levels: LevelData[]): Record<Band, number> {
  const out = {} as Record<Band, number>;
  for (const b of BAND_ORDER) {
    const ds = levels.filter((l) => l.band === b).map((l) => l.difficulty);
    out[b] = ds.reduce((a, c) => a + c, 0) / ds.length;
  }
  return out;
}

export function generateAll(seed = DEFAULT_SEED, stats?: GenStats): LevelsFile {
  const levels: LevelData[] = [];
  for (const band of BAND_ORDER) {
    const spec = BANDS[band];
    const bandLevels: LevelData[] = [];
    for (let n = spec.levels[0]; n <= spec.levels[1]; n++) {
      if (bandForLevel(n).band !== band) throw new Error('band table mismatch');
      bandLevels.push(generateLevel(band, deriveSeed(seed, n), stats, toleranceForLevel(n), difficultyWindowForLevel(n)));
    }
    bandLevels.sort((a, b) => a.difficulty - b.difficulty);
    for (const l of bandLevels) levels.push({ ...l, id: levels.length + 1 });
  }
  const bonus = { ...generateLevel('medium', seed + BONUS_SEED_OFFSET, stats), id: BONUS_ID };
  return { version: 1, seed, levels, bonus };
}

/** Compact JSON: one level per block, each stroke on one line. */
export function toJson(file: LevelsFile): string {
  const level = (l: LevelData) =>
    `    {\n      "id": ${l.id},\n      "band": "${l.band}",\n      "tolerance": ${l.tolerance},\n      "difficulty": ${l.difficulty},\n      "strokes": [\n` +
    l.strokes.map((s) => `        ${JSON.stringify(s)}`).join(',\n') +
    `\n      ]\n    }`;
  return (
    `{\n  "version": ${file.version},\n  "seed": ${file.seed},\n  "levels": [\n` +
    file.levels.map(level).join(',\n') +
    `\n  ],\n  "bonus":\n${level(file.bonus)}\n}\n`
  );
}
