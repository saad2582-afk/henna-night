// Canvas setup: logical 1080×1920 space letterboxed into the screen, DPR capped at 2.
import { CANVAS_H, CANVAS_W } from '../content/hand.ts';
import type { Point } from './geometry.ts';

/** Fixed star field (seeded so it never jumps between frames or sessions). */
const STARS = Array.from({ length: 46 }, (_, i) => {
  const r = (n: number) => {
    const v = Math.sin((i + 1) * n) * 43758.5453;
    return v - Math.floor(v);
  };
  return { x: -200 + r(12.9898) * (CANVAS_W + 400), y: r(78.233) * CANVAS_H * 0.62, r: 2 + r(37.719) * 4, period: 500 + r(93.989) * 1100, phase: r(11.13) * 6.28 };
});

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
  beginFrame(now = 0, zoom = 1, pivot: Point = [CANVAS_W / 2, CANVAS_H / 2]): void {
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    // Night sky over the whole screen (also fills the letterbox bars).
    const g = c.createLinearGradient(0, 0, 0, this.canvas.height);
    g.addColorStop(0, '#170D2B');
    g.addColorStop(0.55, '#3A1730');
    g.addColorStop(1, '#5A2326');
    c.fillStyle = g;
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const k = this.dpr * this.scale;
    c.setTransform(k, 0, 0, k, this.dpr * this.ox, this.dpr * this.oy);
    // Twinkling stars.
    c.fillStyle = '#FFF4C2';
    for (const st of STARS) {
      c.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(now / st.period + st.phase));
      c.beginPath();
      c.arc(st.x, st.y, st.r, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
    // Warm lantern light behind the hand.
    const glow = c.createRadialGradient(540, 1045, 80, 540, 1045, 900);
    glow.addColorStop(0, 'rgba(242,170,90,0.30)');
    glow.addColorStop(1, 'rgba(242,170,90,0)');
    c.fillStyle = glow;
    c.fillRect(-400, 0, CANVAS_W + 800, CANVAS_H);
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
