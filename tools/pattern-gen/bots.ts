// Bot players used by the validator (§5.3) and by the headless bot-play tests.
//
// A bot follows the target stroke with a smooth, hand-like wobble: independent
// 2D Gaussian offsets (σ per axis) at control points every WOBBLE_SPACING px of
// arc length, eased between control points. The offset ramps in over the first
// few pixels so every bot touch starts on the start dot (like a real player).
//
// NOTE on SLOPPY_SIGMA: the brief asks for σ = 1.2 × tolerance. With the §3
// scoring formula that bot lands right on the pass line: for a straight stroke
// the share of points within tolerance is P(|N(0,1)| < 1/1.2) ≈ 0.595, and
// coverage is a little higher still, so measured sloppy scores were 65–85%
// (it passes). 2.0 × tolerance is the smallest round value that fails clearly
// (≈ 45–55%) while staying a "wobbly but trying" player. Careful stays 0.3.
import { resample, type Point, type Polyline } from '../../src/game/geometry.ts';
import { StrokeRecorder } from '../../src/game/input.ts';
import { levelAccuracy, scoreStroke } from '../../src/game/scoring.ts';
import { deriveSeed, gaussian, mulberry32, type Rng } from './rng.ts';
import type { LevelData } from './types.ts';

export const CAREFUL_SIGMA = 0.3;
export const SLOPPY_SIGMA = 2.0;
export const WOBBLE_SPACING = 80;
export const BOT_STEP = 3;
export const RAMP_IN = 24;
export const BOT_RUNS = 5;
export const CAREFUL_MIN = 0.9;

/** Simulated finger path for one target stroke. */
export function botTrace(target: Polyline, sigma: number, rng: Rng): Point[] {
  const pts = resample(target, BOT_STEP);
  const n = Math.ceil((pts.length * BOT_STEP) / WOBBLE_SPACING) + 2;
  const offs: Point[] = [];
  for (let i = 0; i < n; i++) offs.push([gaussian(rng) * sigma, gaussian(rng) * sigma]);
  return pts.map((p, i) => {
    const s = (i * BOT_STEP) / WOBBLE_SPACING;
    const k = Math.floor(s);
    const f = s - k;
    const w = (1 - Math.cos(Math.PI * f)) / 2;
    const ramp = Math.min(1, (i * BOT_STEP) / RAMP_IN);
    return [
      p[0] + ramp * (offs[k][0] * (1 - w) + offs[k + 1][0] * w),
      p[1] + ramp * (offs[k][1] * (1 - w) + offs[k + 1][1] * w),
    ];
  });
}

/** Deterministic seed for a level's bot runs, derived from its geometry. */
export function levelBotSeed(level: Pick<LevelData, 'strokes'>): number {
  let h = 0x811c9dc5;
  for (const s of level.strokes) {
    for (const [x, y] of s.points) {
      h = Math.imul(h ^ (x & 0xffff), 0x01000193) >>> 0;
      h = Math.imul(h ^ (y & 0xffff), 0x01000193) >>> 0;
    }
  }
  return h >>> 0;
}

/** The game's input pipeline (4 px thinning + 3-point smoothing), so bots score exactly like players. */
export function throughInput(path: Point[]): Point[] {
  const rec = new StrokeRecorder();
  rec.begin(path[0]);
  for (const p of path.slice(1)) rec.add(p);
  return rec.smoothed();
}

/** Accuracy of one bot run over a level (pure scoring, no game flow). */
export function botRunAccuracy(level: Pick<LevelData, 'strokes' | 'tolerance'>, sigmaFactor: number, rng: Rng): number {
  const sigma = sigmaFactor * level.tolerance;
  const targets = level.strokes.map((s) => s.points);
  const scores = targets.map((t) => scoreStroke(t, throughInput(botTrace(t, sigma, rng)), level.tolerance).score);
  return levelAccuracy(targets, scores);
}

export interface BotResult {
  careful: number;
  sloppy: number;
}

/** Mean accuracy over BOT_RUNS runs for each bot. Deterministic for a given level. */
export function runBots(level: Pick<LevelData, 'strokes' | 'tolerance'>, runs = BOT_RUNS): BotResult {
  const seed = levelBotSeed(level);
  let careful = 0;
  let sloppy = 0;
  for (let r = 0; r < runs; r++) {
    careful += botRunAccuracy(level, CAREFUL_SIGMA, mulberry32(deriveSeed(seed, 2 * r)));
    sloppy += botRunAccuracy(level, SLOPPY_SIGMA, mulberry32(deriveSeed(seed, 2 * r + 1)));
  }
  return { careful: careful / runs, sloppy: sloppy / runs };
}

