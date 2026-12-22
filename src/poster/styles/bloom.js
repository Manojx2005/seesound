// Fireworks, the form people with chromesthesia describe most: each part of the song bursts, larger and brighter where it is loud, then falls as sparks.
import { FULL, H, W, bill, disc, fade, fall, foot, glow, groundOf, keyColor, mix, paint, partsOf, trace } from '../kit.js';

// [x, y, size] of every burst, back to front.
const SHOWS = [
  [[120, 150, 110], [690, 130, 130], [90, 420, 90], [720, 470, 120], [170, 720, 130], [640, 760, 110], [400, 830, 80], [390, 420, 330]],
  [[640, 170, 120], [130, 210, 140], [420, 130, 80], [690, 430, 110], [90, 520, 90], [560, 600, 100], [330, 400, 250]],
  [[90, 800, 60], [200, 690, 80], [70, 560, 60], [330, 580, 105], [180, 400, 80], [470, 740, 70], [640, 600, 100], [340, 200, 110], [560, 300, 270]],
  [[110, 640, 110], [90, 170, 90], [300, 780, 80], [690, 800, 90], [600, 250, 560]],
];
const LAKE = 1;
const SHORE = 770;
const KINDS = ['mum', 'willow', 'pearls', 'palm'];

function plan(dice) {
  const [move, kind, star] = [dice.row('bursts'), dice.row('kinds'), dice.row('stars')];
  return {
    layout: dice.layout,
    isMirrored: dice.pick('side', [true, false]),
    tone: dice.pick('tone', ['night', 'shade']),
    bursts: SHOWS[dice.layout].map(([x, y, size]) => ({
      x: x + (move() - 0.5) * 50, y: y + (move() - 0.5) * 50, size: size * (0.85 + 0.3 * move()), kind: KINDS[Math.floor(kind() * 4)], seed: move() * 1000, tilt: move() * FULL,
    })),
    stars: Array.from({ length: 90 }, () => [star() * W, star() * 900, 0.5 + star() * 1.1, 0.15 + 0.5 * star()]),
  };
}

const chance = (seed, i) => { const value = Math.sin(seed + i * 78.233) * 43758.5453; return value - Math.floor(value); };

/** Rays that thin out and bend down as they fall. drop: how heavy they are. */
function drawRays(ctx, { x, y, size, seed, tilt }, { count, drop, thick, inner = 0.12 }, step) {
  ctx.beginPath();
  for (let i = 0; i < count; i += step) {
    const angle = tilt + (i / count) * FULL + (chance(seed, i) - 0.5) * 0.05;
    const long = size * (0.72 + 0.28 * chance(seed, i + 500));
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    const at = (t) => [x + dx * long * t, y + dy * long * t + drop * size * t * t];
    const [[x0, y0], [x1, y1], [x2, y2]] = [at(inner), at(0.62), at(1)];
    const half = thick * (0.7 + 0.6 * chance(seed, i + 900));
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(x1 - dy * half, y1 + dx * half, x2 - dy * half * 0.7, y2 + dx * half * 0.7);
    ctx.lineTo(x2 + dy * half * 0.7, y2 - dx * half * 0.7);
    ctx.quadraticCurveTo(x1 + dy * half, y1 - dx * half, x0, y0);
  }
  ctx.fill();
}

/** Rings of sparks, larger further out. */
function drawPearls(ctx, { x, y, size, seed, tilt }, { rings, from, drop }, step) {
  ctx.beginPath();
  for (let ring = 0; ring < rings; ring += 1) {
    const reach = from + ((1 - from) * ring) / Math.max(1, rings - 1);
    const count = Math.round(14 + 26 * reach);
    for (let i = 0; i < count; i += step) {
      const angle = tilt + ((i + (ring % 2) / 2) / count) * FULL;
      const out = size * reach * (0.97 + 0.06 * chance(seed, ring * 60 + i));
      const [px, py, dot] = [x + Math.cos(angle) * out, y + Math.sin(angle) * out + drop * size * reach * reach, size * (0.007 + 0.017 * reach) + 0.6];
      ctx.moveTo(px + dot, py);
      ctx.arc(px, py, dot, 0, FULL);
    }
  }
  ctx.fill();
}

function drawBurst(ctx, burst, { color, loud }, second, detail) {
  const { x, y, kind } = burst;
  const size = burst.size * (0.68 + 0.5 * loud);
  const one = { ...burst, size };
  const step = detail < 0.6 && size < 200 ? 2 : 1;
  const pale = mix(color, '#ffffff', 0.72);
  disc(ctx, x, y, size * 1.25, glow(ctx, x, y, size * 1.25, [[0, fade(color, 0.2 + 0.25 * loud)], [0.55, fade(color, 0.09)], [1, fade(color, 0)]]));
  const flame = glow(ctx, x, y, size * 1.3, [[0, '#ffffff'], [0.18, pale], [0.5, color], [1, mix(color, '#1a0830', 0.35)]]);
  ctx.fillStyle = flame;
  if (kind === 'mum') {
    drawRays(ctx, one, { count: Math.round(46 + size / 5), drop: 0.05, thick: 0.6 + size / 130 }, step);
    drawPearls(ctx, one, { rings: 1, from: 1, drop: 0.05 }, step);
  } else if (kind === 'willow') {
    drawRays(ctx, one, { count: Math.round(38 + size / 6), drop: 0.42, thick: 0.5 + size / 200 }, step);
    drawRays(ctx, { ...one, size: size * 0.7, seed: burst.seed + 5 }, { count: 40, drop: 0.3, thick: 0.6 + size / 260 }, step);
  } else if (kind === 'pearls') drawPearls(ctx, one, { rings: Math.round(4 + size / 60), from: 0.3, drop: 0.04 }, 1);
  else drawRays(ctx, one, { count: 15, drop: 0.2, thick: 2 + size / 34, inner: 0.04 }, 1);
  ctx.fillStyle = glow(ctx, x, y, size * 0.5, [[0, '#ffffff'], [0.4, mix(second, '#ffffff', 0.4)], [1, second]]);
  drawRays(ctx, { ...one, size: size * 0.42, tilt: burst.tilt + 1 }, { count: 26, drop: 0.03, thick: 0.8 + size / 150 }, step);
  disc(ctx, x, y, size * 0.05, '#ffffff');
}

function draw(ctx, song, { bursts, stars, tone, layout, isMirrored }, detail) {
  const { bg } = groundOf(song, tone);
  const key = keyColor(song);
  paint(ctx, fall(ctx, 0, H, [[0, mix(bg, '#000000', 0.35)], [0.6, mix(bg, key, 0.1)], [1, mix(bg, key, 0.14)]]));
  ctx.save();
  if (isMirrored) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  stars.forEach(([x, y, size, alpha]) => disc(ctx, x, y, size, `rgba(255, 255, 255, ${alpha})`));
  const parts = partsOf(song, bursts.length + 1);
  const show = () => bursts.forEach((burst, i) => drawBurst(ctx, burst, parts[i], parts[i + 1].color, detail));
  show();
  if (layout === LAKE) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, SHORE, W, H - SHORE);
    ctx.clip();
    paint(ctx, mix(bg, key, 0.1), SHORE);
    ctx.globalAlpha = 0.34;
    ctx.translate(0, SHORE * 1.62);
    ctx.scale(1, -0.62);
    show();
    ctx.restore();
    ctx.fillStyle = mix(bg, '#000000', 0.25);
    ctx.beginPath();
    for (let y = SHORE + 6, i = 0; y < H; i += 1, y += 9 + i * 0.5) ctx.rect(0, y, W, 2 + i * 0.12);
    trace(ctx, [[0, SHORE + 2], [0, SHORE - 22], [90, SHORE - 34], [210, SHORE - 12], [330, SHORE - 20], [470, SHORE - 6], [620, SHORE - 26], [W, SHORE - 14], [W, SHORE + 2]]);
    ctx.fill();
  }
  ctx.restore();
  if (layout !== LAKE) paint(ctx, fall(ctx, 800, 1010, [[0, fade(bg, 0)], [1, fade(bg, 0.88)]]), 800, 400); // the words stand in the dark
}

function words(song, { tone, layout }) {
  const look = groundOf(song, tone);
  return [bill(look), bill(look), foot(look), foot(look, { room: 250 })][layout];
}

export default { layouts: SHOWS.length, plan, draw, words, centre: () => 430 };
