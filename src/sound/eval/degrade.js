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

/** RBJ biquad filter run over a copy: 'highpass' or 'lowpass' at hz with quality q. */
export function biquad(samples, rate, type, hz, q = Math.SQRT1_2) {
  const w = 2 * Math.PI * hz / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const [b0, b1, b2] = type === 'highpass' ? [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2] : [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  const out = new Float32Array(samples.length);
  let x1 = 0; let x2 = 0; let y1 = 0; let y2 = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i];
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    out[i] = y;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
  }
  return out;
}

/** Fast-attack, slow-release level riding toward −20 dBFS, as phone voice paths do even when asked not to. */
export function automaticGain(samples, rate, { target = .1, attack = .01, release = .4, maxGain = 16 } = {}) {
  const up = 1 - Math.exp(-1 / (attack * rate));
  const down = 1 - Math.exp(-1 / (release * rate));
  let envelope = target;
  return samples.map((x) => {
    const level = Math.abs(x);
    envelope += (level > envelope ? up : down) * (level - envelope);
    return x * Math.min(maxGain, target / Math.max(envelope, 1e-5));
  });
}

/**
 * A cheap phone microphone in a room: almost no bass below ~180 Hz (24 dB/octave), nothing above 6 kHz,
 * automatic gain pumping, a small reverberant room, background noise at 15 dB SNR and 12-bit quantisation.
 */
export function cheapPhone(samples, rate) {
  let out = reverb(samples, rate, .45, 41);
  out = biquad(biquad(out, rate, 'highpass', 180), rate, 'highpass', 180);
  out = biquad(biquad(out, rate, 'lowpass', 6000), rate, 'lowpass', 6000);
  out = crowd(out, rate, 15, 97);
  out = automaticGain(out, rate);
  const step = 2 / 4096;
  return out.map((x) => Math.round(Math.max(-1, Math.min(1, x)) / step) * step);
}

export const CHEAP_PHONE = Object.freeze({ id: 'cheap-phone', label: 'Cheap phone mic', apply: cheapPhone });

export const DEGRADATIONS = Object.freeze([
  ...[20, 10, 5].map((db) => ({ id: 'crowd-' + db, label: db + ' dB SNR', apply: (samples, rate) => crowd(samples, rate, db) })),
  ...[0.6, 1.5, 3].map((rt) => ({ id: 'reverb-' + rt, label: 'RT60 ' + rt + ' s', apply: (samples, rate) => reverb(samples, rate, rt) })),
  ...[-30, -50].map((db) => ({ id: 'gain' + db, label: db + ' dB gain', apply: (samples) => samples.map((x) => gain(db) * x) })),
  { id: 'clipping', label: 'Clipping', apply: (samples) => samples.map((x) => Math.max(-gain(-1), Math.min(gain(-1), x * gain(12)))) },
  { id: 'phone', label: 'Phone mic', apply: phone },
  CHEAP_PHONE,
]);
