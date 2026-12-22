// The four poster pictures, each drawn from one song in an 800 × 1200 box (design: "Song posters").
import { SEESOUND } from '../harmony/colors.js';
import { spreadChords } from './posterSong.js';

export const POSTER = Object.freeze({ width: 800, height: 1200 });
const { width: W, height: H } = POSTER;
const FULL = Math.PI * 2;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (parts) => `#${parts.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, t) => { const to = rgb(b); return toHex(rgb(a).map((v, i) => v + (to[i] - v) * t)); };
const fade = (hex, alpha) => `rgba(${rgb(hex).join(', ')}, ${alpha})`;
const inkOn = (hex) => { const [r, g, b] = rgb(hex); return r * 0.3 + g * 0.59 + b * 0.11 > 118 ? '#0a0418' : '#ffffff'; };

function disc(ctx, x, y, radius, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, FULL);
  ctx.fill();
}

function paint(ctx, fill, y = 0, height = H) {
  ctx.fillStyle = fill;
  ctx.fillRect(0, y, W, height);
}

/** The same stars every time: a small seeded random. */
function seeded(seed) {
  let value = seed;
  return () => { value = (value * 16807) % 2147483647; return value / 2147483647; };
}

/** The song as a place: every hill is a chord, as high as the song is loud there; the sun or moon is the key. */
function drawHills(ctx, song) {
  const sky = ctx.createLinearGradient(0, 0, 0, 900);
  (song.isMinor ? ['#16123a', '#3b2a78', '#c06bb0'] : ['#8fd6ff', '#d6efff', '#ffe9c9']).forEach((color, i) => sky.addColorStop(i / 2, color));
  paint(ctx, sky);
  if (song.isMinor) {
    const next = seeded(77 + song.tonic);
    for (let i = 0; i < 70; i += 1) disc(ctx, next() * W, next() * 520, 0.7 + next() * 1.3, `rgba(255, 255, 255, ${0.25 + 0.6 * next()})`);
  }
  const light = SEESOUND[song.tonic];
  disc(ctx, 560, 470, 172, fade(light, 0.16));
  disc(ctx, 560, 470, 116, mix(light, '#ffffff', song.isMinor ? 0.45 : 0.25));
  const hills = spreadChords(song.chords, 12);
  hills.forEach((chord, row) => {
    const u = row / hills.length;
    const base = 660 + 500 * u ** 1.15;
    const height = 60 + 130 * song.loud(u);
    const slope = 120 + 14 * (row % 4);
    ctx.fillStyle = mix(chord.color, song.isMinor ? '#4a358c' : '#d6efff', 0.62 * (1 - u) ** 1.4);
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) {
      const swell = 0.5 + 0.5 * Math.sin(x / slope + row * 2.4 + song.tonic);
      ctx.lineTo(x, base - height * swell - 9 * Math.sin(x / 41 + row * 4));
    }
    ctx.lineTo(W, H);
    ctx.fill();
  });
}

/** The song as a record: it starts in the middle and winds outward, one arc per chord, thicker where it is louder. */
function drawRings(ctx, song) {
  const [cx, cy, turns] = [400, 432, 8];
  const paper = '#eceff6';
  paint(ctx, paper);
  const point = (u) => {
    const [angle, radius] = [u * turns * FULL - Math.PI / 2, 74 + 276 * u];
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
  };
  song.chords.forEach(({ from, to, color }) => {
    const end = to - Math.min(0.0011, (to - from) * 0.1); // a thin gap between chords
    const parts = Math.max(4, Math.ceil((end - from) * turns * 60));
    ctx.strokeStyle = color;
    for (let i = 0; i < parts; i += 1) {
      const u = from + ((end - from) * i) / parts;
      ctx.lineWidth = 7 + 27 * song.loud(u);
      ctx.beginPath();
      ctx.moveTo(...point(u));
      ctx.lineTo(...point(Math.min(end, u + ((end - from) * 1.15) / parts)));
      ctx.stroke();
    }
  });
  disc(ctx, cx, cy, 38, SEESOUND[song.tonic]);
  disc(ctx, cx, cy, 7, paper);
}

/** A chart to play from: every chord is a block with its name, line by line, taller lines where it is louder. */
function drawBlocks(ctx, song) {
  const height = 870;
  const columns = song.chords.length <= 64 ? 8 : 10;
  const chords = song.chords.slice(0, columns * (columns === 8 ? 8 : 14));
  const rows = Math.ceil(chords.length / columns);
  const louds = Array.from({ length: rows }, (_, row) => 0.35 + song.loud(chords[row * columns].from));
  const total = louds.reduce((sum, value) => sum + value, 0);
  paint(ctx, '#0a0418');
  ctx.font = `700 ${columns === 8 ? 21 : 17}px Unbounded, sans-serif`;
  ctx.textBaseline = 'middle';
  let y = 0;
  louds.forEach((loud, row) => {
    const tall = (height * loud) / total;
    const line = chords.slice(row * columns, (row + 1) * columns);
    const wide = W / line.length; // the last line fills the width too
    line.forEach(({ color, name }, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(i * wide, y, wide + 0.5, tall + 0.5);
      ctx.fillStyle = inkOn(color);
      ctx.fillText(name, i * wide + 10, y + Math.min(24, tall / 2), wide - 14);
    });
    y += tall;
  });
}

const STRANDS = 13;

/** One long ribbon down the page and back, changing colour with the chords, wider where it is louder. */
function drawRibbon(ctx, song, detail) {
  const line = spreadChords(song.chords, 24);
  const steps = Math.round(2400 * detail);
  const turns = song.isMinor ? 4 : 3;
  const path = (u) => {
    const angle = u * turns * Math.PI + (song.isMinor ? 0 : Math.PI);
    return [W / 2 + Math.cos(angle) * 290 + 30 * Math.sin(u * 9 + song.tonic), 110 + u * 740 + 26 * Math.sin(angle * 2)];
  };
  const strand = (u, k) => {
    const [[x, y], [x2, y2]] = [path(u), path(u + 0.001)];
    const length = Math.hypot(x2 - x, y2 - y) || 1;
    const fan = (k - (STRANDS - 1) / 2) * (4 + 10 * song.loud(u)) * (0.65 + 0.35 * Math.sin(u * 31 + 1)) + 5 * Math.sin(u * 70 + k * 1.3);
    return [x - ((y2 - y) / length) * fan, y + ((x2 - x) / length) * fan];
  };
  const colorAt = (u, k) => {
    const at = Math.min(line.length - 1.001, Math.max(0, u * line.length + (k % 5) * 0.13 - 0.25));
    const i = Math.max(0, Math.floor(at));
    const color = mix(line[i].color, line[Math.min(line.length - 1, i + 1)].color, Math.max(0, (at - i - 0.75) / 0.25));
    return [color, mix(color, '#ffffff', 0.42), mix(color, '#07050b', 0.28)][k % 3];
  };
  paint(ctx, '#07050b');
  ctx.lineCap = 'round';
  [[26, 0.022 / detail], [3, 0.96]].forEach(([width, alpha]) => {
    for (let k = 0; k < STRANDS; k += 1) {
      for (let i = 0; i < steps; i += 1) {
        const u = i / steps;
        ctx.strokeStyle = fade(colorAt(u, k), alpha);
        ctx.lineWidth = width * (0.55 + 0.7 * song.loud(u));
        ctx.beginPath();
        ctx.moveTo(...strand(u, k));
        ctx.lineTo(...strand((i + 1.4) / steps, k));
        ctx.stroke();
      }
    }
  });
}

const ART = Object.freeze({ hills: drawHills, rings: drawRings, blocks: drawBlocks, ribbon: drawRibbon });
export const POSTER_STYLES = Object.freeze(Object.keys(ART));
export const DEFAULT_STYLE = 'hills';

const COVER_CENTRE = Object.freeze({ hills: 690, rings: 432, blocks: 400, ribbon: 480 }); // the part a cover shows
const COVER_DETAIL = 0.4;

/** The whole picture, in the box's own 800 × 1200 units. */
export function drawArt(ctx, style, song, detail = 1) {
  ctx.save();
  ART[style](ctx, song, detail);
  ctx.restore();
}

/** The middle of the picture as a square, for the Songs page. */
export function drawCover(canvas, style, song) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = canvas.width / W;
  ctx.setTransform(scale, 0, 0, scale, 0, canvas.height / 2 - COVER_CENTRE[style] * scale);
  drawArt(ctx, style, song, COVER_DETAIL);
}
