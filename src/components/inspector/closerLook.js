// "A closer look": how the reading groups are sorted for a listener, and one plain word for each. Pure.

export const LOOK_SECTIONS = Object.freeze([
  ['music', ['harmony', 'rhythm', 'structure', 'pitch', 'notes']],
  ['sound', ['instrument', 'voice', 'level', 'timbre', 'space']],
  ['character', ['emotion', 'style', 'context']],
]);

/** Groups described by one reading as low, middle or high, in words ('look.<group>.<n>'). */
const WORD_PARAMS = Object.freeze({
  level: 'level.loudnessShortTerm', timbre: 'timbre.spectralCentroid', space: 'space.reverb', structure: 'structure.energyTrend',
});
const WINDOW_MS = 4000; // the word follows the average, so it does not flip with every frame
const WORDS = 3;

/** A reading's average normalised value (0–1) over the last few seconds, or null when it has none. */
export function averageLevel(history, id) {
  const end = history.at(-1)?.frame.t;
  if (end === undefined) return null;
  const values = history.filter(({ frame }) => frame.t >= end - WINDOW_MS)
    .map(({ frame }) => frame.params[id]?.value).filter(Number.isFinite);
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** 0, 1 or 2 for a group's average normalised reading, or null when it has none. */
export function levelWord(history, group) {
  const id = WORD_PARAMS[group];
  const mean = id ? averageLevel(history, id) : null;
  return mean === null ? null : Math.min(WORDS - 1, Math.floor(mean * WORDS));
}
