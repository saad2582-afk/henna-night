// Level generator (§5.2): seeded, deterministic, validated.
import { HAND_OUTLINE, REGION_ORDER, REGIONS, type RegionName } from '../../src/content/hand.ts';
import { dist2, insideMargin, resample, type Point } from '../../src/game/geometry.ts';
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

const FIT_STEP = 8;

/** Quick pre-check that new strokes sit inside the hand and clear of strokes already placed. */
function fits(strokes: Stroke[], placed: Placed[], tolerance: number): boolean {
  const pts = strokes.flatMap((s) => resample(s, FIT_STEP));
  for (const p of pts) if (insideMargin(p, HAND_OUTLINE) < tolerance) return false;
  const need2 = 4 * tolerance * tolerance;
  for (const other of placed) {
    for (const s of other.strokes) {
      for (const q of resample(s, FIT_STEP)) {
        for (const p of pts) if (dist2(p, q) < need2) return false;
      }
    }
  }
  return true;
}

export interface ComposeOptions {
  tolerance?: number;
  /** Motif the level is built around (placed first). */
  main?: MotifName;
}

/** One unvalidated attempt at a level for a band. Returns null when the motifs did not add up. */
export function composeLevel(rng: Rng, spec: BandSpec, opts: ComposeOptions = {}): Placed[] | null {
  const tolerance = opts.tolerance ?? spec.tolerance;
  const [lo, hi] = spec.strokes;
  const target = randInt(rng, lo, hi);
  const usage = new Map<RegionName, number>();
  const capacity = (r: RegionName) => spec.regionCapacity[r] ?? 1;
  const placed: Placed[] = [];
  let count = 0;
  for (let guard = 0; count < target && guard < 60; guard++) {
    const first = placed.length === 0;
    if (first && guard >= 20) return null; // the main motif would not fit
    const motif = first ? (opts.main ?? pick(rng, spec.mainMotifs)) : pick(rng, spec.motifs);
    const regions = MOTIF_REGIONS[motif].filter((r) => (usage.get(r) ?? 0) < capacity(r));
    if (regions.length === 0) continue;
    const region = pick(rng, regions);
    const remaining = target - count;
    // Leave room for the motifs still needed so no single motif fills a level.
    const stillNeeded = Math.max(first && target >= 4 ? 1 : 0, spec.minMotifs - placed.length - 1);
    const budget = remaining - stillNeeded;
    if (budget < 1) break;
    const strokes = MOTIFS[motif]({ rng, region: REGIONS[region], tolerance, maxStrokes: budget });
    if (!strokes || strokes.length === 0 || strokes.length > remaining) continue;
    if (!fits(strokes, placed, tolerance)) continue;
    placed.push({ motif, region, strokes });
    usage.set(region, (usage.get(region) ?? 0) + 1);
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
  const level: LevelData = { id, band, tolerance, difficulty: 0, motifs: placed.map((p) => p.motif), strokes };
  level.difficulty = Math.round(difficulty(level) * 10) / 10;
  return level;
}

export interface GenStats {
  tries: number;
  rejections: Partial<Record<Failure['rule'] | 'compose' | 'window', number>>;
}

export interface GenerateOptions extends ComposeOptions {
  stats?: GenStats;
  window?: [number, number];
  /** Return null (instead of the closest valid level) when no attempt lands in the window. */
  strictWindow?: boolean;
}

/** The motif a level is built around. */
export function mainMotif(level: Pick<LevelData, 'motifs'>): MotifName {
  return level.motifs[0] as MotifName;
}

/**
 * Generate one valid level (§5.3: up to MAX_TRIES attempts). Returns the first
 * valid candidate inside the difficulty window, else the valid candidate closest
 * to it. Throws if no attempt validates.
 */
export function generateLevel(band: Band, seed: number, opts?: GenerateOptions): LevelData;
export function generateLevel(band: Band, seed: number, opts: GenerateOptions & { strictWindow: true }): LevelData | null;
export function generateLevel(band: Band, seed: number, opts: GenerateOptions = {}): LevelData | null {
  const spec = BANDS[band];
  const tolerance = opts.tolerance ?? spec.tolerance;
  const [wLo, wHi] = opts.window ?? spec.difficultyWindow;
  const stats = opts.stats;
  const off = (d: number) => (d < wLo ? wLo - d : d > wHi ? d - wHi : 0);
  let best: LevelData | null = null;
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    if (stats) stats.tries++;
    const rng = mulberry32(deriveSeed(seed, attempt));
    const placed = composeLevel(rng, spec, { tolerance, main: opts.main });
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
  if (opts.strictWindow) return null;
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

/** A rotation of main motifs for `count` levels with no two neighbours the same. */
export function mainRotation(rng: Rng, motifs: MotifName[], count: number): MotifName[] {
  const out: MotifName[] = [];
  while (out.length < count) {
    const round = [...motifs];
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [round[i], round[j]] = [round[j], round[i]];
    }
    if (out.length > 0 && round[0] === out[out.length - 1]) round.push(round.shift()!);
    out.push(...round);
  }
  return out.slice(0, count);
}

const motifSet = (l: LevelData) => [...new Set(l.motifs)].sort().join(',');

/** Two neighbouring levels look alike: same main motif, or exactly the same set of motifs. */
export function looksAlike(a: LevelData, b: LevelData): boolean {
  return mainMotif(a) === mainMotif(b) || motifSet(a) === motifSet(b);
}

/** Replace a level that looks like its neighbour, keeping the difficulty order. */
function repairRepeats(band: Band, list: LevelData[], seed: number, stats?: GenStats): void {
  const spec = BANDS[band];
  for (let i = 1; i < list.length; i++) {
    if (!looksAlike(list[i], list[i - 1])) continue;
    const next = list[i + 1];
    const banned = new Set([mainMotif(list[i - 1]), next ? mainMotif(next) : undefined]);
    const options = spec.mainMotifs.filter((m) => !banned.has(m));
    const window: [number, number] = [list[i - 1].difficulty, next ? next.difficulty : Infinity];
    for (let k = 0; k < options.length * 2; k++) {
      const swap = generateLevel(band, deriveSeed(seed, 7000 + i * 37 + k), {
        stats,
        tolerance: list[i].tolerance,
        window,
        main: options[k % options.length],
        strictWindow: true,
      });
      if (swap && !looksAlike(swap, list[i - 1]) && !(next && looksAlike(swap, next))) {
        list[i] = swap;
        break;
      }
    }
  }
}

export function generateAll(seed = DEFAULT_SEED, stats?: GenStats): LevelsFile {
  const levels: LevelData[] = [];
  for (const band of BAND_ORDER) {
    const spec = BANDS[band];
    const count = spec.levels[1] - spec.levels[0] + 1;
    const rotation = mainRotation(mulberry32(deriveSeed(seed, 500 + BAND_ORDER.indexOf(band))), spec.mainMotifs, count);
    const bandLevels: LevelData[] = [];
    for (let n = spec.levels[0]; n <= spec.levels[1]; n++) {
      if (bandForLevel(n).band !== band) throw new Error('band table mismatch');
      bandLevels.push(
        generateLevel(band, deriveSeed(seed, n), {
          stats,
          tolerance: toleranceForLevel(n),
          window: difficultyWindowForLevel(n),
          main: rotation[n - spec.levels[0]],
        }),
      );
    }
    bandLevels.sort((a, b) => a.difficulty - b.difficulty);
    repairRepeats(band, bandLevels, deriveSeed(seed, 900 + BAND_ORDER.indexOf(band)), stats);
    for (const l of bandLevels) levels.push({ ...l, id: levels.length + 1 });
  }
  const bonus = { ...generateLevel('medium', seed + BONUS_SEED_OFFSET, { stats }), id: BONUS_ID };
  return { version: 1, seed, levels, bonus };
}

/** Compact JSON: one level per block, each stroke on one line. */
export function toJson(file: LevelsFile): string {
  const level = (l: LevelData) =>
    `    {\n      "id": ${l.id},\n      "band": "${l.band}",\n      "tolerance": ${l.tolerance},\n      "difficulty": ${l.difficulty},\n      "motifs": ${JSON.stringify(l.motifs)},\n      "strokes": [\n` +
    l.strokes.map((s) => `        ${JSON.stringify(s)}`).join(',\n') +
    `\n      ]\n    }`;
  return (
    `{\n  "version": ${file.version},\n  "seed": ${file.seed},\n  "levels": [\n` +
    file.levels.map(level).join(',\n') +
    `\n  ],\n  "bonus":\n${level(file.bonus)}\n}\n`
  );
}
