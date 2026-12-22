// A form of light for every melody note: it opens where the note sounds, drifts up and fades, as many people with
// chromesthesia describe it. A higher note is higher in the view, smaller and lighter (docs/chromesthesia-research.md).
import { gelColor } from '../visual/stageLight.js';
import { SEESOUND } from '../harmony/colors.js';
import { MAX_BLOOMS } from './fxShader.js';
import { MELODY } from './melody.js';

export const BLOOM_MS = 1900;
const LOW = { y: 0.66, size: 0.2 }; // y: share of the view from the top; size: share of the shorter side
const HIGH = { y: 0.16, size: 0.085 };
const GOLDEN = 0.618034; // steps across the view that never bunch up
const SIDE = 0.12; // kept off the edges
const MIDDLE_OCTAVE = 4;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const between = (a, b, t) => a + (b - a) * t;

/** Keeps the forms on screen. `see` it the melody on every frame; it returns the shader's two arrays, reused. */
export function createBlooms() {
  const places = new Float32Array(MAX_BLOOMS * 4); // x, y, age (0–1), size
  const colors = new Float32Array(MAX_BLOOMS * 4); // RGB, strength (0 = none)
  const born = new Float64Array(MAX_BLOOMS).fill(-Infinity);
  let sounding = null;
  let count = 0;

  function open({ midi, pc, octave }, now, energy) {
    const slot = count % MAX_BLOOMS;
    const height = Math.min(1, Math.max(0, (midi - MELODY.minMidi) / (MELODY.maxMidi - MELODY.minMidi)));
    count += 1;
    born[slot] = now;
    places.set([SIDE + (1 - 2 * SIDE) * ((count * GOLDEN) % 1), between(LOW.y, HIGH.y, height), 0, between(LOW.size, HIGH.size, height)], slot * 4);
    colors.set([...rgb(gelColor(pc, octave - MIDDLE_OCTAVE + 1, SEESOUND)), 0.65 + 0.35 * energy], slot * 4);
  }

  return {
    see(melody, now, energy = 0.5) {
      if (melody && melody.midi !== sounding) open(melody, now, energy);
      sounding = melody?.midi ?? null;
      for (let i = 0; i < MAX_BLOOMS; i += 1) {
        const age = (now - born[i]) / BLOOM_MS;
        places[i * 4 + 2] = Math.min(1, age);
        if (age >= 1) colors[i * 4 + 3] = 0;
      }
      return { places, colors };
    },
  };
}
