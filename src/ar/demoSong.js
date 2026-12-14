// Built-in C–Am–F–G chord progression with a click track, generated in pure JS for phone demo mode and e2e tests.

const QUALITIES = Object.freeze({ major: [0, 4, 7], minor: [0, 3, 7] });
const TABLE_SIZE = 4096;
const TABLE_MASK = TABLE_SIZE - 1;
const SINE = Float32Array.from({ length: TABLE_SIZE }, (_, i) => Math.sin((2 * Math.PI * i) / TABLE_SIZE));
const TARGET_PEAK = 0.7;

export const DEMO = Object.freeze({
  bpm: 120,
  beatsPerChord: 4,
  chords: Object.freeze([
    Object.freeze({ root: 0, quality: 'major' }), // C
    Object.freeze({ root: 9, quality: 'minor' }), // Am
    Object.freeze({ root: 5, quality: 'major' }), // F
    Object.freeze({ root: 7, quality: 'major' }), // G
  ]),
});

export const DEMO_TONES = Object.freeze({
  C: Object.freeze(['C', 'E', 'G']),
  Am: Object.freeze(['A', 'C', 'E']),
  F: Object.freeze(['F', 'A', 'C']),
  G: Object.freeze(['G', 'B', 'D']),
});

const midiHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function chordMidiNotes({ root, quality }) {
  return [36 + root, ...QUALITIES[quality].map((step) => 60 + ((root + step) % 12))];
}

function addBeat(out, start, length, sampleRate, chord, isDownbeat, rng) {
  const notes = chordMidiNotes(chord);
  const steps = notes.map((midi) => (midiHz(midi) / sampleRate) * TABLE_SIZE);
  const phases = new Float64Array(notes.length);
  const clickAmp = isDownbeat ? 0.5 : 0.3;
  const clickLimit = Math.min(length, Math.round(0.012 * sampleRate));
  const attackSamples = 0.005 * sampleRate;
  const decayRate = 1 / (0.35 * sampleRate);
  const clickDecayRate = 1 / (0.003 * sampleRate);
  const end = Math.min(out.length, start + length);

  for (let i = 0; start + i < end; i += 1) {
    const env = (i < attackSamples ? i / attackSamples : 1) * Math.exp(-i * decayRate);
    let voice = 0;
    for (let n = 0; n < steps.length; n += 1) {
      const p = phases[n];
      voice += (
        SINE[p & TABLE_MASK]
        + 0.5 * SINE[(p * 2) & TABLE_MASK]
        + 0.25 * SINE[(p * 3) & TABLE_MASK]
      ) * 0.12;
      phases[n] = p + steps[n];
    }
    const click = i < clickLimit ? rng() * Math.exp(-i * clickDecayRate) * clickAmp : 0;
    out[start + i] += voice * env + click;
  }
}

/** Renders one deterministic 8-second cycle of C–Am–F–G at 120 BPM, normalized to peak 0.7. */
export function renderDemoCycle(sampleRate = 48000) {
  const beatSeconds = 60 / DEMO.bpm;
  const totalBeats = DEMO.chords.length * DEMO.beatsPerChord;
  const out = new Float32Array(Math.ceil(totalBeats * beatSeconds * sampleRate));
  let seed = 1;
  const rng = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return (seed / 4294967296) * 2 - 1;
  };
  for (let beat = 0; beat < totalBeats; beat += 1) {
    const chord = DEMO.chords[Math.floor(beat / DEMO.beatsPerChord) % DEMO.chords.length];
    const start = Math.round(beat * beatSeconds * sampleRate);
    const length = Math.round(beatSeconds * sampleRate);
    addBeat(out, start, length, sampleRate, chord, beat % DEMO.beatsPerChord === 0, rng);
  }
  let peak = 0;
  for (let i = 0; i < out.length; i += 1) peak = Math.max(peak, Math.abs(out[i]));
  if (peak > 0) {
    const scale = TARGET_PEAK / peak;
    for (let i = 0; i < out.length; i += 1) out[i] *= scale;
  }
  return out;
}

/** Renders `cycles` consecutive 8-second cycles of the built-in demo progression. */
export function renderDemo(sampleRate = 48000, cycles = 4) {
  const cycle = renderDemoCycle(sampleRate);
  if (cycles <= 1) return cycle;
  const out = new Float32Array(cycle.length * cycles);
  for (let c = 0; c < cycles; c += 1) out.set(cycle, c * cycle.length);
  return out;
}
