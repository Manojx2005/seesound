// What the Overview view of the sound inspector shows. "All parameters" still shows every row of the registry;
// the overview keeps a few readings a listener can act on, so a group fits on one glance instead of a scroll.

/** Groups shown as a short list of chosen readings (ids from src/sound/registry.js). */
export const KEY_READINGS = Object.freeze({
  level: ['level.loudnessShortTerm', 'level.dynamics'],
  rhythm: ['rhythm.tempo', 'rhythm.pulseClarity', 'rhythm.meter'],
  harmony: ['harmony.mode', 'harmony.tension'], // chord, key and clarity are in the strip above the rows
  pitch: ['pitch.melody', 'pitch.height', 'tuning.offsetCents'],
  timbre: ['timbre.spectralCentroid', 'timbre.richness', 'timbre.percussiveLoudness'],
  space: ['space.width', 'space.reverb'],
  structure: ['structure.energyTrend', 'structure.novelty'],
  style: ['style.genre', 'style.detail'],
  notes: [], // the note roll says it all
  emotion: [], // the emotion plane, plus the ranked moods below
});

/** Groups of many yes/no detectors, shown as the few that are most present right now. */
export const RANKED = Object.freeze({
  instrument: { prefix: 'instrument.', slots: 4 },
  voice: { prefix: 'voice.', slots: 2 },
  context: { prefix: '', slots: 2 },
  emotion: { prefix: 'mood.', slots: 3 },
});

/** The order groups appear in the overview: what is most often useful first. */
export const OVERVIEW_ORDER = Object.freeze([
  'harmony', 'rhythm', 'level', 'instrument', 'voice', 'emotion', 'pitch', 'notes', 'timbre', 'style', 'space', 'structure', 'context',
]);

export const RANK_WINDOW_MS = 2000; // ranking uses a 2 s average, so close scores do not swap places every frame
export const RANK_MIN = 0.12; // below this a detector is treated as absent
export const LOW_CONFIDENCE = 0.35; // readings under this confidence are shown dimmed

/** Average normalised value of each param over the last RANK_WINDOW_MS of history. */
function recentAverages(history, ids) {
  const end = history.at(-1)?.frame.t;
  if (end === undefined) return new Map();
  const totals = new Map(ids.map((id) => [id, { sum: 0, count: 0 }]));
  for (const { frame } of history) {
    if (frame.t < end - RANK_WINDOW_MS) continue;
    for (const id of ids) {
      const value = frame.params[id]?.value;
      if (!Number.isFinite(value)) continue;
      const total = totals.get(id);
      total.sum += value;
      total.count += 1;
    }
  }
  return new Map([...totals].map(([id, { sum, count }]) => [id, count ? sum / count : 0]));
}

/**
 * The `slots` params most present over the last two seconds, strongest first, ignoring anything below RANK_MIN.
 * Ties keep registry order, so equal scores never trade places.
 */
export function rankPresent(history, params, slots) {
  const averages = recentAverages(history, params.map(({ id }) => id));
  return params
    .map((param, order) => ({ param, order, score: averages.get(param.id) ?? 0 }))
    .filter(({ score }) => score >= RANK_MIN)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, slots);
}
