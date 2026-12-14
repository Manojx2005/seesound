// What the screen shows about harmony and beat, folded from tracker events. Pure.
import { beatColor, harmonyColor } from './colors.js';
import { sameChord } from './theory.js';

export const BEAT_HISTORY = 16; // beats kept for the colour strip (four bars of 4/4)
export const CHANGE_HISTORY = 32; // confirmed chord changes kept, for "what comes next"
export const CONFIRM_BEATS = 2; // a new chord counts once it holds this many beats in a row (one-beat blips are ignored)

export const initialHarmony = Object.freeze({
  key: null, bpm: null, chord: null, beats: Object.freeze([]), count: 0,
  changes: Object.freeze([]), candidate: null,
});

/**
 * Track the confirmed chord: a clear chord different from the current one becomes a change after
 * CONFIRM_BEATS beats. The change is dated from its first beat, so the timeline stays true.
 */
function confirmChord(state, beat) {
  const chord = beat.chord?.isClear ? beat.chord : null;
  const current = state.changes.at(-1) ?? null;
  if (!chord || sameChord(chord, current)) return { changes: state.changes, candidate: null, isChange: false };
  const candidate = sameChord(chord, state.candidate)
    ? { ...state.candidate, beats: state.candidate.beats + 1 }
    : { root: chord.root, quality: chord.quality, label: chord.label, time: beat.prevTime ?? beat.time, beats: 1 };
  if (candidate.beats < CONFIRM_BEATS) return { changes: state.changes, candidate, isChange: false };
  const change = {
    id: (current?.id ?? 0) + 1, time: candidate.time, root: candidate.root, quality: candidate.quality,
    label: candidate.label, color: harmonyColor(candidate.root, candidate.quality), key: beat.key ?? state.key,
  };
  return { changes: [...state.changes, change].slice(-CHANGE_HISTORY), candidate: null, isChange: true };
}

function step(state, event) {
  if (event.type === 'tick') return { ...state, key: event.key, bpm: event.bpm, chord: event.chord };
  if (event.type !== 'beat') return state;
  const count = state.count + 1;
  const { time, chord, key, bpm, flashAt } = event;
  const prevTime = state.beats.at(-1)?.time;
  const confirmed = confirmChord({ ...state, key: key ?? state.key }, { ...event, prevTime });
  const beat = {
    id: count, time, chord, key, bpm, color: beatColor(event), isChange: confirmed.isChange,
    ...(flashAt === undefined ? {} : { flashAt }),
  };
  return {
    ...state, key: key ?? state.key, bpm, beats: [...state.beats, beat].slice(-BEAT_HISTORY), count,
    changes: confirmed.changes, candidate: confirmed.candidate,
  };
}

/** New state after a batch of tracker events (the old state is left untouched). */
export const applyHarmonyEvents = (state, events) => events.reduce(step, state);
