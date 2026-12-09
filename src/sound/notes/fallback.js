import { fftRotations, hannWindow, magnitudeSpectrum } from '../../audio/fft.js';
import { BASIC_PITCH, correctedPitch, modelInput } from './transcriber.js';

const SIZE = 4096;
const FFT_WINDOW = hannWindow(SIZE);
const ROTATIONS = fftRotations(SIZE);
const RATE = BASIC_PITCH.sampleRate;
const BIN_HZ = RATE / SIZE;
const FRAME_MS = BASIC_PITCH.hop * 1000 / RATE;

function peakFrequency(spectrum, i) {
  const a = Math.log(Math.max(1e-12, spectrum[i - 1]));
  const b = Math.log(spectrum[i]);
  const c = Math.log(Math.max(1e-12, spectrum[i + 1]));
  const shift = .5 * (a - c) / (a - 2 * b + c);
  return (i + shift) * BIN_HZ;
}

function spectralCandidates(spectrum, velocity, tuning) {
  const last = Math.floor(4200 / BIN_HZ);
  let energy = 0;
  let strongest = 0;
  for (let i = 6; i <= last; i += 1) {
    energy += spectrum[i] ** 2;
    strongest = Math.max(strongest, spectrum[i]);
  }
  if (strongest ** 2 < .10 * energy) return [];
  const gate = Math.max(strongest * .18, Math.sqrt(energy * .035));
  const peaks = [];
  for (let i = 6; i <= last; i += 1) {
    const value = spectrum[i];
    if (!(value > gate && value > spectrum[i - 1] && value >= spectrum[i + 1])) continue;
    peaks.push({ hz: peakFrequency(spectrum, i), value });
  }
  const selected = peaks.filter(({ hz, value }) => !peaks.some((lower) => {
    const multiple = Math.round(hz / lower.hz);
    return multiple >= 2 && multiple <= 8 && lower.value > value * 1.5
      && Math.abs(hz / lower.hz / multiple - 1) < .014;
  }));
  return selected.map(({ hz, value }) => {
    const continuous = 69 + 12 * Math.log2(hz / 440);
    return {
      ...correctedPitch(continuous, 0, tuning), activation: .53 + .34 * value / strongest, onset: 0, velocity,
    };
  });
}

function frameAt(samples, center, t, tuning) {
  const gateRadius = Math.round(RATE * .01);
  let energy = 0;
  let sum = 0;
  for (let i = center - gateRadius; i < center + gateRadius; i += 1) {
    const value = samples[i] ?? 0;
    energy += value ** 2;
    sum += value;
  }
  const local = Math.sqrt(Math.max(0, energy / (2 * gateRadius) - (sum / (2 * gateRadius)) ** 2));
  if (local < .0015) return { t, pitches: [] };
  const first = center - SIZE / 2;
  const signal = Float64Array.from({ length: SIZE }, (_, i) => samples[first + i] ?? 0);
  const spectrum = magnitudeSpectrum(signal, FFT_WINDOW, ROTATIONS);
  return { t, pitches: spectralCandidates(spectrum, Math.min(1, 4 * local), tuning) };
}

/** Recovery path for the onset and sustained pitch tracker when the ONNX model is unavailable. */
export function fallbackActivations(window, tuning = 0) {
  const samples = modelInput(window);
  const frames = [];
  for (let row = Math.ceil((window.commitStart - window.windowStart) / FRAME_MS); ; row += 1) {
    const t = window.windowStart + row * FRAME_MS;
    if (t >= window.commitEnd) break;
    frames.push(frameAt(samples, row * BASIC_PITCH.hop, t, tuning));
  }
  return frames;
}
