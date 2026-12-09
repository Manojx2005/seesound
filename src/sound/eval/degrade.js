import { seededNoise } from './synthetic.js';

const gain = (db) => 10 ** (db / 20);
const energy = (samples) => samples.reduce((sum, x) => sum + x * x, 0);

export function crowd(samples, rate, snr, seed = 83) {
  const random = seededNoise(seed);
  // Octave-rate Voss pink noise with slow, offset voice-like envelope variation.
  const octaves = new Float64Array(9);
  const noise = samples.map((_, i) => {
    for (let band = 0; band < octaves.length; band += 1) {
      if (i % (1 << band) === 0) octaves[band] = random();
    }
    const t = i / rate;
    return (random() + octaves.reduce((sum, x) => sum + x, 0))
      * (0.75 + 0.16 * Math.sin(2 * Math.PI * 3.7 * t) + 0.09 * Math.sin(2 * Math.PI * 6.1 * t));
  });
  const scale = gain(-snr) * Math.sqrt(energy(samples) / (energy(noise) || 1));
  return samples.map((x, i) => x + scale * noise[i]);
}

export function reverb(samples, rate, rt60, seed = 29) {
  const random = seededNoise(seed);
  // Sparse exponential impulse response, including early and late reflections.
  const taps = Array.from({ length: 35 }, (_, i) => {
    const delay = 0.009 + (rt60 - 0.009) * ((i + 0.5 + random() * 0.45) / 35) ** 1.5;
    return { lag: Math.round(rate * delay), weight: (random() < 0 ? -1 : 1) * 10 ** (-3 * delay / rt60) };
  });
  const wet = 0.65 / Math.sqrt(taps.reduce((sum, tap) => sum + tap.weight ** 2, 0));
  return samples.map((x, i) => x + wet * taps.reduce((sum, { lag, weight }) => sum + (i >= lag ? samples[i - lag] * weight : 0), 0));
}

export function phone(samples, rate) {
  const bass = 1 - Math.exp(-2 * Math.PI * 100 / rate);
  const treble = 1 - Math.exp(-2 * Math.PI * Math.min(8000, rate * 0.45) / rate);
  let low = 0;
  let body = 0;
  let second = 0;
  return samples.map((x) => {
    low += bass * (x - low);
    body += treble * (x - low - body);
    second += treble * (body - second);
    const excess = Math.max(0, Math.abs(second) - 0.18);
    return second - Math.sign(second) * excess * 0.25;
  });
}

export const DEGRADATIONS = Object.freeze([
  ...[20, 10, 5].map((db) => ({ id: 'crowd-' + db, label: db + ' dB SNR', apply: (samples, rate) => crowd(samples, rate, db) })),
  ...[0.6, 1.5, 3].map((rt) => ({ id: 'reverb-' + rt, label: 'RT60 ' + rt + ' s', apply: (samples, rate) => reverb(samples, rate, rt) })),
  ...[-30, -50].map((db) => ({ id: 'gain' + db, label: db + ' dB gain', apply: (samples) => samples.map((x) => gain(db) * x) })),
  { id: 'clipping', label: 'Clipping', apply: (samples) => samples.map((x) => Math.max(-gain(-1), Math.min(gain(-1), x * gain(12)))) },
  { id: 'phone', label: 'Phone mic', apply: phone },
]);
