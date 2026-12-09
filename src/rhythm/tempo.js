// Tempo and beat phase from an onset-strength envelope (one value per analysis frame).
// Tempo: autocorrelation, weighted towards the tempo people usually tap (~120 BPM).
// Phase: the comb of beats, one period apart, that lines up with the most onset energy.
import { gridEvidence, onsetPeaks } from './grid.js';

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
export function estimateTempo(envelope, frameRate, config = TEMPO, dynamics = null) {
  if (!Number.isFinite(frameRate) || frameRate <= 0 || !envelope.length) return null;
  const valid = Array.from(envelope, (value) => Number.isFinite(value) && value > 0 ? value : 0);
  const smoothed = smooth(valid);
  const mean = smoothed.reduce((a, b) => a + b, 0) / (smoothed.length || 1);
  const centred = smoothed.map((v) => v - mean);
  const energy = autocorrelation(centred, 0);
  if (!(energy > 0)) return null;

  const minLag = Math.max(2, Math.floor((60 * frameRate) / config.maxBpm));
  const maxLag = Math.min(Math.ceil((60 * frameRate) / config.minBpm), Math.floor(envelope.length / 2));
  const correlations = new Float64Array(maxLag + 2);
  for (let lag = minLag - 1; lag <= maxLag + 1; lag += 1) correlations[lag] = autocorrelation(centred, lag) / energy;
  const peaks = onsetPeaks(valid, dynamics);
  if (peaks.length < 3) return null;
  const options = tempoOptions(correlations, minLag, maxLag, frameRate, valid, peaks, config);
  const best = options.find(({ strength }) => strength >= config.minStrength);
  if (!best) return null;
  const alternatives = options.filter(({ bpm, strength }) =>
    strength >= config.minStrength * .75 && Math.abs(Math.abs(Math.log2(bpm / best.bpm)) - 1) < .12)
    .slice(0, 2).map(({ bpm, strength, score }) => ({ bpm, strength, score }));
  const peaksByStrength = peaks.map(({ weight }) => weight).sort((a, b) => a - b);
  return { ...best, alternatives, peakScale: peaksByStrength[Math.floor(.9 * (peaksByStrength.length - 1))] };
}

function tempoOptions(correlations, minLag, maxLag, frameRate, envelope, peaks, config) {
  const options = [];
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    const [left, strength, right] = correlations.subarray(lag - 1, lag + 2);
    if (strength < config.minStrength * .75 || strength < left || strength < right) continue;
    const curve = left - 2 * strength + right;
    const shift = curve < 0 ? Math.max(-.5, Math.min(.5, .5 * (left - right) / curve)) : 0;
    const period = lag + shift;
    const bpm = 60 * frameRate / period;
    if (bpm < config.minBpm * .98 || bpm > config.maxBpm * 1.02) continue;
    const phase = beatPhase(envelope, period, config);
    const { coverage, occupancy, consistency, alternation } = gridEvidence(peaks, phase, period, envelope.length);
    const prior = Math.exp(-.5 * (Math.log2(bpm / config.preferredBpm) / config.preferenceOctaves) ** 2);
    // An octave error either misses alternate onsets or puts beats in gaps.
    const accentPenalty = .26 * Math.max(0, .75 - alternation) * occupancy;
    const score = .45 * strength + .44 * coverage + .31 * occupancy + .17 * consistency + .10 * prior - accentPenalty;
    options.push({ bpm, period, strength, phase, score, clarity: Math.min(1, strength * occupancy), syncopation: 1 - coverage });
  }
  return options.sort((a, b) => b.score - a.score);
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
