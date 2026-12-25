import { kWeighting, weightingPower } from './kWeighting.js';

export function hpssConfig(rate, size, hop) {
  const filters = kWeighting(rate);
  return {
    radius: Math.max(1, Math.round(250 * size / rate)),
    timeRadius: Math.max(1, Math.round(0.1 * rate / hop)),
    weight: Float64Array.from({ length: size / 2 + 1 }, (_, i) => weightingPower(filters, 2 * Math.PI * i / size)),
  };
}

/** Puts value into the sorted first `length` places of a list with room for one more. */
function insertSorted(sorted, length, value) {
  let i = length;
  for (; i > 0 && sorted[i - 1] > value; i -= 1) sorted[i] = sorted[i - 1];
  sorted[i] = value;
}

/** Swaps one value of a sorted list for another, keeping it sorted. */
function replaceSorted(sorted, before, after) {
  if (before === after) return;
  let low = 0;
  let high = sorted.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle] < before) low = middle + 1;
    else high = middle;
  }
  if (after > before) for (; low < sorted.length - 1 && sorted[low + 1] < after; low += 1) sorted[low] = sorted[low + 1];
  else for (; low > 0 && sorted[low - 1] > after; low -= 1) sorted[low] = sorted[low - 1];
  sorted[low] = after;
}

// Centred soft masks (power 2). K-weighting is applied in the frequency domain;
// Parseval and the Hann window gain cancel in the ratio to the unsplit total.
export function percussiveLoudness(history, { timeRadius, radius, weight }) {
  if (history.length < 2 * timeRadius + 1) return null;
  const center = history[timeRadius];
  const last = center.length - 1;
  const temporal = new Float64Array(history.length);
  // The bins around this one, kept sorted: from one bin to the next only one value leaves and one comes in.
  const vertical = new Float64Array(2 * radius + 1);
  for (let i = -radius; i <= radius; i += 1) insertSorted(vertical, i + radius, center[Math.min(last, Math.max(0, i))]);
  let drums = 0;
  let total = 0;
  for (let bin = 1; bin <= last; bin += 1) {
    replaceSorted(vertical, center[Math.max(0, bin - 1 - radius)], center[Math.min(last, bin + radius)]);
    const energy = center[bin] ** 2 * weight[bin];
    if (energy <= 1e-12) continue;
    for (let i = 0; i < temporal.length; i += 1) insertSorted(temporal, i, history[i][bin]);
    const h = temporal[timeRadius] ** 2;
    const p = vertical[radius] ** 2;
    const mask = p > 0 ? p / (h + p) : 0;
    drums += energy * mask ** 2;
    total += energy;
  }
  return total > 1e-8 ? 10 * Math.log10(Math.max(1e-10, drums / total)) : null;
}
