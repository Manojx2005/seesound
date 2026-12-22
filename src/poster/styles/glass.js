// A stained-glass window: every pane is a part of the song, brighter where it is loud, and its light falls on the wall below.
import { FULL, W, bill, disc, fade, foot, glow, groundOf, isDark, mix, onPaper, paint, partsOf, trace } from '../kit.js';

const LEAD = '#16101c';
const SHAPES = ['arch', 'rose', 'shards', 'lancets', 'fan', 'pair'];

/** The panes nearest to each point (Voronoi): every pane starts as the box and loses what is nearer to another point. */
export function panesOf(points, [left, top, right, bottom]) {
  return points.map(([x, y], i) => points.reduce((pane, [x2, y2], j) => {
    if (i === j || pane.length === 0) return pane;
    const [nx, ny] = [x2 - x, y2 - y];
    const limit = (nx * (x + x2) + ny * (y + y2)) / 2;
    const away = ([px, py]) => px * nx + py * ny - limit;
    return pane.flatMap((point, k) => {
      const after = pane[(k + 1) % pane.length];
      const [a, b] = [away(point), away(after)];
      const kept = a <= 0 ? [point] : [];
      if (a <= 0 === b <= 0) return kept;
      const t = a / (a - b);
      return [...kept, [point[0] + (after[0] - point[0]) * t, point[1] + (after[1] - point[1]) * t]];
    });
  }, [[left, top], [right, top], [right, bottom], [left, bottom]]));
}

const arc = (r, from, to, count) => Array.from({ length: count + 1 }, (_, i) => { const a = from + ((to - from) * i) / count; return [400 + Math.cos(a) * r, 440 + Math.sin(a) * r]; });

/** A rose window: rings of petals round a middle. */
function rosePanes(petals, turn) {
  const rings = [[34, 104, petals, 0.5], [104, 188, petals, 0], [188, 282, petals * 2, 0], [282, 350, petals * 2, 0.5]];
  return [arc(34, 0, FULL, 24), ...rings.flatMap(([from, to, count, half]) => Array.from({ length: count }, (_, i) => {
    const [a, b] = [i + half, i + 1 + half].map((k) => turn + (k / count) * FULL);
    return [...arc(from, a, b, 6), ...arc(to, b, a, 6)];
  }))];
}

/** A rising sun: half rings of rays over a sill. */
function fanPanes(rays) {
  const at = (r, i) => { const a = Math.PI + (i / rays) * Math.PI; return [400 + Math.cos(a) * r, 760 + Math.sin(a) * r * 1.72]; };
  const curve = (r, from, to) => Array.from({ length: 7 }, (_, k) => at(r, from + ((to - from) * k) / 6));
  return [[0, 80, rays], [80, 150, 3], [150, 220, 2], [220, 290, 1.5], [290, 352, 1]].flatMap(([from, to, wide]) => Array.from({ length: Math.ceil(rays / wide) }, (_, i) => [
    ...curve(from, i * wide, Math.min(rays, (i + 1) * wide)), ...curve(to, Math.min(rays, (i + 1) * wide), i * wide),
  ]));
}

function pointsOf(dice, kind) {
  const next = dice.row('points');
  if (kind === 'shards') {
    const [fx, fy] = [dice.between('focus-x', 220, 580), dice.between('focus-y', 260, 560)];
    return Array.from({ length: 96 }, (_, i) => { const [a, r] = [i * 2.39996 + next() * 0.5, 30 + 900 * (i / 96) ** 1.25]; return [fx + Math.cos(a) * r, fy + Math.sin(a) * r]; });
  }
  const [columns, rows] = { lancets: [9, 13], pair: [8, 14] }[kind] ?? [7, 10];
  return Array.from({ length: columns * rows }, (_, i) => [130 + ((i % columns) + 0.5 + (next() - 0.5) * 0.9) * (540 / columns), 90 + (Math.floor(i / columns) + 0.5 + (next() - 0.5) * 0.9) * (760 / rows)]);
}

function plan(dice) {
  const kind = SHAPES[dice.layout];
  const shine = dice.row('shine');
  const petals = dice.pick('petals', [6, 8, 10, 12]);
  const drawn = { rose: () => rosePanes(petals, dice.between('turn', 0, 1)), fan: () => fanPanes(petals + 6) }[kind];
  const panes = drawn ? drawn() : panesOf(pointsOf(dice, kind), kind === 'shards' ? [0, 0, W, 900] : [120, 80, 680, 860]).filter((pane) => pane.length > 2);
  return {
    kind,
    tone: dice.pick('tone', kind === 'shards' ? ['cream', 'night', 'tint'] : ['cream', 'white', 'tint', 'shade', 'night']),
    way: dice.pick('way', ['up', 'round', 'down']),
    sun: [dice.between('sun-x', 260, 540), dice.between('sun-y', 220, 520)],
    panes: panes.map((points) => {
      const [x, y] = [0, 1].map((k) => points.reduce((sum, point) => sum + point[k], 0) / points.length);
      return { points, x, y, shine: shine() };
    }),
  };
}

const lancet = (ctx, x, y, wide, bottom) => {
  ctx.moveTo(x - wide / 2, bottom);
  ctx.lineTo(x - wide / 2, y + wide * 0.8);
  ctx.quadraticCurveTo(x - wide / 2, y + wide * 0.28, x, y);
  ctx.quadraticCurveTo(x + wide / 2, y + wide * 0.28, x + wide / 2, y + wide * 0.8);
  ctx.lineTo(x + wide / 2, bottom);
  ctx.closePath();
};
const OPENINGS = {
  arch: (ctx) => lancet(ctx, 400, 80, 520, 850),
  rose: (ctx) => ctx.arc(400, 440, 350, 0, FULL),
  fan: (ctx) => { ctx.moveTo(48, 760); ctx.ellipse(400, 760, 352, 606, 0, Math.PI, FULL); ctx.lineTo(752, 790); ctx.lineTo(48, 790); ctx.closePath(); },
  pair: (ctx) => { lancet(ctx, 262, 110, 246, 850); lancet(ctx, 538, 110, 246, 850); },
  shards: (ctx) => ctx.rect(0, 0, W, 900),
  lancets: (ctx) => { lancet(ctx, 214, 190, 160, 850); lancet(ctx, 400, 80, 176, 850); lancet(ctx, 586, 190, 160, 850); },
};

/** Which part of the song a pane shows: from the bottom up, from the top down or round the middle. */
function momentOf({ x, y }, way, kind) {
  if (kind === 'rose' || way === 'round') return (Math.atan2(y - 440, x - 400) / FULL + 1.25) % 1;
  const down = Math.max(0, Math.min(0.999, (y - 60) / 820 + (x - 400) / 6000));
  return way === 'up' ? 1 - down : down;
}

function draw(ctx, song, { kind, tone, way, sun, panes }) {
  const { bg } = groundOf(song, tone);
  const isNight = isDark(tone);
  const parts = partsOf(song, 48);
  const partAt = (pane) => parts[Math.min(47, Math.floor(momentOf(pane, way, kind) * 48))];
  paint(ctx, bg);
  if (kind !== 'shards') parts.filter((_, i) => i % 4 === 0).forEach(({ color }, i) => { // its light on the wall
    const [x, y] = [120 + (i * 560) / 11, 930 + 26 * Math.sin(i * 2.1)];
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, 1.9);
    disc(ctx, 0, 0, 110, glow(ctx, 0, 0, 110, [[0, fade(isNight ? color : onPaper(color), isNight ? 0.3 : 0.2)], [1, fade(color, 0)]]));
    ctx.restore();
  });
  ctx.save();
  ctx.beginPath();
  OPENINGS[kind](ctx);
  ctx.fillStyle = LEAD;
  ctx.fill();
  ctx.clip();
  panes.forEach((pane) => {
    const { color, loud } = partAt(pane);
    const lift = 0.1 + 0.34 * loud * pane.shine;
    ctx.fillStyle = pane.shine < 0.3 ? mix(color, '#1a0f2c', 0.34 - 0.2 * loud) : mix(color, '#fff6df', lift);
    ctx.beginPath();
    trace(ctx, pane.points);
    ctx.fill();
  });
  ctx.fillStyle = glow(ctx, ...sun, 420, [[0, 'rgba(255, 250, 225, 0.5)'], [0.45, 'rgba(255, 250, 225, 0.14)'], [1, 'rgba(20, 8, 40, 0.24)']]);
  ctx.fillRect(0, 0, W, 900);
  ctx.beginPath();
  panes.forEach(({ points }) => trace(ctx, points));
  ctx.lineJoin = 'round';
  ctx.strokeStyle = LEAD;
  ctx.lineWidth = kind === 'rose' ? 8 : 6.5;
  ctx.stroke();
  ctx.translate(-1.2, -1.6);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();
  if (kind === 'shards') return;
  ctx.beginPath();
  OPENINGS[kind](ctx);
  ctx.strokeStyle = LEAD;
  ctx.lineWidth = 15;
  ctx.stroke();
}

const words = (song, { tone, kind }) => (kind === 'shards' ? foot(groundOf(song, tone)) : bill(groundOf(song, tone)));

export default { layouts: SHAPES.length, plan, draw, words, centre: () => 450 };
