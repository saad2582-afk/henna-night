// Canvas setup: logical 1080×1920 space letterboxed into the screen, DPR capped at 2.
import { CANVAS_H, CANVAS_W } from '../content/hand.ts';
import type { Point } from './geometry.ts';

export class Viewport {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  dpr = 1;
  scale = 1;
  ox = 0;
  oy = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D not supported');
    this.ctx = ctx;
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.scale = Math.min(w / CANVAS_W, h / CANVAS_H);
    this.ox = (w - CANVAS_W * this.scale) / 2;
    this.oy = (h - CANVAS_H * this.scale) / 2;
  }

  /** Client (CSS px) → logical coordinates. */
  toLogical(clientX: number, clientY: number): Point {
    const r = this.canvas.getBoundingClientRect();
    return [(clientX - r.left - this.ox) / this.scale, (clientY - r.top - this.oy) / this.scale];
  }

  /** Clears the screen and sets the logical transform, with an optional zoom about `pivot`. */
  beginFrame(zoom = 1, pivot: Point = [CANVAS_W / 2, CANVAS_H / 2]): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#1E120C';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const k = this.dpr * this.scale;
    c.setTransform(k, 0, 0, k, this.dpr * this.ox, this.dpr * this.oy);
    // Game-area background (unzoomed).
    const g = c.createLinearGradient(0, 0, 0, CANVAS_H);
    g.addColorStop(0, '#3A2218');
    g.addColorStop(1, '#5A3020');
    c.fillStyle = g;
    c.fillRect(0, 0, CANVAS_W, CANVAS_H);
    if (zoom !== 1) {
      c.translate(pivot[0], pivot[1]);
      c.scale(zoom, zoom);
      c.translate(-pivot[0], -pivot[1]);
    }
  }

  /** Resets to the plain logical transform (no zoom) for overlays drawn on top. */
  beginFrameOverlay(): void {
    const k = this.dpr * this.scale;
    this.ctx.setTransform(k, 0, 0, k, this.dpr * this.ox, this.dpr * this.oy);
  }
}
