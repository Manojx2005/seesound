// The colour game: seven notes, one tap each, and the taps become the listener's own colours. Pure.

/** What can be tapped. All of them are light enough to read on the dark pages. */
export const SWATCHES = Object.freeze([
  ['red', '#ff2d3f'], ['orange', '#ff7a1a'], ['yellow', '#ffd21f'], ['lime', '#8be02a'], ['green', '#00b86b'], ['turquoise', '#1fd6d0'],
  ['blue', '#2f8bff'], ['indigo', '#5a48f0'], ['purple', '#a44bff'], ['pink', '#ff6fc4'], ['brown', '#a8653a'], ['white', '#f4f1ea'],
].map(([name, color]) => Object.freeze({ name, color })));

export const NOTES = Object.freeze([['C', 0], ['D', 2], ['E', 4], ['F', 5], ['G', 7], ['A', 9], ['B', 11]].map(([letter, pc]) => Object.freeze({ letter, pc, midi: 60 + pc })));
const BETWEEN = [[1, 0, 2], [3, 2, 4], [6, 5, 7], [8, 7, 9], [10, 9, 11]]; // a black key and its neighbours
const SAME_SHADE = 0.72; // of its neighbours' colour, where both have the same one

const mix = (a, b, share = 0.5) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - share) + parseInt(b.slice(i, i + 2), 16) * share).toString(16).padStart(2, '0')).join('');

/** The twelve notes' colours from the seven chosen ones: a black key is between its neighbours, or a darker shade of them. */
export function paletteOf(colors) {
  const palette = Array(12);
  NOTES.forEach(({ pc }, i) => { palette[pc] = colors[i]; });
  for (const [pc, below, above] of BETWEEN) palette[pc] = palette[below] === palette[above] ? mix('#000000', palette[below], SAME_SHADE) : mix(palette[below], palette[above]);
  return palette;
}

/** The order the notes are asked in: mixed, but never one after its neighbour, so they are easy to tell apart. */
export function askingOrder(random = Math.random) {
  const orders = [];
  const extend = (order) => {
    if (order.length === NOTES.length) { orders.push(order); return; }
    NOTES.forEach((_, i) => { if (!order.includes(i) && (!order.length || Math.abs(order.at(-1) - i) > 1)) extend([...order, i]); });
  };
  extend([]);
  return orders[Math.floor(random() * orders.length)];
}

// Beethoven, Ode to Joy (out of copyright): [note, beats]
const JOY = [[2, 1], [2, 1], [3, 1], [4, 1], [4, 1], [3, 1], [2, 1], [1, 1], [0, 1], [0, 1], [1, 1], [2, 1], [2, 1.5], [1, 0.5], [1, 2]];
export const TUNE = Object.freeze(JOY.map(([note, beats], i) => Object.freeze({ note, beats, beat: JOY.slice(0, i).reduce((sum, [, length]) => sum + length, 0) })));
export const TUNE_BEATS = TUNE.at(-1).beat + TUNE.at(-1).beats;
