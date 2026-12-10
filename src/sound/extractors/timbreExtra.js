import { FFT_SIZE } from '../frame.js';

const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const melScale = (hz) => 2595 * Math.log10(1 + hz / 700);
const invMelScale = (m) => 700 * (10 ** (m / 2595) - 1);

/**
 * Spectral flatness (Wiener entropy) over smoothed sub-band power.
 * A 17-bin boxcar average removes single-frame chi-squared bias so white noise ~ 1 and pure sine ~ 0.
 */
export function spectralFlatness({ spectrum, binHz, power }) {
  if (!power || power <= 1e-12) return null;
  const n = spectrum.length;
  const lo = Math.max(1, Math.ceil(100 / binHz));
  const hi = Math.min(n - 1, Math.floor(Math.min(12000, binHz * (n - 1) * 0.9) / binHz));
  if (hi <= lo) return null;

  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i += 1) prefix[i + 1] = prefix[i] + spectrum[i] * spectrum[i];

  const half = 24;
  let sumLog = 0;
  let sumLin = 0;
  const count = hi - lo + 1;
  for (let k = lo; k <= hi; k += 1) {
    const a = Math.max(1, k - half);
    const b = Math.min(n - 1, k + half);
    const avg = (prefix[b + 1] - prefix[a]) / (b - a + 1);
    sumLog += Math.log(Math.max(1e-24, avg));
    sumLin += avg;
  }
  const arith = sumLin / count;
  return arith > 0 ? clamp(Math.exp(sumLog / count) / arith) : null;
}

/** Frequency below which `fraction` (default 85%) of spectral power lies. */
export function spectralRolloff({ spectrum, binHz, power }, fraction = 0.85) {
  if (!power || power <= 1e-12) return null;
  const lo = Math.max(1, Math.ceil(20 / binHz));
  let total = 0;
  for (let k = lo; k < spectrum.length; k += 1) total += spectrum[k] * spectrum[k];
  if (total <= 0) return null;
  const target = fraction * total;
  let acc = 0;
  for (let k = lo; k < spectrum.length; k += 1) {
    const p = spectrum[k] * spectrum[k];
    acc += p;
    if (acc >= target) {
      const over = p > 0 ? (acc - target) / p : 0;
      return Math.max(20, (k - over + 0.5) * binHz);
    }
  }
  return (spectrum.length - 1) * binHz;
}

/** Seven calibrated octave-band energies in dBFS ([-80, 0]). */
export function octaveBandsDb({ bands, power }, fftSize = FFT_SIZE) {
  if (!power || power <= 1e-12) return null;
  // Periodic Hann window Parseval scale for one-sided squared magnitude sum.
  const scale = 0.1875 * fftSize * fftSize;
  return Array.from(bands.octave, (energy) => (
    energy > 0 ? clamp(10 * Math.log10(energy / scale), -80, 0) : -80
  ));
}

/** Precomputed triangular Mel filterbank + orthonormal DCT-II for 13 MFCCs. */
export function createMfccExtractor(sampleRate, fftSize = FFT_SIZE, numBands = 40, numCoeffs = 13) {
  const bins = fftSize / 2 + 1;
  const binHz = sampleRate / fftSize;
  const maxMel = melScale(sampleRate / 2);
  const points = Array.from({ length: numBands + 2 }, (_, i) => invMelScale((i * maxMel) / (numBands + 1)) / binHz);
  const filters = [];
  for (let m = 0; m < numBands; m += 1) {
    const left = points[m];
    const center = points[m + 1];
    const right = points[m + 2];
    const start = Math.max(1, Math.floor(left));
    const end = Math.min(bins - 1, Math.ceil(right));
    const weights = [];
    for (let k = start; k <= end; k += 1) {
      let w = 0;
      if (k >= left && k <= center && center > left) w = (k - left) / (center - left);
      else if (k > center && k <= right && right > center) w = (right - k) / (right - center);
      if (w > 0) weights.push([k, w]);
    }
    filters.push(weights);
  }
  const dct = Array.from({ length: numCoeffs }, (_, c) => {
    const norm = Math.sqrt((c === 0 ? 1 : 2) / numBands);
    return Float64Array.from({ length: numBands }, (_, m) => norm * Math.cos((Math.PI * c * (m + 0.5)) / numBands));
  });
  const logMel = new Float64Array(numBands);

  return function extract(spectrum, power) {
    if (!power || power <= 1e-12) return null;
    for (let m = 0; m < numBands; m += 1) {
      let sum = 0;
      for (const [k, w] of filters[m]) sum += spectrum[k] * spectrum[k] * w;
      logMel[m] = 10 * Math.log10(Math.max(1e-12, sum));
    }
    const out = new Array(numCoeffs);
    for (let c = 0; c < numCoeffs; c += 1) {
      let acc = 0;
      const row = dct[c];
      for (let m = 0; m < numBands; m += 1) acc += row[m] * logMel[m];
      out[c] = acc;
    }
    return out;
  };
}

/** Reference helper for tests/eval verifying MFCC correlation. */
export function computeMfcc(spectrum, power, sampleRate, fftSize = FFT_SIZE) {
  return createMfccExtractor(sampleRate, fftSize)(spectrum, power);
}

/** Measures 10%-to-90% log attack time on newly rising note/hit envelopes. */
export function createAttackTracker(sampleRate) {
  const blockSize = Math.max(1, Math.round(sampleRate / 1000));
  const blockSec = blockSize / sampleRate;
  const maxRiseBlocks = 450;
  let sumSq = 0;
  let count = 0;
  let floor = 0;
  let state = 'idle'; // 'idle' | 'rising' | 'sustain'
  let rise = [];
  let startFloor = 0;
  let peak = 0;
  let peakIndex = 0;
  let latest = null;
  const powerWindow = [0, 0, 0, 0];
  let pwIdx = 0;

  function finalizeAttack() {
    const span = peak - startFloor;
    if (span > 0.002 && peakIndex >= 1) {
      const low = startFloor + 0.1 * span;
      const high = startFloor + 0.9 * span;
      let i10 = 0;
      for (let i = peakIndex; i >= 0; i -= 1) {
        if (rise[i] <= low) { i10 = i; break; }
      }
      let i90 = peakIndex;
      for (let i = i10; i <= peakIndex; i += 1) {
        if (rise[i] >= high) { i90 = i; break; }
      }
      const interp = (idx, target) => {
        if (idx <= 0) return idx;
        const a = rise[idx - 1];
        const b = rise[idx];
        return b > a ? (idx - 1) + clamp((target - a) / (b - a)) : idx;
      };
      const t10 = interp(Math.min(peakIndex, i10 + 1), low);
      const t90 = interp(i90, high);
      const seconds = Math.max(0.001, (t90 - t10) * blockSec);
      latest = { logAttack: Math.log10(seconds), ms: seconds * 1000 };
    }
    state = 'sustain';
    rise = [];
  }

  function stepBlock(meanSq) {
    // 4 ms sliding RMS window removes sub-cycle sine ripple without smearing fast attacks.
    powerWindow[pwIdx] = meanSq;
    pwIdx = (pwIdx + 1) & 3;
    const rms = Math.sqrt((powerWindow[0] + powerWindow[1] + powerWindow[2] + powerWindow[3]) * 0.25);
    if (state === 'idle') {
      if (rms >= Math.max(0.004, floor * 3.5)) {
        state = 'rising';
        startFloor = floor;
        rise = [floor, rms];
        peak = rms;
        peakIndex = 1;
      } else {
        floor = floor === 0 ? rms : floor * 0.92 + rms * 0.08;
      }
    } else if (state === 'rising') {
      rise.push(rms);
      if (rms > peak * 1.01) {
        peak = rms;
        peakIndex = rise.length - 1;
      }
      if (rise.length - 1 - peakIndex >= 20 || rise.length >= maxRiseBlocks) {
        finalizeAttack();
      }
    } else {
      if (rms > peak) peak = rms;
      if (rms < peak * 0.35 || rms < 0.002) {
        state = 'idle';
        floor = rms;
      }
    }
  }

  function push(samples) {
    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i];
      sumSq += s * s;
      count += 1;
      if (count === blockSize) {
        stepBlock(sumSq / blockSize);
        sumSq = 0;
        count = 0;
      }
    }
    return latest;
  }

  return { push };
}

/** Gritty / overdriven vs clean cue combining crest compression, upper harmonic load and optional AST score. */
export function distortionScore({ signal, spectrum, binHz, power }, period, astDistortion = null) {
  if (!power || power <= 1e-12) return { raw: null, conf: 0 };
  let peak = 0;
  for (let i = 0; i < signal.length; i += 1) {
    const a = Math.abs(signal[i]);
    if (a > peak) peak = a;
  }
  const crest = peak / Math.sqrt(power);
  const crestCue = clamp((1.38 - crest) / 0.35);
  const cutoffHz = period?.f0 ? Math.max(800, 1.5 * period.f0) : 1200;
  const cutBin = Math.min(spectrum.length - 1, Math.ceil(cutoffHz / binHz));
  let upper = 0;
  let total = 0;
  for (let k = 1; k < spectrum.length; k += 1) {
    const e = spectrum[k] * spectrum[k];
    total += e;
    if (k >= cutBin) upper += e;
  }
  const upperCue = total > 0 ? clamp((upper / total) / 0.22) : 0;
  const dsp = clamp(0.55 * crestCue + 0.45 * upperCue);
  if (Number.isFinite(astDistortion)) {
    return { raw: clamp(0.55 * astDistortion + 0.45 * dsp), conf: 0.8 };
  }
  return { raw: dsp, conf: 0.55 };
}

/** Psychoacoustic roughness from critical-band beating of spectral peaks (Sethares / Plomp-Levelt). */
export function psychoacousticRoughness({ peaks, power }) {
  if (!power || power <= 1e-12) return null;
  if (!peaks || peaks.length < 2) return 0;
  const top = [...peaks].sort((a, b) => b.amplitude - a.amplitude).slice(0, 16);
  const maxAmp = top[0].amplitude || 1;
  let rough = 0;
  let ampSum = 0;
  for (const p of top) ampSum += p.amplitude / maxAmp;
  for (let i = 0; i < top.length; i += 1) {
    const ai = top[i].amplitude / maxAmp;
    for (let j = i + 1; j < top.length; j += 1) {
      const aj = top[j].amplitude / maxAmp;
      const fMin = Math.min(top[i].hz, top[j].hz);
      const s = 0.24 / (0.0207 * fMin + 18.96);
      const x = s * Math.abs(top[j].hz - top[i].hz);
      const d = Math.exp(-3.5 * x) - Math.exp(-5.75 * x);
      if (d > 0) rough += Math.min(ai, aj) * d;
    }
  }
  return ampSum > 0 ? clamp(1 - Math.exp(-1.8 * (rough / ampSum))) : 0;
}

/** DIN 45692 / Zwicker sharpness in acum from 24 Bark band energies (calibrated so 1 kHz = 1.0 acum). */
export function psychoacousticSharpness({ bands, power }) {
  if (!power || power <= 1e-12) return null;
  let maxBark = 0;
  for (let b = 0; b < bands.bark.length; b += 1) {
    if (bands.bark[b] > maxBark) maxBark = bands.bark[b];
  }
  if (maxBark <= 0) return null;
  const floor = maxBark * 1e-4;
  let weighted = 0;
  let total = 0;
  for (let b = 0; b < bands.bark.length; b += 1) {
    const e = bands.bark[b];
    if (e <= 0 || e < floor) continue;
    const specific = e ** 0.23;
    const z = b + 0.5;
    const g = z <= 15.8 ? 1 : 0.15 * Math.exp(0.42 * (z - 15.8)) + 0.85;
    weighted += z * g * specific;
    total += specific;
  }
  return total > 0 ? Math.min(5, (weighted / total) / 8.5) : null;
}
