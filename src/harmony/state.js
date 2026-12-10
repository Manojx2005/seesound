// What the screen shows about harmony and beat, folded from tracker events. Pure.
import { beatColor } from './colors.js';

export const BEAT_HISTORY = 16; // beats kept for the colour strip (four bars of 4/4)

export const initialHarmony = Object.freeze({ key: null, bpm: null, chord: null, beats: Object.freeze([]), count: 0 });

function step(state, event) {
  if (event.type === 'tick') return { ...state, key: event.key, bpm: event.bpm, chord: event.chord };
  if (event.type !== 'beat') return state;
  const count = state.count + 1;
  const { time, chord, key, bpm, flashAt } = event;
  const beat = { id: count, time, chord, key, bpm, color: beatColor(event), ...(flashAt === undefined ? {} : { flashAt }) };
  return { ...state, key: key ?? state.key, bpm, beats: [...state.beats, beat].slice(-BEAT_HISTORY), count };
}

/** New state after a batch of tracker events (the old state is left untouched). */
export const applyHarmonyEvents = (state, events) => events.reduce(step, state);
