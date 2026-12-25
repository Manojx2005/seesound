// The colours of the music's style, from the listening model's best guesses: when it is unsure, every likely family shows in
// its own colour, side by side. Mixed into one colour they would look like a family nobody guessed: pop's pink and
// electronic's blue make the purple of hip hop (eval/genre_blend.mjs).
import { FAMILIES } from './taxonomy.js';

export const BLEND = Object.freeze({
  guesses: 3, // the right family is among the first three for 89 of 100 test clips, and first for 61
  share: 0.35, // a guess under this share of the best one is left out, so a clear answer keeps one colour
  steps: 4, // widths move in quarters: small changes of score are not shown
});

const PLACE = new Map(FAMILIES.map(({ id }, i) => [id, i]));

/**
 * families: [{ id, color, score }], best first. Returns [{ id, color, weight }], or [] when nothing was heard. The order is
 * that of the taxonomy, not of the scores, so two close guesses do not change sides.
 */
export function likelyFamilies(families, { guesses, share, steps } = BLEND) {
  const top = families[0]?.score ?? 0;
  if (!(top > 0)) return [];
  return families.slice(0, guesses).filter(({ score }) => score >= share * top)
    .map(({ id, color, score }) => ({ id, color, weight: Math.max(1, Math.round(steps * score / top)) }))
    .sort((a, b) => PLACE.get(a.id) - PLACE.get(b.id));
}

/**
 * The same colours as three stops of a gradient, [{ color, at }] with at in percent, so one set can ease into the next. They
 * run from edge to edge: a stop inside the light would show as a line.
 */
export function glowStops(likely) {
  if (!likely.length) return [];
  const total = likely.reduce((sum, { weight }) => sum + weight, 0);
  const [first, second] = likely;
  const last = likely.at(-1);
  const middle = likely.length === 3
    ? { color: second.color, at: (first.weight + second.weight / 2) / total }
    : { color: first === last ? first.color : `color-mix(in oklab, ${first.color}, ${last.color})`, at: first === last ? 0.5 : first.weight / total };
  return [{ color: first.color, at: 0 }, { color: middle.color, at: Math.round(100 * middle.at) }, { color: last.color, at: 100 }];
}
