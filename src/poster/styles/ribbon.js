// One long ribbon of threads, changing colour with the chords, wider where it is louder.
import { W, fade, foot, groundOf, head, isDark, mix, onPaper, paint, partsOf } from '../kit.js';

const STRANDS = 17;
const PARTS = 24;

// The way the ribbon takes across the page, u from 0 to 1: down and back, a knot, a shell, a wave, smoke.
const WAYS = [
  (u, { turns, swing, phase }) => { const a = u * turns * Math.PI + phase; return [W / 2 + Math.cos(a) * 290, 110 + u * 740 + swing * Math.sin(a * 2)]; },
  (u, { phase }) => { const a = u * Math.PI * 2 + phase; return [W / 2 + 270 * Math.sin(a * 2), 470 + 330 * Math.sin(a * 3 + 0.6)]; },
  (u, { turns, phase }) => { const a = u * (turns + 2) * Math.PI + phase; const r = 40 + 330 * u; return [W / 2 + Math.cos(a) * r, 460 + Math.sin(a) * r]; },
  (u, { swing }) => [-90 + 980 * u, 660 - 430 * u + 150 * Math.sin(u * 7 + swing)],
  (u, { phase }) => [W / 2 + (60 + 210 * u) * Math.sin(u * 11 + phase), 860 - 800 * u],
];

function plan(dice) {
  return {
    layout: dice.layout,
    tone: dice.pick('tone', ['night', 'night', 'shade', 'cream', 'tint']),
    way: { turns: dice.pick('turns', [3, 4, 5]), swing: dice.between('swing', 10, 60), phase: dice.between('phase', 0, 6.28) },
    twist: dice.between('twist', 16, 34),
    fine: dice.pick('fine', [0.7, 0.9, 1.1]),
    wide: dice.between('wide', 0.8, 1.35),
  };
}

/** The points of the way, each with its direction across and how wide the ribbon is there. */
function pathOf(song, { layout, way, twist, wide }, steps) {
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    const u = i / steps;
    const [[x, y], [x2, y2]] = [WAYS[layout](u, way), WAYS[layout](u + 0.001, way)];
    const length = Math.hypot(x2 - x, y2 - y) || 1;
    const loud = song.loud(u);
    const end = Math.min(1, u / 0.07, (1 - u) / 0.07) ** 0.6; // both ends run to a point
    return { u, x, y, nx: (y - y2) / length, ny: (x2 - x) / length, loud, fan: (3.4 + 8 * loud) * (0.62 + 0.38 * Math.sin(u * twist + 1)) * wide * end };
  });
  // In a tight bend the ribbon narrows, or its inner threads would fold over each other.
  const near = Math.round(steps / 40);
  const around = (list, i) => list.slice(Math.max(0, i - near), i + near + 1);
  const bends = path.map(({ x, y, nx, ny }, i) => {
    const next = path[Math.min(steps, i + 1)];
    return Math.hypot(next.x - x, next.y - y) / Math.max(1e-6, Math.hypot(next.nx - nx, next.ny - ny));
  });
  const limits = path.map((_, i) => Math.min(...around(bends.slice(0, -1), i)) / (STRANDS / 2 + 1));
  return path.map((point, i) => {
    const limit = around(limits, i);
    return { ...point, fan: Math.min(point.fan, limit.reduce((sum, value) => sum + value, 0) / limit.length) };
  });
}

/** One thread through a few steps, as a filled band as thick as it is loud. */
function band(ctx, path, from, to, thread, thick) {
  const edge = ({ u, x, y, nx, ny, loud, fan }, side) => {
    const out = (thread - (STRANDS - 1) / 2) * fan + 5 * Math.sin(u * 70 + thread * 1.3) + (side * thick * (0.55 + 0.7 * loud)) / 2;
    return [x + nx * out, y + ny * out];
  };
  ctx.beginPath();
  for (let i = from; i <= to; i += 1) ctx.lineTo(...edge(path[i], 1));
  for (let i = to; i >= from; i -= 1) ctx.lineTo(...edge(path[i], -1));
  ctx.fill();
}

const MELT = 4; // steps from one colour to the next

/** The cloth between the threads and the light around it, melting from colour to colour. */
function drawVeil(ctx, path, colors, isNight) {
  const count = colors.length * MELT;
  [[1.9, isNight ? 0.09 : 0.08], [1.35, isNight ? 0.12 : 0.1], [1, isNight ? 0.34 : 0.4]].forEach(([wide, alpha]) => {
    for (let i = 0; i < count; i += 1) {
      const [from, to] = [i, i + 1].map((k) => Math.round((k * (path.length - 1)) / count));
      const at = Math.floor(i / MELT);
      ctx.fillStyle = fade(mix(colors[at], colors[Math.min(colors.length - 1, at + 1)], (i % MELT) / MELT), alpha);
      ctx.beginPath();
      [[1, from, to, 1], [-1, to, from, -1]].forEach(([side, start, end, step]) => {
        for (let k = start; k !== end + step; k += step) {
          const { x, y, nx, ny, fan } = path[k];
          const out = side * ((fan * STRANDS) / 2 + 3) * wide;
          ctx.lineTo(x + nx * out, y + ny * out);
        }
      });
      ctx.fill();
    }
  });
}

function draw(ctx, song, poster, detail) {
  const { tone, fine } = poster;
  const isNight = isDark(tone);
  const each = Math.max(8, Math.round(46 * detail)); // steps in one part
  const soften = Math.max(2, Math.round(each / 4));
  const path = pathOf(song, poster, PARTS * each);
  const colors = partsOf(song, PARTS).map(({ color }) => (isNight ? color : onPaper(color)));
  const threadColor = (color, k) => [color, mix(color, '#ffffff', 0.42), mix(color, isNight ? '#07050b' : '#1c1526', 0.3)][k % 3];
  paint(ctx, groundOf(song, tone).bg);
  drawVeil(ctx, path, colors, isNight);
  colors.forEach((color, i) => {
    const isLast = i === PARTS - 1;
    for (let k = 0; k < STRANDS; k += 1) {
      const shift = (k * 5) % soften; // the threads do not all change at once
      const from = i * each - (i ? shift : 0);
      const to = (i + 1) * each - (isLast ? 0 : shift);
      ctx.fillStyle = threadColor(color, k);
      band(ctx, path, from, isLast ? to : to - soften + 1, k, 4.4 * fine);
      if (isLast) continue;
      ctx.fillStyle = threadColor(mix(color, colors[i + 1], 0.5), k);
      band(ctx, path, to - soften, to + 1, k, 4.4 * fine);
    }
  });
}

const words = (song, { tone, layout }) => (layout === 3 ? head(groundOf(song, tone), { y: 880 }) : foot(groundOf(song, tone)));

export default { layouts: WAYS.length, plan, draw, words, centre: () => 470 };
