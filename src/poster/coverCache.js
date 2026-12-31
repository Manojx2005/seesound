// Covers whose page was closed, so that Songs opens again with its pictures. The canvas itself is kept, not a copy:
// nothing is held twice while Songs is open.
const MAX_KEPT = 16; // about 10 MB, and more covers than Songs opens with
let kept = []; // { key, canvas }
let place = 0;

/**
 * Keeps the canvas of a cover that leaves the page. Covers that leave together stay in their order, and the first ones
 * are kept: those are what Songs opens with.
 */
export function keepCover(key, canvas) {
  if (place === 0) queueMicrotask(() => { place = 0; });
  kept = [...kept.slice(0, place), { key, canvas }, ...kept.slice(place)].slice(0, MAX_KEPT);
  place += 1;
}

export const hasCover = (key) => kept.some((cover) => cover.key === key);

/** Hands a kept cover back, or null. It is no longer kept: the one on the page takes its place. */
export function takeCover(key) {
  const found = kept.find((cover) => cover.key === key);
  if (!found) return null;
  kept = kept.filter((cover) => cover !== found);
  return found.canvas;
}
