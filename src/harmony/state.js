// What the screen shows about harmony and beat, folded from tracker events. Pure.
import { beatColor, harmonyColor } from './colors.js';
import { sameChord } from './theory.js';

export const BEAT_HISTORY = 16; // beats kept for the colour strip (four bars of 4/4)
export const CHANGE_HISTORY = 32; // confirmed chord changes kept, for "what comes next"
export const CONFIRM_BEATS = 2; // a new chord counts once it holds this many beats in a row (one-beat blips are ignored)
// …or once the tracker's 'chord' events hold it this long, so soft music with no clear beat still shows chords.
export const CONFIRM_SECONDS = 0.25;
const HOLD_GAP_SECONDS = 0.16; // tolerate one brief 100 ms unclear frame without wiping an in-progress hold
// …and when a sung note briefly spells a neighbour (C + sung A → Am for two frames), a chord that clearly wins the
// last VOTE_SECONDS (at least VOTE_MIN_FRAMES clear frames, more than any rival) is confirmed all the same.
export const VOTE_SECONDS = 0.8;
const VOTE_MIN_FRAMES = 5;

export const initialHarmony = Object.freeze({
  key: null, bpm: null, chord: null, beats: Object.freeze([]), count: 0,
  changes: Object.freeze([]), candidate: null, holding: null, recent: Object.freeze([]), pulsedChangeId: 0,
});

const kindField = (chord) => (chord?.kind === 'dim' ? { kind: 'dim' } : {});

function newChange(state, candidate, key) {
  const current = state.changes.at(-1) ?? null;
  const change = {
    id: (current?.id ?? 0) + 1, time: candidate.time, root: candidate.root, quality: candidate.quality,
    ...kindField(candidate), label: candidate.label, color: harmonyColor(candidate.root, candidate.quality),
    key: key ?? state.key,
  };
  return [...state.changes, change].slice(-CHANGE_HISTORY);
}

/** The clear chord that wins the recent window by enough frames, dated from its first frame there, or null. */
function votedChord(recent, current) {
  const tally = new Map();
  for (const frame of recent) {
    const id = frame.root + ':' + frame.quality + ':' + (frame.kind ?? '');
    const entry = tally.get(id);
    tally.set(id, entry ? { ...entry, count: entry.count + 1 } : { frame, count: 1 });
  }
  const ranked = [...tally.values()].sort((a, b) => b.count - a.count);
  const [best, rival] = ranked;
  if (!best || best.count < VOTE_MIN_FRAMES || (rival && rival.count >= best.count)) return null;
  return sameChord(best.frame, current) ? null : best.frame;
}

/** A 'chord' event (about ten a second): a clear chord that holds CONFIRM_SECONDS, or wins the recent vote, becomes a change. */
function holdChord(state, event) {
  const chord = event.chord?.isClear ? event.chord : null;
  const recent = [
    ...(state.recent ?? []).filter((frame) => frame.time > event.time - VOTE_SECONDS),
    ...(chord ? [{ root: chord.root, quality: chord.quality, ...kindField(chord), label: chord.label, time: event.time }] : []),
  ];
  const held = holdRun({ ...state, recent }, event, chord);
  if (held.changes !== state.changes) return { ...held, recent: [] };
  const voted = votedChord(recent, state.changes.at(-1) ?? null);
  if (!voted) return held;
  return { ...held, changes: newChange(state, voted, state.key), holding: null, candidate: null, recent: [] };
}

/** The consecutive-hold rule: one clear chord for CONFIRM_SECONDS, bridging a single unclear frame. */
function holdRun(state, event, chord) {
  const current = state.changes.at(-1) ?? null;
  if (!chord) {
    const canBridge = state.holding && !state.holding.missed && event.time - state.holding.lastTime <= HOLD_GAP_SECONDS;
    return { ...state, holding: canBridge ? { ...state.holding, missed: 1 } : null };
  }
  if (sameChord(chord, current)) return { ...state, holding: null };
  const holding = sameChord(chord, state.holding)
    ? { ...state.holding, lastTime: event.time, missed: 0 }
    : { root: chord.root, quality: chord.quality, ...kindField(chord), label: chord.label, time: event.time, lastTime: event.time, missed: 0 };
  if (event.time - holding.time < CONFIRM_SECONDS - 1e-6) return { ...state, holding };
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
    : { root: chord.root, quality: chord.quality, ...kindField(chord), label: chord.label, time: beat.prevTime ?? beat.time, beats: 1 };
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

const VISIBLE_FIELDS = Object.freeze(['key', 'bpm', 'chord', 'beats', 'changes', 'count']);

/** True when two states look the same on screen; about ten chord frames a second only move the bookkeeping. */
export const isSameHarmonyView = (a, b) => VISIBLE_FIELDS.every((field) => a[field] === b[field]);

/** New state after a batch of tracker events (the old state is left untouched). */
export const applyHarmonyEvents = (state, events) => events.reduce(step, state);
