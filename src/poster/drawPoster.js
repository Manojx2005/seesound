// A finished poster: the picture with the song's name, and the file made from it.
import { POSTER, drawArt, wordsOf } from './drawArt.js';
import { mainChords } from './posterSong.js';

const TITLE_FONT = "'Zen Kaku Gothic New', 'Hiragino Sans', 'Yu Gothic', Meiryo, sans-serif";
const TITLE_SIZES = [118, 104, 88, 74, 62, 52, 44];
const ARTIST_SIZES = [36, 31, 27];
const LINE = 1.14;
const FONT_WAIT_MS = 1500;
const EXPORT_SCALE = 2;

const NOT_FIRST = /^[\s\p{Pe}\p{Pf}\p{Po}\p{Pd}ー々っゃゅょぁぃぅぇぉッャュョァィゥェォ]/u; // these may not start a line
const NOT_LAST = /[\p{Ps}\p{Pi}]$/u; // an opening bracket or quote may not end one

/** The parts a line may break between: words, also in Japanese, with their punctuation. */
function pieces(text) {
  const words = [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(text)].map(({ segment }) => segment);
  return words.reduce((parts, word) => {
    const last = parts.at(-1);
    const isJoined = last !== undefined && (NOT_FIRST.test(word) || NOT_LAST.test(last) || (/[^\s]$/.test(last) && /^[\x21-\x7e]/.test(word) && /[\x21-\x7e]$/.test(last)));
    return isJoined ? [...parts.slice(0, -1), last + word] : [...parts, word];
  }, []);
}

/** Breaks a text into lines no wider than `width`, as `measure` sees it. */
export function wrapText(text, width, measure) {
  return pieces(text).reduce((lines, piece) => {
    const joined = lines.at(-1) + piece;
    if (lines.at(-1) && measure(joined.trimEnd()) > width) return [...lines, piece.trimStart()];
    return [...lines.slice(0, -1), joined];
  }, ['']).map((line) => line.trimEnd()).filter(Boolean);
}

/** The largest size at which the title fits on `maxLines` lines and in `room`; the last resort is cut with "…". */
export function fitTitle(ctx, title, width, { maxLines = 2, largest = TITLE_SIZES[1], room = Infinity } = {}) {
  const measureAt = (size) => (text) => { ctx.font = `900 ${size}px ${TITLE_FONT}`; return ctx.measureText(text).width; };
  for (const size of TITLE_SIZES.filter((value) => value <= largest)) {
    const measure = measureAt(size);
    const lines = wrapText(title, width, measure);
    if (lines.length <= maxLines && lines.length * size * LINE <= room && lines.every((line) => measure(line) <= width)) return { size, lines };
  }
  const size = TITLE_SIZES.at(-1);
  const measure = measureAt(size);
  const lines = wrapText(title, width, measure).slice(0, maxLines);
  let last = lines.at(-1);
  while (last.length > 1 && measure(`${last}…`) > width) last = last.slice(0, -1);
  return { size, lines: [...lines.slice(0, -1), `${last}…`] };
}

function write(ctx, text, { x, y, align = 'left', width }) {
  ctx.textAlign = align;
  ctx.fillText(text, x, y, width);
  ctx.textAlign = 'left';
}

/** Writes the title and returns where it ends. shadow: the same words under it, a little out of place. */
function drawTitle(ctx, text, { x, y, isUp = false, align, width, largest, room, lines: maxLines, shadow = null }, color) {
  const { size, lines } = fitTitle(ctx, text, width, { largest, maxLines, room });
  const tall = lines.length * size * LINE;
  const top = isUp ? y - tall : y;
  const layers = [...(shadow ? [{ ...shadow }] : []), { dx: 0, dy: 0, color }];
  ctx.font = `900 ${size}px ${TITLE_FONT}`;
  ctx.textBaseline = 'top';
  layers.forEach((layer) => {
    ctx.fillStyle = layer.color;
    lines.forEach((line, i) => write(ctx, line, { x: x + layer.dx, y: top + i * size * LINE + layer.dy, align, width }));
  });
  return top + tall;
}

/** The artist, readable on a phone too: smaller when long, and cut with "…" when longer still. */
function drawArtist(ctx, artist, { width, ...at }, color) {
  const fits = (size, text) => { ctx.font = `700 ${size}px ${TITLE_FONT}`; return ctx.measureText(text).width <= width; };
  let text = artist;
  if (!ARTIST_SIZES.some((size) => fits(size, artist))) while (text.length > 1 && !fits(ARTIST_SIZES.at(-1), `${text}…`)) text = text.slice(0, -1);
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  write(ctx, text === artist ? artist : `${text}…`, at);
}

/** The name of the app, on a small plate where the picture is busy. */
function drawBrand(ctx, { x, y, align, plate = null, ink }) {
  if (plate) {
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.roundRect(align === 'right' ? x - 146 : x - 20, y - 31, 166, 48, 24);
    ctx.fill();
  }
  ctx.font = '700 20px Unbounded, sans-serif';
  ctx.fillStyle = ink;
  ctx.textBaseline = 'alphabetic';
  write(ctx, 'SeeSound', { x, y, align });
}

function drawLegend(ctx, chords, { x: left, y }, color) {
  ctx.font = '700 21px Unbounded, sans-serif';
  ctx.textBaseline = 'middle';
  let x = left;
  chords.forEach(({ name, color: dot }) => {
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(x + 10, y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillText(name, x + 28, y);
    x += 28 + ctx.measureText(name).width + 24;
  });
}

function drawWords(ctx, style, song) {
  const { ink, soft, title, artist, brand, chords } = wordsOf(style, song);
  const end = drawTitle(ctx, song.title, title, ink);
  if (chords) drawLegend(ctx, mainChords(song.chords), chords, ink);
  if (song.artist) drawArtist(ctx, song.artist, { ...artist, y: artist.y ?? end + 42 }, soft);
  drawBrand(ctx, { ink, ...brand });
}

/** Loads the letters this poster needs, but never waits long: the device's own Japanese font is good enough. */
export async function loadPosterFonts(song, fonts = globalThis.document?.fonts) {
  if (!fonts?.load) return;
  const loads = Promise.all([
    fonts.load("900 72px 'Zen Kaku Gothic New'", song.title), fonts.load("700 36px 'Zen Kaku Gothic New'", song.artist || 'a'), fonts.load('700 20px Unbounded', 'SeeSound'),
  ]).catch(() => {}); // offline: drawn with the fallback fonts
  await Promise.race([loads, new Promise((resolve) => { setTimeout(resolve, FONT_WAIT_MS); })]);
}

/** Draws picture and words, filling the canvas. */
export function drawPoster(canvas, style, song) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = canvas.width / POSTER.width;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawArt(ctx, style, song);
  drawWords(ctx, style, song);
}

const fileName = (title) => `SeeSound ${title.replace(/[\\/:*?"<>|\s]+/g, ' ').trim()}.png`;

/** The poster as a 1600 × 2400 PNG file. */
export async function posterFile(style, song) {
  await loadPosterFonts(song);
  const canvas = Object.assign(document.createElement('canvas'), { width: POSTER.width * EXPORT_SCALE, height: POSTER.height * EXPORT_SCALE });
  drawPoster(canvas, style, song);
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
  if (!blob) throw new Error('the picture could not be made');
  return new File([blob], fileName(song.title), { type: 'image/png' });
}
