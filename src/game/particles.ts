// Particles: gold sparkles while tracing, and confetti for celebrations (pooled).
export const MAX_PARTICLES = 320;
export const PARTICLE_LIFE_MS = 300;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  born: number;
  life: number;
  size: number;
  /** null = gold sparkle; a colour = confetti. */
  color: string | null;
  spin: number;
}

const CONFETTI = ['#F2C14E', '#FFF4C2', '#E8743B', '#F06BA0', '#7FD1B9', '#B58CFF', '#FFFFFF'];

export class Sparkles {
  private readonly items: Particle[] = [];

  private push(p: Particle): void {
    if (this.items.length >= MAX_PARTICLES) this.items.shift();
    this.items.push(p);
  }

  /** Sparkles around a point. `power` (≥ 1) makes them faster, bigger and longer-lived. */
  emit(x: number, y: number, now: number, count: number, power = 1): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (60 + Math.random() * 140) * power; // px per second
      this.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        born: now,
        life: PARTICLE_LIFE_MS * (0.8 + 0.5 * power),
        size: (4 + Math.random() * 5) * (0.8 + 0.25 * power),
        color: null,
        spin: 0,
      });
    }
  }

  /** A burst of confetti from a point. */
  confetti(x: number, y: number, now: number, count: number, spread = 1): void {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.5;
      const sp = (250 + Math.random() * 650) * spread;
      this.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        born: now,
        life: 1100 + Math.random() * 700,
        size: 9 + Math.random() * 9,
        color: CONFETTI[Math.floor(Math.random() * CONFETTI.length)],
        spin: (Math.random() - 0.5) * 14,
      });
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
      if (age >= p.life) continue;
      this.items[w++] = p;
      const f = age / p.life;
      const s = age / 1000;
      if (p.color) {
        // Confetti: air drag, gravity, tumbling.
        const drag = (1 - Math.exp(-2.2 * s)) / 2.2;
        const x = p.x + p.vx * drag;
        const y = p.y + p.vy * drag + 620 * s * s;
        ctx.globalAlpha = f > 0.75 ? (1 - f) / 0.25 : 1;
        ctx.fillStyle = p.color;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.spin * s);
        ctx.scale(1, Math.cos(p.spin * s * 1.7));
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size / 1.5);
        ctx.restore();
        continue;
      }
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
