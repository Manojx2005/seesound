const unit = (value) => Math.max(0, Math.min(1, value));

export function onsetPeaks(envelope, dynamics = null) {
  const mean = envelope.reduce((sum, value) => sum + value, 0) / (envelope.length || 1);
  const cutoff = Math.max(...envelope) * .1;
  const peaks = [];
  for (let i = 1; i < envelope.length - 1; i += 1) {
    const value = envelope[i];
    if (value > Math.max(cutoff, mean * 1.55) && value > envelope[i - 1] && value >= envelope[i + 1]) {
      const weight = dynamics ? measuredBeatStrength(dynamics, i, 1) : value;
      if (weight > 0) peaks.push({ time: i, weight });
    }
  }
  return peaks;
}

export function gridEvidence(peaks, phase, period, length) {
  const matches = new Map();
  const tolerance = Math.max(1.25, Math.min(2.6, period * .125));
  let total = 0;
  let onGrid = 0;
  const from = Math.ceil((0 - phase - tolerance) / period);
  const to = Math.floor((length - 1 - phase + tolerance) / period);
  for (const { time, weight } of peaks) {
    total += weight;
    const index = Math.round((time - phase) / period);
    if (Math.abs(time - phase - index * period) <= tolerance) {
      onGrid += weight;
      matches.set(index, Math.max(matches.get(index) ?? 0, weight));
    }
  }
  const observations = [...matches.values()];
  const mean = observations.reduce((sum, value) => sum + value, 0) / (observations.length || 1);
  const variation = Math.sqrt(observations.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (observations.length || 1));
  const parity = [[], []];
  for (const [index, weight] of matches) parity[Math.abs(index % 2)].push(weight);
  const levels = parity.map((values) => values.reduce((sum, weight) => sum + weight, 0) / (values.length || 1));
  const alternation = parity.every((values) => values.length >= 3)
    ? Math.min(...levels) / Math.max(...levels) : 1;
  return {
    coverage: total > 0 ? unit(onGrid / total) : 0,
    occupancy: unit(matches.size / Math.max(1, to - from + 1)),
    consistency: mean > 0 ? 1 / (1 + variation / mean) : 0,
    alternation,
  };
}

/** Peak strength near a beat, normalised by a recent peak scale. */
export function measuredBeatStrength(envelope, index, peakScale) {
  if (!(peakScale > 0) || !Number.isFinite(index)) return null;
  const from = Math.max(0, Math.round(index) - 2);
  const to = Math.min(envelope.length, Math.round(index) + 3);
  if (from >= to) return null;
  return unit(Math.max(0, ...envelope.slice(from, to)) / peakScale);
}

export function energyNearBeat(envelope, index, radius = 2) {
  const centre = Math.round(index);
  const from = Math.max(0, centre - radius);
  const to = Math.min(envelope.length - 1, centre + radius);
  let power = 0;
  for (let i = from; i <= to; i += 1) {
    const before = envelope[i - 1] ?? 0;
    const after = envelope[i] ?? 0;
    power = Math.max(power, before ** 2 + after ** 2);
  }
  return Math.sqrt(power);
}
