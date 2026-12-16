// `npm run gen` → src/content/levels.json
import { writeFileSync } from 'node:fs';
import { BAND_ORDER } from './bands.ts';
import { runBots } from './bots.ts';
import { bandMeans, DEFAULT_SEED, generateAll, toJson, type GenStats } from './generator.ts';
import { validateLevel } from './validator.ts';

const seedArg = process.argv.find((a) => a.startsWith('--seed='));
const seed = seedArg ? Number(seedArg.slice(7)) : DEFAULT_SEED;
const outPath = new URL('../../src/content/levels.json', import.meta.url);

const t0 = Date.now();
const stats: GenStats = { tries: 0, rejections: {} };
const file = generateAll(seed, stats);

let valid = 0;
for (const l of [...file.levels]) {
  const failures = validateLevel(l);
  const bots = runBots(l);
  if (failures.length === 0) valid++;
  console.log(
    `L${String(l.id).padStart(2)} ${l.band.padEnd(6)} tol ${l.tolerance} strokes ${String(l.strokes.length).padStart(2)} ` +
      `difficulty ${l.difficulty.toFixed(1).padStart(6)}  careful ${(bots.careful * 100).toFixed(1)}%  sloppy ${(bots.sloppy * 100).toFixed(1)}%` +
      (failures.length ? `  INVALID: ${failures.map((f) => f.message).join('; ')}` : ''),
  );
}
const bonusOk = validateLevel(file.bonus).length === 0;
const means = bandMeans(file.levels);
const rising = means.easy < means.medium && means.medium < means.hard;

console.log(`\n${valid}/${file.levels.length} levels valid` + (bonusOk ? ' (+ bonus level valid)' : ' (BONUS INVALID)'));
console.log(`Band mean difficulty: ${BAND_ORDER.map((b) => `${b} ${means[b].toFixed(1)}`).join(' < ')} ${rising ? '(rising ✓)' : '(NOT RISING ✗)'}`);
console.log(`Attempts: ${stats.tries}, rejections: ${JSON.stringify(stats.rejections)}, ${Date.now() - t0} ms`);

if (valid !== file.levels.length || !bonusOk || !rising) {
  console.error('Generation failed acceptance checks; levels.json not written.');
  process.exit(1);
}
writeFileSync(outPath, toJson(file));
console.log(`Wrote ${outPath.pathname}`);
