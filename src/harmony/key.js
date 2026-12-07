// Key detection (Krumhansl–Schmuckler): correlate a long-term chroma with the
// Krumhansl–Kessler major and minor key profiles in all 12 transpositions.
import { PITCH_NAMES } from './chroma.js';

// How well each scale degree "fits" a key, from Krumhansl & Kessler's listening experiments (1982).
export const KEY_PROFILES = Object.freeze({
  major: Object.freeze([6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]),
  minor: Object.freeze([6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]),
});
export const MIN_KEY_SCORE = 0.5; // weaker correlations mean no key is really established

function pearson(a, b) {
  const n = a.length;
  const meanA = a.reduce((s, v) => s + v, 0) / n;
  const meanB = b.reduce((s, v) => s + v, 0) / n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i += 1) {
    cov += (a[i] - meanA) * (b[i] - meanB);
    varA += (a[i] - meanA) ** 2;
    varB += (b[i] - meanB) ** 2;
  }
  return varA > 0 && varB > 0 ? cov / Math.sqrt(varA * varB) : 0;
}

/**
 * The most likely key: { tonic, mode, score, confidence, label }, or null when no key is
 * established. score = correlation (−1…1); confidence = lead over the runner-up.
 */
export function estimateKey(chroma) {
  const ranked = Object.entries(KEY_PROFILES)
    .flatMap(([mode, profile]) => PITCH_NAMES.map((_, tonic) => {
      const rotated = Array.from({ length: 12 }, (__, pc) => profile[(pc - tonic + 12) % 12]);
      return { tonic, mode, score: pearson(chroma, rotated) };
    }))
    .sort((a, b) => b.score - a.score);
  const [best, second] = ranked;
  if (best.score < MIN_KEY_SCORE) return null;
  return { ...best, confidence: best.score - second.score, label: `${PITCH_NAMES[best.tonic]} ${best.mode}` };
}
