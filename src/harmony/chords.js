// Chord recognition by template matching: the 24 major and minor triads,
// scored by cosine similarity with a chroma vector.
import { PITCH_NAMES } from './chroma.js';

export const QUALITIES = Object.freeze({ major: [0, 4, 7], minor: [0, 3, 7] });
// A pure triad scores 1; a whole scale played evenly scores about 0.65; flat noise 0.5.
export const MIN_CHORD_SCORE = 0.7;

const TEMPLATES = Object.freeze(Object.entries(QUALITIES).flatMap(([quality, intervals]) => (
  PITCH_NAMES.map((_, root) => {
    const vector = new Float64Array(12);
    for (const interval of intervals) vector[(root + interval) % 12] = 1;
    return { root, quality, vector, norm: Math.sqrt(intervals.length) };
  })
)));

/** "A minor", "F♯ major". */
export const chordLabel = ({ root, quality }) => `${PITCH_NAMES[root]} ${quality}`;

/**
 * Best-matching triad: { root, quality, score, isClear, label }, or null for silence.
 * isClear is false when nothing chord-like stands out (noise, drums, a whole scale at once).
 */
export function matchChord(chroma) {
  const norm = Math.hypot(...chroma);
  if (!(norm > 0)) return null;
  let best = null;
  let runnerUp = 0;
  for (const template of TEMPLATES) {
    let dot = 0;
    for (let pc = 0; pc < 12; pc += 1) dot += template.vector[pc] * chroma[pc];
    const score = dot / (norm * template.norm);
    if (!best || score > best.score) {
      runnerUp = best?.score ?? 0;
      best = { root: template.root, quality: template.quality, score };
    } else {
      runnerUp = Math.max(runnerUp, score);
    }
  }
  return { ...best, isClear: best.score >= MIN_CHORD_SCORE && best.score - runnerUp >= .045, label: chordLabel(best) };
}
