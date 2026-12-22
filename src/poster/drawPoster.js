// A finished poster: the picture with the song's name, and the file made from it.
import { DEFAULT_STYLE, POSTER, drawArt } from './drawArt.js';
import { mainChords } from './posterSong.js';

const EDGE = 56;
const TITLE_FONT = "'Zen Kaku Gothic New', 'Hiragino Sans', 'Yu Gothic', Meiryo, sans-serif";
const TITLE_SIZES = [104, 88, 74, 62, 52, 44];
const LINE = 1.14;
const FONT_WAIT_MS = 1500;
const EXPORT_SCALE = 2;

const LOOKS = Object.freeze({
  hills: (song) => (song.isMinor ? { ink: '#ffffff', soft: '#d9d2f2' } : { ink: '#14203a', soft: '#33466b' }),
  rings: () => ({ ink: '#14101f', soft: '#4b4560' }),
  blocks: () => ({ ink: '#ffffff', soft: '#cfc8d9' }),
  ribbon: () => ({ ink: '#ffffff', soft: '#cfc8d9' }),
});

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

/** The largest size at which the title fits on `maxLines` lines; the last resort is cut with "…". */
export function fitTitle(ctx, title, width, { maxLines = 2, largest = TITLE_SIZES[0] } = {}) {
  const measureAt = (size) => (text) => { ctx.font = `900 ${size}px ${TITLE_FONT}`; return ctx.measureText(text).width; };
  for (const size of TITLE_SIZES.filter((value) => value <= largest)) {
    const measure = measureAt(size);
    const lines = wrapText(title, width, measure);
    if (lines.length <= maxLines && lines.every((line) => measure(line) <= width)) return { size, lines };
  }
  const size = TITLE_SIZES.at(-1);
  const measure = measureAt(size);
  const lines = wrapText(title, width, measure).slice(0, maxLines);
  let last = lines.at(-1);
  while (last.length > 1 && measure(`${last}…`) > width) last = last.slice(0, -1);
  return { size, lines: [...lines.slice(0, -1), `${last}…`] };
}

function drawTitle(ctx, { size, lines }, top, color) {
  ctx.font = `900 ${size}px ${TITLE_FONT}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'top';
  lines.forEach((line, i) => ctx.fillText(line, EDGE, top + i * size * LINE));
}

function drawArtist(ctx, artist, baseline, color, width) {
  ctx.font = `500 24px ${TITLE_FONT}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(artist, EDGE, baseline, width);
}

function drawBrand(ctx, baseline, color) {
  ctx.font = '700 20px Unbounded, sans-serif';
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'right';
  ctx.fillText('SeeSound', POSTER.width - EDGE, baseline);
  ctx.textAlign = 'left';
}

function drawLegend(ctx, chords, y, color) {
  ctx.font = '700 21px Unbounded, sans-serif';
  ctx.textBaseline = 'middle';
  let x = EDGE;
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
  const { ink, soft } = LOOKS[style](song);
  const width = POSTER.width - EDGE * 2;
  if (style === 'hills') {
    const title = fitTitle(ctx, song.title, width);
    drawTitle(ctx, title, 64, ink);
    drawArtist(ctx, song.artist, 64 + title.lines.length * title.size * LINE + 34, soft, width);
    ctx.fillStyle = '#0a0418';
    ctx.beginPath();
    ctx.roundRect(POSTER.width - EDGE - 146, 1108, 166, 48, 24);
    ctx.fill();
    drawBrand(ctx, 1139, '#ffffff');
    return;
  }
  const title = fitTitle(ctx, song.title, width, { largest: style === 'rings' ? 74 : 88 });
  const bottom = style === 'rings' ? 1050 : 1090;
  drawTitle(ctx, title, bottom - title.lines.length * title.size * LINE, ink);
  if (style === 'rings') drawLegend(ctx, mainChords(song.chords), 1078, ink);
  drawArtist(ctx, song.artist, 1144, soft, width - 180);
  drawBrand(ctx, 1144, ink);
}

/** Loads the letters this poster needs, but never waits long: the device's own Japanese font is good enough. */
export async function loadPosterFonts(song, fonts = globalThis.document?.fonts) {
  if (!fonts?.load) return;
  const loads = Promise.all([
    fonts.load("900 72px 'Zen Kaku Gothic New'", song.title), fonts.load("500 24px 'Zen Kaku Gothic New'", song.artist || 'a'), fonts.load('700 20px Unbounded', 'SeeSound'),
  ]).catch(() => {}); // offline: drawn with the fallback fonts
  await Promise.race([loads, new Promise((resolve) => { setTimeout(resolve, FONT_WAIT_MS); })]);
}

/** Draws picture and words, filling the canvas. */
export function drawPoster(canvas, style = DEFAULT_STYLE, song) {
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
