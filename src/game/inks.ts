// Henna ink colours. New inks unlock as the player's star total grows, so every
// star earned moves a visible bar toward the next reward.
import type { Key } from '../i18n/i18n.ts';

export interface Ink {
  id: string;
  name: Key;
  /** Dried colour; several colours make a gradient across the hand. */
  colors: readonly string[];
  /** Glow colours under the ink (outer, inner, highlight). */
  glow: readonly [string, string, string];
  /** Total stars needed to unlock. */
  stars: number;
}

export const INKS: readonly Ink[] = [
  { id: 'classic', name: 'ink_classic', colors: ['#8B3A1A'], glow: ['#D9773A', '#C0582A', '#E39A63'], stars: 0 },
  { id: 'burgundy', name: 'ink_burgundy', colors: ['#6E1423'], glow: ['#C2415A', '#A32A40', '#E58A9B'], stars: 6 },
  { id: 'jagua', name: 'ink_jagua', colors: ['#2B1B17'], glow: ['#7A5A4E', '#5A3F36', '#A68B80'], stars: 15 },
  { id: 'rose', name: 'ink_rose', colors: ['#B8336A'], glow: ['#F06BA0', '#D94D86', '#FFB3D1'], stars: 26 },
  { id: 'emerald', name: 'ink_emerald', colors: ['#1F6F54'], glow: ['#45B892', '#2F9474', '#9EE5CB'], stars: 38 },
  { id: 'sapphire', name: 'ink_sapphire', colors: ['#24418F'], glow: ['#5C7FE0', '#3F5FBF', '#AFC2FF'], stars: 52 },
  { id: 'gold', name: 'ink_gold', colors: ['#8A5A00', '#D9A521', '#FFE28A', '#C8901A', '#8A5A00'], glow: ['#F2C14E', '#D9A521', '#FFF4C2'], stars: 68 },
  { id: 'aurora', name: 'ink_aurora', colors: ['#B8336A', '#7A3FB8', '#24418F', '#1F8F7A', '#C8901A'], glow: ['#B58CFF', '#7A6FE0', '#E6D4FF'], stars: 85 },
];

export const DEFAULT_INK = INKS[0];

export function getInk(id: string): Ink {
  return INKS.find((i) => i.id === id) ?? DEFAULT_INK;
}

export function isInkUnlocked(ink: Ink, totalStars: number): boolean {
  return totalStars >= ink.stars;
}

/** The cheapest ink still locked, or null when the collection is complete. */
export function nextInk(totalStars: number): Ink | null {
  return INKS.find((i) => i.stars > totalStars) ?? null;
}

/** Inks whose threshold lies in (before, after]: unlocked by the stars just earned. */
export function newlyUnlocked(before: number, after: number): Ink[] {
  return INKS.filter((i) => i.stars > before && i.stars <= after);
}

/** Canvas stroke style for an ink: a flat colour, or a diagonal gradient over the hand. */
export function inkPaint(ctx: CanvasRenderingContext2D, ink: Ink): string | CanvasGradient {
  if (ink.colors.length === 1) return ink.colors[0];
  const g = ctx.createLinearGradient(207, 381, 873, 1708);
  ink.colors.forEach((c, i) => g.addColorStop(i / (ink.colors.length - 1), c));
  return g;
}

/** CSS background for a swatch. */
export function inkCss(ink: Ink): string {
  return ink.colors.length === 1 ? ink.colors[0] : `linear-gradient(135deg, ${ink.colors.join(', ')})`;
}
