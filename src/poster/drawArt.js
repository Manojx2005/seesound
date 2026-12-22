// The poster pictures, each drawn from one song in an 800 × 1200 box. Every style is a file in styles/:
//   layouts: how many compositions it has · plan(dice): everything chance decides, without looking at the music, so that
//   a poster keeps its composition while its song is still growing · draw · words: where the title goes · centre: of its cover.
import { POSTER, W } from './kit.js';
import { hash, throwDice } from './seed.js';
import bloom from './styles/bloom.js';
import blocks from './styles/blocks.js';
import city from './styles/city.js';
import glass from './styles/glass.js';
import hills from './styles/hills.js';
import map from './styles/map.js';
import paper from './styles/paper.js';
import ribbon from './styles/ribbon.js';
import rings from './styles/rings.js';
import riso from './styles/riso.js';
import tunnel from './styles/tunnel.js';
import weave from './styles/weave.js';

export { POSTER };
const ART = Object.freeze({ hills, bloom, glass, riso, rings, tunnel, city, paper, map, weave, blocks, ribbon });
export const POSTER_STYLES = Object.freeze(Object.keys(ART));
const COVER_DETAIL = 0.4;

/** The style a song has until one is chosen: always the same for one song, and few change when a style is added. */
export function defaultStyle(id) {
  return POSTER_STYLES.reduce((best, style) => (hash(`${id}|${style}`) > hash(`${id}|${best}`) ? style : best));
}

/** What chance decided for this song, style and version. */
export const planOf = (style, { id, version }) => ART[style].plan(throwDice(id, style, version, ART[style].layouts));

let last = { key: null, plan: null };
/** The plan of the picture being drawn: its art, words and cover all ask for the same one. */
function currentPlan(style, song) {
  const key = `${style}|${song.version}|${song.id}`;
  if (last.key !== key) last = { key, plan: planOf(style, song) };
  return last.plan;
}

/** Where the words go and in which colours. */
export const wordsOf = (style, song) => ART[style].words(song, currentPlan(style, song));

/** The whole picture, in the box's own 800 × 1200 units. */
export function drawArt(ctx, style, song, detail = 1) {
  ctx.save();
  ART[style].draw(ctx, song, currentPlan(style, song), detail);
  ctx.restore();
}

/** The middle of the picture as a square, for the Songs page. */
export function drawCover(canvas, style, song) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const scale = canvas.width / W;
  ctx.setTransform(scale, 0, 0, scale, 0, canvas.height / 2 - ART[style].centre(currentPlan(style, song)) * scale);
  drawArt(ctx, style, song, COVER_DETAIL);
}
