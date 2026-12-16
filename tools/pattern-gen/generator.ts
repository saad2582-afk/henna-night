// Level generator (§5.2): seeded, deterministic, validated.
import { REGION_ORDER } from '../../src/content/hand.ts';
import { resample, type Point } from '../../src/game/geometry.ts';
import { BAND_ORDER, BANDS, bandForLevel, difficultyWindowForLevel, toleranceForLevel } from './bands.ts';
import { difficulty } from './difficulty.ts';
import { composeLevel, type ComposeOptions, type Placed, type StyleName } from './compose.ts';
import type { MotifName, Stroke } from './motifs.ts';
import { deriveSeed, mulberry32, type Rng } from './rng.ts';
import type { Band, LevelData, LevelsFile, StrokeData } from './types.ts';
import { validateLevel, type Failure } from './validator.ts';

export const DEFAULT_SEED = 1448;
export const MAX_TRIES = 50;
export const LEVEL_COUNT = 30;
/** Spacing of exported points along each stroke. */
export const EXPORT_STEP = 6;
export const BONUS_SEED_OFFSET = 999;
export const BONUS_ID = 100;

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

/** Flatten placed motifs into the trace order: palm, fingers left → right, wrist. */
export function toLevel(placed: Placed[], band: Band, tolerance: number, id = 0, style: StyleName = 'free'): LevelData {
  const ordered = [...placed].sort((a, b) => REGION_ORDER.indexOf(a.region) - REGION_ORDER.indexOf(b.region));
  const strokes: StrokeData[] = [];
  for (const p of ordered) {
    for (const s of p.strokes) strokes.push({ id: `s${strokes.length + 1}`, region: p.region, points: exportPoints(s) });
  }
  const level: LevelData = { id, band, tolerance, difficulty: 0, style, motifs: placed.map((p) => p.motif), strokes };
  level.difficulty = Math.round(difficulty(level) * 10) / 10;
  return level;
}

export interface GenStats {
  tries: number;
  rejections: Partial<Record<Failure['rule'] | 'compose' | 'window', number>>;
}

export type { Placed, StyleName };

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
    const placed = composeLevel(rng, spec, { tolerance, main: opts.main, style: opts.style });
    if (!placed) {
      if (stats) stats.rejections.compose = (stats.rejections.compose ?? 0) + 1;
      continue;
    }
    const level = toLevel(placed, band, tolerance, 0, opts.style ?? 'free');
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


const motifSet = (l: LevelData) => [...new Set(l.motifs)].sort().join(',');

/**
 * Two neighbouring levels look alike: the same design style, or (two free-style
 * levels) the same main motif or exactly the same set of motifs.
 */
export function looksAlike(a: LevelData, b: LevelData): boolean {
  if (a.style !== 'free' || b.style !== 'free') return a.style === b.style;
  return mainMotif(a) === mainMotif(b) || motifSet(a) === motifSet(b);
}

interface Plan {
  style: StyleName;
  main?: MotifName;
}

/** Styles and main motifs for a band's levels, with no two neighbours alike. */
function planBand(rng: Rng, styles: StyleName[], mains: MotifName[], count: number): Plan[] {
  const styleRot = mainRotation(rng, styles, count);
  const mainRot = mainRotation(rng, mains, count);
  let m = 0;
  return styleRot.map((style) => (style === 'free' ? { style, main: mainRot[m++] } : { style }));
}

/** Replace a level that looks like its neighbour, keeping the difficulty order. */
function repairRepeats(band: Band, list: LevelData[], seed: number, stats?: GenStats): void {
  const spec = BANDS[band];
  const options: Plan[] = [
    ...spec.styles.filter((st) => st !== 'free').map((style) => ({ style })),
    ...spec.mainMotifs.map((main) => ({ style: 'free' as StyleName, main })),
  ];
  for (let i = 1; i < list.length; i++) {
    if (!looksAlike(list[i], list[i - 1])) continue;
    const next = list[i + 1];
    const window: [number, number] = [list[i - 1].difficulty, next ? next.difficulty : Infinity];
    for (let k = 0; k < options.length * 2; k++) {
      const plan = options[k % options.length];
      const swap = generateLevel(band, deriveSeed(seed, 7000 + i * 37 + k), {
        stats,
        tolerance: list[i].tolerance,
        window,
        style: plan.style,
        main: plan.main,
        strictWindow: true,
      });
      if (swap && !looksAlike(swap, list[i - 1]) && !(next && looksAlike(swap, next))) {
        list[i] = swap;
        break;
      }
    }
  }
}

/** A rotation for `count` slots, cycling through shuffled rounds, with no two neighbours the same. */
export function mainRotation<T>(rng: Rng, items: T[], count: number): T[] {
  const out: T[] = [];
  while (out.length < count) {
    const round = [...items];
    for (let i = round.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [round[i], round[j]] = [round[j], round[i]];
    }
    if (out.length > 0 && round[0] === out[out.length - 1]) round.push(round.shift()!);
    out.push(...round);
  }
  return out.slice(0, count);
}

export function generateAll(seed = DEFAULT_SEED, stats?: GenStats): LevelsFile {
  const levels: LevelData[] = [];
  for (const band of BAND_ORDER) {
    const spec = BANDS[band];
    const count = spec.levels[1] - spec.levels[0] + 1;
    const plans = planBand(mulberry32(deriveSeed(seed, 500 + BAND_ORDER.indexOf(band))), spec.styles, spec.mainMotifs, count);
    const bandLevels: LevelData[] = [];
    for (let n = spec.levels[0]; n <= spec.levels[1]; n++) {
      if (bandForLevel(n).band !== band) throw new Error('band table mismatch');
      bandLevels.push(
        generateLevel(band, deriveSeed(seed, n), {
          stats,
          tolerance: toleranceForLevel(n),
          window: difficultyWindowForLevel(n),
          ...plans[n - spec.levels[0]],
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
    `    {\n      "id": ${l.id},\n      "band": "${l.band}",\n      "tolerance": ${l.tolerance},\n      "difficulty": ${l.difficulty},\n      "style": "${l.style}",\n      "motifs": ${JSON.stringify(l.motifs)},\n      "strokes": [\n` +
    l.strokes.map((s) => `        ${JSON.stringify(s)}`).join(',\n') +
    `\n      ]\n    }`;
  return (
    `{\n  "version": ${file.version},\n  "seed": ${file.seed},\n  "levels": [\n` +
    file.levels.map(level).join(',\n') +
    `\n  ],\n  "bonus":\n${level(file.bonus)}\n}\n`
  );
}
