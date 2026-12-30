// The picture to keep: the seven colours as rising bars, the way the game shows them.
import { inkOn } from '../harmony/ink.js';
import { NOTES } from './game.js';

const WIDTH = 1080;
const HEIGHT = 1350;
const EDGE = 80;
const GAP = 18;
const FOOT = 210;
const LOWEST = 520;
const STEP = 75;

export async function drawPicture(colors, title) {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT });
  const ctx = canvas.getContext('2d');
  await document.fonts?.load(`700 64px Unbounded`).catch(() => {});
  ctx.fillStyle = '#07050b';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const width = (WIDTH - 2 * EDGE - GAP * (NOTES.length - 1)) / NOTES.length;
  ctx.textAlign = 'center';
  NOTES.forEach(({ letter }, i) => {
    const height = LOWEST + i * STEP - 60;
    const x = EDGE + i * (width + GAP);
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.roundRect(x, HEIGHT - FOOT - height, width, height, 44);
    ctx.fill();
    ctx.fillStyle = inkOn(colors[i]);
    ctx.font = '700 40px "Instrument Sans", sans-serif';
    ctx.fillText(letter, x + width / 2, HEIGHT - FOOT - 40);
  });
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = '700 52px Unbounded, "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(title, EDGE, HEIGHT - 95);
  ctx.textAlign = 'right';
  ctx.font = '700 28px Unbounded, sans-serif';
  ctx.fillText('SeeSound', WIDTH - EDGE, HEIGHT - 95);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('The picture could not be made.');
  return new File([blob], 'seesound-colours.png', { type: 'image/png' });
}
