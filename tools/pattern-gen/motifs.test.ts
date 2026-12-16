import { describe, expect, it } from 'vitest';
import { REGIONS } from '../../src/content/hand.ts';
import { BANDS } from './bands.ts';
import { toLevel } from './generator.ts';
import { MOTIF_REGIONS, MOTIFS, type MotifName } from './motifs.ts';
import { mulberry32 } from './rng.ts';
import { checkLength, checkMargin, checkSeparation } from './validator.ts';

const ALL = Object.keys(MOTIFS) as MotifName[];

describe('motifs', () => {
  it.each(ALL)('%s produces valid geometry in at least one of its regions', (motif) => {
    let produced = 0;
    for (const region of MOTIF_REGIONS[motif]) {
      for (const tol of [24, 16, 12]) {
        const rng = mulberry32(31);
        for (let k = 0; k < 20; k++) {
          const strokes = MOTIFS[motif]({ rng, region: REGIONS[region], tolerance: tol, maxStrokes: 12 });
          if (!strokes) continue;
          const level = toLevel([{ motif, region, strokes }], 'hard', tol);
          if (checkLength(level).length || checkMargin(level).length || checkSeparation(level).length) continue;
          produced++;
          for (const s of level.strokes) expect(s.points.length).toBeGreaterThan(5);
        }
      }
    }
    expect(produced).toBeGreaterThan(5);
  });

  it('every band motif and main motif exists and has regions', () => {
    for (const spec of Object.values(BANDS)) {
      for (const m of [...spec.motifs, ...spec.mainMotifs]) {
        expect(MOTIFS[m]).toBeTypeOf('function');
        expect(MOTIF_REGIONS[m].length).toBeGreaterThan(0);
      }
      for (const m of spec.mainMotifs) expect(spec.motifs).toContain(m);
    }
  });

  it('is deterministic for a seed', () => {
    for (const m of ALL) {
      const region = REGIONS[MOTIF_REGIONS[m][0]];
      const a = MOTIFS[m]({ rng: mulberry32(5), region, tolerance: 14, maxStrokes: 12 });
      const b = MOTIFS[m]({ rng: mulberry32(5), region, tolerance: 14, maxStrokes: 12 });
      expect(a).toEqual(b);
    }
  });
});
