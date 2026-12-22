// Paired comparison of two models on the same songs.
import { seededNoise } from '../../src/sound/eval/synthetic.js';

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Mean of b − a over songs with a bootstrap 95 % interval. rows: { a, b, cluster }; whole clusters are drawn, because
 * two recordings of one piece are not two independent results. Returns { songs, clusters, a, b, difference, low, high }.
 */
export function pairedBootstrap(rows, { rounds = 10000, seed = 20261222 } = {}) {
  if (!rows.length) return null;
  const clusters = Object.values(Object.groupBy(rows, (r) => r.cluster)).map((group) => ({ sum: group.reduce((s, r) => s + r.b - r.a, 0), n: group.length }));
  const random = seededNoise(seed);
  const draws = Float64Array.from({ length: rounds }, () => {
    let sum = 0;
    let n = 0;
    for (let i = 0; i < clusters.length; i += 1) {
      const c = clusters[Math.min(clusters.length - 1, Math.floor((random() + 1) / 2 * clusters.length))];
      sum += c.sum;
      n += c.n;
    }
    return sum / n;
  }).sort();
  const at = (q) => draws[Math.min(rounds - 1, Math.max(0, Math.round(q * (rounds - 1))))];
  return { songs: rows.length, clusters: clusters.length, a: mean(rows.map((r) => r.a)), b: mean(rows.map((r) => r.b)),
    difference: mean(rows.map((r) => r.b - r.a)), low: at(0.025), high: at(0.975) };
}

export const MAX_LOSS = 0.01; // the interval may not reach further below "no change" than one point

/** The shipping rule for one set of real recordings (see README.md, fixed before any training). */
export const isNoWorse = (r) => r.difference >= 0 && r.low >= -MAX_LOSS;
export const isClearGain = (r) => r.low > 0;
