import { fftRotations, hannWindow, magnitudeSpectrum } from '../audio/fft.js';
import { bandEnergies, bandMaps } from './dsp/bands.js';
import { rmsDb } from './extractors/level.js';

export const FFT_SIZE = 2048;
export const HOP_SIZE = 1024;

export function createFrameCache(rate) {
  return { window: hannWindow(FFT_SIZE), bands: bandMaps(FFT_SIZE, rate), rotations: fftRotations(FFT_SIZE) };
}

export const sanitizeSample = (x) => Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;

function spectralPeaks(spectrum, binHz) {
  const max = Math.max(...spectrum);
  const peaks = [];
  for (let i = 2; i < spectrum.length - 1; i += 1) {
    const middle = spectrum[i];
    if (middle <= max * 0.006 || middle <= spectrum[i - 1] || middle < spectrum[i + 1]) continue;
    const left = Math.log(Math.max(1e-20, spectrum[i - 1]));
    const right = Math.log(Math.max(1e-20, spectrum[i + 1]));
    const center = Math.log(middle);
    const curvature = left - 2 * center + right;
    const offset = 0.5 * (left - right) / curvature;
    peaks.push({ hz: (i + offset) * binHz, amplitude: Math.exp(center - 0.25 * (left - right) * offset), bin: i });
  }
  return peaks;
}

export function chromaFromPeaks(peaks, tuning) {
  const chroma = new Array(12).fill(0);
  let sum = 0;
  for (const { hz, amplitude } of peaks) {
    if (hz < 60 || hz > 2000) continue;
    const midi = 69 + 12 * Math.log2(hz / 440) - tuning / 100;
    const nearest = Math.round(midi);
    const weight = amplitude ** 2 * Math.cos(Math.PI * (midi - nearest)) ** 2;
    chroma[((nearest % 12) + 12) % 12] += weight;
    sum += weight;
  }
  return sum > 0 ? chroma.map((value) => value / sum) : chroma;
}

export function buildAnalysisFrame(samples, sampleRate, cache = createFrameCache(sampleRate), tuning = 0, trusted = false, measure = (_, task) => task()) {
  const signal = trusted ? samples : Float32Array.from(samples, sanitizeSample);
  const mean = signal.reduce((sum, x) => sum + x, 0) / FFT_SIZE;
  const centered = signal.map((x) => x - mean);
  const power = centered.reduce((sum, x) => sum + x * x, 0) / FFT_SIZE;
  const binHz = sampleRate / FFT_SIZE;
  const rms = measure('level.rms', () => rmsDb(power + mean * mean));
  const spectrum = power > 1e-12 ? magnitudeSpectrum(centered, cache.window, cache.rotations) : new Float64Array(FFT_SIZE / 2 + 1);
  const peaks = spectralPeaks(spectrum, binHz);
  return {
    signal: centered, sampleRate, binHz, spectrum, peaks, power, rms,
    bands: bandEnergies(spectrum, cache.bands), chroma: measure('pitch.classes[12]', () => chromaFromPeaks(peaks, tuning)),
  };
}
