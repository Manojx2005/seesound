// Draws Voice glider (design: "Voice glider"): sky, hills, gates in the note colours, and the voice as a ribbon.
import { SEESOUND, noteColor } from '../../harmony/palette.js';
import { GATE_WIDTH, GLIDER_SIZE } from './rules.js';

const SKY = '#bfeaff';
const INK = '#14203a';
// Scenery, so it stays green whatever colours the listener gives the notes.
const HILLS = Object.freeze([
  { color: SEESOUND[5], base: 0.13, height: 0.05, wave: 0.21, speed: 0.25 },
  { color: SEESOUND[6], base: 0.06, height: 0.045, wave: 0.27, speed: 0.5 },
]);
const STRANDS = Object.freeze([-0.0105, -0.0035, 0.0035, 0.0105]);

export const TRAIL_POINTS = 90;

/** Remembers where the voice has been: newest last. midi: the note sung there, or null in silence. */
export function growTrail(trail, { travelled, y, midi }) {
  const color = midi === null ? trail.at(-1)?.color ?? noteColor(7) : noteColor(((Math.round(midi) % 12) + 12) % 12);
  return [...trail, { at: travelled, y, color }].slice(-TRAIL_POINTS);
}

function drawHills(ctx, { width, height }, travelled) {
  HILLS.forEach(({ color, base, height: tall, wave, speed }) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width + 8; x += 8) {
      const at = (x / height + travelled * speed) / wave;
      ctx.lineTo(x, height * (1 - base - tall * (Math.sin(at) + 0.4 * Math.sin(at * 2.3 + 1))));
    }
    ctx.lineTo(width + 8, height);
    ctx.fill();
  });
}

function drawGates(ctx, { width, height }, gates) {
  const wide = GATE_WIDTH * height;
  gates.filter((gate) => gate.x * height < width + wide).forEach((gate) => {
    const left = gate.x * height - wide / 2;
    const [top, bottom] = [(1 - gate.gap - gate.half) * height, (1 - gate.gap + gate.half) * height];
    ctx.fillStyle = noteColor(gate.note);
    ctx.beginPath();
    ctx.roundRect(left, -wide, wide, top + wide, wide / 2);
    ctx.roundRect(left, bottom, wide, height - bottom + wide, wide / 2);
    ctx.fill();
  });
}

function drawTrail(ctx, { height }, game, trail) {
  const wide = Math.max(3, height * 0.0055);
  ctx.lineCap = 'round';
  // A dark line under each strand keeps light notes visible against the sky.
  [true, false].forEach((isUnder) => STRANDS.forEach((offset, k) => {
    ctx.lineWidth = isUnder ? wide + 2 : wide;
    for (let i = 1; i < trail.length; i += 1) {
      const [a, b] = [trail[i - 1], trail[i]];
      const place = ({ at, y }) => {
        const behind = game.travelled - at;
        const spread = offset * Math.cos(at * 26 + k * 0.6) * Math.min(1, behind * 14); // the strands meet at the glider
        return [(game.x - behind) * height, (1 - y + spread) * height];
      };
      ctx.strokeStyle = isUnder ? INK : b.color;
      ctx.beginPath();
      ctx.moveTo(...place(a));
      ctx.lineTo(...place(b));
      ctx.stroke();
    }
  }));
}

const BLINKS = 4; // per second

/** Faint half of the time while a touch does not count. */
const glow = (safeS) => (safeS > 0 && Math.floor(safeS * BLINKS * 2) % 2 === 0 ? 0.35 : 1);

function drawGlider(ctx, { height }, { x, y, safeS }) {
  ctx.globalAlpha = glow(safeS);
  const [cx, cy, size] = [x * height, (1 - y) * height, GLIDER_SIZE * height];
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(cx, cy, size, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx + size * 0.34, cy - size * 0.28, size * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** @param view the canvas's size in CSS pixels; scale: its pixels per CSS pixel */
export function drawScene(ctx, view, game, trail, scale = 1) {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = SKY;
  ctx.fillRect(0, 0, view.width, view.height);
  drawHills(ctx, view, game.travelled);
  drawGates(ctx, view, game.gates);
  drawTrail(ctx, view, game, trail);
  drawGlider(ctx, view, game);
}
