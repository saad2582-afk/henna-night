// Level validator (§5.3). Returns every rule a level breaks; empty = valid.
import { HAND_OUTLINE } from '../../src/content/hand.ts';
import { dist, insideMargin, polylineLength, type Point, type Polyline } from '../../src/game/geometry.ts';
import { BANDS } from './bands.ts';
import { accuracyPercent, isPass } from '../../src/game/scoring.ts';
import { CAREFUL_MIN, runBots } from './bots.ts';
import { SHARED_START_EXEMPT_FACTOR } from './motifs.ts';
import type { LevelData } from './types.ts';

export type Rule = 'margin' | 'length' | 'separation' | 'strokeCount' | 'bot';

export interface Failure {
  rule: Rule;
  message: string;
}

export const MIN_STROKE_LENGTH = 60;
export const MAX_STROKE_LENGTH = 900;
/** Two strokes "share a start point" when their first points are this close. */
export const SHARED_START_EPS = 2;

export interface ValidateOptions {
  hand?: Polyline;
  /** Skip the (slowest) bot check. */
  skipBots?: boolean;
}

export function checkMargin(level: LevelData, hand: Polyline = HAND_OUTLINE): Failure[] {
  const out: Failure[] = [];
  for (const s of level.strokes) {
    for (const p of s.points) {
      const m = insideMargin(p, hand);
      if (m < level.tolerance) {
        out.push({ rule: 'margin', message: `${s.id}: point ${p} is ${m.toFixed(1)} px inside the hand (< ${level.tolerance})` });
        break;
      }
    }
  }
  return out;
}

export function checkLength(level: LevelData): Failure[] {
  const out: Failure[] = [];
  for (const s of level.strokes) {
    const len = polylineLength(s.points);
    if (len < MIN_STROKE_LENGTH || len > MAX_STROKE_LENGTH) {
      out.push({ rule: 'length', message: `${s.id}: length ${len.toFixed(0)} px outside ${MIN_STROKE_LENGTH}–${MAX_STROKE_LENGTH}` });
    }
  }
  return out;
}

function minSeparation(a: Polyline, b: Polyline, exemptCentre: Point | null, exemptR: number): number {
  let best = Infinity;
  for (const p of a) {
    if (exemptCentre && dist(p, exemptCentre) < exemptR) continue;
    for (const q of b) {
      if (exemptCentre && dist(q, exemptCentre) < exemptR) continue;
      const d = dist(p, q);
      if (d < best) best = d;
    }
  }
  return best;
}

export function checkSeparation(level: LevelData): Failure[] {
  const out: Failure[] = [];
  const need = 2 * level.tolerance;
  const exemptR = SHARED_START_EXEMPT_FACTOR * level.tolerance;
  const ss = level.strokes;
  for (let i = 0; i < ss.length; i++) {
    for (let j = i + 1; j < ss.length; j++) {
      const a = ss[i].points;
      const b = ss[j].points;
      const shared = dist(a[0], b[0]) <= SHARED_START_EPS ? a[0] : null;
      const d = minSeparation(a, b, shared, exemptR);
      if (d < need) {
        out.push({ rule: 'separation', message: `${ss[i].id}–${ss[j].id}: ${d.toFixed(1)} px apart (< ${need})` });
      }
    }
  }
  return out;
}

export function checkStrokeCount(level: LevelData): Failure[] {
  const [lo, hi] = BANDS[level.band].strokes;
  const n = level.strokes.length;
  return n < lo || n > hi ? [{ rule: 'strokeCount', message: `${n} strokes, ${level.band} needs ${lo}–${hi}` }] : [];
}

export function checkBots(level: LevelData): Failure[] {
  const { careful, sloppy } = runBots(level);
  const out: Failure[] = [];
  // Same rounding the player sees: "≥ 90%" and "< 60%" as displayed.
  if (accuracyPercent(careful) < CAREFUL_MIN * 100) out.push({ rule: 'bot', message: `careful bot ${(careful * 100).toFixed(1)}% < 90%` });
  if (isPass(sloppy)) out.push({ rule: 'bot', message: `sloppy bot ${(sloppy * 100).toFixed(1)}% would pass (≥ 60%)` });
  return out;
}

export function validateLevel(level: LevelData, opts: ValidateOptions = {}): Failure[] {
  const cheap = [
    ...checkStrokeCount(level),
    ...checkLength(level),
    ...checkMargin(level, opts.hand),
    ...checkSeparation(level),
  ];
  if (cheap.length > 0 || opts.skipBots) return cheap;
  return checkBots(level);
}
