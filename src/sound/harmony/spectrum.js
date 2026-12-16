import { fft, fftRotations, hannWindow } from '../../audio/fft.js';

export const SIZE = 4096;
export const ACTIVE_SIZE = 2640;
export const MIN_SIZE = 1200;
const WINDOW = hannWindow(SIZE);
const ROTATIONS = fftRotations(SIZE);
const WINDOWS = new Map([[SIZE, WINDOW], [ACTIVE_SIZE, hannWindow(ACTIVE_SIZE)]]);
const mod12 = (midi) => ((midi % 12) + 12) % 12;

function windowFor(length) {
  let win = WINDOWS.get(length);
  if (!win) {
    win = hannWindow(length);
    WINDOWS.set(length, win);
  }
  return win;
}

function zeroPaddedSpectrum(audio) {
  const n = Math.min(SIZE, audio.length);
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += audio[i];
  const mean = sum / n;
  const win = windowFor(n);
  const re = new Float64Array(SIZE);
  const im = new Float64Array(SIZE);
  for (let i = 0; i < n; i += 1) re[i] = (audio[i] - mean) * win[i];
  fft(re, im, ROTATIONS);
  const bins = SIZE / 2 + 1;
  const out = new Float64Array(bins);
  for (let k = 0; k < bins; k += 1) out[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
  return out;
}

function interpolatedPeak(spectrum, i, binHz) {
  const amplitude = spectrum[i];
  const left = Math.log(Math.max(1e-10, spectrum[i - 1]));
  const right = Math.log(Math.max(1e-10, spectrum[i + 1]));
  const center = Math.log(amplitude);
  const bend = left - 2 * center + right;
  const offset = .5 * (left - right) / bend;
  return { hz: (i + offset) * binHz, amplitude: Math.exp(center - .25 * (left - right) * offset) };
}

/** Magnitude spectrum of the latest window (zero-padded to SIZE), shared by the peak finder and the chord model. */
export function windowSpectrum(audio) {
  return Math.min(SIZE, audio.length) < MIN_SIZE ? null : zeroPaddedSpectrum(audio);
}

export const SEMITONE_LOW = 36; // C2: lower notes are closer together than the window can resolve
export const SEMITONE_BINS = 60; // C2–B6, the range the peak finder reads (53–2500 Hz)
const SEMITONE_FLOOR = 1e-4;

/**
 * The chord model's input for one frame: the strongest magnitude within each semitone (tuning in cents), on a log
 * scale relative to the frame's own maximum (so microphone gain and phone AGC do not matter), plus the frame's
 * loudness. Returns Float32Array(SEMITONE_BINS + 1), values in [0, 1].
 */
export function semitoneSpectrum(spectrum, rate, tuning = 0) {
  const out = new Float32Array(SEMITONE_BINS + 1);
  if (!spectrum) return out;
  const binHz = rate / SIZE;
  let max = 0;
  for (let b = 0; b < SEMITONE_BINS; b += 1) {
    const midi = SEMITONE_LOW + b + tuning / 100;
    const lo = Math.max(1, Math.ceil((440 * 2 ** ((midi - 0.5 - 69) / 12)) / binHz));
    const hi = Math.min(spectrum.length - 1, Math.floor((440 * 2 ** ((midi + 0.5 - 69) / 12)) / binHz));
    let value = 0;
    for (let k = lo; k <= hi; k += 1) value = Math.max(value, spectrum[k]);
    out[b] = value;
    max = Math.max(max, value);
  }
  const scale = Math.log(1 / SEMITONE_FLOOR);
  for (let b = 0; b < SEMITONE_BINS; b += 1) out[b] = max > 0 ? Math.max(0, Math.log(Math.max(SEMITONE_FLOOR, out[b] / max)) / scale + 1) : 0;
  out[SEMITONE_BINS] = Math.max(0, Math.min(1, (Math.log10(max + 1e-9) + 4) / 4)); // loudness: 1e-4 → 0, 1 → 1
  return out;
}

export function harmonicPeaks(audio, rate, spectrumIn = null) {
  const n = Math.min(SIZE, audio.length);
  if (n < MIN_SIZE) return [];
  const spectrum = spectrumIn ?? zeroPaddedSpectrum(audio);
  const binHz = rate / SIZE;
  const start = Math.ceil(53 / binHz);
  const end = Math.min(spectrum.length - 2, Math.floor(2500 / binHz));
  let power = 0;
  let strongest = 0;
  for (let i = start; i <= end; i += 1) {
    power += spectrum[i] ** 2;
    strongest = Math.max(strongest, spectrum[i]);
  }
  if (strongest < .001 * (n / SIZE) || strongest ** 2 < .044 * power) return [];
  const peaks = [];
  const cutoff = Math.max(strongest * .07, Math.sqrt(.004 * power));
  for (let i = start; i <= end; i += 1) {
    const value = spectrum[i];
    if (value > cutoff && value > spectrum[i - 1] && value >= spectrum[i + 1]) peaks.push(interpolatedPeak(spectrum, i, binHz));
  }
  return peaks;
}

function isOvertone(peak, lower) {
  const ratio = peak.hz / lower.hz;
  const harmonic = Math.round(ratio);
  return harmonic >= 2 && harmonic <= 9 && peak.amplitude < .73 * lower.amplitude / Math.sqrt(harmonic)
    && Math.abs(ratio - harmonic) < .024 * harmonic;
}

// Peaks from UPPER_HZ up are judged against the loudest peak in their own register, so one loud bass note cannot
// push the chord notes above it out of the evidence (a deep synth bass hid every B♭ in data/chord_testset clip 07).
// The reference never drops below UPPER_FLOOR of the overall loudest, so faint noise over a bass solo is not a note.
const UPPER_HZ = 150;
const UPPER_FLOOR = .03;

export function pitchEvidence(peaks, tuning) {
  const max = Math.max(0, ...peaks.map(({ amplitude }) => amplitude));
  const upperMax = Math.max(UPPER_FLOOR * max, ...peaks.filter(({ hz }) => hz >= UPPER_HZ).map(({ amplitude }) => amplitude));
  const reference = (hz) => (hz >= UPPER_HZ ? upperMax : max);
  const salient = peaks.filter((peak) => peak.amplitude >= .10 * reference(peak.hz) && !peaks.some((lower) => isOvertone(peak, lower)));
  const chroma = new Array(12).fill(0);
  const bassChroma = new Array(12).fill(0);
  const notes = salient.map(({ hz, amplitude }) => {
    const tuned = 69 + 12 * Math.log2(hz / 440) - tuning / 100;
    const midi = Math.round(tuned);
    const velocity = amplitude / reference(hz);
    const registerWeight = hz > 400 ? Math.max(.65, (400 / hz) ** .32) : 1;
    const weight = Math.sqrt(velocity) * registerWeight * Math.cos(Math.PI * (tuned - midi)) ** 2;
    const pc = mod12(midi);
    chroma[pc] = Math.min(1.15, Math.hypot(chroma[pc], weight));
    if (hz <= 250) bassChroma[pc] += weight * (55 / hz) ** .75;
    return { midi, tuned, velocity, hz, pc, weight };
  });
  return { chroma, bassChroma, notes };
}

function missingFundamentalBass(notes) {
  const lowest = notes[0];
  if (!lowest || lowest.hz < 110 || lowest.hz > 250) return null;
  const f0 = lowest.hz / 2;
  if (f0 < 55 || f0 > 125) return null;
  const hasThirdHarmonic = notes.some((n3) => Math.abs(n3.hz - 3 * f0) < .028 * 3 * f0 && n3.velocity >= .25 * lowest.velocity);
  return hasThirdHarmonic ? { pc: lowest.pc, midi: lowest.tuned - 12, confidence: .66 } : null;
}

export function bassEstimate({ bassChroma, notes }) {
  if (!notes.length) return null;
  const lowNotes = notes.filter(({ hz }) => hz <= 260);
  if (!notes.some(({ hz }) => hz < 160)) {
    const virtualBass = missingFundamentalBass(notes);
    if (virtualBass) return virtualBass;
  }
  const peakLow = lowNotes.reduce((m, n) => Math.max(m, n.velocity), 0);
  const first = lowNotes.find(({ velocity }) => velocity >= .36 * peakLow) ?? notes[0];
  const low = first.hz <= 250;
  const confidence = low ? Math.min(.95, .5 + first.velocity * .35 + .1 * bassChroma[first.pc]) : .38;
  return { pc: first.pc, midi: first.tuned, confidence };
}
