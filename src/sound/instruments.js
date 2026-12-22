// Which instruments are playing, in words a listener uses. The trained model (instrumentModel.js) gives each family's
// likelihood every couple of seconds; this keeps the answer steady: a family appears once its smoothed likelihood
// reaches its own level (from labelled recordings, see scripts/instrument-model), stays until it falls clearly under
// it, and is held at least `minHoldMs`, so the list does not flicker while a riff pauses. Pure; the caller owns the state.
import MODEL from './instrumentModel.json' with { type: 'json' };

/** id and the likelihood that adds it to the list. */
export const INSTRUMENT_FAMILIES = Object.freeze(MODEL.families.map((id, i) => Object.freeze({ id, enter: MODEL.enter[i] })));

export const INSTRUMENT_DEFAULTS = Object.freeze({
  exitRatio: .7, // a family leaves under this share of the level that added it
  tauMs: 3000, // smoothing time constant
  minHoldMs: 4000, // a family stays listed at least this long once shown
  slots: 4, // at most this many are shown, strongest first
});

export const initialInstruments = Object.freeze({ at: null, smoothed: Object.freeze({}), shown: Object.freeze({}) });

/**
 * Fold one model result { family: likelihood } into the state; returns a new state (the old one is untouched).
 * state.shown maps family id → time it appeared; state.smoothed maps id → smoothed likelihood.
 */
export function updateInstruments(state, scores, now, options = INSTRUMENT_DEFAULTS) {
  const alpha = state.at === null ? 1 : 1 - Math.exp(-Math.max(0, now - state.at) / options.tauMs);
  const smoothed = Object.fromEntries(INSTRUMENT_FAMILIES.map(({ id }) => {
    const before = state.smoothed[id] ?? 0;
    return [id, before + alpha * ((scores?.[id] ?? 0) - before)];
  }));
  const shown = Object.fromEntries(INSTRUMENT_FAMILIES.flatMap(({ id, enter }) => {
    const since = state.shown[id];
    if (since === undefined) return smoothed[id] >= enter ? [[id, now]] : [];
    const isHeld = now - since < options.minHoldMs;
    return smoothed[id] >= enter * options.exitRatio || isHeld ? [[id, since]] : [];
  }));
  return { at: now, smoothed, shown };
}

/** The families to show: [{ id, score }] strongest first, at most options.slots. */
export function shownInstruments(state, options = INSTRUMENT_DEFAULTS) {
  return Object.keys(state.shown)
    .map((id) => ({ id, score: state.smoothed[id] ?? 0 }))
    .sort((a, b) => b.score - a.score)
    .slice(0, options.slots);
}
