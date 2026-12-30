// Level handling for quiet inputs (far-away or external mics).
import { rms } from './resample.js';

export const DEFAULT_LOUDNESS = Object.freeze({
  targetDbfs: -20, // the level the model sees after normalising
  maxGainDb: 45, // never boost more than this, so pure noise isn't blown up endlessly (-65 dBFS → -20)
});

/** A channel this many times louder than every other is treated as the only real input. */
export const DOMINANT_RATIO = 4;

export const toDbfs = (level) => (level > 0 ? 20 * Math.log10(level) : -Infinity);
export const fromDbfs = (db) => 10 ** (db / 20);

/** Detect sustained full-scale samples before channel mixing can hide them. */
export function hasClippedChannel(channels) {
  return channels.some((samples) => {
    const limit = Math.max(3, Math.ceil(samples.length * .005));
    let clipped = 0;
    for (let i = 0; i < samples.length; i += 1) {
      if (Math.abs(samples[i]) >= .999 && ++clipped >= limit) return true;
    }
    return false;
  });
}

/**
 * Mix input channels to mono. Audio interfaces often carry the mic on one
 * channel and silence on the other; averaging would halve the signal (−6 dB),
 * so a clearly dominant channel is used on its own. Returns a new array.
 */
export function mixToMono(channels) {
  if (channels.length === 0) return new Float32Array();
  if (channels.length === 1) return new Float32Array(channels[0]); // a copy; Float32Array.from goes value by value
  const levels = channels.map(rms);
  const loudest = levels.indexOf(Math.max(...levels));
  const isDominant = levels.every((level, i) => i === loudest || level * DOMINANT_RATIO < levels[loudest]);
  if (isDominant) return new Float32Array(channels[loudest]);

  const out = new Float32Array(channels[0].length);
  for (const channel of channels) {
    for (let i = 0; i < out.length; i += 1) out[i] += channel[i] / channels.length;
  }
  return out;
}

/**
 * Scale samples so their RMS sits at targetDbfs, boosting by at most maxGainDb
 * (loud input may also be turned down). Output is clamped to [-1, 1].
 * Returns { samples, gainDb } with a new array.
 */
export function normalizeLoudness(samples, options = DEFAULT_LOUDNESS) {
  const { targetDbfs, maxGainDb } = { ...DEFAULT_LOUDNESS, ...options };
  const levelDb = toDbfs(rms(samples));
  if (!Number.isFinite(levelDb)) return { samples: Float32Array.from(samples), gainDb: 0 };
  const gainDb = Math.min(maxGainDb, targetDbfs - levelDb);
  const gain = fromDbfs(gainDb);
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) out[i] = Math.max(-1, Math.min(1, samples[i] * gain));
  return { samples: out, gainDb };
}

/** Median of a finite numeric array, or null when empty. */
export function median(values) {
  const finite = values.filter(Number.isFinite);
  if (finite.length === 0) return null;
  const sorted = [...finite].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
