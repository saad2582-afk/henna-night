// One play-through of a level: stroke order, the start-dot rule, scoring,
// accuracy/stars and the "redo worst stroke" booster. Pure (no DOM), so the
// headless bot-play tests drive exactly the code the game uses.
import { dist, polylineLength, resample, type Point } from './geometry.ts';
import { StrokeRecorder } from './input.ts';
import type { Level } from './levels.ts';
import { accuracyPercent, isPass, levelAccuracy, meanErrorPx, ON_PATH_FACTOR, scoreStroke, starsFor, type StrokeScore } from './scoring.ts';

export type Phase = 'tracing' | 'finished';

export class LevelSession {
  readonly level: Level;
  readonly targets: Point[][];
  /** Target strokes resampled for live on-path checks. */
  private readonly probe: Point[][];
  /** The player's (smoothed) ink per stroke, null until traced. */
  readonly ink: (Point[] | null)[];
  readonly scores: (StrokeScore | null)[];
  current = 0;
  phase: Phase = 'tracing';
  /** Set while redoing a single stroke; finishing it ends the level again. */
  redoIndex: number | null = null;
  private recorder: StrokeRecorder | null = null;

  constructor(level: Level) {
    this.level = level;
    this.targets = level.strokes.map((s) => s.points);
    this.probe = this.targets.map((t) => resample(t, 6));
    this.ink = this.targets.map(() => null);
    this.scores = this.targets.map(() => null);
  }

  get tolerance(): number {
    return this.level.tolerance;
  }

  get currentTarget(): Point[] | null {
    return this.phase === 'tracing' ? this.targets[this.current] : null;
  }

  get isRecording(): boolean {
    return this.recorder !== null;
  }

  /** Live ink of the stroke being traced (smoothed, ending on the raw finger). */
  get liveInk(): Point[] {
    return this.recorder ? this.recorder.smoothed() : [];
  }

  /** Touches must start within 2 × tolerance of the current start dot. */
  canStartAt(p: Point): boolean {
    const t = this.currentTarget;
    return !!t && dist(p, t[0]) <= 2 * this.tolerance;
  }

  begin(p: Point): boolean {
    if (this.recorder || !this.canStartAt(p)) return false;
    this.recorder = new StrokeRecorder();
    this.recorder.begin(p);
    return true;
  }

  /** Adds a point; returns whether the finger is on the path (null if the point was thinned out). */
  move(p: Point): boolean | null {
    if (!this.recorder) return null;
    if (!this.recorder.add(p)) return null;
    return this.isOnPath(p);
  }

  isOnPath(p: Point): boolean {
    const probe = this.probe[this.current];
    const r = ON_PATH_FACTOR * this.tolerance;
    const t2 = r * r;
    for (const q of probe) {
      const dx = p[0] - q[0];
      const dy = p[1] - q[1];
      if (dx * dx + dy * dy <= t2) return true;
    }
    return false;
  }

  /** Ends the stroke, scores it and moves on. Returns the stroke's score. */
  end(): StrokeScore | null {
    if (!this.recorder) return null;
    const i = this.current;
    const ink = this.recorder.smoothed();
    this.recorder = null;
    const score = scoreStroke(this.targets[i], ink, this.tolerance);
    this.ink[i] = ink;
    this.scores[i] = score;
    if (this.redoIndex !== null) {
      this.redoIndex = null;
      this.phase = 'finished';
    } else if (i + 1 < this.targets.length) {
      this.current = i + 1;
    } else {
      this.phase = 'finished';
    }
    return score;
  }

  cancel(): void {
    this.recorder = null;
  }

  get accuracy(): number {
    return levelAccuracy(
      this.targets,
      this.scores.map((s) => s?.score ?? 0),
    );
  }

  /** Length-weighted average distance of the ink from the pattern, in logical px. */
  get meanErrorPx(): number {
    let w = 0;
    let sum = 0;
    this.targets.forEach((t, i) => {
      const ink = this.ink[i];
      if (!ink) return;
      const len = polylineLength(t);
      w += len;
      sum += len * meanErrorPx(t, ink);
    });
    return w === 0 ? 0 : sum / w;
  }

  get percent(): number {
    return accuracyPercent(this.accuracy);
  }

  get stars(): 0 | 1 | 2 | 3 {
    return starsFor(this.accuracy);
  }

  get passed(): boolean {
    return isPass(this.accuracy);
  }

  worstStrokeIndex(): number {
    let worst = 0;
    for (let i = 1; i < this.scores.length; i++) {
      if ((this.scores[i]?.score ?? 0) < (this.scores[worst]?.score ?? 0)) worst = i;
    }
    return worst;
  }

  /** Booster: re-trace only the lowest-scoring stroke, then rescore the level. */
  startRedoWorst(): number {
    const i = this.worstStrokeIndex();
    this.redoIndex = i;
    this.current = i;
    this.ink[i] = null;
    this.scores[i] = null;
    this.phase = 'tracing';
    return i;
  }
}
