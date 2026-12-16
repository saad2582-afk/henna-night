// Renders the app icons, splash screens and store graphics from the game's own
// hand + a henna pattern. Run once after changing the art:
//   node tools/icons/render.ts
// Uses the Playwright + Chromium that the cloud coding environment provides
// (not a project dependency). Opaque screenshots are written as RGB PNGs, which
// the App Store requires for the 1024 px icon.
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { HAND_OUTLINE } from '../../src/content/hand.ts';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

type Pt = readonly [number, number];
const ROOT = new URL('../../', import.meta.url).pathname;
const levels = JSON.parse(readFileSync(`${ROOT}src/content/levels.json`, 'utf8'));
/** The pattern shown on the icon: a hard level with a mandala ring. */
const ART_LEVEL = 25;
const strokes: Pt[][] = levels.levels[ART_LEVEL - 1].strokes.map((s: { points: Pt[] }) => s.points);

const path = (pts: readonly Pt[], close = false) => 'M' + pts.map((p) => `${p[0]},${p[1]}`).join('L') + (close ? 'Z' : '');

// Hand bounding box in logical space.
const xs = HAND_OUTLINE.map((p) => p[0]);
const ys = HAND_OUTLINE.map((p) => p[1]);
const bx = Math.min(...xs), by = Math.min(...ys), bw = Math.max(...xs) - bx, bh = Math.max(...ys) - by;

/** The hand with henna, fitted into a square of `size`, occupying `fill` of its height. */
function art(size: number, fill: number): string {
  const s = (size * fill) / bh;
  const tx = size / 2 - (bx + bw / 2) * s;
  const ty = size / 2 - (by + bh / 2) * s;
  return `<g transform="translate(${tx},${ty}) scale(${s})">
    <path d="${path(HAND_OUTLINE, true)}" fill="#E8C4A0" stroke="#C89B74" stroke-width="10" stroke-linejoin="round"/>
    ${strokes.map((st) => `<path d="${path(st)}" fill="none" stroke="#8B3A1A" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
  </g>`;
}

const bg = (w: number, h: number) => `<defs><radialGradient id="g" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#6B3622"/><stop offset="1" stop-color="#2B1A12"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>`;

function svg(w: number, h: number, body: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
}

const icon = (n: number) => svg(n, n, bg(n, n) + art(n, 0.86));
const roundIcon = (n: number) =>
  svg(n, n, `<clipPath id="c"><circle cx="${n / 2}" cy="${n / 2}" r="${n / 2}"/></clipPath><g clip-path="url(#c)">${bg(n, n)}${art(n, 0.8)}</g>`);
// Adaptive-icon foreground: transparent, art inside the central 66% safe zone.
const foreground = (n: number) => svg(n, n, art(n, 0.6));
const splash = (w: number, h: number) => {
  const m = Math.min(w, h);
  return svg(w, h, `<rect width="${w}" height="${h}" fill="#1E120C"/><g transform="translate(${(w - m) / 2},${(h - m) / 2})">${art(m, 0.42)}</g>`);
};
const feature = () =>
  svg(1024, 500, `${bg(1024, 500)}<g transform="translate(40,0)">${art(500, 0.9)}</g>
  <text x="735" y="225" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="700" font-size="68" fill="#F7E7CE">Henna Night</text>
  <text x="735" y="325" text-anchor="middle" font-family="system-ui, 'Noto Sans Arabic', sans-serif" font-weight="700" font-size="64" fill="#F2C14E" direction="rtl">ليلة الحنّاء</text>`);

const RES = `${ROOT}android/app/src/main/res/`;
const IOS = `${ROOT}ios/App/App/Assets.xcassets/`;
const jobs: { file: string; w: number; h: number; markup: string; transparent?: boolean }[] = [];
const densities: [string, number][] = [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]];
for (const [d, k] of densities) {
  const n = 48 * k;
  jobs.push({ file: `${RES}mipmap-${d}/ic_launcher.png`, w: n, h: n, markup: icon(n) });
  jobs.push({ file: `${RES}mipmap-${d}/ic_launcher_round.png`, w: n, h: n, markup: roundIcon(n), transparent: true });
  const f = 108 * k;
  jobs.push({ file: `${RES}mipmap-${d}/ic_launcher_foreground.png`, w: f, h: f, markup: foreground(f), transparent: true });
}
const splashPort: Record<string, [number, number]> = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
for (const [d, [w, h]] of Object.entries(splashPort)) {
  jobs.push({ file: `${RES}drawable-port-${d}/splash.png`, w, h, markup: splash(w, h) });
  jobs.push({ file: `${RES}drawable-land-${d}/splash.png`, w: h, h: w, markup: splash(h, w) });
}
jobs.push({ file: `${RES}drawable/splash.png`, w: 480, h: 320, markup: splash(480, 320) });
jobs.push({ file: `${IOS}AppIcon.appiconset/AppIcon-512@2x.png`, w: 1024, h: 1024, markup: icon(1024) });
for (const suffix of ['', '-1', '-2']) jobs.push({ file: `${IOS}Splash.imageset/splash-2732x2732${suffix}.png`, w: 2732, h: 2732, markup: splash(2732, 2732) });
// Store listing graphics.
jobs.push({ file: `${ROOT}store/icon-512.png`, w: 512, h: 512, markup: icon(512) });
jobs.push({ file: `${ROOT}store/feature-graphic-1024x500.png`, w: 1024, h: 500, markup: feature() });
jobs.push({ file: `${ROOT}public/icon-512.png`, w: 512, h: 512, markup: icon(512) });
jobs.push({ file: `${ROOT}public/apple-touch-icon.png`, w: 180, h: 180, markup: icon(180) });

const browser = await chromium.launch();
const page = await browser.newPage();
for (const j of jobs) {
  mkdirSync(j.file.slice(0, j.file.lastIndexOf('/')), { recursive: true });
  await page.setViewportSize({ width: j.w, height: j.h });
  await page.setContent(`<html><body style="margin:0;background:transparent">${j.markup}</body></html>`);
  await page.screenshot({ path: j.file, omitBackground: !!j.transparent, clip: { x: 0, y: 0, width: j.w, height: j.h } });
}
await browser.close();
console.log(`Rendered ${jobs.length} images.`);
