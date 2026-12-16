// Motif functions. Each returns an ordered list of strokes (polylines) or null
// when the motif cannot fit the region / stroke budget (the caller then tries
// something else). Points are dense (≈3–4 px); the generator resamples later.
import type { Point } from '../../src/game/geometry.ts';
import type { Region, RegionName } from '../../src/content/hand.ts';
import { pick, randInt, randRange, type Rng } from './rng.ts';

export type MotifName =
  | 'vine'
  | 'dotRow'
  | 'petalFlower'
  | 'paisley'
  | 'leafCluster'
  | 'mandalaRing'
  | 'fingerBand';

export type Stroke = Point[];

export interface MotifContext {
  rng: Rng;
  region: Region;
  tolerance: number;
  /** Most strokes this motif may produce. */
  maxStrokes: number;
}

export type MotifFn = (ctx: MotifContext) => Stroke[] | null;

/** Which regions each motif may be placed in. */
export const MOTIF_REGIONS: Record<MotifName, RegionName[]> = {
  vine: ['palm', 'thumb', 'index', 'middle', 'ring', 'pinky', 'wrist'],
  dotRow: ['palm', 'index', 'middle', 'ring', 'wrist'],
  petalFlower: ['palm'],
  paisley: ['palm', 'wrist'],
  leafCluster: ['palm', 'wrist'],
  mandalaRing: ['palm'],
  fingerBand: ['thumb', 'index', 'middle', 'ring', 'pinky'],
};

/** Gap kept between a motif and the hand edge on top of the tolerance. */
const SAFETY = 6;
/** Strokes that share a start point are exempt from the separation rule within this many tolerances of it. */
export const SHARED_START_EXEMPT_FACTOR = 2.5;

// ---------- frame helpers ----------

interface Frame {
  o: Point;
  u: Point; // along the axis
  v: Point; // across the axis
  len: number;
  halfWidth: number;
  isFinger: boolean;
}

function frameOf(region: Region): Frame {
  const [a, b] = region.axis;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const u: Point = [dx / len, dy / len];
  const v: Point = [-u[1], u[0]];
  const isFinger = region.name !== 'palm' && region.name !== 'wrist';
  return { o: a, u, v, len, halfWidth: region.width / 2, isFinger };
}

function at(f: Frame, s: number, t: number): Point {
  return [f.o[0] + f.u[0] * s + f.v[0] * t, f.o[1] + f.u[1] * s + f.v[1] * t];
}

/** Usable [s0, s1] range along the region axis. */
function axisRange(f: Frame, tol: number): [number, number] {
  if (f.isFinger) {
    // Base sits on the palm; the tip cap extends one radius beyond the axis end.
    return [45, f.len + Math.max(0, f.halfWidth - tol - SAFETY) * 0.6];
  }
  const m = tol + SAFETY + 30;
  return [m, f.len - m];
}

const dir = (a: number): Point => [Math.cos(a), Math.sin(a)];
const add = (p: Point, q: Point, k = 1): Point => [p[0] + q[0] * k, p[1] + q[1] * k];

/** A random point inside the region polygon kept `inset` away from the axis ends / sides (palm/wrist). */
function randomCentre(f: Frame, rng: Rng, inset: number, tol: number): Point | null {
  const sLo = inset + tol;
  const sHi = f.len - inset - tol;
  const tLim = f.halfWidth - inset - tol;
  if (sHi < sLo || tLim < 0) return null;
  return at(f, randRange(rng, sLo, sHi), randRange(rng, -tLim, tLim));
}

// ---------- motifs ----------

export const vine: MotifFn = ({ rng, region, tolerance: tol }) => {
  const f = frameOf(region);
  const [r0, r1] = axisRange(f, tol);
  const span = r1 - r0;
  const length = span * randRange(rng, 0.7, 1);
  const s0 = r0 + rng() * (span - length);
  const avail = f.halfWidth - tol - SAFETY;
  if (avail < 8) return null;

  let loops = randInt(rng, 0, 4);
  let loopR = randRange(rng, 7, 13);
  let amp = avail * randRange(rng, 0.35, 0.8);
  if (loops > 0) {
    amp = Math.min(amp, avail - 2 * loopR);
    if (amp < 6) {
      loops = 0;
      amp = avail * randRange(rng, 0.35, 0.8);
    }
  }
  if (f.isFinger) amp = Math.min(amp, avail);
  const waves = Math.max(1, Math.round(length / randRange(rng, 130, 200)));
  const k = (Math.PI * 2 * waves) / length;
  const phase = rng() < 0.5 ? 0 : Math.PI;
  const tOff = f.isFinger ? 0 : randRange(rng, -1, 1) * Math.max(0, avail - amp) * 0.5;
  const reverse = !f.isFinger && rng() < 0.5;

  // Loop positions at wave crests (|sin| = 1).
  const crestS: number[] = [];
  for (let c = 0; c < waves * 2; c++) crestS.push(((c + 0.5) * Math.PI - phase) / k);
  const loopAt = new Set<number>();
  const crestsInRange = crestS.filter((s) => s > 10 && s < length - 10);
  while (loopAt.size < Math.min(loops, crestsInRange.length)) loopAt.add(pick(rng, crestsInRange));
  const loopList = [...loopAt].sort((a, b) => a - b);

  const pts: Point[] = [];
  const step = 3;
  let li = 0;
  for (let d = 0; d <= length; d += step) {
    const sl = reverse ? length - d : d;
    const t = tOff + amp * Math.sin(k * sl + phase);
    const p = at(f, s0 + sl, t);
    pts.push(p);
    const target = reverse ? loopList[loopList.length - 1 - li] : loopList[li];
    if (li < loopList.length && Math.abs(sl - target) < step / 2 + 1e-9) {
      li++;
      // Small leaf loop on the outside of the crest, tangent to the vine.
      const side = Math.sign(Math.sin(k * sl + phase)) || 1;
      const c = add(p, f.v, side * loopR);
      const a0 = Math.atan2(p[1] - c[1], p[0] - c[0]);
      const travel: Point = reverse ? [-f.u[0], -f.u[1]] : f.u;
      const tanPos: Point = [-Math.sin(a0), Math.cos(a0)];
      const sgn = tanPos[0] * travel[0] + tanPos[1] * travel[1] >= 0 ? 1 : -1;
      const n = 14;
      for (let i = 1; i < n; i++) pts.push(add(c, dir(a0 + (sgn * 2 * Math.PI * i) / n), loopR));
      pts.push(p);
    }
  }
  return [pts];
};

function spiral(c: Point, outerR: number, turns: number, rot: number, cw: boolean): Stroke {
  const pts: Point[] = [];
  const total = turns * 2 * Math.PI;
  const inner = 3;
  const n = Math.ceil(turns * 28);
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    const a = rot + (cw ? 1 : -1) * total * f;
    const r = inner + (outerR - inner) * f;
    pts.push(add(c, dir(a), r));
  }
  return pts;
}

export const dotRow: MotifFn = ({ rng, region, tolerance: tol, maxStrokes }) => {
  const f = frameOf(region);
  const R = randRange(rng, 24, 30);
  const spacing = 2 * R + 2 * tol + randRange(rng, 10, 22);
  const [r0, r1] = axisRange(f, tol);
  const lo = r0 + R;
  const hi = r1 - R;
  const fit = Math.floor((hi - lo) / spacing) + 1;
  const maxN = Math.min(7, maxStrokes, fit);
  if (maxN < 3) return null;
  const n = randInt(rng, 3, maxN);
  const used = (n - 1) * spacing;
  const s0 = lo + rng() * (hi - lo - used);
  const tLim = Math.max(0, f.halfWidth - tol - SAFETY - R);
  if (f.halfWidth - tol - SAFETY - R < 0) return null;
  const t = f.isFinger ? 0 : randRange(rng, -tLim, tLim) * 0.6;
  const cw = rng() < 0.5;
  const rot = rng() * Math.PI * 2;
  const reverse = rng() < 0.5;
  const strokes: Stroke[] = [];
  for (let i = 0; i < n; i++) {
    const s = s0 + (reverse ? n - 1 - i : i) * spacing;
    strokes.push(spiral(at(f, s, t), R, 1.75, rot, cw));
  }
  return strokes;
};

export const petalFlower: MotifFn = ({ rng, region, tolerance: tol, maxStrokes }) => {
  const ks = [3, 4, 5].filter((k) => k <= maxStrokes);
  if (ks.length === 0) return null;
  const k = pick(rng, ks);
  const f = frameOf(region);
  const r0 = tol / Math.sin(Math.PI / k) + randRange(rng, 8, 14);
  const a = randRange(rng, 95, 135);
  const c = randomCentre(f, rng, r0 + a + SAFETY, 0);
  if (!c) return null;
  const phi0 = rng() * Math.PI * 2;
  const cw = rng() < 0.5;
  const strokes: Stroke[] = [];
  const half = Math.PI / (2 * k);
  const n = 48;
  for (let i = 0; i < k; i++) {
    const th = phi0 + ((cw ? 1 : -1) * 2 * Math.PI * i) / k;
    const apex = add(c, dir(th), r0);
    const pts: Point[] = [];
    for (let j = 0; j <= n; j++) {
      const phi = -half + (2 * half * j) / n;
      const rho = a * Math.cos(k * phi);
      pts.push(add(apex, dir(th + phi), Math.max(0, rho)));
    }
    strokes.push(pts);
  }
  return strokes;
};

function cubic(p0: Point, p1: Point, p2: Point, p3: Point, n: number, out: Point[]): void {
  for (let i = out.length ? 1 : 0; i <= n; i++) {
    const t = i / n;
    const m = 1 - t;
    const a = m * m * m;
    const b = 3 * m * m * t;
    const c = 3 * m * t * t;
    const d = t * t * t;
    out.push([a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1]]);
  }
}

export const paisley: MotifFn = ({ rng, region, tolerance: tol }) => {
  const f = frameOf(region);
  const R = randRange(rng, region.name === 'wrist' ? 34 : 52, region.name === 'wrist' ? 40 : 66);
  const c = randomCentre(f, rng, 2.4 * R + SAFETY, tol);
  if (!c) return null;
  const rot = rng() * Math.PI * 2;
  const mirror = rng() < 0.5 ? -1 : 1;
  const cs = Math.cos(rot);
  const sn = Math.sin(rot);
  const T = (x: number, y: number): Point => {
    const X = x * R * mirror;
    const Y = y * R;
    return [c[0] + X * cs - Y * sn, c[1] + X * sn + Y * cs];
  };
  const pts: Point[] = [];
  cubic(T(0.8, -2.3), T(1.3, -1.3), T(1.25, 0.6), T(0, 1), 30, pts);
  cubic(T(0, 1), T(-1.25, 1.4), T(-1.4, -0.5), T(-0.6, -1.0), 30, pts);
  cubic(T(-0.6, -1.0), T(-0.2, -1.4), T(0.4, -1.8), T(0.8, -2.3), 18, pts);
  if (rng() < 0.5) {
    // Inner curl: from the tip down the middle into a small spiral.
    cubic(T(0.8, -2.3), T(0.4, -1.6), T(0.2, -0.9), T(0.15, -0.3), 18, pts);
    const cc = T(0, 0);
    const start = T(0.15, -0.3);
    const a0 = Math.atan2(start[1] - cc[1], start[0] - cc[0]);
    const r0 = Math.hypot(start[0] - cc[0], start[1] - cc[1]);
    const sgn = mirror;
    for (let i = 1; i <= 24; i++) {
      const fr = i / 24;
      pts.push(add(cc, dir(a0 + sgn * fr * Math.PI * 1.6), r0 * (1 - 0.55 * fr)));
    }
  }
  return [pts];
};

export const leafCluster: MotifFn = ({ rng, region, tolerance: tol, maxStrokes }) => {
  const maxN = Math.min(5, maxStrokes);
  if (maxN < 3) return null;
  const n = randInt(rng, 3, maxN);
  const L = randRange(rng, region.name === 'wrist' ? 80 : 120, region.name === 'wrist' ? 90 : 160);
  const f = frameOf(region);
  // Gap angle needed between neighbouring leaves outside the exemption radius.
  const gap = 2 * Math.asin(1 / SHARED_START_EXEMPT_FACTOR) + (8 * Math.PI) / 180;
  const maxHalf = (2 * Math.PI) / n / 2 - gap / 2;
  const wl = Math.min(0.13, Math.tan(maxHalf) / Math.PI);
  const W = L * wl;
  const halfAngle = Math.atan(Math.PI * wl);
  const spacing = 2 * halfAngle + gap;
  const base = randomCentre(f, rng, L + SAFETY, tol);
  if (!base) return null;
  const mid = rng() * Math.PI * 2;
  const first = mid - ((n - 1) * spacing) / 2;
  const strokes: Stroke[] = [];
  const m = 26;
  for (let i = 0; i < n; i++) {
    const d = dir(first + i * spacing);
    const nrm: Point = [-d[1], d[0]];
    const pts: Point[] = [];
    for (let j = 0; j <= m; j++) {
      const s = j / m;
      pts.push(add(add(base, d, s * L), nrm, W * Math.sin(Math.PI * s)));
    }
    for (let j = m - 1; j >= 0; j--) {
      const s = j / m;
      pts.push(add(add(base, d, s * L), nrm, -W * Math.sin(Math.PI * s)));
    }
    strokes.push(pts);
  }
  return strokes;
};

export const mandalaRing: MotifFn = ({ rng, region, tolerance: tol, maxStrokes }) => {
  const f = frameOf(region);
  const Rc = randRange(rng, 70, 100);
  const Rs = Rc + 2 * tol + 8;
  const minChord = 42;
  const maxByGeom = Math.floor((2 * Math.PI * Rs) / (minChord + 2 * tol + 8));
  const maxN = Math.min(8, maxStrokes - 1, maxByGeom);
  if (maxN < 6) return null;
  const n = randInt(rng, 6, maxN);
  const slot = (2 * Math.PI * Rs) / n;
  const chord = Math.min(slot - 2 * tol - 8, 70);
  const outer = Rs + chord / 2;
  const c = randomCentre(f, rng, outer + SAFETY, 0);
  if (!c) return null;
  const phi0 = rng() * Math.PI * 2;
  const strokes: Stroke[] = [];
  const ring: Point[] = [];
  for (let i = 0; i <= 96; i++) ring.push(add(c, dir(phi0 + (2 * Math.PI * i) / 96), Rc));
  strokes.push(ring);
  for (let i = 0; i < n; i++) {
    const th = phi0 + (2 * Math.PI * i) / n;
    const m = add(c, dir(th), Rs);
    // Semicircle from one end of the chord, bulging outward, to the other.
    const pts: Point[] = [];
    for (let j = 0; j <= 20; j++) {
      const a = th - Math.PI / 2 + (Math.PI * j) / 20;
      pts.push(add(m, dir(a), chord / 2));
    }
    strokes.push(pts);
  }
  return strokes;
};

export const fingerBand: MotifFn = ({ rng, region, tolerance: tol, maxStrokes }) => {
  const f = frameOf(region);
  const maxN = Math.min(3, maxStrokes);
  if (maxN < 1) return null;
  const n = randInt(rng, 1, maxN);
  const halfChord = f.halfWidth - tol - SAFETY;
  if (halfChord * 2 < 55) return null;
  const sag = randRange(rng, 6, 12);
  const gap = 2 * tol + sag + randRange(rng, 10, 24);
  const [r0, r1] = axisRange(f, tol);
  const lo = r0 + sag;
  const hi = Math.min(r1, f.len) - 10;
  if ((n - 1) * gap > hi - lo) return null;
  const s0 = lo + rng() * (hi - lo - (n - 1) * gap);
  const strokes: Stroke[] = [];
  for (let i = 0; i < n; i++) {
    const s = s0 + i * gap;
    const pts: Point[] = [];
    for (let j = 0; j <= 24; j++) {
      const x = -1 + (2 * j) / 24;
      // Arc sags toward the finger base like a ring.
      pts.push(at(f, s - sag * (1 - x * x), x * halfChord));
    }
    strokes.push(pts);
  }
  return strokes;
};

export const MOTIFS: Record<MotifName, MotifFn> = {
  vine,
  dotRow,
  petalFlower,
  paisley,
  leafCluster,
  mandalaRing,
  fingerBand,
};
