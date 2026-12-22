// The song as a map: every summit is a part of it, higher where it is loud, in a mist of its chord's colour.
import { FULL, H, W, disc, fade, foot, glow, groundOf, head, isDark, onPaper, paint, partsOf } from '../kit.js';

// [x, y, reach] of the summits.
const LANDS = [
  [[170, 700, 190], [330, 520, 210], [520, 380, 230], [680, 190, 200], [150, 240, 150], [660, 700, 150], [420, 820, 110]],
  [[400, 430, 330], [250, 330, 130], [560, 560, 140], [470, 260, 120], [270, 600, 130]],
  [[230, 270, 240], [590, 640, 250], [620, 180, 120], [160, 720, 130], [410, 460, 100]],
  [[90, 160, 200], [710, 330, 220], [120, 560, 220], [690, 780, 200], [400, 60, 130], [380, 900, 150], [420, 470, 90], [60, 1010, 170]],
];
const STEP = 10;

function plan(dice) {
  const move = dice.row('summits');
  return {
    layout: dice.layout,
    tone: dice.pick('tone', ['cream', 'white', 'tint', 'shade', 'night']),
    isTop: dice.pick('words', [true, false]),
    flip: dice.pick('flip', [true, false]),
    gap: dice.pick('gap', [0.045, 0.06, 0.08]),
    warp: [dice.between('warp', 18, 52), dice.between('warp-x', 70, 150), dice.between('warp-y', 70, 150), dice.between('warp-at', 0, 6)],
    summits: LANDS[dice.layout].map(([x, y, reach]) => ({ x: x + (move() - 0.5) * 90, y: y + (move() - 0.5) * 90, reach: reach * (0.85 + 0.3 * move()), squash: 0.75 + move() * 0.5 })),
  };
}

/** The lines of equal height on a grid of heights, as [x0, y0, x1, y1] in grid steps, for each level (marching squares). */
export function contours(heights, columns, gap) {
  const lines = new Map();
  const rows = heights.length / columns;
  for (let row = 0; row < rows - 1; row += 1) {
    for (let column = 0; column < columns - 1; column += 1) {
      const at = row * columns + column;
      const [a, b, c, d] = [heights[at], heights[at + 1], heights[at + columns + 1], heights[at + columns]];
      const [low, high] = [Math.min(a, b, c, d), Math.max(a, b, c, d)];
      for (let level = Math.max(1, Math.ceil(low / gap)); level * gap < high; level += 1) {
        const value = level * gap;
        const cuts = [];
        if (a < value !== b < value) cuts.push(column + (value - a) / (b - a), row);
        if (b < value !== c < value) cuts.push(column + 1, row + (value - b) / (c - b));
        if (d < value !== c < value) cuts.push(column + (value - d) / (c - d), row + 1);
        if (a < value !== d < value) cuts.push(column, row + (value - a) / (d - a));
        if (!lines.has(level)) lines.set(level, []);
        for (let i = 0; i + 3 < cuts.length; i += 4) lines.get(level).push([cuts[i], cuts[i + 1], cuts[i + 2], cuts[i + 3]]);
      }
    }
  }
  return lines;
}

function heightsOf(summits, [size, wx, wy, start], step) {
  const [columns, rows] = [Math.ceil(W / step) + 1, Math.ceil(H / step) + 1];
  const heights = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [x, y] = [column * step, row * step];
      const [bx, by] = [x + size * Math.sin(y / wy + start), y + size * Math.sin(x / wx + start * 2)];
      let height = 0.05 * Math.sin(x / 90 + start) * Math.cos(y / 110);
      summits.forEach((summit) => {
        const [dx, dy] = [(bx - summit.x) / summit.reach, (by - summit.y) / (summit.reach * summit.squash)];
        height += summit.tall * Math.exp(-(dx * dx + dy * dy) * 1.1);
      });
      heights[row * columns + column] = height;
    }
  }
  return { heights, columns };
}

function draw(ctx, song, poster, detail) {
  const { tone, isTop, flip, gap, warp } = poster;
  const { bg, ink } = groundOf(song, tone);
  const isNight = isDark(tone);
  const parts = partsOf(song, poster.summits.length);
  const summits = poster.summits.map((summit, i) => ({
    ...summit, x: flip ? W - summit.x : summit.x, y: summit.y + (isTop ? 230 : 0), tall: 0.4 + 0.75 * parts[i].loud, color: parts[i].color, name: parts[i].name,
  }));
  paint(ctx, bg);
  ctx.save();
  if (!isNight) ctx.globalCompositeOperation = 'multiply';
  summits.forEach(({ x, y, reach, color }) => {
    const mist = isNight ? color : onPaper(color);
    disc(ctx, x, y, reach * 1.5, glow(ctx, x, y, reach * 1.5, [[0, fade(mist, isNight ? 0.62 : 0.88)], [0.42, fade(mist, isNight ? 0.3 : 0.45)], [1, fade(mist, 0)]]));
  });
  ctx.restore();
  const step = detail < 0.6 ? STEP * 1.6 : STEP * 0.8;
  const { heights, columns } = heightsOf(summits, warp, step);
  contours(heights, columns, gap).forEach((lines, level) => {
    const isMain = level % 5 === 0;
    ctx.strokeStyle = isNight ? fade('#ffffff', isMain ? 0.95 : 0.5) : fade(ink, isMain ? 0.95 : 0.55);
    ctx.lineWidth = isMain ? 2.6 : 1.1;
    ctx.beginPath();
    lines.forEach(([x0, y0, x1, y1]) => { ctx.moveTo(x0 * step, y0 * step); ctx.lineTo(x1 * step, y1 * step); });
    ctx.stroke();
  });
  ctx.font = '700 19px Unbounded, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  summits.forEach(({ x, y, name }) => {
    if (x < 50 || x > 750 || y < (isTop ? 320 : 40) || y > (isTop ? 1100 : 900)) return;
    disc(ctx, x, y, 25, bg);
    ctx.fillStyle = ink;
    ctx.fillText(name, x, y + 1, 44);
    ctx.beginPath();
    ctx.arc(x, y, 25, 0, FULL);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  });
  ctx.textAlign = 'left';
  // The words stand on open ground.
  const [from, to, y, tall] = isTop ? [330, 210, 0, 330] : [850, 960, 850, 350];
  const clear = ctx.createLinearGradient(0, from, 0, to);
  clear.addColorStop(0, fade(bg, 0));
  clear.addColorStop(1, fade(bg, 0.96));
  paint(ctx, clear, y, tall);
}

const words = (song, { tone, isTop }) => {
  const look = groundOf(song, tone);
  return isTop ? head(look, { brand: { plate: look.bg, ink: look.ink } }) : foot(look);
};

export default { layouts: LANDS.length, plan, draw, words, centre: ({ isTop }) => (isTop ? 720 : 450) };
