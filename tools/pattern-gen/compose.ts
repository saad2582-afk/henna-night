// Level composition: the "free" random mix (C1) and the design styles (C3).
// A composition is a list of placed motifs; the generator flattens, validates
// and scores it.
import { HAND_OUTLINE, REGIONS, type Region, type RegionName } from '../../src/content/hand.ts';
import { dist, dist2, insideMargin, resample, type Point } from '../../src/game/geometry.ts';
import type { BandSpec } from './bands.ts';
import { MOTIF_REGIONS, MOTIFS, type MotifName, type Stroke } from './motifs.ts';
import { pick, randInt, randRange, type Rng } from './rng.ts';

export type StyleName = 'free' | 'khaleeji' | 'arabic' | 'indian';

export interface Placed {
  motif: MotifName;
  region: RegionName;
  strokes: Stroke[];
}

export interface ComposeOptions {
  tolerance?: number;
  /** Motif the level is built around (free style only; placed first). */
  main?: MotifName;
  style?: StyleName;
}

const FIT_STEP = 8;

/** Quick pre-check that new strokes sit inside the hand and clear of strokes already placed. */
export function fits(strokes: Stroke[], placed: Placed[], tolerance: number): boolean {
  const pts = strokes.flatMap((s) => resample(s, FIT_STEP));
  for (const p of pts) if (insideMargin(p, HAND_OUTLINE) < tolerance) return false;
  const need2 = 4 * tolerance * tolerance;
  for (const other of placed) {
    for (const s of other.strokes) {
      for (const q of resample(s, FIT_STEP)) {
        for (const p of pts) if (dist2(p, q) < need2) return false;
      }
    }
  }
  return true;
}

const strokeCount = (placed: Placed[]) => placed.reduce((n, p) => n + p.strokes.length, 0);

// ------------------------------------------------------------------ free style

/** C1: a random mix around a main motif. */
export function composeFree(rng: Rng, spec: BandSpec, opts: ComposeOptions = {}): Placed[] | null {
  const tolerance = opts.tolerance ?? spec.tolerance;
  const [lo, hi] = spec.strokes;
  const target = randInt(rng, lo, hi);
  const usage = new Map<RegionName, number>();
  const capacity = (r: RegionName) => spec.regionCapacity[r] ?? 1;
  const placed: Placed[] = [];
  let count = 0;
  for (let guard = 0; count < target && guard < 60; guard++) {
    const first = placed.length === 0;
    if (first && guard >= 20) return null; // the main motif would not fit
    const motif = first ? (opts.main ?? pick(rng, spec.mainMotifs)) : pick(rng, spec.motifs);
    const regions = MOTIF_REGIONS[motif].filter((r) => (usage.get(r) ?? 0) < capacity(r));
    if (regions.length === 0) continue;
    const region = pick(rng, regions);
    const remaining = target - count;
    // Leave room for the motifs still needed so no single motif fills a level.
    const stillNeeded = Math.max(first && target >= 4 ? 1 : 0, spec.minMotifs - placed.length - 1);
    const budget = remaining - stillNeeded;
    if (budget < 1) break;
    const strokes = MOTIFS[motif]({ rng, region: REGIONS[region], tolerance, maxStrokes: budget });
    if (!strokes || strokes.length === 0 || strokes.length > remaining) continue;
    if (!fits(strokes, placed, tolerance)) continue;
    placed.push({ motif, region, strokes });
    usage.set(region, (usage.get(region) ?? 0) + 1);
    count += strokes.length;
  }
  return count >= lo && count <= hi && placed.length >= spec.minMotifs ? placed : null;
}

// ------------------------------------------------------------------ styles

const FINGERS: RegionName[] = ['index', 'middle', 'ring', 'pinky'];
const centroid = (poly: readonly Point[]): Point => [
  poly.reduce((a, p) => a + p[0], 0) / poly.length,
  poly.reduce((a, p) => a + p[1], 0) / poly.length,
];
/** Palm centre: the anchor for centrepieces. */
const PALM_CENTRE: Point = (() => {
  const c = centroid(REGIONS.palm.polygon);
  return [c[0], c[1] - 10];
})();
/** Where the Arabic trail's flower sits (lower palm, pinky side) and where the trail heads (index base). */
const ARABIC_FLOWER: Point = [PALM_CENTRE[0] + 70, PALM_CENTRE[1] + 70];
const INDEX_BASE: Point = [REGIONS.index.axis[0][0] + 12, REGIONS.index.axis[0][1] + 105];

interface StyleCtx {
  rng: Rng;
  spec: BandSpec;
  tolerance: number;
  placed: Placed[];
  /** Strokes the level may still take. */
  left: () => number;
}

/** Try a motif a few times; on success add it to the composition. */
function tryPlace(
  ctx: StyleCtx,
  motif: MotifName,
  region: RegionName | Region,
  opts: { anchor?: Point; scale?: number; maxStrokes?: number; minStrokes?: number; fullSpan?: boolean } = {},
  tries = 8,
): Placed | null {
  const reg = typeof region === 'string' ? REGIONS[region] : region;
  const maxStrokes = Math.min(opts.maxStrokes ?? ctx.left(), ctx.left());
  if (maxStrokes < (opts.minStrokes ?? 1)) return null;
  for (let i = 0; i < tries; i++) {
    const strokes = MOTIFS[motif]({ rng: ctx.rng, region: reg, tolerance: ctx.tolerance, maxStrokes, anchor: opts.anchor, scale: opts.scale, fullSpan: opts.fullSpan });
    if (!strokes || strokes.length === 0 || strokes.length > maxStrokes || strokes.length < (opts.minStrokes ?? 1)) continue;
    if (!fits(strokes, ctx.placed, ctx.tolerance)) continue;
    const p: Placed = { motif, region: reg.name, strokes };
    ctx.placed.push(p);
    return p;
  }
  return null;
}

function maxRadius(p: Placed, c: Point): number {
  let r = 0;
  for (const s of p.strokes) for (const q of s) r = Math.max(r, dist(q, c));
  return r;
}

function centreOf(p: Placed): Point {
  return centroid(p.strokes.flat());
}

function shuffled<T>(rng: Rng, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Fingertip caps on the given fingers while strokes remain; returns how many were placed. */
function caps(ctx: StyleCtx, fingers: RegionName[]): number {
  let n = 0;
  for (const f of fingers) if (ctx.left() > 0 && tryPlace(ctx, 'fingertipCap', f, { maxStrokes: 1 })) n++;
  return n;
}

/**
 * Khaleeji / Gulf: one bold centrepiece on the palm, fingertip caps, and a
 * simple wrist detail. Clean, symmetrical, lots of skin showing.
 */
function khaleeji(ctx: StyleCtx): boolean {
  const band = ctx.spec.band;
  const capFingers: RegionName[] =
    band === 'easy' ? shuffled(ctx.rng, [['middle'], ['index', 'middle'], ['middle', 'ring']])[0] as RegionName[] : band === 'medium' ? shuffled(ctx.rng, [['index', 'middle', 'ring'], ['middle', 'ring'], ['index', 'middle']])[0] as RegionName[] : FINGERS;
  const reserve = capFingers.length;
  // The centrepiece varies so Khaleeji levels don't all look the same.
  const options: MotifName[] =
    band === 'hard' ? ['mandalaRing', 'mandalaRing', 'petalFlower', 'leafCluster'] : ['petalFlower', 'leafCluster', 'paisley', 'swirl'];
  const centreMotif = pick(ctx.rng, options);
  const centre = tryPlace(ctx, centreMotif, 'palm', {
    anchor: PALM_CENTRE,
    scale: centreMotif === 'mandalaRing' ? 1 : band === 'easy' ? 0.8 : 1,
    maxStrokes: ctx.left() - reserve - (band === 'hard' ? 1 : 0),
  });
  if (!centre) return false;
  caps(ctx, capFingers);
  if (band !== 'easy' && ctx.left() >= 3) tryPlace(ctx, 'wristCuff', 'wrist', { minStrokes: 3 });
  if (band === 'hard' && ctx.left() >= 1) caps(ctx, ['thumb']);
  if (band !== 'easy' && ctx.left() >= 1) tryPlace(ctx, 'dotRow', 'wrist', { minStrokes: 3 }, 4);
  return true;
}

/**
 * Arabic: a flowing diagonal trail. A flower low on the palm, a leafy vine
 * running from it toward the index finger, the trail continuing up the index
 * finger to a fingertip cap. Open space elsewhere.
 */
function arabic(ctx: StyleCtx): boolean {
  const band = ctx.spec.band;
  const flowerStrokes = band === 'easy' ? 3 : Math.min(4, ctx.left() - 2);
  // The trail starts from a flower or a cluster of leaves.
  const head: MotifName = pick(ctx.rng, ['petalFlower', 'petalFlower', 'leafCluster']);
  const flower = tryPlace(ctx, head, 'palm', { anchor: ARABIC_FLOWER, scale: 0.72, maxStrokes: flowerStrokes, minStrokes: 3 });
  if (!flower) return false;
  // The trail: a vine on a diagonal "region" from the flower's edge to the index base.
  const c = centreOf(flower);
  const r = maxRadius(flower, c);
  const dx = INDEX_BASE[0] - c[0];
  const dy = INDEX_BASE[1] - c[1];
  const len = Math.hypot(dx, dy);
  const gap = r + 2 * ctx.tolerance + 12;
  const start: Point = [c[0] + (dx / len) * gap, c[1] + (dy / len) * gap];
  const trailRegion: Region = {
    name: 'palm',
    polygon: [],
    axis: [start, INDEX_BASE],
    width: 2 * (ctx.tolerance + 6 + 26),
  };
  if (!tryPlace(ctx, 'vine', trailRegion, { maxStrokes: 1, fullSpan: true }, 12)) return false;
  if (ctx.left() >= 1) caps(ctx, ['index']);
  if (ctx.left() >= 1) tryPlace(ctx, 'vine', 'index', { maxStrokes: 1 }, 10);
  // Medium/hard: a few accents.
  if (band !== 'easy') {
    for (const extra of shuffled(ctx.rng, ['wristCuff', 'swirl', 'leafCluster', 'dotRow'] as MotifName[])) {
      if (ctx.left() < 1) break;
      if (extra === 'wristCuff') tryPlace(ctx, 'wristCuff', 'wrist', { minStrokes: 3 }, 4);
      else if (extra === 'swirl') tryPlace(ctx, 'swirl', 'thumb', {}, 4);
      else if (extra === 'leafCluster') tryPlace(ctx, 'leafCluster', 'palm', { anchor: [PALM_CENTRE[0] + 120, PALM_CENTRE[1] - 110], scale: 0.7, minStrokes: 3 }, 6);
      else tryPlace(ctx, 'dotRow', 'wrist', { minStrokes: 3 }, 4);
    }
  }
  return true;
}

/**
 * Indian-inspired (hard only): a large multi-ring mandala filling the palm,
 * loop chains running down the fingers and caps on the others.
 */
function indian(ctx: StyleCtx): boolean {
  const chains = shuffled(ctx.rng, FINGERS).slice(0, randInt(ctx.rng, 2, 3));
  const others = FINGERS.filter((f) => !chains.includes(f));
  const centre = tryPlace(ctx, 'mandalaRing', 'palm', {
    anchor: PALM_CENTRE,
    scale: randRange(ctx.rng, 1, 1.15),
    maxStrokes: ctx.left() - chains.length - others.length,
  });
  if (!centre) return false;
  for (const f of chains) if (ctx.left() > 0) tryPlace(ctx, 'loopChain', f, { maxStrokes: 1 }, 6);
  caps(ctx, others);
  if (ctx.left() >= 1) caps(ctx, ['thumb']);
  if (ctx.left() >= 3) tryPlace(ctx, 'wristCuff', 'wrist', { minStrokes: 3 }, 4);
  return true;
}

const STYLES: Record<Exclude<StyleName, 'free'>, (ctx: StyleCtx) => boolean> = { khaleeji, arabic, indian };

type Filler = [MotifName, RegionName, { anchor?: Point; scale?: number; minStrokes?: number; maxStrokes?: number }?];

/** Details each style adds after its core design until the level's stroke target is reached. */
const FILLERS: Record<Exclude<StyleName, 'free'>, Filler[]> = {
  khaleeji: [
    ['fingertipCap', 'index'], ['fingertipCap', 'middle'], ['fingertipCap', 'ring'], ['fingertipCap', 'pinky'], ['fingertipCap', 'thumb'],
    ['fingerBand', 'index', { maxStrokes: 2 }], ['fingerBand', 'middle', { maxStrokes: 2 }], ['fingerBand', 'ring', { maxStrokes: 2 }],
    ['dotRow', 'wrist', { minStrokes: 3 }], ['wristCuff', 'wrist', { minStrokes: 3 }], ['swirl', 'thumb'],
  ],
  arabic: [
    ['leafCluster', 'palm', { anchor: [PALM_CENTRE[0] + 120, PALM_CENTRE[1] - 110], scale: 0.7, minStrokes: 3 }],
    ['swirl', 'thumb'], ['loopChain', 'pinky'], ['loopChain', 'ring'], ['fingertipCap', 'middle'],
    ['dotRow', 'wrist', { minStrokes: 3 }], ['wristCuff', 'wrist', { minStrokes: 3 }], ['vine', 'middle'],
  ],
  indian: [
    ['fingerBand', 'index', { maxStrokes: 2 }], ['fingerBand', 'middle', { maxStrokes: 2 }], ['fingerBand', 'ring', { maxStrokes: 2 }],
    ['fingerBand', 'pinky', { maxStrokes: 2 }], ['dotRow', 'wrist', { minStrokes: 3 }], ['swirl', 'thumb'], ['fingerBand', 'thumb', { maxStrokes: 2 }],
  ],
};

/** Compose one level in the requested style. Returns null when it does not come out right. */
export function composeLevel(rng: Rng, spec: BandSpec, opts: ComposeOptions = {}): Placed[] | null {
  const style = opts.style ?? 'free';
  if (style === 'free') return composeFree(rng, spec, opts);
  const tolerance = opts.tolerance ?? spec.tolerance;
  const [lo, hi] = spec.strokes;
  const target = randInt(rng, lo, hi);
  const placed: Placed[] = [];
  const ctx: StyleCtx = { rng, spec, tolerance, placed, left: () => target - strokeCount(placed) };
  if (!STYLES[style](ctx)) return null;
  // Fill up toward the target with the style's details.
  for (let round = 0; round < 2 && ctx.left() > 0; round++) {
    for (const [motif, region, o] of shuffled(rng, FILLERS[style])) {
      if (ctx.left() <= 0) break;
      tryPlace(ctx, motif, region, o ?? {}, 3);
    }
  }
  const n = strokeCount(placed);
  return n >= lo && n <= hi && placed.length >= Math.min(spec.minMotifs, 2) ? placed : null;
}
