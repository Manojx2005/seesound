// Lightweight melody note estimation for the AR right-hand stage beam using the spectral fallback
// (no Basic Pitch ONNX model). Pure functions with hysteresis so the beam colour stays steady.
import { PITCH_NAMES } from '../harmony/chroma.js';
import { fallbackActivations } from '../sound/notes/fallback.js';
import { BASIC_PITCH_FRAME_MS } from '../sound/notes/transcriber.js';

export const MELODY = Object.freeze({
  everyMs: 150,
  windowSeconds: 0.35,
  minDurationMs: 220,
  lookbackMs: 110,
  minMidi: 55, // G3
  maxMidi: 84, // C6
  minActivation: 0.62,
  holdMs: 500,
  confirm: 2,
});

export const initialMelodyState = Object.freeze({
  current: null,
  candidatePc: null,
  streak: 0,
  lastSeenAt: -Infinity,
});

/** Converts a MIDI note number into pitch-class, octave and spelled label fields. */
export function noteFromMidi(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const spelled = PITCH_NAMES[pc];
  return {
    midi,
    pc,
    octave,
    letter: spelled[0],
    accidental: spelled.slice(1),
    name: `${spelled}${octave}`,
  };
}

/**
 * Estimates the prominent sung/lead melody note from a short mono audio window (~0.35 s)
 * using the spectral pitch fallback (no ML model). Picks the highest confident pitch in range.
 */
export function estimateMelody(samples, sampleRate, config = MELODY) {
  if (!samples || !sampleRate) return null;
  const durMs = (samples.length / sampleRate) * 1000;
  if (durMs < config.minDurationMs) return null;
  const commitStart = durMs - config.lookbackMs;
  const frames = fallbackActivations({
    audio: samples,
    sampleRate,
    windowStart: 0,
    commitStart,
    commitEnd: commitStart + BASIC_PITCH_FRAME_MS,
  });
  const pitches = frames[0]?.pitches ?? [];
  let highest = null;
  for (const pitch of pitches) {
    if (pitch.midi < config.minMidi || pitch.midi > config.maxMidi) continue;
    if (pitch.activation < config.minActivation) continue;
    if (!highest || pitch.midi > highest.midi) highest = pitch;
  }
  return highest ? noteFromMidi(highest.midi) : null;
}

/** Smooths raw melody estimates: requires `confirm` matching frames to switch, and holds across brief gaps. */
export function nextMelody(state = initialMelodyState, estimate, nowMs, config = MELODY) {
  const held = nowMs - state.lastSeenAt <= config.holdMs ? state.current : null;
  if (!estimate) {
    return { current: held, candidatePc: null, streak: 0, lastSeenAt: held ? state.lastSeenAt : -Infinity };
  }
  if (state.current?.midi === estimate.midi) {
    return { current: estimate, candidatePc: estimate.pc, streak: config.confirm, lastSeenAt: nowMs };
  }
  const streak = state.candidatePc === estimate.pc ? state.streak + 1 : 1;
  if (streak >= config.confirm) {
    return { current: estimate, candidatePc: estimate.pc, streak, lastSeenAt: nowMs };
  }
  return { current: held, candidatePc: estimate.pc, streak, lastSeenAt: held ? state.lastSeenAt : -Infinity };
}
