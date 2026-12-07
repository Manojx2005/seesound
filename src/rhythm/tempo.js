// Tempo and beat phase from an onset-strength envelope (one value per analysis frame).
// Tempo: autocorrelation, weighted towards the tempo people usually tap (~120 BPM).
// Phase: the comb of beats, one period apart, that lines up with the most onset energy.

export const TEMPO = Object.freeze({
  minBpm: 60,
  maxBpm: 180,
  preferredBpm: 120,
  preferenceOctaves: 1, // width of the preference (in octaves of tempo): half/double time still possible
  minStrength: 0.2, // periodicity needed to call it a beat (random onsets reach about 0.1)
  phaseDecay: 0.85, // when finding the phase, each older beat counts this much less
});

// Binomial smoothing: a beat period is rarely a whole number of frames, so spikes alternate
// between two spacings (e.g. 23 and 24); smoothing lets both count towards one lag.
const SMOOTHING = Object.freeze([1 / 16, 4 / 16, 6 / 16, 4 / 16, 1 / 16]);

/** The envelope convolved with SMOOTHING (same length, edges padded with zeros). */
export function smooth(values, kernel = SMOOTHING) {
  const half = Math.floor(kernel.length / 2);
  return values.map((_, i) => kernel.reduce((sum, k, j) => sum + k * (values[i + j - half] ?? 0), 0));
}

function autocorrelation(values, lag) {
  let sum = 0;
  for (let i = lag; i < values.length; i += 1) sum += values[i] * values[i - lag];
  return sum;
}

/**
 * { bpm, period (frames, fractional), strength (0–1) } or null when there's no steady pulse.
 * envelope: onset strengths, oldest first. frameRate: envelope values per second.
 */
export function estimateTempo(envelope, frameRate, config = TEMPO) {
  const smoothed = smooth(envelope);
  const mean = smoothed.reduce((a, b) => a + b, 0) / (smoothed.length || 1);
  const centred = smoothed.map((v) => v - mean);
  const energy = autocorrelation(centred, 0);
  if (!(energy > 0)) return null;

  const minLag = Math.floor((60 * frameRate) / config.maxBpm);
  const maxLag = Math.min(Math.ceil((60 * frameRate) / config.minBpm), Math.floor(envelope.length / 2));
  const r = (lag) => autocorrelation(centred, lag) / energy;
  const weight = (lag) => Math.exp(-0.5 * (Math.log2((60 * frameRate) / lag / config.preferredBpm) / config.preferenceOctaves) ** 2);
  // A true beat period also repeats at twice its length; adding that half-strength helps pick the beat over off-beats.
  const score = (lag) => weight(lag) * (r(lag) + 0.5 * (2 * lag < envelope.length ? r(2 * lag) : 0));

  let best = -1;
  for (let lag = minLag; lag <= maxLag; lag += 1) if (best < 0 || score(lag) > score(best)) best = lag;
  if (best < 0 || r(best) < config.minStrength) return null;

  // Parabolic interpolation between neighbouring lags gives a fractional period.
  const [left, mid, right] = [score(best - 1), score(best), score(best + 1)];
  const curve = left - 2 * mid + right;
  const shift = curve < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (left - right)) / curve)) : 0;
  const period = best + shift;
  return { bpm: (60 * frameRate) / period, period, strength: r(best) };
}

/** Index in the envelope of the most recent beat for this period (fractional frames). */
export function beatPhase(envelope, period, config = TEMPO) {
  const last = envelope.length - 1;
  let bestOffset = 0;
  let bestScore = -Infinity;
  for (let offset = 0; offset < period; offset += 1) {
    let sum = 0;
    let weight = 1;
    for (let t = last - offset; t >= 0; t -= period) {
      sum += weight * envelope[Math.round(t)];
      weight *= config.phaseDecay;
    }
    if (sum > bestScore) {
      bestScore = sum;
      bestOffset = offset;
    }
  }
  return last - bestOffset;
}
