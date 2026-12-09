export const midiHz = (midi) => 440 * 2 ** ((midi - 69) / 12);
export const tuningCents = (frequency) => 1200 * Math.log2(frequency / 440);
const signal = (seconds, rate, sample) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => sample(i / rate, i));

export const tone = (hz, seconds, rate, amplitude = 0.2) =>
  signal(seconds, rate, (t) => amplitude * Math.sin(2 * Math.PI * hz * t));

export const additive = (hz, partials, seconds, rate) =>
  signal(seconds, rate, (t) => partials.reduce((sum, a, i) => sum + a * Math.sin(2 * Math.PI * hz * (i + 1) * t), 0));

export const chord = (notes, seconds, rate, amplitude = 0.12) =>
  signal(seconds, rate, (t) => notes.reduce((sum, note) => sum + amplitude * Math.sin(2 * Math.PI * midiHz(note) * t), 0));

export function seededNoise(seed = 7) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / (2 ** 31) - 1;
  };
}

export function clicks(bpm, seconds, rate, amplitude = 0.7, offset = 0.15) {
  const random = seededNoise();
  return signal(seconds, rate, (t) => {
    if (t < offset) return 0;
    const dt = (t - offset) % (60 / bpm);
    return dt < 0.032 ? amplitude * Math.exp(-dt * 150) * random() : 0;
  });
}

export const calibration = (lufs, seconds, rate) =>
  tone(1000, seconds, rate, Math.SQRT2 * 10 ** (lufs / 20));
