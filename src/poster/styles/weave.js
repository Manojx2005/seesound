// The song as cloth: threads in the colours of its chords, in patterns with thicker bands where it is louder.
import { H, W, bill, chordAt, foot, groundOf, head, isDark, keyColor, mix, onPaper, paint, partsOf } from '../kit.js';

const KINDS = ['flame', 'ikat', 'plaid', 'stripes'];
const CLOTHS = { foot: [0, 0, W, 890], hung: [110, 70, 580, 735], head: [0, 330, W, H - 330] }; // [x, y, wide, tall]

function plan(dice) {
  const jitter = dice.row('threads');
  return {
    kind: KINDS[dice.layout],
    place: dice.pick('place', ['foot', 'hung', 'head']),
    tone: dice.pick('tone', ['cream', 'white', 'tint', 'shade', 'night']),
    peaks: dice.pick('peaks', [2, 3, 4]),
    steep: dice.between('steep', 70, 190),
    repeat: dice.pick('repeat', [2, 3, 4]),
    shift: dice.between('shift', 0, 1),
    threads: Array.from({ length: 220 }, () => jitter()),
  };
}

const SHADES = [0, 0.18, 0.42]; // each colour gets darker before the next begins
const wave = (at) => 1 - Math.abs(((at % 2) + 2) % 2 - 1); // up and down between 0 and 1

/** Adds up rectangles by colour, so that each colour is painted once. */
function painter(ctx) {
  const paths = new Map();
  return {
    add(color, ...rect) { if (!paths.has(color)) paths.set(color, []); paths.get(color).push(rect); },
    paint() { paths.forEach((rects, color) => { ctx.fillStyle = color; ctx.beginPath(); rects.forEach((rect) => ctx.rect(...rect)); ctx.fill(); }); },
  };
}

const CLOTH = {
  /** Bargello, the flame stitch: every column holds the whole song, moved up and down. */
  flame(ctx, song, { peaks, steep, shift, threads }, [x, y, wide, tall], color) {
    const parts = partsOf(song, 14);
    const [stitch, columns] = [13, Math.ceil(wide / 13)];
    const lengths = parts.map(({ loud }) => Math.round(3 + 6 * loud) * stitch);
    const total = lengths.reduce((sum, value) => sum + value, 0);
    const cloth = painter(ctx);
    for (let column = 0; column < columns; column += 1) {
      const at = (column / columns) * peaks * 2 + shift;
      const lift = Math.round((steep * 1.5 * wave(at) ** 1.5 + steep * 0.4 * wave(at * 2)) / stitch) * stitch;
      let top = y - lift - Math.round((threads[0] * total) / stitch) * stitch;
      for (let i = 0; top < y + tall; i += 1) {
        const [long, part] = [lengths[i % parts.length] / 3, parts[i % parts.length]];
        SHADES.forEach((dark, k) => { if (top + long * (k + 1) > y) cloth.add(color(part.color, dark), x + column * stitch, top + long * k, stitch + 0.4, long + 0.4); });
        top += long * 3;
      }
    }
    cloth.paint();
  },
  /** Ikat: diamonds whose edges run, because the threads were dyed before they were woven. */
  ikat(ctx, song, { repeat, shift, threads }, [x, y, wide, tall], color, ground) {
    const thread = 5;
    const unit = wide / repeat;
    const parts = partsOf(song, 30);
    const RINGS = [[1, 0], [0.74, null], [0.56, 0.3], [0.24, null]]; // [size, how dark; null: bare]
    const layers = RINGS.map(() => painter(ctx)); // the inner rings lie over the outer ones
    ctx.fillStyle = ground;
    ctx.fillRect(x, y, wide, tall);
    const [half, rows] = [unit * 0.62, Math.ceil(tall / (unit * 0.62)) + 1];
    for (let column = 0; column * thread < wide; column += 1) {
      const across = ((column * thread) / unit) % 1;
      const run = (threads[column % 220] - 0.5) * 34;
      for (let row = -2; row <= rows; row += 1) {
        const side = Math.abs(((across + (row % 2 ? 0.5 : 0)) % 1) - 0.5) * 2; // 0 in the middle of a diamond, 1 at its corner
        const middle = y + (row + shift) * half + run;
        const part = parts[((row + 2) * 3 + Math.floor((column * thread) / unit + (row % 2 ? 0.5 : 0))) % parts.length];
        const size = 0.72 + 0.26 * part.loud;
        RINGS.forEach(([reach, dark], ring) => {
          const long = (reach * size - side) * half * 0.98;
          if (long > 0) layers[ring].add(dark === null ? ground : color(part.color, dark), x + column * thread, middle - long, thread - 0.7, long * 2);
        });
      }
    }
    layers.forEach((layer) => layer.paint());
  },
  /** A plaid: the same stripes across and down, twilled where they cross. */
  plaid(ctx, song, { repeat, shift }, [x, y, wide, tall], color, ground) {
    const parts = partsOf(song, 9);
    const widths = parts.map(({ loud }, i) => (i % 3 === 1 ? 10 + 14 * loud : 24 + 62 * loud));
    const sett = widths.reduce((sum, value) => sum + value, 0);
    const scale = (wide / sett) * (repeat === 2 ? 0.52 : 0.36);
    const stripes = (long, add) => {
      let at = -shift * sett * scale;
      for (let i = 0; at < long; i += 1) {
        const [size, part] = [widths[i % 9] * scale, parts[i % 9]];
        add(i % 3 === 2 ? ground : color(part.color, i % 3 === 1 ? 0.3 : 0), Math.max(0, at), Math.min(long, at + size) - Math.max(0, at));
        at += size;
      }
    };
    stripes(wide, (fill, at, size) => { if (size > 0) { ctx.fillStyle = fill; ctx.fillRect(x + at, y, size, tall); } });
    ctx.save();
    ctx.beginPath();
    for (let line = -tall; line < wide; line += 10) { ctx.moveTo(x + line, y); ctx.lineTo(x + line + 5, y); ctx.lineTo(x + line + 5 + tall, y + tall); ctx.lineTo(x + line + tall, y + tall); ctx.closePath(); }
    ctx.clip();
    stripes(tall, (fill, at, size) => { if (size > 0) { ctx.fillStyle = fill; ctx.fillRect(x, y + at, wide, size); } });
    ctx.restore();
  },
  /** Blanket stripes: the song from top to bottom, with bands of small pattern between them. */
  stripes(ctx, song, { threads, repeat }, [x, y, wide, tall], color, ground) {
    const parts = partsOf(song, 16);
    const heights = parts.map(({ loud }, i) => (0.35 + loud) * (0.6 + threads[i]));
    const total = heights.reduce((sum, value) => sum + value, 0);
    const cloth = painter(ctx);
    let top = y;
    parts.forEach((part, i) => {
      const long = (heights[i] / total) * tall;
      const next = chordAt(song, Math.min(0.999, part.u + 0.09)).color;
      cloth.add(color(part.color, 0), x, top, wide, long + 1);
      if (i % 3 === 1) {
        const size = wide / (repeat * 8);
        const steps = 6;
        for (let k = 0; k * size < wide; k += 1) for (let s = 0; s < steps; s += 1) {
          const half = ((s < 3 ? s + 1 : steps - s) / 3) * (size / 2);
          cloth.add(k % 2 ? color(next, 0.3) : ground, x + (k + 0.5) * size - half, top + long * (0.14 + (0.72 * s) / steps), half * 2, (long * 0.72) / steps + 0.6);
        }
      } else if (i % 3 === 2) [0.18, 0.72].forEach((at) => cloth.add(ground, x, top + long * at, wide, long * 0.1));
      top += long;
    });
    cloth.paint();
  },
};

/** Light and dark between the threads. */
function drawThreads(ctx, [x, y, wide, tall], detail) {
  const gap = detail < 0.6 ? 12 : 8;
  [['rgba(20, 8, 30, 0.17)', 0], ['rgba(255, 255, 255, 0.13)', gap / 2]].forEach(([color, shift]) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let at = shift; at < tall; at += gap) ctx.rect(x, y + at, wide, gap / 4);
    ctx.fill();
  });
}

function drawFringe(ctx, song, [x, y, wide, tall], threads, color) {
  const count = 58;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  [0, 1, 2].forEach((shade) => {
    ctx.strokeStyle = color(keyColor(song), shade * 0.22);
    ctx.beginPath();
    for (let i = shade; i < count; i += 3) {
      const at = x + ((i + 0.5) * wide) / count;
      ctx.moveTo(at, y + tall);
      ctx.quadraticCurveTo(at + 2, y + tall + 20, at + (threads[i] - 0.5) * 12, y + tall + 34 + threads[i + 60] * 12);
    }
    ctx.stroke();
  });
}

function draw(ctx, song, poster, detail) {
  const { kind, place, tone, threads } = poster;
  const { bg, ink } = groundOf(song, tone);
  const isNight = isDark(tone);
  const box = CLOTHS[place];
  const color = (value, dark) => mix(isNight ? value : onPaper(value), '#160a26', dark);
  const ground = isNight ? '#150d24' : '#f7edd9';
  paint(ctx, bg);
  if (place === 'hung') { // the shadow on the wall, and the rod
    ctx.fillStyle = 'rgba(10, 4, 24, 0.16)';
    ctx.fillRect(box[0] + 14, box[1] + 16, box[2], box[3] + 26);
    drawFringe(ctx, song, box, threads, color);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(...box);
  ctx.clip();
  CLOTH[kind](ctx, song, poster, box, color, ground);
  drawThreads(ctx, box, detail);
  ctx.restore();
  if (place !== 'hung') return;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(box[0] - 34, box[1] - 12, box[2] + 68, 13, 7);
  ctx.fill();
}

function words(song, { place, tone }) {
  const look = groundOf(song, tone);
  if (place === 'hung') return bill(look, { y: 1050 });
  return place === 'head' ? head(look, { brand: { plate: look.bg, ink: look.ink } }) : foot(look);
}

export default { layouts: KINDS.length, plan, draw, words, centre: ({ place }) => (place === 'head' ? 760 : 470) };
