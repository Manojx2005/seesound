// The tunnel, one of the forms seen by almost everyone who sees sound (Klüver's form constants): the song runs into the distance.
import { FULL, H, W, disc, foot, groundOf, head, isDark, keyColor, mix, onPaper, paint, partsOf, trace } from '../kit.js';

const KINDS = ['checks', 'frames', 'web', 'funnel', 'rays'];
const SPACE = { foot: [0, 900], head: [330, H] }; // what the picture has, beside the words

function plan(dice) {
  const [kind, side] = [KINDS[dice.layout], dice.pick('side', ['foot', 'head'])];
  const [top, bottom] = SPACE[side];
  return {
    kind, side, top, bottom,
    tone: dice.pick('tone', ['cream', 'night', 'tint', 'shade', 'white']),
    x: dice.between('x', 240, 560), y: dice.between('y', top + 260, bottom - 260),
    rings: dice.pick('rings', [14, 18, 22]),
    spokes: dice.pick('spokes', [16, 20, 26]),
    twist: dice.pick('way', [1, -1]) * dice.between('twist', 0.35, 1.1),
    sides: dice.pick('sides', [3, 4, 5, 6]),
    light: dice.pick('light', [true, false]),
  };
}

/** How far out each ring begins: they shrink into the distance, and loud parts are wider. */
function reachOf(parts) {
  const steps = parts.map(({ loud }) => 0.16 + 0.17 * loud);
  const total = steps.reduce((sum, step) => sum + step, 0);
  let gone = 0;
  return [...steps, 0].map((step) => { const reach = 940 * Math.exp((-gone / total) * 4.3); gone += step; return reach; });
}

const around = ({ x, y }, reach, angle) => [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
const corners = (poster, reach, count, turn) => Array.from({ length: count }, (_, i) => around(poster, reach, turn + (i / count) * FULL));

/** The ring between two reaches, seen five ways. */
const FORMS = {
  checks(ctx, poster, ring, [outer, inner], colors) {
    const { spokes, twist } = poster;
    colors.forEach((color, side) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = 0; i < spokes; i += 1) {
        if ((i + ring) % 2 !== side) continue;
        const [a, b] = [ring * twist * 0.16 + (i / spokes) * FULL, FULL / spokes];
        const [c, d] = [a + twist * 0.16, 3];
        const edge = [...Array.from({ length: d + 1 }, (_, k) => around(poster, outer + 1, a + (b * k) / d)), ...Array.from({ length: d + 1 }, (_, k) => around(poster, inner, c + b - (b * k) / d))];
        trace(ctx, edge);
      }
      ctx.fill();
    });
  },
  frames(ctx, poster, ring, [outer, inner], [color, other]) {
    const turn = ring * 0.11 * poster.twist + 0.3;
    const wide = 1 / Math.cos(Math.PI / poster.sides);
    ctx.fillStyle = color;
    ctx.beginPath();
    trace(ctx, corners(poster, outer * wide, poster.sides, turn));
    ctx.fill();
    ctx.fillStyle = other;
    ctx.beginPath();
    trace(ctx, corners(poster, (outer * 0.38 + inner * 0.62) * wide, poster.sides, turn + 0.055 * poster.twist));
    ctx.fill();
  },
  web(ctx, poster, ring, [outer, inner], [color, other]) {
    const { spokes } = poster;
    const sag = 0.8;
    const net = (reach) => {
      ctx.moveTo(...around(poster, reach, 0));
      for (let i = 1; i <= spokes; i += 1) ctx.quadraticCurveTo(...around(poster, reach * sag, ((i - 0.5) / spokes) * FULL), ...around(poster, reach, (i / spokes) * FULL));
    };
    ctx.fillStyle = color;
    ctx.beginPath();
    net(outer * 1.12);
    ctx.fill();
    ctx.strokeStyle = other;
    ctx.lineWidth = 1 + outer / 90;
    ctx.stroke();
    ctx.beginPath();
    for (let i = ring % 2; i < spokes; i += 2) {
      const [a, half] = [((i + 0.5) / spokes) * FULL, (outer - inner) * 0.16];
      const [px, py] = around(poster, (outer * sag + inner) / 1.9, a);
      ctx.moveTo(px + half, py);
      ctx.arc(px, py, half, 0, FULL);
    }
    ctx.fillStyle = other;
    ctx.fill();
  },
  funnel(ctx, poster, ring, [outer, inner], [color, other]) {
    const away = (reach) => { const deep = 1 - reach / 940; return [poster.x + 150 * poster.twist * Math.sin(deep * 4), poster.y + 120 * Math.sin(deep * 3)]; };
    disc(ctx, ...away(outer), outer, color);
    disc(ctx, ...away(outer * 0.4 + inner * 0.6), outer * 0.4 + inner * 0.6, other);
  },
  rays(ctx, poster, ring, [outer, inner], colors) {
    const { spokes, twist } = poster;
    colors.forEach((color, side) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (let i = side; i < spokes; i += 2) {
        const bend = (reach) => twist * Math.log(940 / reach) * 0.62;
        const edge = (reach, k) => around(poster, reach, bend(reach) + ((i + k) / spokes) * FULL);
        const mid = Math.sqrt(outer * inner);
        trace(ctx, [edge(outer * 1.01, 0), edge(outer * 1.01, 0.5), edge(outer * 1.01, 1), edge(mid, 1), edge(inner, 1), edge(inner, 0.5), edge(inner, 0), edge(mid, 0)]);
      }
      ctx.fill();
    });
  },
};

function draw(ctx, song, poster) {
  const { kind, tone, rings, top, bottom, light, x, y } = poster;
  const { bg, ink } = groundOf(song, tone);
  const isNight = isDark(tone);
  const parts = partsOf(song, rings);
  const reach = reachOf(parts);
  paint(ctx, bg);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, W, bottom - top);
  ctx.clip();
  parts.forEach(({ color }, ring) => {
    const deep = ring / rings;
    const main = mix(isNight ? color : onPaper(color), light ? '#ffffff' : '#0a0418', deep * 0.3);
    const other = isNight ? mix(bg, '#000000', 0.2) : mix(ink, bg, ring % 2 && kind !== 'checks' ? 0.96 : 0.02);
    FORMS[kind](ctx, poster, ring, [reach[ring], reach[ring + 1]], [main, other]);
  });
  if (kind !== 'funnel') {
    disc(ctx, x, y, reach.at(-1) * 1.3, light ? '#ffffff' : ink);
    disc(ctx, x, y, reach.at(-1) * 0.8, keyColor(song));
  }
  ctx.restore();
}

const words = (song, { tone, side }) => (side === 'foot' ? foot(groundOf(song, tone)) : head(groundOf(song, tone), { brand: { plate: groundOf(song, tone).bg, ink: groundOf(song, tone).ink } }));

export default { layouts: KINDS.length, plan, draw, words, centre: ({ y, top, bottom }) => Math.max(top + 400, Math.min(bottom - 400, y)) };
