// Pure 2D geometry helpers shared by the game and the content tool.

export type Point = readonly [number, number];
export type Polyline = readonly Point[];

export function dist(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function dist2(a: Point, b: Point): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
}

export function polylineLength(pts: Polyline): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1], pts[i]);
  return len;
}

/**
 * Resample a polyline to points spaced `step` apart along its arc length.
 * Always includes the first point; includes the last point if the remainder is
 * non-trivial. A single-point (or zero-length) polyline returns that one point.
 */
export function resample(pts: Polyline, step: number): Point[] {
  if (pts.length === 0) return [];
  const out: Point[] = [[pts[0][0], pts[0][1]]];
  let carry = 0; // distance travelled since the last emitted point
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const seg = dist(a, b);
    if (seg === 0) continue;
    let t = step - carry; // distance along this segment of the next sample
    while (t <= seg) {
      const f = t / seg;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      t += step;
    }
    carry = seg - (t - step);
  }
  const last = pts[pts.length - 1];
  if (carry > step * 0.25) out.push([last[0], last[1]]);
  return out;
}

/** Sum of absolute heading changes along the polyline, in radians. */
export function totalTurningAngle(pts: Polyline): number {
  let total = 0;
  let prev: number | null = null;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    if (dx === 0 && dy === 0) continue;
    const h = Math.atan2(dy, dx);
    if (prev !== null) {
      let d = h - prev;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      total += Math.abs(d);
    }
    prev = h;
  }
  return total;
}

export function pointInPolygon(p: Point, poly: Polyline): boolean {
  let inside = false;
  const [x, y] = p;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function distToSegment(p: Point, a: Point, b: Point): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const l2 = vx * vx + vy * vy;
  let t = l2 === 0 ? 0 : ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * vx), p[1] - (a[1] + t * vy));
}

/** Distance from p to the boundary of a closed polygon. */
export function distToPolygonEdge(p: Point, poly: Polyline): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const d = distToSegment(p, poly[j], poly[i]);
    if (d < best) best = d;
  }
  return best;
}

/** Signed inner margin: positive distance to the edge when inside, negative when outside. */
export function insideMargin(p: Point, poly: Polyline): number {
  const d = distToPolygonEdge(p, poly);
  return pointInPolygon(p, poly) ? d : -d;
}

/** Minimum distance between any point of `a` and any point of `b`. */
export function minPointSetDistance(a: Polyline, b: Polyline): number {
  let best = Infinity;
  for (const p of a) {
    for (const q of b) {
      const d = dist2(p, q);
      if (d < best) best = d;
    }
  }
  return Math.sqrt(best);
}
