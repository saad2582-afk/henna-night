import { describe, expect, it } from 'vitest';
import type { Point } from '../../src/game/geometry.ts';
import { REGIONS } from '../../src/content/hand.ts';
import { leafCluster } from './motifs.ts';
import { mulberry32 } from './rng.ts';
import type { LevelData, StrokeData } from './types.ts';
import { toLevel } from './generator.ts';
import { checkBots, checkLength, checkMargin, checkSeparation, checkStrokeCount, validateLevel } from './validator.ts';

const seg = (x0: number, y0: number, x1: number, y1: number, n = 40): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n)] as Point);

const wave = (x0: number, y0: number, len: number, amp: number): Point[] =>
  Array.from({ length: Math.round(len / 4) + 1 }, (_, i) => [Math.round(x0 + i * 4), Math.round(y0 + amp * Math.sin(i / 10))] as Point);

const stroke = (id: string, points: Point[]): StrokeData => ({ id, region: 'palm', points });

/** A hand-made easy level that passes every rule: two long waves across the palm and a line on the middle finger. */
function goodLevel(): LevelData {
  return {
    id: 1,
    band: 'easy',
    tolerance: 28,
    difficulty: 0,
    style: 'free',
    motifs: ['vine'],
    strokes: [stroke('s1', wave(420, 1130, 380, 25)), stroke('s2', wave(440, 1290, 360, 25)), stroke('s3', seg(564, 600, 564, 850))],
  };
}

describe('validator', () => {
  it('accepts a good level', () => {
    expect(validateLevel(goodLevel())).toEqual([]);
  });

  it('rule 1 (margin): rejects a stroke too close to the hand edge', () => {
    const bad = goodLevel();
    // Palm right edge is at x ≈ 870: a stroke reaching x = 860 is inside by < 28 px.
    bad.strokes[1] = stroke('s2', seg(600, 1290, 860, 1290));
    expect(checkMargin(goodLevel())).toEqual([]);
    expect(checkMargin(bad).map((f) => f.rule)).toEqual(['margin']);
    expect(validateLevel(bad).map((f) => f.rule)).toContain('margin');
  });

  it('rule 1 (margin): rejects a stroke outside the hand', () => {
    const bad = goodLevel();
    bad.strokes[0] = stroke('s1', seg(50, 200, 300, 200));
    expect(checkMargin(bad)).toHaveLength(1);
  });

  it('rule 2 (length): rejects strokes shorter than 60 or longer than 900 px', () => {
    const short = goodLevel();
    short.strokes[1] = stroke('s2', seg(500, 1290, 550, 1290));
    expect(checkLength(short).map((f) => f.rule)).toEqual(['length']);
    const long: LevelData = { ...goodLevel(), strokes: [goodLevel().strokes[0], stroke('s2', [...seg(420, 1290, 780, 1290), ...seg(780, 1300, 420, 1300), ...seg(420, 1310, 780, 1310)])] };
    expect(checkLength(long).map((f) => f.rule)).toEqual(['length']);
    expect(checkLength(goodLevel())).toEqual([]);
  });

  it('rule 3 (separation): rejects two strokes closer than 2 × tolerance', () => {
    const bad = goodLevel();
    bad.strokes[1] = stroke('s2', wave(440, 1130 + 50, 360, 25)); // 50 < 56 apart somewhere
    expect(checkSeparation(bad).map((f) => f.rule)).toEqual(['separation']);
    expect(checkSeparation(goodLevel())).toEqual([]);
  });

  it('rule 3 (separation): leaves sharing a start point are exempt near it', () => {
    const strokes = leafCluster({ rng: mulberry32(5), region: REGIONS.palm, tolerance: 20, maxStrokes: 4 });
    expect(strokes).not.toBeNull();
    const level = toLevel([{ motif: 'leafCluster', region: 'palm', strokes: strokes! }], 'medium', 20);
    expect(checkSeparation(level)).toEqual([]);
    // Without a shared start the same geometry would fail: move each leaf's start along itself.
    const unshared = { ...level, strokes: level.strokes.map((s, i) => ({ ...s, points: [...s.points.slice(i + 1), ...s.points.slice(0, i + 1)] })) };
    expect(checkSeparation(unshared).length).toBeGreaterThan(0);
  });

  it('rule 4 (stroke count): rejects a count outside the band', () => {
    const one: LevelData = { ...goodLevel(), strokes: [goodLevel().strokes[0]] };
    expect(checkStrokeCount(one).map((f) => f.rule)).toEqual(['strokeCount']);
    expect(checkStrokeCount({ ...goodLevel(), band: 'hard' }).map((f) => f.rule)).toEqual(['strokeCount']);
    expect(checkStrokeCount(goodLevel())).toEqual([]);
  });

  it('rule 5 (bot): rejects a level the sloppy bot can pass', () => {
    // Tiny closed loops: any wobble stays "near" the target, so scoring cannot tell sloppy from careful.
    const loop = (cx: number, cy: number): Point[] =>
      Array.from({ length: 25 }, (_, i) => [Math.round(cx + 12 * Math.cos((i / 24) * 2 * Math.PI)), Math.round(cy + 12 * Math.sin((i / 24) * 2 * Math.PI))] as Point);
    const bad: LevelData = { ...goodLevel(), strokes: [stroke('s1', loop(500, 1150)), stroke('s2', loop(650, 1150))] };
    expect(checkLength(bad)).toEqual([]);
    expect(checkSeparation(bad)).toEqual([]);
    expect(checkBots(bad).map((f) => f.message)).toEqual([expect.stringMatching(/^sloppy bot/)]);
    expect(checkBots(goodLevel())).toEqual([]);
  });
});
