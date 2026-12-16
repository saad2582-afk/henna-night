// The shareable result card (1080 × 1350 PNG): finished henna, stars, accuracy,
// level number, title in Arabic and English, and a small "Play free" watermark.
import { drawHand, drawInkStyled, drawStar, FONT } from './draw.ts';
import type { Ink } from './inks.ts';
import type { Point } from './geometry.ts';
import { t, TITLE_AR, TITLE_EN, getLang } from '../i18n/i18n.ts';

export const CARD_W = 1080;
export const CARD_H = 1350;

export interface CardData {
  levelLabel: string;
  percent: number;
  stars: number;
  ink: readonly (readonly Point[] | null)[];
  inkStyle: Ink;
}

export function renderCard(data: CardData): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const c = canvas.getContext('2d')!;
  const rtl = getLang() === 'ar';

  const bg = c.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, '#1F1236');
  bg.addColorStop(0.6, '#45193A');
  bg.addColorStop(1, '#6B2A2A');
  c.fillStyle = bg;
  c.fillRect(0, 0, CARD_W, CARD_H);
  const lamp = c.createRadialGradient(CARD_W / 2, 640, 60, CARD_W / 2, 640, 620);
  lamp.addColorStop(0, 'rgba(242,170,90,0.32)');
  lamp.addColorStop(1, 'rgba(242,170,90,0)');
  c.fillStyle = lamp;
  c.fillRect(0, 0, CARD_W, CARD_H);

  // Decorative border.
  c.strokeStyle = 'rgba(242,193,78,0.55)';
  c.lineWidth = 4;
  c.strokeRect(28, 28, CARD_W - 56, CARD_H - 56);

  // Titles.
  c.textAlign = 'center';
  c.fillStyle = '#F7E7CE';
  c.font = `700 64px ${FONT}`;
  c.fillText(TITLE_EN, CARD_W / 2, 120);
  c.font = `700 56px ${FONT}`;
  c.fillStyle = '#F2C14E';
  c.direction = 'rtl';
  c.fillText(TITLE_AR, CARD_W / 2, 192);
  c.direction = 'ltr';

  // Hand with the finished henna (hand spans x 207–873, y 381–1708).
  const s = 0.62;
  c.save();
  c.translate(CARD_W / 2 - 540 * s, 225 - 381 * s);
  c.scale(s, s);
  drawHand(c);
  for (const ink of data.ink) if (ink) drawInkStyled(c, ink, data.inkStyle, 1, 1, 0.6);
  c.restore();

  // Stars + accuracy panel.
  const py = 1080;
  for (let i = 0; i < 3; i++) drawStar(c, CARD_W / 2 + (i - 1) * 110, py, 46, i < data.stars);
  c.fillStyle = '#F7E7CE';
  c.font = `700 72px ${FONT}`;
  c.direction = rtl ? 'rtl' : 'ltr';
  c.fillText(`${data.percent}%`, CARD_W / 2, py + 120);
  c.font = `500 40px ${FONT}`;
  c.fillStyle = 'rgba(247,231,206,0.8)';
  c.fillText(`${data.levelLabel} · ${t('accuracy')}`, CARD_W / 2, py + 175);

  // Watermark.
  c.font = `500 28px ${FONT}`;
  c.fillStyle = 'rgba(247,231,206,0.6)';
  c.textAlign = rtl ? 'left' : 'right';
  const wx = rtl ? 56 : CARD_W - 56;
  c.fillText(`${TITLE_EN} – حنّاء · ${t('play_free')}`, wx, CARD_H - 52);
  return canvas;
}
