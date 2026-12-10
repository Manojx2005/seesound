import { spellNote } from './spelling.js';
import { BASIC_PITCH_FRAME_MS } from './transcriber.js';

const SPECTRAL = Object.freeze({ on: .5, attack: .55, off: .26, minMs: 50, repeatMs: 100,
  releaseRatio: 0, onsetOffsetMs: 0 });
// Calibrated against known note events. The model anticipates attacks by about
// one hop, and a fixed release floor often keeps counting the decaying tail.
const MODEL = Object.freeze({ on: .8, attack: .6, off: .26, minMs: 35, repeatMs: 90,
  releaseRatio: .72, onsetOffsetMs: BASIC_PITCH_FRAME_MS });
const HOLD_MS = 60;
const MAX_MISSING_WINDOW_MS = 1200;
const unit = (value) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

function begin(pitch, t, key, id, direction, rules) {
  const { midi } = pitch;
  return {
    event: {
      id: 'n' + id, t0: t + rules.onsetOffsetMs, t1: null, midi, cents: Number.isFinite(pitch.cents) ? pitch.cents : 0,
      pitchClass: midi % 12, octave: Math.floor(midi / 12) - 1, name: spellNote(midi, key, direction),
      velocity: unit(pitch.velocity), instrument: null, conf: unit(pitch.activation),
    },
    startedAt: t, minMs: rules.minMs, missingAt: null, onsetHigh: pitch.onset >= rules.attack, confirmed: false,
  };
}

function advance(active, pitch, t, rules) {
  const release = Math.max(rules.off, rules.releaseRatio * active.event.conf);
  const sounding = pitch && pitch.activation >= release;
  const missingAt = sounding ? null : active.missingAt ?? t;
  const confirmed = active.confirmed || (sounding && t - active.startedAt >= active.minMs);
  let event = active.event;
  if (sounding) event = { ...event, conf: Math.max(event.conf, unit(pitch.activation)) };
  return { ...active, event, confirmed, missingAt, onsetHigh: Boolean(pitch && pitch.onset >= rules.attack) };
}

function pitchMap(pitches) {
  const byMidi = new Map();
  for (const pitch of pitches) {
    if (!Number.isInteger(pitch.midi) || pitch.midi < 0 || pitch.midi > 127 || !Number.isFinite(pitch.activation)) continue;
    const previous = byMidi.get(pitch.midi);
    if (!previous || pitch.activation > previous.activation) byMidi.set(pitch.midi, pitch);
  }
  return byMidi;
}

export function createNoteTracker(onComplete) {
  const tracks = new Map();
  let recent = [];
  let serial = 0;
  let lastT = -Infinity;
  let melodicMidi = null;

  function close(midi, track, time) {
    if (track.confirmed && time - track.event.t0 >= track.minMs) {
      const completed = { ...track.event, t1: time };
      recent.push(completed);
      onComplete?.(completed);
    }
    tracks.delete(midi);
  }

  function step({ t, pitches, source, croppedEdge }, key) {
    if (!Number.isFinite(t) || t <= lastT) return;
    const rules = source === 'basic-pitch' ? MODEL : SPECTRAL;
    const current = pitchMap(pitches);
    for (const [midi, track] of tracks) {
      const pitch = current.get(midi);
      if (t - lastT > HOLD_MS) {
        // A missing model window provides no evidence that a still-sustained pitch stopped.
        const heldAcrossGap = t - lastT <= MAX_MISSING_WINDOW_MS && track.confirmed && track.missingAt === null
          && pitch?.activation >= SPECTRAL.on && pitch.onset < rules.attack;
        if (!heldAcrossGap) {
          close(midi, track, track.missingAt ?? lastT);
          continue;
        }
      }
      const repeated = pitch?.onset >= rules.attack && pitch.activation >= rules.off
        && !track.onsetHigh && t - track.startedAt >= rules.repeatMs;
      if (repeated) {
        close(midi, track, track.missingAt ?? t + rules.onsetOffsetMs);
      } else {
        const next = advance(track, pitch, t, rules);
        if (next.missingAt !== null && t - next.missingAt >= HOLD_MS) close(midi, next, next.missingAt);
        else tracks.set(midi, next);
      }
    }
    const startLevel = croppedEdge || t - lastT > HOLD_MS ? SPECTRAL.on : rules.on;
    const starting = [...current.values()].filter((pitch) => !tracks.has(pitch.midi)
      && (pitch.activation >= startLevel || pitch.onset >= rules.attack && pitch.activation >= rules.off));
    const dominant = starting.reduce((best, pitch) => !best || pitch.activation > best.activation ? pitch : best, null);
    const direction = dominant && melodicMidi !== null ? Math.sign(dominant.midi - melodicMidi) : 0;
    for (const pitch of starting) tracks.set(pitch.midi, begin(pitch, t, key, ++serial, direction, rules));
    if (dominant) melodicMidi = dominant.midi;
    lastT = t;
  }

  function consume(frames, key) {
    for (const reading of frames) step(reading, key);
    // The visual roll spans ten seconds, with extra history for late inference.
    recent = recent.filter(({ t1 }) => t1 >= lastT - 12000);
  }

  function finish(t) {
    for (const [midi, track] of tracks) close(midi, track, Math.min(t, track.missingAt ?? t));
  }

  function snapshot(t, historyMs = 1000) {
    const active = [...tracks.values()].filter((track) => track.confirmed).map((track) => track.event);
    return [...recent, ...active].filter((event) =>
      event.t0 <= t && (event.t1 === null || event.t1 >= t - historyMs))
      .map((event) => event.t1 > t ? { ...event, t1: null } : event)
      .sort((a, b) => a.t0 - b.t0 || a.midi - b.midi);
  }

  return { consume, snapshot, finish };
}
