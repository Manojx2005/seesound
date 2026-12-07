// Deterministic test audio: sine notes, chords and noise clicks.

export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** Sum of sines (one per MIDI note), `seconds` long. */
export function tones(midiNotes, seconds, sampleRate, amplitude = 0.1) {
  const out = new Float32Array(Math.round(seconds * sampleRate));
  for (const midi of midiNotes) {
    const w = (2 * Math.PI * midiToHz(midi)) / sampleRate;
    for (let i = 0; i < out.length; i += 1) out[i] += amplitude * Math.sin(w * i);
  }
  return out;
}

/** Seeded pseudo-random numbers in [-1, 1) (LCG), so tests never flake. */
export function noise(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

/** Adds a decaying noise burst (a drum-like click) at each time, in place, and returns the array. */
export function addClicks(samples, times, sampleRate, { amplitude = 0.5, seconds = 0.03, seed = 7 } = {}) {
  const random = noise(seed);
  const length = Math.round(seconds * sampleRate);
  for (const time of times) {
    const start = Math.round(time * sampleRate);
    for (let i = 0; i < length && start + i < samples.length; i += 1) {
      samples[start + i] += amplitude * Math.exp(-6 * (i / length)) * random();
    }
  }
  return samples;
}

/** Times (s) of a steady beat: first at `offset`, then every 60/bpm s until `seconds`. */
export const beatTimes = (bpm, seconds, offset = 0) => Array.from({ length: Math.floor((seconds - offset) / (60 / bpm)) + 1 }, (_, i) => offset + (i * 60) / bpm);

/** Feeds audio to a tracker in fixed chunks (like the capture worklet) and collects every event. */
export function feed(tracker, samples, chunkSize = 2048) {
  const events = [];
  for (let i = 0; i < samples.length; i += chunkSize) events.push(...tracker.push(samples.subarray(i, i + chunkSize)));
  return events;
}
