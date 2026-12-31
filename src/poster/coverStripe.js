// A song's chords as a strip of colour, for places too small or too early for its poster.
import { harmonyColor } from '../harmony/colors.js';

const COVER_CHORDS = 18; // enough to look like the song, few enough to be told apart

/** A song's chords as one strip of colour, in the order they are played. Drawn as one gradient, not hundreds of elements. */
export function stripeGradient(stripe) {
  const total = stripe.reduce((sum, { length }) => sum + length, 0);
  let at = 0;
  const stops = stripe.map(({ root, quality, length }) => {
    const from = (100 * at) / total;
    at += length;
    return `${harmonyColor(root, quality)} ${from.toFixed(2)}% ${((100 * at) / total).toFixed(2)}%`;
  });
  return `linear-gradient(90deg, ${stops.join(', ')})`;
}

/** The opening chords of a song, as its cover. */
export const coverOf = (song) => (song?.stripe?.length ? stripeGradient(song.stripe.slice(0, COVER_CHORDS)) : null);
