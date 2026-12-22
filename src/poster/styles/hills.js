// The song as a place: every hill is a part of it, as high as the song is loud there; the sun or moon is the key.
import { H, W, disc, fade, fall, head, keyColor, mix, paint, partsOf, shape } from '../kit.js';

// [top, middle, low, far haze, ink, soft ink]
const DAYS = [
  ['#8fd6ff', '#d6efff', '#ffe9c9', '#d6efff', '#14203a', '#33466b'],
  ['#ffd3b0', '#ffe7cf', '#fff6e2', '#ffe9d6', '#3a1a2a', '#6b3f4d'],
  ['#bfe8dc', '#e6f6ea', '#fdf6d8', '#e2f3e6', '#12332f', '#36584f'],
];
const NIGHTS = [
  ['#16123a', '#3b2a78', '#c06bb0', '#4a358c', '#ffffff', '#d9d2f2'],
  ['#07122b', '#143f5e', '#3f9aa0', '#1d4f68', '#ffffff', '#cfe3ea'],
  ['#2a0d2e', '#8c2f55', '#ff9d6b', '#7c3156', '#ffffff', '#ffdfd2'],
];
const skyOf = (song, { hour }) => (song.isMinor ? NIGHTS : DAYS)[hour];

const tooth = (at) => Math.abs((at % 2) - 1);
// How a row of land runs, from 0 (valley) to 1 (top): hills, mountains, dunes, one island.
const LANDS = [
  (x, { phase, wide }) => 0.5 + 0.5 * Math.sin(x / wide + phase),
  (x, { phase, wide }) => { const at = x / (wide * 1.7) + phase; return 0.72 * tooth(at) + 0.2 * tooth(at * 3.1) + 0.08 * tooth(at * 8.3); },
  (x, { phase, wide }) => { const at = (x / (wide * 3.4) + phase) % 1; return at < 0.68 ? (at / 0.68) ** 1.8 : ((1 - at) / 0.32) ** 0.8; },
  (x, { phase, wide }) => Math.exp(-(((x - 400 - 330 * Math.sin(phase * 2)) / (wide * 1.9)) ** 2)),
];
const PLACES = [[0, false], [1, false], [2, false], [0, true], [3, true]]; // [land, is it by a lake?]
const SHORE = 860;

function plan(dice) {
  const [land, isLake] = PLACES[dice.layout];
  const [row, star, glint] = [dice.row('rows'), dice.row('stars'), dice.row('glints')];
  return {
    land, isLake,
    hour: dice.pick('hour', [0, 1, 2]),
    sun: { x: dice.between('sun-x', 150, 650), y: isLake ? 560 : dice.between('sun-y', 430, 560), size: dice.between('sun-size', 78, 190) },
    top: isLake ? 640 : dice.between('top', 610, 720),
    rows: Array.from({ length: isLake ? 7 : dice.pick('count', [8, 10, 12]) }, () => ({ phase: row() * 6 + 2, wide: 90 + row() * 90, tall: 0.75 + row() * 0.5 })),
    stars: Array.from({ length: 70 }, () => [star() * W, star() * 520, 0.7 + star() * 1.3, 0.25 + 0.6 * star()]),
    glints: Array.from({ length: 46 }, () => [glint(), glint(), glint()]),
  };
}

function drawLake(ctx, song, { sun, glints }, light, far) {
  paint(ctx, fall(ctx, SHORE, H, [[0, mix(light, far, 0.55)], [1, mix(far, '#06101f', song.isMinor ? 0.7 : 0.25)]]), SHORE);
  partsOf(song, glints.length).forEach(({ color, loud }, i) => {
    const [side, long, tone] = glints[i];
    const down = i / glints.length;
    const wide = (30 + 130 * long) * (0.5 + down) * (0.6 + 0.7 * loud);
    ctx.fillStyle = fade(tone > 0.35 ? color : mix(light, '#ffffff', 0.5), 0.85);
    ctx.beginPath();
    ctx.roundRect(sun.x + (side - 0.5) * (160 + 760 * down) - wide / 2, SHORE + 12 + 320 * down, wide, 3 + 7 * down, 5);
    ctx.fill();
  });
}

function draw(ctx, song, poster) {
  const { land, rows, sun, stars, top, isLake } = poster;
  const [high, middle, low, far] = skyOf(song, poster);
  const light = keyColor(song);
  paint(ctx, fall(ctx, 0, 900, [[0, high], [0.5, middle], [1, low]]));
  if (song.isMinor) stars.forEach(([x, y, size, alpha]) => disc(ctx, x, y, size, `rgba(255, 255, 255, ${alpha})`));
  disc(ctx, sun.x, sun.y, sun.size * 1.9, fade(light, 0.1));
  disc(ctx, sun.x, sun.y, sun.size * 1.45, fade(light, 0.16));
  disc(ctx, sun.x, sun.y, sun.size, mix(light, '#ffffff', song.isMinor ? 0.45 : 0.25));
  const [bottom, ground] = isLake ? [SHORE, SHORE] : [1160, H];
  partsOf(song, rows.length).forEach(({ color, loud }, row) => {
    const u = row / rows.length;
    const base = top + (bottom - top) * (isLake ? (row + 1) / rows.length : u ** 1.15);
    const height = (60 + 150 * loud) * rows[row].tall * (land === 0 ? 1 : 1.5) * (isLake ? 1.25 - 0.8 * u : 1);
    const tone = mix(color, row % 2 ? '#0a0418' : '#ffffff', 0.1); // repeats of one chord stay apart
    const line = [];
    for (let x = 0; x <= W; x += 4) line.push([x, base - height * LANDS[land](x, rows[row]) - (land === 1 ? 0 : 7 * Math.sin(x / 41 + row * 4))]);
    shape(ctx, [[0, ground], ...line, [W, ground]], mix(tone, far, 0.66 * (1 - u) ** 1.3));
  });
  if (isLake) drawLake(ctx, song, poster, light, far);
}

function words(song, poster) {
  const [, , , , ink, soft] = skyOf(song, poster);
  return head({ ink, soft }, { ...(poster.isLake && { align: 'center' }), brand: { plate: '#0a0418', ink: '#ffffff' } });
}

export default { layouts: PLACES.length, plan, draw, words, centre: () => 690 };
