import { fftRotations, hannWindow, magnitudeSpectrum } from '../../audio/fft.js';

export const SIZE = 4096;
const WINDOW = hannWindow(SIZE);
const ROTATIONS = fftRotations(SIZE);
const mod12 = (midi) => ((midi % 12) + 12) % 12;

function interpolatedPeak(spectrum, i, binHz) {
  const amplitude = spectrum[i];
  const left = Math.log(Math.max(1e-10, spectrum[i - 1]));
  const right = Math.log(Math.max(1e-10, spectrum[i + 1]));
  const center = Math.log(amplitude);
  const bend = left - 2 * center + right;
  const offset = .5 * (left - right) / bend;
  return { hz: (i + offset) * binHz, amplitude: Math.exp(center - .25 * (left - right) * offset) };
}

export function harmonicPeaks(audio, rate) {
  const mean = audio.reduce((sum, value) => sum + value, 0) / SIZE;
  const spectrum = magnitudeSpectrum(audio.map((value) => value - mean), WINDOW, ROTATIONS);
  const binHz = rate / SIZE;
  const start = Math.ceil(53 / binHz);
  const end = Math.min(spectrum.length - 2, Math.floor(2500 / binHz));
  let power = 0;
  let strongest = 0;
  for (let i = start; i <= end; i += 1) {
    power += spectrum[i] ** 2;
    strongest = Math.max(strongest, spectrum[i]);
  }
  if (strongest < .001 || strongest ** 2 < .044 * power) return [];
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

export function pitchEvidence(peaks, tuning) {
  const max = Math.max(0, ...peaks.map(({ amplitude }) => amplitude));
  const salient = peaks.filter((peak) => peak.amplitude >= .17 * max && !peaks.some((lower) => isOvertone(peak, lower)));
  const chroma = new Array(12).fill(0);
  const bassChroma = new Array(12).fill(0);
  const notes = salient.map(({ hz, amplitude }) => {
    const tuned = 69 + 12 * Math.log2(hz / 440) - tuning / 100;
    const midi = Math.round(tuned);
    const velocity = amplitude / max;
    const weight = Math.sqrt(velocity) * Math.cos(Math.PI * (tuned - midi)) ** 2;
    const pc = mod12(midi);
    chroma[pc] = Math.max(chroma[pc], weight);
    if (hz <= 250) bassChroma[pc] += weight * (55 / hz) ** .75;
    return { midi, tuned, velocity, hz, pc, weight };
  });
  return { chroma, bassChroma, notes };
}

export function bassEstimate({ bassChroma, notes }) {
  if (!notes.length) return null;
  const first = notes[0];
  const low = first.hz <= 250;
  const confidence = low ? Math.min(.95, .5 + first.velocity * .35 + .1 * bassChroma[first.pc]) : .38;
  return { pc: first.pc, midi: first.tuned, confidence };
}
