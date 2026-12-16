// What real songs teach the live chord detector, from 890 McGill Billboard charts (scripts/build-chord-prior.js):
//   qualityBonus: power chords and sus chords are rare (2–3 % of real charts), so a triad whose third is quiet
//                 (reverb, a phone mic) is not mistaken for one;
//   changeCost:   moving to a likely next chord (I→V, IV→V, vi→IV) costs less than an unlikely jump,
//                 so the smoother can follow real changes sooner and resist odd flickers.
// Key-free (relative to the previous chord), so it helps from the first seconds of listening.
// Weights tuned on the real-song benchmark's dev split (scripts/eval-songs.js); see eval/sound/*/songs-*.md.
import PRIOR from './chordPrior.json' with { type: 'json' };

export const DEFAULT_CHORD_MODEL = Object.freeze({
  qualityWeight: 0.02, // score per nat of log-probability relative to a major triad
  qualityFloor: -0.08, // the most a rare quality is held back
  // Only the third-less shapes: dim, aug and sevenths are rare too, but they sound distinct and
  // penalising them cost more on deliberate examples than it gained on songs.
  qualities: Object.freeze(['5', 'sus2', 'sus4']),
  changeBase: 0.12, // the cost of an average change
  changeWeight: 0.06, // extra or reduced cost per nat away from the average change
  changeMin: 0.03,
  changeMax: 0.3,
});

const tables = new WeakMap();
/** Lookup tables for a prior (model.prior, else the built-in chordPrior.json), computed once per prior. */
function tablesFor(model) {
  const prior = model.prior ?? PRIOR;
  let table = tables.get(prior);
  if (table) return table;
  const index = new Map(prior.qualities.map((name, i) => [name, i]));
  table = {
    prior, index, majorLog: prior.quality[index.get('major')],
    // Mean log-probability of a change from each quality, weighted by how often it happens: the "average change".
    meanChange: prior.change.map((byInterval) => byInterval.flat().filter((value) => value !== null)
      .reduce((sum, value) => sum + Math.exp(value) * value, 0)),
  };
  tables.set(prior, table);
  return table;
}

/** Score adjustment for a chord quality: 0 for major, negative for rarer qualities. */
export function qualityBonus(quality, model = DEFAULT_CHORD_MODEL) {
  if (!model.qualityWeight || (model.qualities && !model.qualities.includes(quality))) return 0;
  const { prior, index, majorLog } = tablesFor(model);
  const i = index.get(quality);
  if (i === undefined) return 0;
  return Math.max(model.qualityFloor, Math.min(0, model.qualityWeight * (prior.quality[i] - majorLog)));
}

/** Cost of moving from one chord to another in the smoother; 0 for staying on the same chord. */
export function changeCost(from, to, model = DEFAULT_CHORD_MODEL) {
  const { prior, index, meanChange } = tablesFor(model);
  const a = index.get(from.quality);
  const b = index.get(to.quality);
  const interval = (to.root - from.root + 12) % 12;
  if (interval === 0 && a === b) return 0;
  const logP = a === undefined || b === undefined ? null : prior.change[a][interval][b];
  if (logP === null || !model.changeWeight) return model.changeBase;
  const cost = model.changeBase + model.changeWeight * (meanChange[a] - logP);
  return Math.max(model.changeMin, Math.min(model.changeMax, cost));
}

export const PRIOR_SOURCE = PRIOR.source;
