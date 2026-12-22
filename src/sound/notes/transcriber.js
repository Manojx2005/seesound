import { resample } from '../../audio/resample.js';
import { sanitizeSample } from '../frame.js';

export const BASIC_PITCH = Object.freeze({ sampleRate: 22050, samples: 43844, hop: 256, firstMidi: 21 });
export const BASIC_PITCH_FRAME_MS = BASIC_PITCH.hop * 1000 / BASIC_PITCH.sampleRate;
export const NOTE_BINS = 88;
export const CONTOUR_BINS = NOTE_BINS * 3;
export const BASIC_PITCH_URL = 'https://raw.githubusercontent.com/spotify/basic-pitch/v0.4.0/basic_pitch/saved_models/icassp_2022/nmp.onnx';
const INPUT = 'serving_default_input_2:0';
const OUTPUTS = ['StatefulPartitionedCall:1', 'StatefulPartitionedCall:2', 'StatefulPartitionedCall:0'];

export function modelInput({ audio, sampleRate }) {
  const clean = new Float32Array(audio.length);
  for (let i = 0; i < clean.length; i += 1) clean[i] = sanitizeSample(audio[i]); // from(audio, fn) is far slower, and this runs on the page
  const resampled = resample(clean, sampleRate, BASIC_PITCH.sampleRate);
  const input = new Float32Array(BASIC_PITCH.samples);
  input.set(resampled.subarray(0, input.length));
  return input;
}

function contourCents(contour, row, pitch) {
  const index = pitch * 3;
  const offset = row * CONTOUR_BINS;
  let best = index;
  for (let bin = Math.max(0, index - 1); bin <= Math.min(CONTOUR_BINS - 1, index + 1); bin += 1) {
    if (contour[offset + bin] > contour[offset + best]) best = bin;
  }
  const value = contour[offset + best];
  if (!(value > .08)) return 0;
  const left = best > 0 ? contour[offset + best - 1] : value;
  const right = best < CONTOUR_BINS - 1 ? contour[offset + best + 1] : value;
  const curve = left - 2 * value + right;
  const subBin = curve < 0 ? Math.min(.5, Math.max(-.5, .5 * (left - right) / curve)) : 0;
  return (best - index + subBin) * (100 / 3);
}

export function correctedPitch(midi, rawCents, tuning = 0) {
  const adjusted = midi + (rawCents - tuning) / 100;
  const nearest = Math.round(adjusted);
  return { midi: nearest, cents: (adjusted - nearest) * 100 };
}

function readFrame(note, onset, contour, row, tuning) {
  const pitches = [];
  for (let bin = 0; bin < NOTE_BINS; bin += 1) {
    const index = row * NOTE_BINS + bin;
    const activation = note[index];
    if (!(activation >= .18)) continue;
    const attack = onset[index];
    const rawCents = contourCents(contour, row, bin);
    const pitch = correctedPitch(BASIC_PITCH.firstMidi + bin, rawCents, tuning);
    pitches.push({ ...pitch, activation, onset: Number.isFinite(attack) ? attack : 0 });
  }
  return pitches;
}

export function decodeActivations({ note, onset, contour }, { windowStart, commitStart, commitEnd, tuning = 0, suppressEdgeOnsets = false }) {
  if (!note || note.length % NOTE_BINS || onset?.length !== note.length || contour?.length !== note.length * 3) {
    throw new Error('Basic Pitch output shape changed');
  }
  const rows = note.length / NOTE_BINS;
  const readings = [];
  for (let row = 0; row < rows; row += 1) {
    const t = windowStart + row * BASIC_PITCH_FRAME_MS;
    if (t < commitStart || t >= commitEnd) continue;
    const pitches = readFrame(note, onset, contour, row, tuning);
    const croppedEdge = suppressEdgeOnsets && t - windowStart < 100;
    readings.push({ t, source: 'basic-pitch', croppedEdge,
      pitches: croppedEdge ? pitches.map((pitch) => ({ ...pitch, onset: 0 })) : pitches });
  }
  return readings;
}

function onsetVelocity(input, t, start) {
  const center = Math.round((t - start) * BASIC_PITCH.sampleRate / 1000);
  const radius = Math.round(.012 * BASIC_PITCH.sampleRate);
  const begin = Math.max(0, center - radius);
  const end = Math.min(input.length, center + radius);
  let energy = 0;
  for (let i = begin; i < end; i += 1) energy += input[i] ** 2;
  return Math.min(1, Math.sqrt(energy / Math.max(1, end - begin)) * 4);
}

export async function createBasicPitch(ort, model) {
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  return async (window, tuning) => {
    const input = modelInput(window);
    const tensor = new ort.Tensor('float32', input, [1, input.length, 1]);
    const result = await session.run({ [INPUT]: tensor }, OUTPUTS);
    const [note, onset, contour] = OUTPUTS.map((name) => result[name].data);
    return decodeActivations({ note, onset, contour }, { ...window, tuning })
      .map((reading) => {
        const velocity = reading.pitches.length ? onsetVelocity(input, reading.t, window.windowStart) : 0;
        return { ...reading, pitches: reading.pitches.map((pitch) => ({ ...pitch, velocity })) };
      });
  };
}
