import { glowStops } from '../genre/blend.js';

/**
 * A soft light along the bottom of the Listen page in the colours of the music's style. likely: from likelyFamilies, or
 * null. An unsure answer shows two or three colours that melt into each other; the stage above keeps the notes' colours.
 */
export function StyleGlow({ likely }) {
  const stops = glowStops(likely ?? []);
  const style = Object.fromEntries(stops.flatMap(({ color, at }, i) => [[`--glow-${i + 1}`, color], [`--at-${i + 1}`, `${at}%`]]));
  return <div className={`style-glow${stops.length ? ' is-on' : ''}`} style={style} aria-hidden="true" />;
}
