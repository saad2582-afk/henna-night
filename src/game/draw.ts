// Drawing primitives shared by the game renderer and the result card.
import { HAND_OUTLINE, SKIN_FILL, SKIN_OUTLINE } from '../content/hand.ts';
import type { Point } from './geometry.ts';

export const PASTE = '#4A3B1F';
export const HENNA = '#8B3A1A';
export const INK_WIDTH = 14;
/** Centre of the hand, used as the zoom pivot. */
export const HAND_CENTRE: Point = [540, 1045];

let handPath: Path2D | null = null;

function getHandPath(): Path2D {
  if (!handPath) {
    handPath = new Path2D();
    HAND_OUTLINE.forEach(([x, y], i) => (i === 0 ? handPath!.moveTo(x, y) : handPath!.lineTo(x, y)));
    handPath.closePath();
  }
  return handPath;
}

export function drawHand(ctx: CanvasRenderingContext2D): void {
  const p = getHandPath();
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = SKIN_FILL;
  ctx.fill(p);
  ctx.restore();
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = SKIN_OUTLINE;
  ctx.stroke(p);
}

export function tracePolyline(ctx: CanvasRenderingContext2D, pts: readonly Point[]): void {
  ctx.beginPath();
  if (pts.length === 0) return;
  ctx.moveTo(pts[0][0], pts[0][1]);
  if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

export function strokeLine(ctx: CanvasRenderingContext2D, pts: readonly Point[], color: string, width: number, alpha = 1): void {
  if (pts.length === 0) return;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  tracePolyline(ctx, pts);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Henna ink with an optional soft glow underneath (the "drying" look). */
export function drawInk(ctx: CanvasRenderingContext2D, pts: readonly Point[], color: string, alpha: number, glow: number): void {
  if (glow > 0) {
    strokeLine(ctx, pts, '#D9773A', INK_WIDTH * 2.4, 0.18 * glow * alpha);
    strokeLine(ctx, pts, '#C0582A', INK_WIDTH * 1.6, 0.22 * glow * alpha);
  }
  strokeLine(ctx, pts, color, INK_WIDTH, alpha);
  if (glow > 0) strokeLine(ctx, pts, '#E39A63', INK_WIDTH * 0.35, 0.35 * glow * alpha);
}

export function lerpColor(a: string, b: string, f: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (p: number, s: number) => (p >> s) & 255;
  const mix = (s: number) => Math.round(ch(pa, s) + (ch(pb, s) - ch(pa, s)) * f);
  return `rgb(${mix(16)},${mix(8)},${mix(0)})`;
}

export function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, filled: boolean): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? r : r * 0.45;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = '#F2C14E';
    ctx.fill();
    ctx.lineWidth = r * 0.12;
    ctx.strokeStyle = '#B8832A';
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
  }
}

export function easeOutCubic(t: number): number {
  return 1 - (1 - t) ** 3;
}

/** Star pop: scale 0 → 1.2 → 1 over its duration. */
export function popScale(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.6 ? (t / 0.6) * 1.2 : 1.2 - ((t - 0.6) / 0.4) * 0.2;
}
