// MAEST input features, ported from mtg-upf's feature_extraction_maest.py:
// 16 kHz mono → Hann window (512, periodic) → |FFT|² (centre-padded with zeros,
// hop 256) → 96 Slaney mel bands (0–8 kHz, Slaney norm) → log10(1 + 10000·x)
// → pad/truncate to 1876 frames (30 s) → (x − mean) / (2·std).
// transformers.js has no MAEST feature extractor, so this reproduces it.

export const MAEST_CONFIG = Object.freeze({
  sampleRate: 16000,
  nFft: 512,
  hopLength: 256,
  numMelBins: 96,
  maxFrames: 1876,
  mean: 2.06755686098554,
  std: 1.268292820667291,
  melFloor: 1e-30,
});

/** Periodic Hann window (matches numpy/transformers window_function default). */
export function hannWindow(length) {
  return Float64Array.from({ length }, (_, n) => 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / length));
}

/** In-place iterative radix-2 FFT. re/im lengths must be the same power of two. */
export function fft(re, im) {
  const n = re.length;
  if (n & (n - 1)) throw new RangeError('FFT size must be a power of two');
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const step = (-2 * Math.PI) / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < size / 2; k += 1) {
        const wr = Math.cos(step * k);
        const wi = Math.sin(step * k);
        const a = start + k;
        const b = a + size / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

// Slaney mel scale: linear below 1 kHz, logarithmic above.
const F_SP = 200 / 3;
const MIN_LOG_HZ = 1000;
const MIN_LOG_MEL = MIN_LOG_HZ / F_SP;
const LOG_STEP = Math.log(6.4) / 27;
export const hzToMel = (hz) => (hz < MIN_LOG_HZ ? hz / F_SP : MIN_LOG_MEL + Math.log(hz / MIN_LOG_HZ) / LOG_STEP);
export const melToHz = (mel) => (mel < MIN_LOG_MEL ? mel * F_SP : MIN_LOG_HZ * Math.exp(LOG_STEP * (mel - MIN_LOG_MEL)));

/**
 * Triangular mel filters with Slaney area normalisation, as
 * transformers.audio_utils.mel_filter_bank(norm="slaney", mel_scale="slaney").
 * Returns filters[mel][freqBin].
 */
export function melFilterBank(numFreqBins, numMel, minHz, maxHz, sampleRate) {
  const melMin = hzToMel(minHz);
  const melMax = hzToMel(maxHz);
  const edges = Array.from({ length: numMel + 2 }, (_, i) => melToHz(melMin + ((melMax - melMin) * i) / (numMel + 1)));
  const fftFreqs = Array.from({ length: numFreqBins }, (_, i) => ((sampleRate / 2) * i) / (numFreqBins - 1));
  return Array.from({ length: numMel }, (_, m) => {
    const [lo, mid, hi] = [edges[m], edges[m + 1], edges[m + 2]];
    const norm = 2 / (hi - lo);
    return Float64Array.from(fftFreqs, (f) => {
      const down = (f - lo) / (mid - lo);
      const up = (hi - f) / (hi - mid);
      return Math.max(0, Math.min(down, up)) * norm;
    });
  });
}

let cachedFilters = null;
let cachedWindow = null;

/**
 * Full MAEST feature extraction. Returns Float32Array of maxFrames × numMelBins
 * (row-major: frame, mel) ready to wrap as a [1, maxFrames, numMelBins] tensor.
 */
export function maestFeatures(samples, config = MAEST_CONFIG) {
  const { nFft, hopLength, numMelBins, maxFrames, mean, std, melFloor, sampleRate } = config;
  const bins = nFft / 2 + 1;
  cachedWindow ??= hannWindow(nFft);
  cachedFilters ??= melFilterBank(bins, numMelBins, 0, sampleRate / 2, sampleRate);
  const half = nFft / 2;
  const totalFrames = 1 + Math.floor(samples.length / hopLength); // centre padding of nFft/2 each side
  const frames = Math.min(totalFrames, maxFrames);
  const out = new Float32Array(maxFrames * numMelBins).fill((0 - mean) / (2 * std)); // padding rows are 0 before normalising
  const re = new Float64Array(nFft);
  const im = new Float64Array(nFft);
  const power = new Float64Array(bins);

  for (let f = 0; f < frames; f += 1) {
    const start = f * hopLength - half;
    for (let i = 0; i < nFft; i += 1) {
      const s = start + i;
      re[i] = s >= 0 && s < samples.length ? samples[s] * cachedWindow[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    for (let k = 0; k < bins; k += 1) power[k] = re[k] * re[k] + im[k] * im[k];
    for (let m = 0; m < numMelBins; m += 1) {
      const filter = cachedFilters[m];
      let energy = 0;
      for (let k = 0; k < bins; k += 1) energy += filter[k] * power[k];
      const logC = Math.log10(1 + Math.max(melFloor, energy) * 10000);
      out[f * numMelBins + m] = (logC - mean) / (2 * std);
    }
  }
  return out;
}
