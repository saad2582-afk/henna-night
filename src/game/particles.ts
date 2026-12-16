// Gold sparkle particles (pooled, ≤ 150 alive).
export const MAX_PARTICLES = 150;
export const PARTICLE_LIFE_MS = 300;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  size: number;
}

export class Sparkles {
  private readonly items: Particle[] = [];

  emit(x: number, y: number, now: number, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.items.length >= MAX_PARTICLES) this.items.shift();
      const a = Math.random() * Math.PI * 2;
      const sp = 60 + Math.random() * 140; // px per second
      this.items.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40, born: now, size: 4 + Math.random() * 5 });
    }
  }

  get count(): number {
    return this.items.length;
  }

  clear(): void {
    this.items.length = 0;
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    let w = 0;
    for (const p of this.items) {
      const age = now - p.born;
      if (age >= PARTICLE_LIFE_MS) continue;
      this.items[w++] = p;
      const f = age / PARTICLE_LIFE_MS;
      const s = age / 1000;
      const x = p.x + p.vx * s;
      const y = p.y + p.vy * s + 120 * s * s;
      const r = p.size * (1 - f * 0.6);
      ctx.globalAlpha = 1 - f;
      ctx.fillStyle = f < 0.3 ? '#FFF4C2' : '#F2C14E';
      // Four-point star.
      ctx.beginPath();
      ctx.moveTo(x, y - r * 1.6);
      ctx.lineTo(x + r * 0.4, y - r * 0.4);
      ctx.lineTo(x + r * 1.6, y);
      ctx.lineTo(x + r * 0.4, y + r * 0.4);
      ctx.lineTo(x, y + r * 1.6);
      ctx.lineTo(x - r * 0.4, y + r * 0.4);
      ctx.lineTo(x - r * 1.6, y);
      ctx.lineTo(x - r * 0.4, y - r * 0.4);
      ctx.closePath();
      ctx.fill();
    }
    this.items.length = w;
    ctx.globalAlpha = 1;
  }
}
