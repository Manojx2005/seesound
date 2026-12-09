import { kWeighting, weightingPower } from './kWeighting.js';

export function hpssConfig(rate, size, hop) {
  const filters = kWeighting(rate);
  return {
    radius: Math.max(1, Math.round(250 * size / rate)),
    timeRadius: Math.max(1, Math.round(0.1 * rate / hop)),
    weight: Float64Array.from({ length: size / 2 + 1 }, (_, i) => weightingPower(filters, 2 * Math.PI * i / size)),
  };
}

// Centred soft masks (power 2). K-weighting is applied in the frequency domain;
// Parseval and the Hann window gain cancel in the ratio to the unsplit total.
export function percussiveLoudness(history, { timeRadius, radius, weight }) {
  if (history.length < 2 * timeRadius + 1) return null;
  const center = history[timeRadius];
  const temporal = new Float64Array(history.length);
  const vertical = new Float64Array(2 * radius + 1);
  let drums = 0;
  let total = 0;
  for (let bin = 1; bin < center.length; bin += 1) {
    const energy = center[bin] ** 2 * weight[bin];
    if (energy <= 1e-12) continue;
    for (let i = 0; i < history.length; i += 1) temporal[i] = history[i][bin];
    for (let i = -radius; i <= radius; i += 1) {
      vertical[i + radius] = center[Math.min(center.length - 1, Math.max(0, bin + i))];
    }
    temporal.sort();
    vertical.sort();
    const h = temporal[timeRadius] ** 2;
    const p = vertical[radius] ** 2;
    const mask = p > 0 ? p / (h + p) : 0;
    drums += energy * mask ** 2;
    total += energy;
  }
  return total > 1e-8 ? 10 * Math.log10(Math.max(1e-10, drums / total)) : null;
}
