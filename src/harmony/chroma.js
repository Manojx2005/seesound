// Chroma: how much of each of the 12 pitch classes (C … B) a spectrum holds,
// whatever the octave. The basis for chord and key detection. Assumes A = 440 Hz.

export const PITCH_NAMES = Object.freeze(['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']);
// Bass notes up to the upper melody range; above that, harmonics and cymbals blur the picture.
export const CHROMA_RANGE = Object.freeze({ minHz: 55, maxHz: 2000 });

/**
 * For each FFT bin: its pitch class (0 = C … 11 = B, or -1 outside the range) and a weight
 * that is 1 at a semitone's centre and 0 halfway between two semitones.
 */
export function chromaMap(fftSize, sampleRate, { minHz, maxHz } = CHROMA_RANGE) {
  const bins = fftSize / 2 + 1;
  const pitchClass = new Int8Array(bins).fill(-1);
  const weight = new Float64Array(bins);
  for (let k = 1; k < bins; k += 1) {
    const hz = (k * sampleRate) / fftSize;
    if (hz < minHz || hz > maxHz) continue;
    const midi = 69 + 12 * Math.log2(hz / 440);
    const nearest = Math.round(midi);
    pitchClass[k] = ((nearest % 12) + 12) % 12;
    weight[k] = Math.cos(Math.PI * (midi - nearest)) ** 2;
  }
  return { pitchClass, weight };
}

/** Raw (unnormalised) 12-bin chroma of a magnitude spectrum: louder frames count more when summed. */
export function chromaFromSpectrum(magnitudes, map) {
  const chroma = new Float64Array(12);
  for (let k = 0; k < magnitudes.length; k += 1) {
    const pc = map.pitchClass[k];
    if (pc >= 0) chroma[pc] += map.weight[k] * magnitudes[k];
  }
  return chroma;
}

/** A copy that sums to 1 (all zeros stay zeros). */
export function normalizeChroma(chroma) {
  const sum = chroma.reduce((a, b) => a + b, 0);
  return sum > 0 ? chroma.map((v) => v / sum) : Float64Array.from(chroma);
}
