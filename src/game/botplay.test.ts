// Headless "bot play" (§11, M1–M2): every level through the real input, session
// and scoring code with the careful bot (must pass with ≥ 2★) and the sloppy bot
// (must fail).
import { describe, expect, it } from 'vitest';
import { BOT_RUNS, botTrace, CAREFUL_SIGMA, levelBotSeed, SLOPPY_SIGMA } from '../../tools/pattern-gen/bots.ts';
import { deriveSeed, mulberry32, type Rng } from '../../tools/pattern-gen/rng.ts';
import type { Point } from './geometry.ts';
import { BONUS_LEVEL_ID, getLevel, LEVEL_COUNT, type Level } from './levels.ts';
import { isPass } from './scoring.ts';
import { LevelSession } from './session.ts';

function play(level: Level, sigmaFactor: number, rng: Rng): LevelSession {
  const s = new LevelSession(level);
  while (s.phase === 'tracing') {
    const path = botTrace(s.currentTarget!, sigmaFactor * level.tolerance, rng);
    expect(s.begin(path[0])).toBe(true);
    for (const p of path.slice(1)) s.move(p);
    s.end();
  }
  return s;
}

const ids = [...Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1), BONUS_LEVEL_ID];

describe('bot play through the real flow', () => {
  // Same definition and seeds as the validator: BOT_RUNS seeded runs per bot.
  it.each(ids)('level %i: careful bot passes with ≥ 2 stars; sloppy bot fails', (id) => {
    const level = getLevel(id)!;
    const seed = levelBotSeed(level);
    let sloppySum = 0;
    for (let r = 0; r < BOT_RUNS; r++) {
      const careful = play(level, CAREFUL_SIGMA, mulberry32(deriveSeed(seed, 2 * r)));
      expect(careful.passed, `careful run ${r} got ${careful.percent}%`).toBe(true);
      expect(careful.stars).toBeGreaterThanOrEqual(2);
      sloppySum += play(level, SLOPPY_SIGMA, mulberry32(deriveSeed(seed, 2 * r + 1))).accuracy;
    }
    const sloppy = sloppySum / BOT_RUNS;
    expect(isPass(sloppy), `sloppy bot averaged ${(sloppy * 100).toFixed(1)}%`).toBe(false);
  });
});

describe('LevelSession rules', () => {
  const level = getLevel(1)!;

  it('ignores touches that start more than 2 × tolerance from the start dot', () => {
    const s = new LevelSession(level);
    const [x, y] = s.currentTarget![0];
    expect(s.begin([x + 2 * level.tolerance + 1, y])).toBe(false);
    expect(s.isRecording).toBe(false);
    expect(s.begin([x + 2 * level.tolerance - 1, y])).toBe(true);
  });

  it('strokes are traced one at a time, in order', () => {
    const s = new LevelSession(level);
    const second = s.targets[1][0];
    if (Math.hypot(second[0] - s.targets[0][0][0], second[1] - s.targets[0][0][1]) > 2 * level.tolerance) {
      expect(s.begin(second as Point)).toBe(false);
    }
    s.begin(s.targets[0][0]);
    for (const p of s.targets[0]) s.move(p);
    expect(s.end()!.score).toBeCloseTo(1, 5);
    expect(s.current).toBe(1);
  });

  it('random scribbling fails the level', () => {
    const rng = mulberry32(99);
    const s = new LevelSession(level);
    while (s.phase === 'tracing') {
      const start = s.currentTarget![0];
      s.begin(start);
      let p: Point = start;
      for (let i = 0; i < 60; i++) {
        p = [p[0] + (rng() - 0.5) * 80, p[1] + (rng() - 0.5) * 80];
        s.move(p);
      }
      s.end();
    }
    expect(s.passed).toBe(false);
  });

  it('redo worst stroke rescores only that stroke', () => {
    const s = new LevelSession(level);
    // Trace stroke 0 perfectly and only tap the others.
    while (s.phase === 'tracing') {
      const t = s.currentTarget!;
      s.begin(t[0]);
      if (s.current === 0) for (const p of t) s.move(p);
      s.end();
    }
    const before = s.scores.map((x) => x!.score);
    const worst = s.startRedoWorst();
    expect(worst).toBeGreaterThan(0);
    expect(before[worst]).toBe(Math.min(...before));
    const t = s.currentTarget!;
    s.begin(t[0]);
    for (const p of t) s.move(p);
    s.end();
    expect(s.phase).toBe('finished');
    expect(s.scores[worst]!.score).toBeCloseTo(1, 5);
    expect(s.scores[0]!.score).toBeCloseTo(1, 5);
  });
});
