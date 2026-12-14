// What the screen shows about harmony and beat, folded from tracker events. Pure.
import { beatColor, harmonyColor } from './colors.js';
import { sameChord } from './theory.js';

export const BEAT_HISTORY = 16; // beats kept for the colour strip (four bars of 4/4)
export const CHANGE_HISTORY = 32; // confirmed chord changes kept, for "what comes next"
export const CONFIRM_BEATS = 2; // a new chord counts once it holds this many beats in a row (one-beat blips are ignored)
// …or once the tracker's 'chord' events hold it this long, so soft music with no clear beat still shows chords.
export const CONFIRM_SECONDS = 0.35;

export const initialHarmony = Object.freeze({
  key: null, bpm: null, chord: null, beats: Object.freeze([]), count: 0,
  changes: Object.freeze([]), candidate: null, holding: null, pulsedChangeId: 0,
});

function newChange(state, candidate, key) {
  const current = state.changes.at(-1) ?? null;
  const change = {
    id: (current?.id ?? 0) + 1, time: candidate.time, root: candidate.root, quality: candidate.quality,
    label: candidate.label, color: harmonyColor(candidate.root, candidate.quality), key: key ?? state.key,
  };
  return [...state.changes, change].slice(-CHANGE_HISTORY);
}

/** A 'chord' event (about ten a second): a clear chord that holds CONFIRM_SECONDS becomes a change. */
function holdChord(state, event) {
  const chord = event.chord?.isClear ? event.chord : null;
  const current = state.changes.at(-1) ?? null;
  if (!chord || sameChord(chord, current)) return { ...state, holding: null };
  const holding = sameChord(chord, state.holding)
    ? state.holding
    : { root: chord.root, quality: chord.quality, label: chord.label, time: event.time };
  if (event.time - holding.time < CONFIRM_SECONDS) return { ...state, holding };
  return { ...state, changes: newChange(state, holding, state.key), holding: null, candidate: null };
}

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
  return { changes: newChange(state, candidate, beat.key), candidate: null, isChange: true };
}

function step(state, event) {
  if (event.type === 'chord') return holdChord(state, event);
  if (event.type === 'tick') return { ...state, key: event.key, bpm: event.bpm, chord: event.chord };
  if (event.type !== 'beat') return state;
  const count = state.count + 1;
  const { time, chord, key, bpm, flashAt } = event;
  const prevTime = state.beats.at(-1)?.time;
  const confirmed = confirmChord({ ...state, key: key ?? state.key }, { ...event, prevTime });
  // A change confirmed by holding (between beats) is shown on the next beat's pulse.
  const latestId = confirmed.changes.at(-1)?.id ?? 0;
  const isChange = confirmed.isChange || latestId !== state.pulsedChangeId;
  const beat = {
    id: count, time, chord, key, bpm, color: beatColor(event), isChange,
    ...(flashAt === undefined ? {} : { flashAt }),
  };
  return {
    ...state, key: key ?? state.key, bpm, beats: [...state.beats, beat].slice(-BEAT_HISTORY), count,
    changes: confirmed.changes, candidate: confirmed.candidate, pulsedChangeId: latestId,
  };
}

/** New state after a batch of tracker events (the old state is left untouched). */
export const applyHarmonyEvents = (state, events) => events.reduce(step, state);
