// The song as a town: every house is a part of it, taller where it is loud, painted in its chord's colour.
import { FULL, H, W, bill, disc, fade, fall, foot, keyColor, mix, paint, partsOf, shape, trace } from '../kit.js';

const KINDS = ['island', 'blocks', 'skyline', 'canal'];
// [top of the sky, bottom, lit windows, ink, soft ink]
const DAYS = [['#ffd9c2', '#fff1de', '#fff6dd', '#33182b', '#6b4757'], ['#a9dcf5', '#e8f5f2', '#eaf8ff', '#10283d', '#37566b'], ['#ffe08a', '#fff3cc', '#fff6dd', '#382308', '#6a5228'], ['#cfe6cb', '#f4f4dc', '#f8ffe6', '#17321f', '#415c48']];
const NIGHTS = [['#120c2e', '#3d2a6d', '#ffe9a3', '#ffffff', '#d6cdf0'], ['#071a2c', '#12506a', '#ffe9a3', '#ffffff', '#cbe2ea'], ['#38133f', '#9c3358', '#fff0b8', '#ffffff', '#ffdcd6']];

function plan(dice) {
  const next = dice.row('houses');
  return {
    kind: KINDS[dice.layout],
    hour: dice.between('hour', 0, 1),
    sun: [dice.between('sun-x', 170, 630), dice.between('sun-y', 210, 380), dice.between('sun-size', 70, 170)],
    side: dice.pick('light', [1, -1]),
    houses: Array.from({ length: 160 }, () => ({ size: next(), tall: next(), roof: Math.floor(next() * 5), lit: next() })),
  };
}
const skyOf = (song, { hour }) => { const list = song.isMinor ? NIGHTS : DAYS; return list[Math.floor(hour * list.length)]; };

/** One house seen from above at an angle: a top, two walls and rows of windows. (x, y): its lowest corner. */
function drawTower(ctx, x, y, half, tall, color, { roof, lit }, { side, glow, isNight }) {
  const deep = half * 0.55;
  const [left, right] = side > 0 ? [mix(color, '#160a30', 0.12), mix(color, '#160a30', 0.46)] : [mix(color, '#160a30', 0.46), mix(color, '#160a30', 0.12)];
  const top = y - tall;
  shape(ctx, [[x, y], [x - half, y - deep], [x - half, top - deep], [x, top]], left);
  shape(ctx, [[x, y], [x + half, y - deep], [x + half, top - deep], [x, top]], right);
  shape(ctx, [[x, top], [x - half, top - deep], [x, top - deep * 2], [x + half, top - deep]], mix(color, '#ffffff', isNight ? 0.25 : 0.5));
  const rows = Math.floor((tall - 14) / 26);
  const panes = [[], []];
  for (let row = 0; row < rows; row += 1) for (let k = 0; k < 6; k += 1) {
    const isLit = Math.sin((row * 7 + k * 3 + lit * 90) * 12.9898) > (isNight ? 0 : 0.35);
    const way = k < 3 ? -1 : 1;
    const [a, b] = [((k % 3) + 0.24) / 3, ((k % 3) + 0.76) / 3].map((t) => t * half);
    const at = (dx, dy) => [x + way * dx, top + 16 + row * 26 - (dx / half) * deep + dy];
    panes[isLit ? 1 : 0].push([at(a, 0), at(b, 0), at(b, 13), at(a, 13)]);
  }
  panes.forEach((list, i) => { ctx.fillStyle = i ? glow : fade('#160a30', 0.34); ctx.beginPath(); list.forEach((pane) => trace(ctx, pane)); ctx.fill(); });
  const cap = [x, top - deep];
  if (roof === 1) shape(ctx, [[cap[0], cap[1] + deep * 0.5], [cap[0] - half * 0.5, cap[1]], [cap[0], cap[1] - deep * 0.5], [cap[0] + half * 0.5, cap[1]]], mix(color, '#160a30', 0.3));
  if (roof === 2) { ctx.fillStyle = mix(color, '#160a30', 0.6); ctx.fillRect(cap[0] - 1.5, cap[1] - half * 1.1, 3, half * 1.1); disc(ctx, cap[0], cap[1] - half * 1.1, 5, glow); }
  if (roof === 3) { shape(ctx, [[x, top], [x - half, top - deep], [x, top - deep - half * 1.1]], mix(color, '#ffffff', side > 0 ? 0.42 : 0.1)); shape(ctx, [[x, top], [x + half, top - deep], [x, top - deep - half * 1.1]], mix(color, side > 0 ? '#160a30' : '#ffffff', 0.25)); }
}

/** Houses on a square of ground, the far ones first. */
function drawGrid(ctx, song, { houses }, { count, x, y, half, high }, light) {
  const parts = partsOf(song, count * count);
  const deep = half * 0.55;
  for (let line = 0; line < count * 2 - 1; line += 1) for (let i = Math.max(0, line - count + 1); i <= Math.min(line, count - 1); i += 1) {
    const j = line - i;
    const { color, loud } = parts[i * count + j];
    const house = houses[(i * count + j) % houses.length];
    const tall = (0.2 + 0.8 * house.tall) * (0.3 + 0.9 * loud) * high + 22;
    drawTower(ctx, x + (i - j) * half, y + (i + j) * deep, half * (0.72 + 0.16 * house.size), tall, mix(color, house.lit > 0.5 ? '#ffffff' : '#160a30', 0.08), house, light);
  }
}

const TOWNS = {
  island(ctx, song, poster, light, [, low]) {
    const [count, half, x, y] = [6, 54, 400, 470];
    const [deep, wide] = [half * 0.55, half * (count + 0.6)];
    const [middle, tall] = [y + deep * (count - 2), 46];
    const ground = mix(keyColor(song), low, 0.35);
    ctx.save();
    ctx.translate(x, middle + 118);
    ctx.scale(1, 0.32);
    disc(ctx, 0, 0, wide * 1.02, 'rgba(15, 5, 40, 0.16)');
    ctx.restore();
    const down = wide * 0.55;
    shape(ctx, [[x - wide, middle], [x, middle + down], [x, middle + down + tall], [x - wide, middle + tall]], mix(ground, '#160a30', 0.3));
    shape(ctx, [[x + wide, middle], [x, middle + down], [x, middle + down + tall], [x + wide, middle + tall]], mix(ground, '#160a30', 0.5));
    shape(ctx, [[x - wide, middle], [x, middle - down], [x + wide, middle], [x, middle + down]], mix(ground, '#ffffff', 0.3));
    drawGrid(ctx, song, poster, { count, x, y, half, high: 330 }, light);
  },
  blocks(ctx, song, poster, light) {
    drawGrid(ctx, song, poster, { count: 11, x: 400, y: 200, half: 74, high: 250 }, light);
  },
  skyline(ctx, song, { houses, sun }, light, [high, low]) {
    disc(ctx, ...sun, mix(keyColor(song), '#ffffff', light.isNight ? 0.5 : 0.35));
    disc(ctx, sun[0], sun[1], sun[2] * 1.4, fade(keyColor(song), 0.18));
    [[9, 760, 0.62], [8, 850, 0.3], [6, 960, 0]].forEach(([count, base, haze], row) => {
      partsOf(song, count).forEach(({ color, loud }, i) => {
        const { size, tall, roof, lit } = houses[row * 12 + i];
        const [wide, up] = [(W / count) * (0.86 + 0.3 * size), (150 + 330 * loud * (0.4 + 0.6 * tall)) * (1 - row * 0.13)];
        const x = i * (W / count) - 10;
        const wall = mix(mix(color, '#160a30', light.isNight ? 0.32 : 0.05), mix(low, high, 0.3), haze);
        ctx.fillStyle = wall;
        ctx.fillRect(x, base - up, wide, H);
        if (roof === 1) shape(ctx, [[x, base - up + 1], [x + wide / 2, base - up - wide * 0.45], [x + wide, base - up + 1]], wall);
        if (roof === 2) { ctx.fillRect(x + wide * 0.2, base - up - 26, wide * 0.6, 28); ctx.fillRect(x + wide * 0.48, base - up - 84, 4, 60); }
        if (roof === 3) shape(ctx, [[x, base - up + 1], [x, base - up - 44], [x + wide, base - up + 1]], wall);
        if (roof === 4) { ctx.beginPath(); ctx.arc(x + wide / 2, base - up + 1, wide * 0.4, Math.PI, FULL); ctx.fill(); }
        const across = Math.max(3, Math.round(wide / 28));
        ctx.fillStyle = fade(light.glow, 0.92 - haze);
        ctx.beginPath();
        for (let r = 0; r * 28 + 30 < up + 40; r += 1) for (let k = 0; k < across; k += 1) if (Math.sin((r * 7 + k * 3 + lit * 90) * 12.9898) > 0.1) ctx.rect(x + ((k + 0.28) * wide) / across, base - up + 20 + r * 28, (wide / across) * 0.44, 13);
        ctx.fill();
      });
    });
    paint(ctx, mix(high, '#0a0418', light.isNight ? 0.5 : 0.86), 930);
  },
  /** Tall narrow houses by the water, with their colours in it. */
  canal(ctx, song, { houses, sun }, light, [, low]) {
    disc(ctx, sun[0], sun[1] - 60, sun[2] * 0.8, mix(keyColor(song), '#ffffff', 0.35));
    const [count, shore] = [7, 800];
    const wide = W / count;
    paint(ctx, light.isNight ? mix(mix(low, keyColor(song), 0.2), '#0a0418', 0.5) : mix(low, keyColor(song), 0.2), shore);
    partsOf(song, count).forEach(({ color, loud }, i) => {
      const { tall, roof, lit } = houses[i];
      const up = 240 + 330 * loud * (0.35 + 0.65 * tall);
      const [x, top] = [i * wide, shore - up];
      const wall = mix(color, '#160a30', light.isNight ? 0.24 : i % 2 ? 0.06 : 0);
      ctx.fillStyle = wall;
      ctx.beginPath();
      ctx.rect(x, top, wide + 0.5, up);
      if (roof < 2) trace(ctx, [[x, top + 1], [x + wide / 2, top - 76], [x + wide, top + 1]]);
      else if (roof === 2) [0.12, 0.26, 0.4].forEach((cut, k) => ctx.rect(x + wide * cut, top - 24 * (k + 1), wide * (1 - cut * 2), 26));
      else if (roof === 3) { ctx.moveTo(x, top + 1); ctx.bezierCurveTo(x + wide * 0.3, top, x + wide * 0.2, top - 70, x + wide / 2, top - 78); ctx.bezierCurveTo(x + wide * 0.8, top - 70, x + wide * 0.7, top, x + wide, top + 1); }
      else ctx.rect(x - 3, top - 16, wide + 6, 18);
      ctx.fill();
      for (let r = 0; r * 74 + 74 < up; r += 1) for (let k = 0; k < 2; k += 1) {
        const isLit = Math.sin((r * 7 + k * 3 + lit * 90) * 12.9898) > -0.2;
        const [wx, wy] = [x + wide * (0.17 + 0.38 * k), top + 22 + r * 74];
        ctx.fillStyle = mix(wall, '#ffffff', 0.72);
        ctx.fillRect(wx - 3, wy - 3, wide * 0.28 + 6, 50);
        ctx.fillStyle = isLit ? light.glow : mix(wall, '#160a30', 0.62);
        ctx.fillRect(wx, wy, wide * 0.28, 44);
        ctx.fillStyle = mix(wall, '#ffffff', 0.72);
        ctx.fillRect(wx + wide * 0.13, wy, 2.5, 44);
      }
      ctx.fillStyle = fade(wall, 0.6); // in the water
      ctx.beginPath();
      for (let y = shore + 14, k = 0; k < 7; k += 1, y += 13) ctx.rect(x + 8 * Math.sin(k * 1.9 + i), y, wide - 2 - k * 3, 8 - k * 0.8);
      ctx.fill();
    });
    paint(ctx, mix('#160a30', low, 0.12), shore, 12);
  },
};

function draw(ctx, song, poster) {
  const sky = skyOf(song, poster);
  paint(ctx, fall(ctx, 0, 1000, [[0, sky[0]], [1, sky[1]]]));
  TOWNS[poster.kind](ctx, song, poster, { side: poster.side, glow: sky[2], isNight: song.isMinor }, sky);
  if (poster.kind === 'blocks') paint(ctx, song.isMinor ? mix(sky[1], '#0a0418', 0.3) : sky[1], 900);
}

function words(song, poster) {
  const [, , , ink, soft] = skyOf(song, poster);
  if (poster.kind === 'skyline') return foot({ ink: '#ffffff', soft: '#d8d0e2' }, { y: 1096 });
  if (poster.kind === 'island') return bill({ ink, soft });
  return foot({ ink, soft }, { y: poster.kind === 'canal' ? 1096 : 1090 });
}

export default { layouts: KINDS.length, plan, draw, words, centre: () => 520 };
