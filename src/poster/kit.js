// What every poster style draws with: the box, colours, the ground it is printed on and simple shapes.
import { noteColor } from '../harmony/palette.js';

export const POSTER = Object.freeze({ width: 800, height: 1200 });
export const { width: W, height: H } = POSTER;
export const FULL = Math.PI * 2;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (parts) => `#${parts.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export const mix = (a, b, t) => { const to = rgb(b); return toHex(rgb(a).map((v, i) => v + (to[i] - v) * t)); };
export const fade = (hex, alpha) => `rgba(${rgb(hex).join(', ')}, ${alpha})`;
export const lightOf = (hex) => { const [r, g, b] = rgb(hex); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
export const inkOn = (hex) => (lightOf(hex) > 0.46 ? '#0a0418' : '#ffffff');
/** Lemon and ice blue disappear on light paper: the lighter the colour, the deeper it is printed. */
export const onPaper = (hex) => mix(hex, '#7a3d00', Math.max(0, lightOf(hex) - 0.62) * 0.55);
export const keyColor = (song) => noteColor(song.tonic);

/** Yellow and orange keys: a dark or pale version of them is brown or murky, and olive chords drown in it. */
const isGolden = (hex) => { const [r, g, b] = rgb(hex); return r > b * 1.4 && g > 72; };

/** What a poster is printed on, with the colours of its words. The key gives tints and shades their hue; golden keys get violet, their opposite. */
export function groundOf(song, tone) {
  const key = keyColor(song);
  const [pale, deep] = isGolden(key) ? ['#e7e0f6', '#17103a'] : [mix(key, '#fff6ea', 0.72), mix(key, '#0a0616', 0.84)];
  return {
    cream: { bg: '#f3ead8', ink: '#1c1526', soft: '#5b5061' },
    white: { bg: '#eef0f5', ink: '#14101f', soft: '#4b4560' },
    night: { bg: '#0c0918', ink: '#ffffff', soft: '#cfc8d9' },
    tint: { bg: pale, ink: mix(key, '#120a1e', 0.9), soft: mix(key, '#120a1e', 0.72) },
    shade: { bg: deep, ink: '#ffffff', soft: mix(key, '#ffffff', 0.72) },
  }[tone];
}
export const isDark = (tone) => tone === 'night' || tone === 'shade';

export const chordAt = (song, u) => song.chords.find(({ to }) => to > u) ?? song.chords.at(-1);

/**
 * The song in `count` equal parts, each with a chord from it and how loud it is. However many chords there are, the places stay.
 * The chord is read at another point of every part: a loop that repeats in step with the parts would show one chord only.
 */
export const partsOf = (song, count) => Array.from({ length: count }, (_, i) => {
  const u = (i + 0.5) / count;
  return { ...chordAt(song, (i + ((i * 0.618 + 0.4) % 1)) / count), u, loud: song.loud(u) };
});

export function paint(ctx, fill, y = 0, height = H) {
  ctx.fillStyle = fill;
  ctx.fillRect(0, y, W, height);
}

export function disc(ctx, x, y, radius, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, FULL);
  ctx.fill();
}

/** Adds a closed shape to the path. */
export function trace(ctx, points) {
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

export function shape(ctx, points, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  trace(ctx, points);
  ctx.fill();
}

/** A gradient from [place, colour] pairs. */
function withStops(gradient, stops) {
  stops.forEach(([at, color]) => gradient.addColorStop(at, color));
  return gradient;
}
export const glow = (ctx, x, y, radius, stops) => withStops(ctx.createRadialGradient(x, y, 0, x, y, radius), stops);
export const fall = (ctx, y0, y1, stops) => withStops(ctx.createLinearGradient(0, y0, 0, y1), stops);

/** Fine specks, as in paper or ink. All in one path. */
export function specks(ctx, next, count, color, size = 1.6, [top, bottom] = [0, H]) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const [x, y, side] = [next() * W, top + next() * (bottom - top), size * (0.4 + next())];
    ctx.rect(x, y, side, side);
  }
  ctx.fill();
}

const EDGE = 56;
const ROOM = 172; // how tall a title may be beside the picture
/** Words along the bottom: the title grows upward from `y`, the artist and SeeSound share the last line. */
export const foot = ({ ink, soft }, { line = 1146, ...title } = {}) => ({
  ink, soft,
  title: { x: EDGE, y: 1090, isUp: true, align: 'left', width: W - EDGE * 2, largest: 118, lines: 3, room: ROOM, ...title },
  artist: { x: EDGE, y: line, align: 'left', width: W - EDGE * 2 - 180 },
  brand: { x: W - EDGE, y: line, align: 'right' },
});
/** Words from the top: title, then the artist right under it. SeeSound stays at the bottom. */
export const head = ({ ink, soft }, { brand = {}, ...title } = {}) => ({
  ink, soft,
  title: { x: title.align === 'center' ? W / 2 : EDGE, y: 64, align: 'left', width: W - EDGE * 2, largest: 118, lines: 3, room: ROOM, ...title },
  artist: { x: title.align === 'center' ? W / 2 : EDGE, align: title.align ?? 'left', width: W - EDGE * 2 },
  brand: { x: W - EDGE, y: 1144, align: 'right', ...brand },
});
/** Words in the middle of the lower part, like a concert bill. */
export const bill = ({ ink, soft }, { line = 1092, ...title } = {}) => ({
  ink, soft,
  title: { x: W / 2, y: 1040, isUp: true, align: 'center', width: W - EDGE * 2, largest: 104, lines: 3, room: ROOM, ...title },
  artist: { x: W / 2, y: line, align: 'center', width: W - EDGE * 2 },
  brand: { x: W / 2, y: 1150, align: 'center' },
});
