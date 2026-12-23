// The height of a voice, from microphone sound to a place on the screen. Pure.
// Pitch is found by the YIN method (de Cheveigné & Kawahara, 2002): the shift at which the sound repeats itself. It
// works from the repetition, so a phone microphone that loses the deepest part of a low voice still gives its height.

const LOWEST_HZ = 70;
const HIGHEST_HZ = 1000;
const WORK_RATE = 12000; // enough for a voice, light enough for a cheap phone
const WINDOW_S = 0.045;
const UNCLEAR = 0.22; // above this the sound does not repeat: breath, wind, clatter
const QUIET_RMS = 0.0015;

/** Averages neighbouring samples down to about WORK_RATE. */
function reduceRate(samples, sampleRate) {
  const step = Math.max(1, Math.round(sampleRate / WORK_RATE));
  const out = new Float32Array(Math.floor(samples.length / step));
  for (let i = 0; i < out.length; i += 1) {
    let sum = 0;
    for (let k = 0; k < step; k += 1) sum += samples[i * step + k];
    out[i] = sum / step;
  }
  return { sound: out, rate: sampleRate / step };
}

/** The dip between three neighbouring values, as a part of a step. */
function refine(values, i) {
  const [a, b, c] = [values[i - 1] ?? values[i], values[i], values[i + 1] ?? values[i]];
  const curve = a + c - 2 * b;
  return curve > 0 ? i + (a - c) / (2 * curve) : i;
}

/** The pitch of one voice in Hz, or null when nobody sings or speaks clearly. */
export function voicePitch(samples, sampleRate) {
  const { sound, rate } = reduceRate(samples, sampleRate);
  const longest = Math.floor(rate / LOWEST_HZ);
  const window = Math.min(Math.round(rate * WINDOW_S), sound.length - longest - 1);
  if (window < longest) return null;
  let energy = 0;
  for (let i = 0; i < window; i += 1) energy += sound[i] * sound[i];
  if (Math.sqrt(energy / window) < QUIET_RMS) return null;
  const shape = new Float32Array(longest + 1).fill(1);
  let total = 0;
  for (let lag = 1; lag <= longest; lag += 1) {
    let difference = 0;
    for (let i = 0; i < window; i += 1) difference += (sound[i] - sound[i + lag]) ** 2;
    total += difference;
    shape[lag] = total > 0 ? (difference * lag) / total : 1;
  }
  for (let lag = Math.max(2, Math.floor(rate / HIGHEST_HZ)); lag < longest; lag += 1) {
    if (shape[lag] < UNCLEAR && shape[lag] <= shape[lag + 1]) return rate / refine(shape, lag);
  }
  return null;
}

export const midiOf = (hz) => 69 + 12 * Math.log2(hz / 440);

const RECENT = 5; // the middle one of five readings: a wrong octave or two never moves the glider
const CENTRE_READINGS = 16; // about 0.7 s of voice
// Semitones from the person's own middle to the top and the bottom. Voices go up more easily than down.
const REACH = Object.freeze({ up: 9, down: 6 });
const STILL = 1; // semitones: nobody holds a note exactly, so a shake smaller than this moves nothing
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export const NEW_VOICE = Object.freeze({ centre: null, first: [], recent: [], steady: null, height: null, midi: null });

/** Where a pitch lies between the bottom (0) and the top (1) for a voice with this middle. */
function heightOf(midi, centre) {
  const steps = midi - centre;
  return Math.max(0, Math.min(1, 0.5 + steps / (2 * (steps > 0 ? REACH.up : REACH.down))));
}

/**
 * Takes one pitch reading (Hz or null) and says where the voice now points.
 * centre: this person's comfortable pitch (MIDI), learned from their first moments; steady: the pitch without its
 * small shakes, which follows only when the voice really moves; height: 0 (low) to 1 (high),
 * null while there is no voice.
 */
export function hearVoice(voice, hz) {
  if (hz === null) return { ...voice, recent: [], height: null, midi: null };
  const recent = [...voice.recent, midiOf(hz)].slice(-RECENT);
  const midi = median(recent);
  if (voice.centre === null) {
    const first = [...voice.first, midi];
    return { ...voice, recent, midi, first, centre: first.length >= CENTRE_READINGS ? median(first) : null };
  }
  const steady = Math.max(midi - STILL, Math.min(midi + STILL, voice.steady ?? voice.centre));
  return { ...voice, recent, midi, steady, height: heightOf(steady, voice.centre) };
}
