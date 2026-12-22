import { fftRotations, hannWindow, magnitudeSpectrum } from '../../audio/fft.js';
import { BASIC_PITCH, correctedPitch, modelInput } from './transcriber.js';

const SIZE = 4096;
const FFT_WINDOW = hannWindow(SIZE);
const ROTATIONS = fftRotations(SIZE);
const RATE = BASIC_PITCH.sampleRate;
const BIN_HZ = RATE / SIZE;
const FRAME_MS = BASIC_PITCH.hop * 1000 / RATE;
const GATE_RADIUS = Math.round(RATE * .01);
const MIN_LEVEL = .0004; // ≈ −68 dBFS: quiet inputs still transcribe; the tonal checks reject noise
const TAIL_DROP = .25; // 12 dB below the recent peak
const ONSET_JUMP = 2; // +6 dB in one hop: a new note, not a wobble in the tail
const TAIL_LOOKBACK_HOPS = Math.round(600 / FRAME_MS); // 600 ms: long enough to see a slow room tail fall 12 dB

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

/** RMS (without DC) of the 20 ms around a sample position. */
function localLevel(samples, center) {
  let energy = 0;
  let sum = 0;
  for (let i = center - GATE_RADIUS; i < center + GATE_RADIUS; i += 1) {
    const value = samples[i] ?? 0;
    energy += value ** 2;
    sum += value;
  }
  return Math.sqrt(Math.max(0, energy / (2 * GATE_RADIUS) - (sum / (2 * GATE_RADIUS)) ** 2));
}

/**
 * A decaying tail: the level has fallen well below its recent peak and is still falling. Reverb keeps a released
 * note's spectrum intact, so only the energy envelope shows the key is up. Rising level (a new note) never counts.
 */
function isDecayingTail(levelAt, row) {
  let peak = 0;
  for (let back = 1; back <= TAIL_LOOKBACK_HOPS; back += 1) peak = Math.max(peak, levelAt(row - back));
  const local = levelAt(row);
  return local < TAIL_DROP * peak && local < ONSET_JUMP * levelAt(row - 1);
}

function frameAt(samples, row, levelAt, t, tuning) {
  const center = row * BASIC_PITCH.hop;
  const local = levelAt(row);
  if (local < MIN_LEVEL || isDecayingTail(levelAt, row)) return { t, pitches: [] };
  const first = center - SIZE / 2;
  const signal = new Float64Array(SIZE); // silence outside the recording
  for (let i = Math.max(0, -first); i < SIZE && first + i < samples.length; i += 1) signal[i] = samples[first + i];
  const spectrum = magnitudeSpectrum(signal, FFT_WINDOW, ROTATIONS);
  return { t, pitches: spectralCandidates(spectrum, Math.min(1, 4 * local), tuning) };
}

/** Recovery path for the onset and sustained pitch tracker when the ONNX model is unavailable. */
export function fallbackActivations(window, tuning = 0) {
  const samples = modelInput(window);
  const levels = new Map(); // each hop's level is measured once, however many later frames look back at it
  const levelAt = (row) => {
    if (!levels.has(row)) levels.set(row, localLevel(samples, row * BASIC_PITCH.hop));
    return levels.get(row);
  };
  const frames = [];
  for (let row = Math.ceil((window.commitStart - window.windowStart) / FRAME_MS); ; row += 1) {
    const t = window.windowStart + row * FRAME_MS;
    if (t >= window.commitEnd) break;
    frames.push(frameAt(samples, row, levelAt, t, tuning));
  }
  return frames;
}
