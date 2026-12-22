// Cut paper in layers: the sheets are the song, one behind the other, with larger steps where it is loud.
import { FULL, H, W, bill, disc, foot, groundOf, head, isDark, keyColor, mix, onPaper, paint, partsOf } from '../kit.js';

const KINDS = ['cave', 'valley', 'flowers', 'corner', 'garden', 'dahlia'];

// [x, y, size] of the flowers.
const BEDS = {
  flowers: [[255, 265, 225], [525, 470, 245], [270, 720, 165]],
  garden: [[120, 420, 118], [262, 215, 135], [408, 480, 125], [545, 180, 118], [668, 390, 128]],
  dahlia: [[385, 445, 400]],
};

function plan(dice) {
  const place = dice.pick('bed', [(x) => x, (x) => W - 20 - x]); // the bed or its mirror image
  const grown = dice.row('sizes');
  const wave = dice.row('waves');
  return {
    kind: KINDS[dice.layout],
    tone: dice.pick('tone', ['cream', 'white', 'tint', 'shade', 'night']),
    sheets: dice.pick('sheets', [7, 8, 9]),
    x: dice.between('x', 330, 470), y: dice.between('y', 400, 435),
    lobes: dice.pick('lobes', [3, 4, 5, 6]),
    bend: dice.between('bend', 0.07, 0.17),
    twist: dice.pick('way', [1, -1]) * dice.between('twist', 0.1, 0.34),
    side: dice.pick('side', [1, -1]),
    waves: Array.from({ length: 24 }, () => [wave(), wave(), wave()]),
    flowers: (BEDS[KINDS[dice.layout]] ?? []).map(([x, y, size]) => ({ petals: 5 + Math.floor(wave() * 5), turn: wave() * 3, x: place(x) + wave() * 24, y: y + wave() * 24, size: size * (0.78 + 0.26 * grown()) })),
  };
}

/** A round shape with soft lobes, as a path. */
function blob(ctx, x, y, reach, { lobes, bend, turn, second = 0 }) {
  for (let i = 0; i <= 120; i += 1) {
    const a = (i / 120) * FULL;
    const r = reach * (1 + bend * Math.sin(a * lobes + turn) + second * Math.sin(a * (lobes + 2) - turn * 1.7));
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}

/** One sheet of paper with its shadow on the sheet behind. rule: 'evenodd' for a sheet with a hole. */
function sheet(ctx, addPath, color, rule = 'nonzero') {
  [[5, 6, 0.1], [9, 13, 0.08], [14, 22, 0.06]].forEach(([dx, dy, alpha]) => {
    ctx.save();
    ctx.translate(dx, dy);
    ctx.fillStyle = `rgba(20, 6, 40, ${alpha})`;
    ctx.beginPath();
    addPath();
    ctx.fill(rule);
    ctx.restore();
  });
  ctx.fillStyle = color;
  ctx.beginPath();
  addPath();
  ctx.fill(rule);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'; // the cut edge
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

const wholePage = (ctx) => ctx.rect(-60, -60, W + 120, H + 120);

const CUTS = {
  cave(ctx, song, { x, y, lobes, bend, twist }, parts, color, bg) {
    const steps = parts.map(({ loud }) => 0.5 + loud);
    const total = steps.reduce((sum, value) => sum + value, 0);
    let reach = 46;
    paint(ctx, mix(keyColor(song), '#ffffff', 0.55));
    disc(ctx, x, y, 34, '#fffdf2');
    parts.forEach((part, i) => {
      const at = { reach, turn: i * twist };
      sheet(ctx, () => { wholePage(ctx); blob(ctx, x, y, at.reach, { lobes, bend, turn: at.turn, second: bend * 0.5 }); }, color(part.color, i), 'evenodd');
      reach += (steps[i] / total) * 272;
    });
    sheet(ctx, () => { wholePage(ctx); blob(ctx, x, y, reach, { lobes, bend, turn: parts.length * twist, second: bend * 0.5 }); }, bg, 'evenodd');
  },
  valley(ctx, song, { waves, side }, parts, color, bg) {
    paint(ctx, mix(keyColor(song), '#ffffff', 0.72));
    disc(ctx, 400 + side * 110, 440, 120, keyColor(song));
    disc(ctx, 400 + side * 110, 440, 92, mix(keyColor(song), '#ffffff', 0.4));
    parts.forEach((part, i) => {
      const deep = i / parts.length;
      const isTop = i % 2 === 1;
      const [phase, long, tall] = waves[i];
      const edge = isTop ? 230 - 250 * deep : 560 + 370 * deep;
      const line = Array.from({ length: 81 }, (_, k) => [k * 10, edge + (isTop ? 1 : -1) * (30 + 110 * part.loud) * (0.6 + 0.6 * tall) * Math.sin((k * 10) / (70 + 80 * long) + phase * 6)]);
      sheet(ctx, () => { ctx.moveTo(-60, isTop ? -60 : H + 60); ctx.lineTo(-60, line[0][1]); line.forEach((point) => ctx.lineTo(...point)); ctx.lineTo(W + 60, line.at(-1)[1]); ctx.lineTo(W + 60, isTop ? -60 : H + 60); ctx.closePath(); }, color(part.color, i));
    });
    sheet(ctx, () => { ctx.moveTo(-60, H + 60); for (let k = -6; k <= 86; k += 1) ctx.lineTo(k * 10, 915 + 16 * Math.sin(k / 9 + waves[20][0] * 6)); ctx.lineTo(W + 60, H + 60); ctx.closePath(); }, bg);
  },
  flowers(ctx, song, { flowers, kind }, parts, color, bg) {
    paint(ctx, bg);
    const each = kind === 'dahlia' ? 9 : 5;
    if (kind === 'garden') flowers.forEach(({ x, y, turn }, f) => { // stems and leaves
      const green = color(parts[f].color, 1);
      const [foot, low] = [x + (turn - 1.5) * 26, 900];
      sheet(ctx, () => { ctx.moveTo(x - 6, y); ctx.quadraticCurveTo(x - 6, (y + low) / 2, foot - 6, low); ctx.lineTo(foot + 6, low); ctx.quadraticCurveTo(x + 6, (y + low) / 2, x + 6, y); ctx.closePath(); }, green);
      [1, -1].forEach((side) => { const at = low - 90 - 40 * (turn + side); sheet(ctx, () => { ctx.moveTo(foot, at); ctx.quadraticCurveTo(foot + side * 20, at - 80, foot + side * 82, at - 84); ctx.quadraticCurveTo(foot + side * 72, at - 10, foot, at); }, green); });
    });
    const petals = partsOf(song, flowers.length * each);
    flowers.forEach(({ x, y, size, petals: count, turn }, f) => {
      for (let i = 0; i < each; i += 1) {
        const { color: tint, loud } = petals[f * each + i];
        const reach = size * (1 - (i * 0.95) / each) * (0.84 + 0.22 * loud);
        const flower = () => {
          for (let k = 0; k <= 180; k += 1) {
            const a = (k / 180) * FULL;
            const r = reach * (0.66 + 0.34 * Math.abs(Math.sin((a * count) / 2 + turn + i * 0.55)) ** 0.7);
            ctx[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r);
          }
          ctx.closePath();
        };
        sheet(ctx, flower, color(tint, i));
      }
      sheet(ctx, () => ctx.arc(x, y, size * 0.13, 0, FULL), mix(keyColor(song), '#ffffff', 0.5));
    });
  },
  corner(ctx, song, { side, bend, lobes, twist }, parts, color, bg) {
    const x = side > 0 ? -20 : W + 20;
    paint(ctx, bg);
    const steps = parts.map(({ loud }) => 0.5 + loud);
    const total = steps.reduce((sum, value) => sum + value, 0);
    let reach = 910;
    parts.forEach((part, i) => {
      const [now, turn] = [reach, i * twist * 1.6];
      sheet(ctx, () => blob(ctx, x, H + 10, now, { lobes: lobes + 5, bend: bend * 0.36, turn, second: 0.02 }), color(part.color, i));
      reach -= (steps[i] / total) * 720;
    });
    sheet(ctx, () => ctx.arc(x, H + 10, reach, 0, FULL), mix(keyColor(song), '#ffffff', 0.5));
  },
};

function draw(ctx, song, poster) {
  const { tone, sheets, kind } = poster;
  const { bg } = groundOf(song, tone);
  // Neighbouring sheets of one chord stay apart.
  const color = (value, i) => mix(isDark(tone) ? value : onPaper(value), i % 2 ? '#1a0a34' : '#ffffff', i % 2 ? 0.14 : 0.12);
  (CUTS[kind] ?? CUTS.flowers)(ctx, song, poster, partsOf(song, sheets), color, bg);
}

function words(song, { tone, kind, side }) {
  const look = groundOf(song, tone);
  if (kind === 'corner') return head(look, { brand: { plate: look.bg, ink: look.ink, ...(side < 0 && { x: 56, align: 'left' }) } });
  return kind === 'cave' ? bill(look) : foot(look);
}

export default { layouts: KINDS.length, plan, draw, words, centre: ({ kind }) => (kind === 'corner' ? 800 : 460) };
