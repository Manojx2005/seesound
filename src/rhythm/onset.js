// Onset strength: how suddenly new sound appears (drum hits, plucked notes).
// Log-compressed spectral flux, the standard input for beat tracking.

const COMPRESSION = 100; // log(1 + C·|X|): makes quiet and loud hits count more alike

/** log(1 + C·m) for every magnitude, as a new array. */
export const logCompress = (magnitudes) => magnitudes.map((m) => Math.log1p(COMPRESSION * m));

/** Mean rise across bins from the previous (log) spectrum to this one; falls count as 0. */
export function spectralFlux(previous, current) {
  let sum = 0;
  for (let k = 0; k < current.length; k += 1) sum += Math.max(0, current[k] - previous[k]);
  return sum / current.length;
}
