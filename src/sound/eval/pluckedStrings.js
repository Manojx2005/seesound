// A guitar strummed as people do, for measuring: strings that ring on until they are played again, a pick that takes time to
// cross them, uneven loudness, and the scrape of a hand between chords. Plucked strings after Karplus and Strong.
import { seededNoise } from './synthetic.js';

const STRING_SECONDS = 4;
const TOP = 0.7;

function pluck(out, start, end, midi, level, rate, random) {
  const hz = 440 * 2 ** ((midi - 69) / 12);
  const period = rate / hz;
  const size = Math.floor(period);
  const line = Float32Array.from({ length: size + 1 }, () => random());
  const damping = 0.001 ** (1 / (hz * STRING_SECONDS));
  let low = 0;
  const count = Math.min(out.length, end) - start;
  for (let i = 0, at = 0; i < count; i += 1) {
    const next = (at + 1) % (size + 1);
    const later = (at + 2) % (size + 1);
    const mix = period - size; // the part of a sample the line is too short by
    const value = line[next] * mix + line[later] * (1 - mix);
    low = 0.5 * value + 0.5 * low + (value - low) * 0.25;
    out[start + i] += line[at] * level;
    line[at] = low * damping;
    at = next;
  }
}

/**
 * strums: [{ at (s), midis (low string first), isUp, scrape }]. Strings are let ring, and are stopped by the next strum.
 * sweep: seconds from one string to the next. Returns samples.
 */
export function strumGuitar(strums, rate, { sweep = 0.012, tail = 3, seed = 7 } = {}) {
  const random = seededNoise(seed);
  const out = new Float32Array(Math.ceil((strums.at(-1).at + tail) * rate));
  strums.forEach(({ at, midis, isUp = false, scrape = false }, i) => {
    const order = isUp ? midis.toReversed() : midis;
    const end = Math.round((strums[i + 1]?.at ?? Infinity) * rate);
    order.forEach((midi, k) => pluck(out, Math.round((at + k * sweep * (1 + 0.4 * random())) * rate), end, midi + random() * 0.05, 0.25 * (1 + 0.35 * random()), rate, random));
    if (scrape) {
      const from = Math.round((at + 0.75 * ((strums[i + 1]?.at ?? at + 1) - at)) * rate);
      for (let n = 0; n < rate * 0.08 && from + n < out.length; n += 1) out[from + n] += 0.12 * random() * Math.sin(Math.PI * n / (rate * 0.08));
    }
  });
  const top = out.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return out.map((value) => value * TOP / top);
}

/** picks: [{ at (s), midi, string }], single notes. Each string rings on until it is plucked again, over the others. Returns samples. */
export function pickGuitar(picks, rate, { tail = 1.5, seed = 7 } = {}) {
  const random = seededNoise(seed);
  const out = new Float32Array(Math.ceil((picks.at(-1).at + tail) * rate));
  picks.forEach(({ at, midi, string }, i) => {
    const again = picks.slice(i + 1).find((other) => other.string === string);
    pluck(out, Math.round(at * rate), Math.round((again?.at ?? Infinity) * rate), midi, 0.25 * (1 + 0.35 * random()), rate, random);
  });
  const top = out.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return out.map((value) => value * TOP / top);
}
