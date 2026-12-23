// Notes as someone would play them, for measuring the score check: harmonic tones with an attack, a decay and a little detuning.
import { seededNoise } from './synthetic.js';

/** overtones: level of each harmonic; decay: seconds to fall by 1/e (null: held); strike: noise at the attack. */
export const TIMBRES = Object.freeze({
  piano: { overtones: [1, 0.55, 0.3, 0.2, 0.12, 0.08, 0.05, 0.03], decay: 0.9, attack: 0.004, strike: 0.25, stretch: 0.0003, ring: 0.12 },
  guitar: { overtones: [0.8, 1, 0.6, 0.35, 0.3, 0.18, 0.1, 0.08], decay: 0.7, attack: 0.003, strike: 0.35, stretch: 0.0001, ring: 0.25 },
  flute: { overtones: [1, 0.25, 0.08, 0.03], decay: null, attack: 0.05, strike: 0.06, stretch: 0, ring: 0.04, vibrato: 0.15 },
  cello: { overtones: [0.55, 1, 0.8, 0.6, 0.5, 0.4, 0.25, 0.2, 0.15, 0.1], decay: null, attack: 0.07, strike: 0.05, stretch: 0, ring: 0.12, vibrato: 0.2 }, // bowed
  voice: { overtones: [0.7, 1, 0.7, 0.4, 0.45, 0.25, 0.1], decay: null, attack: 0.06, strike: 0.03, stretch: 0, ring: 0.04, vibrato: 0.3 },
});

/** played: [{ at (s), length (s), midis }] → samples. */
export function playNotes(played, rate, timbreId, seed = 5) {
  const timbre = TIMBRES[timbreId];
  const random = seededNoise(seed);
  const total = Math.max(...played.map(({ at, length }) => at + length)) + 0.6;
  const out = new Float32Array(Math.ceil(total * rate));
  for (const { at, length, midis } of played) {
    for (const midi of midis) {
      const start = Math.round((at + Math.abs(random()) * 0.012) * rate);
      const hz = 440 * 2 ** ((midi - 69 + random() * 0.06) / 12);
      const count = Math.min(out.length - start, Math.round((length + timbre.ring * 5) * rate));
      const phases = timbre.overtones.map(() => random() * Math.PI);
      for (let i = 0; i < count; i += 1) {
        const t = i / rate;
        const wobble = timbre.vibrato ? timbre.vibrato * Math.sin(2 * Math.PI * 5.4 * t) / (2 * Math.PI * 5.4) * 0.0578 : 0;
        const body = Math.min(1, t / timbre.attack) * (timbre.decay ? Math.exp(-t / timbre.decay) : 1) * (t > length ? Math.exp(-(t - length) / timbre.ring) : 1);
        let value = timbre.strike * random() * Math.exp(-t / 0.012);
        timbre.overtones.forEach((level, k) => {
          const n = k + 1;
          const partial = hz * n * Math.sqrt(1 + timbre.stretch * n * n);
          if (partial < rate / 2) value += level * Math.sin(2 * Math.PI * partial * (t + wobble) + phases[k]) * (timbre.decay ? Math.exp(-t * k * 0.6) : 1);
        });
        out[start + i] += 0.12 * body * value;
      }
    }
  }
  return out;
}
