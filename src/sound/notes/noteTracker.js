import { spellNote } from './spelling.js';

const RULES = Object.freeze({ on: .5, attack: .55, off: .26, holdMs: 60, minMs: 50, repeatMs: 100 });
const MAX_MISSING_WINDOW_MS = 1200;
const unit = (value) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

function begin(pitch, t, key, id, direction) {
  const { midi } = pitch;
  return {
    event: {
      id: 'n' + id, t0: t, t1: null, midi, cents: Number.isFinite(pitch.cents) ? pitch.cents : 0,
      pitchClass: midi % 12, octave: Math.floor(midi / 12) - 1, name: spellNote(midi, key, direction),
      velocity: unit(pitch.velocity), instrument: null, conf: unit(pitch.activation),
    },
    missingAt: null, onsetHigh: pitch.onset >= RULES.attack, confirmed: false,
  };
}

function advance(active, pitch, t) {
  const sounding = pitch && pitch.activation >= RULES.off;
  const missingAt = sounding ? null : active.missingAt ?? t;
  const confirmed = active.confirmed || (sounding && t - active.event.t0 >= RULES.minMs);
  let event = active.event;
  if (sounding) event = { ...event, conf: Math.max(event.conf, unit(pitch.activation)) };
  return { ...active, event, confirmed, missingAt, onsetHigh: Boolean(sounding && pitch.onset >= RULES.attack) };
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

export function createNoteTracker() {
  const tracks = new Map();
  let recent = [];
  let serial = 0;
  let lastT = -Infinity;
  let melodicMidi = null;

  function close(midi, track, time) {
    if (track.confirmed && time - track.event.t0 >= RULES.minMs) recent.push({ ...track.event, t1: time });
    tracks.delete(midi);
  }

  function step({ t, pitches }, key) {
    if (!Number.isFinite(t) || t <= lastT) return;
    const current = pitchMap(pitches);
    for (const [midi, track] of tracks) {
      const pitch = current.get(midi);
      if (t - lastT > RULES.holdMs) {
        // A missing model window provides no evidence that a still-sustained pitch stopped.
        const heldAcrossGap = t - lastT <= MAX_MISSING_WINDOW_MS && track.confirmed && track.missingAt === null
          && pitch?.activation >= RULES.on && pitch.onset < RULES.attack;
        if (!heldAcrossGap) {
          close(midi, track, track.missingAt ?? lastT);
          continue;
        }
      }
      const repeated = pitch?.onset >= RULES.attack && !track.onsetHigh && t - track.event.t0 >= RULES.repeatMs;
      if (repeated) {
        close(midi, track, t);
      } else {
        const next = advance(track, pitch, t);
        if (next.missingAt !== null && t - next.missingAt >= RULES.holdMs) close(midi, next, next.missingAt);
        else tracks.set(midi, next);
      }
    }
    const starting = [...current.values()].filter((pitch) => !tracks.has(pitch.midi)
      && (pitch.activation >= RULES.on || pitch.onset >= RULES.attack && pitch.activation >= RULES.off));
    const dominant = starting.reduce((best, pitch) => !best || pitch.activation > best.activation ? pitch : best, null);
    const direction = dominant && melodicMidi !== null ? Math.sign(dominant.midi - melodicMidi) : 0;
    for (const pitch of starting) tracks.set(pitch.midi, begin(pitch, t, key, ++serial, direction));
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
