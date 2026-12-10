import { kWeighting, weightingPower } from './kWeighting.js';

export function hpssConfig(rate, size, hop) {
  const filters = kWeighting(rate);
  return {
    radius: Math.max(1, Math.round(250 * size / rate)),
    timeRadius: Math.max(1, Math.round(0.1 * rate / hop)),
    weight: Float64Array.from({ length: size / 2 + 1 }, (_, i) => weightingPower(filters, 2 * Math.PI * i / size)),
  };
}

// In-place quickselect for exact median without sorting the entire window.
function selectKth(arr, length, k) {
  let left = 0;
  let right = length - 1;
  while (left < right) {
    const pivot = arr[(left + right) >> 1];
    let i = left;
    let j = right;
    while (i <= j) {
      while (arr[i] < pivot) i += 1;
      while (arr[j] > pivot) j -= 1;
      if (i <= j) {
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
        i += 1;
        j -= 1;
      }
    }
    if (k <= j) right = j;
    else if (k >= i) left = i;
    else break;
  }
  return arr[k];
}

// Centred soft masks (power 2). K-weighting is applied in the frequency domain;
// Parseval and the Hann window gain cancel in the ratio to the unsplit total.
export function percussiveLoudness(history, { timeRadius, radius, weight }) {
  if (history.length < 2 * timeRadius + 1) return null;
  const center = history[timeRadius];
  const temporalLen = history.length;
  const verticalLen = 2 * radius + 1;
  const temporal = new Float64Array(temporalLen);
  const vertical = new Float64Array(verticalLen);
  let drums = 0;
  let total = 0;
  for (let bin = 1; bin < center.length; bin += 1) {
    const energy = center[bin] ** 2 * weight[bin];
    if (energy <= 1e-12) continue;
    for (let i = 0; i < temporalLen; i += 1) temporal[i] = history[i][bin];
    for (let i = -radius; i <= radius; i += 1) {
      vertical[i + radius] = center[Math.min(center.length - 1, Math.max(0, bin + i))];
    }
    const h = selectKth(temporal, temporalLen, timeRadius) ** 2;
    const p = selectKth(vertical, verticalLen, radius) ** 2;
    const mask = p > 0 ? p / (h + p) : 0;
    drums += energy * mask ** 2;
    total += energy;
  }
  return total > 1e-8 ? 10 * Math.log10(Math.max(1e-10, drums / total)) : null;
}
