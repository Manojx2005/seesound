// Degraded versions of a training recording. The app's "Cheap phone mic" (src/sound/eval/degrade.js) always uses the
// same room echo and noise; training on it exactly would teach that one room and flatter the phone score, so training
// uses random phones of the same kind and the exact one is kept for evaluation.
import { automaticGain, biquad, CHEAP_PHONE, crowd, reverb } from '../../src/sound/eval/degrade.js';
import { seededNoise } from '../../src/sound/eval/synthetic.js';

const RESERVED = new Set([29, 41, 83, 97]); // the seeds degrade.js uses

/** A phone's settings drawn from a seed. */
export function phoneSettings(seed) {
  const random = seededNoise((Math.imul(seed + 1, 2654435761) >>> 0) || 1);
  for (let i = 0; i < 4; i += 1) random();
  const between = (lo, hi) => lo + (hi - lo) * (random() + 1) / 2;
  const free = () => { let s = Math.floor(between(1000, 1e9)); while (RESERVED.has(s)) s += 1; return s; };
  return { rt60: between(0.2, 0.8), lowCut: between(90, 260), highCut: between(3500, 7500), snr: between(8, 26),
    target: between(0.05, 0.16), release: between(0.2, 0.8), roomSeed: free(), noiseSeed: free() };
}

export function randomPhone(samples, rate, seed) {
  const p = phoneSettings(seed);
  let out = reverb(samples, rate, p.rt60, p.roomSeed);
  out = biquad(biquad(out, rate, 'highpass', p.lowCut), rate, 'highpass', p.lowCut);
  out = biquad(biquad(out, rate, 'lowpass', p.highCut), rate, 'lowpass', p.highCut);
  out = automaticGain(crowd(out, rate, p.snr, p.noiseSeed), rate, { target: p.target, release: p.release });
  const step = 2 / 4096;
  return out.map((x) => Math.round(Math.max(-1, Math.min(1, x)) / step) * step);
}

/** Evaluation conditions: clean, the app's cheap phone, and a second phone never used in training. */
export const TEST_CONDITIONS = Object.freeze({
  clean: (samples) => samples,
  'cheap-phone': CHEAP_PHONE.apply,
  'other-phone': (samples, rate) => randomPhone(samples, rate, 9_000_001),
});
