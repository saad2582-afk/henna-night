// The single stylized open-palm hand (thumb on the left, fingers pointing up)
// and its named regions. Logical canvas: 1080 × 1920.
import type { Point } from '../game/geometry.ts';

export const CANVAS_W = 1080;
export const CANVAS_H = 1920;

export const SKIN_FILL = '#E8C4A0';
export const SKIN_OUTLINE = '#C89B74';

export type RegionName = 'palm' | 'thumb' | 'index' | 'middle' | 'ring' | 'pinky' | 'wrist';

export interface Region {
  name: RegionName;
  /** Polygon (inside the hand) that motifs of this region are placed in. */
  polygon: Point[];
  /** Long axis, base → tip for fingers, left → right for palm/wrist. */
  axis: [Point, Point];
  /** Usable width across the axis. */
  width: number;
}

const r = (n: number): number => Math.round(n * 10) / 10;

function arc(cx: number, cy: number, rad: number, a0: number, a1: number, steps: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = a0 + ((a1 - a0) * i) / steps;
    out.push([r(cx + rad * Math.cos(a)), r(cy + rad * Math.sin(a))]);
  }
  return out;
}

function line(a: Point, b: Point, steps: number, includeStart = true): Point[] {
  const out: Point[] = [];
  for (let i = includeStart ? 0 : 1; i <= steps; i++) {
    const f = i / steps;
    out.push([r(a[0] + (b[0] - a[0]) * f), r(a[1] + (b[1] - a[1]) * f)]);
  }
  return out;
}

interface Finger {
  name: RegionName;
  cx: number;
  radius: number;
  tipY: number; // topmost y of the finger
  leftBaseY: number;
  rightBaseY: number;
}

// Fingers left → right (index … pinky). Tips are capsule ends.
const FINGERS: Finger[] = [
  { name: 'index', cx: 340, radius: 58, tipY: 470, leftBaseY: 975, rightBaseY: 940 },
  { name: 'middle', cx: 470, radius: 60, tipY: 380, leftBaseY: 940, rightBaseY: 935 },
  { name: 'ring', cx: 598, radius: 57, tipY: 440, leftBaseY: 935, rightBaseY: 945 },
  { name: 'pinky', cx: 718, radius: 49, tipY: 600, leftBaseY: 945, rightBaseY: 1000 },
];

// Thumb: capsule from base centre A to tip centre B.
const THUMB_A: Point = [330, 1250];
const THUMB_B: Point = [175, 930];
const THUMB_R = 62;

function buildOutline(): Point[] {
  const pts: Point[] = [];
  const push = (...ps: Point[]) => {
    for (const p of ps) {
      const last = pts[pts.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
    }
  };

  // Wrist, left side, bottom → up.
  push([405, 1700], [396, 1630], [390, 1560], [378, 1500], [356, 1452]);

  // Thumb.
  const dx = THUMB_B[0] - THUMB_A[0];
  const dy = THUMB_B[1] - THUMB_A[1];
  const len = Math.hypot(dx, dy);
  const d: Point = [dx / len, dy / len];
  const nOut: Point = [d[1], -d[0]]; // left/outer side
  const outerTip: Point = [THUMB_B[0] + nOut[0] * THUMB_R, THUMB_B[1] + nOut[1] * THUMB_R];
  // Outer edge from where it leaves the palm (on the same line) up to the tip.
  const outerBase: Point = [outerTip[0] - d[0] * 520, outerTip[1] - d[1] * 520];
  push(...line(outerBase, outerTip, 3).slice(1));
  const aOut = Math.atan2(nOut[1], nOut[0]);
  push(...arc(THUMB_B[0], THUMB_B[1], THUMB_R, aOut, aOut + Math.PI, 7).slice(1));
  const innerTip: Point = [THUMB_B[0] - nOut[0] * THUMB_R, THUMB_B[1] - nOut[1] * THUMB_R];
  // Inner edge runs down until it meets the web next to the index finger.
  const innerWeb: Point = [innerTip[0] - d[0] * 105, innerTip[1] - d[1] * 105];
  push(...line(innerTip, innerWeb, 3).slice(1));
  push([272, 1005]);

  // Fingers.
  FINGERS.forEach((f, i) => {
    const left = f.cx - f.radius;
    const right = f.cx + f.radius;
    const tipC = f.tipY + f.radius;
    push(...line([left, f.leftBaseY], [left, tipC], 2, i !== 0));
    push(...arc(f.cx, tipC, f.radius, Math.PI, 2 * Math.PI, 7).slice(1));
    push(...line([right, tipC], [right, f.rightBaseY], 2).slice(1));
    const next = FINGERS[i + 1];
    if (next) {
      // Small rounded valley between the fingers.
      const nl = next.cx - next.radius;
      const cx = (right + nl) / 2;
      const cy = Math.max(f.rightBaseY, next.leftBaseY);
      const rad = (nl - right) / 2;
      push([right, cy], ...arc(cx, cy, rad, Math.PI, 0, 2).slice(1, -1), [nl, cy]);
    }
  });

  // Palm, right side, top → bottom, then wrist.
  push([771, 1060], [776, 1140], [779, 1230], [774, 1320], [760, 1400], [732, 1465], [698, 1520], [688, 1580], [682, 1640], [678, 1700]);
  // Bottom edge right → left.
  push([620, 1706], [540, 1708], [460, 1706]);
  return pts;
}

/** Horizontal shift that centres the hand on the canvas (geometry above is authored off-centre). */
const DX = 94;
const shift = (pts: Point[]): Point[] => pts.map(([x, y]) => [x + DX, y] as Point);

export const HAND_OUTLINE: Point[] = shift(buildOutline());

function capsule(base: Point, tip: Point, width: number, steps = 8): Point[] {
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  const h = width / 2;
  const a = Math.atan2(uy, ux);
  return [
    ...arc(tip[0], tip[1], h, a - Math.PI / 2, a + Math.PI / 2, steps),
    ...arc(base[0], base[1], h, a + Math.PI / 2, a + (3 * Math.PI) / 2, steps),
  ];
}

function fingerRegion(f: Finger): Region {
  const base: Point = [f.cx, Math.min(f.leftBaseY, f.rightBaseY) - 10];
  const tip: Point = [f.cx, f.tipY + f.radius];
  return { name: f.name, polygon: capsule(base, tip, f.radius * 2), axis: [base, tip], width: f.radius * 2 };
}

const THUMB_REGION_BASE: Point = [290, 1170];

const RAW_REGIONS: Record<RegionName, Region> = {
  palm: {
    name: 'palm',
    polygon: [[330, 1010], [765, 1010], [774, 1230], [760, 1380], [700, 1440], [420, 1440], [345, 1360], [300, 1240]],
    axis: [[320, 1220], [765, 1220]],
    width: 420,
  },
  thumb: {
    name: 'thumb',
    polygon: capsule(THUMB_REGION_BASE, THUMB_B, THUMB_R * 2),
    axis: [THUMB_REGION_BASE, THUMB_B],
    width: THUMB_R * 2,
  },
  index: fingerRegion(FINGERS[0]),
  middle: fingerRegion(FINGERS[1]),
  ring: fingerRegion(FINGERS[2]),
  pinky: fingerRegion(FINGERS[3]),
  wrist: {
    name: 'wrist',
    polygon: [[392, 1500], [690, 1500], [682, 1690], [404, 1690]],
    axis: [[398, 1595], [684, 1595]],
    width: 190,
  },
};

export const REGIONS = Object.fromEntries(
  Object.entries(RAW_REGIONS).map(([k, reg]) => [
    k,
    { ...reg, polygon: shift(reg.polygon), axis: shift(reg.axis) as [Point, Point] },
  ]),
) as Record<RegionName, Region>;

/** Order strokes are traced in: palm first, then fingers left → right, then wrist. */
export const REGION_ORDER: RegionName[] = ['palm', 'thumb', 'index', 'middle', 'ring', 'pinky', 'wrist'];
