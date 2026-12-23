// The picture that is saved or shared: the flower on its dark page, with the song's name under it.
import { noteColor } from '../harmony/palette.js';
import { paintFlower, paintWhenReady } from './flowerPainter.js';

const WIDTH = 1080;
const HEIGHT = 1350;
const FLOWER = 1040;
const NAME_Y = 1130;
const NAME_PX = 60;
const PAGE = '#1c1430';

/** Cuts a name that would run off the card. */
export function fitText(ctx, text, width) {
  if (ctx.measureText(text).width <= width) return text;
  const letters = [...text];
  while (letters.length > 1 && ctx.measureText(`${letters.join('')}…`).width > width) letters.pop();
  return `${letters.join('')}…`;
}

/** The card as a PNG file, or null when this browser cannot draw it. */
export async function flowerCard(flower, name, isWanted = () => true) {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const font = `700 ${NAME_PX}px Unbounded, 'Zen Kaku Gothic New', sans-serif`;
  await document.fonts?.load?.(font, name).catch(() => {});
  ctx.fillStyle = PAGE;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const glow = ctx.createRadialGradient(WIDTH / 2, 560, 0, WIDTH / 2, 560, 760);
  glow.addColorStop(0, `${noteColor(flower.heart)}66`);
  glow.addColorStop(1, `${noteColor(flower.heart)}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (!await paintWhenReady(() => paintFlower(ctx, flower, FLOWER, (WIDTH - FLOWER) / 2, 40), isWanted)) return null;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = font;
  ctx.fillText(fitText(ctx, name, WIDTH - 160), WIDTH / 2, NAME_Y);
  ctx.font = "700 28px Unbounded, sans-serif";
  ctx.fillStyle = '#cfc6dd';
  ctx.fillText('SeeSound', WIDTH / 2, HEIGHT - 80);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  return blob && new File([blob], 'SeeSound-flower.png', { type: 'image/png' });
}
