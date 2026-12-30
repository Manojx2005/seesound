// A sheet someone writes in the app. Pure: no React, no storage.
//
// draft: { title, beatsPerBar, clef: 'G' | 'F', items: [{ beats, notes: [{ diatonic, alter }] }] }; no notes: a rest.
// Bars are not kept: they follow from the lengths, so a note put in the middle moves everything after it along.
import { clefBase } from '../musicxml.js';

const LETTERS = 'CDEFGAB';
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const FLATS = Object.freeze({ 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 }); // black key → the letter above it
const SLACK = 1e-6;

export const CLEF_LINES = Object.freeze({ G: 2, F: 4 });
export const LENGTHS = Object.freeze([4, 2, 1, 0.5, 0.25]);
export const METRES = Object.freeze([2, 3, 4]);
export const MOST_ITEMS = 2000;
const WRITABLE = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.125]; // lengths one note head can show
export const LOWEST = 24;
export const HIGHEST = 96;

export const emptyDraft = (title, clef = 'G') => ({ title, beatsPerBar: 4, clef, items: [] });

/** diatonic 28 is middle C, MIDI 60. */
export const midiOf = ({ diatonic, alter }) => 12 * (Math.floor(diatonic / 7) + 1) + SEMITONES[diatonic % 7] + alter;
export const letterAt = (diatonic) => LETTERS[diatonic % 7];

/** A key as a written note: a black one is a sharp, or with isFlat a flat. */
export function noteOf(midi, isFlat = false) {
  const octave = Math.floor(midi / 12) - 1;
  const pitch = midi % 12;
  const white = SEMITONES.indexOf(pitch);
  if (white >= 0) return { diatonic: octave * 7 + white, alter: 0 };
  return isFlat ? { diatonic: octave * 7 + FLATS[pitch], alter: -1 } : { diatonic: octave * 7 + FLATS[pitch] - 1, alter: 1 };
}

/** The same note under its other name, where it has one. */
export const respelt = (note, isFlat) => (note.alter === 0 ? note : noteOf(midiOf(note), isFlat));

/**
 * What is on the page: [{ item (its index), bar, at (beats from the bar's start), beats, notes, isEnd, isStart }]. A note that
 * reaches over a bar line, or has a length no single note shows, is several pieces tied together.
 */
export function piecesOf({ items, beatsPerBar }) {
  const pieces = [];
  let beat = 0;
  items.forEach(({ beats, notes }, item) => {
    let left = beats;
    let isEnd = false;
    while (left > SLACK) {
      const bar = Math.floor((beat + SLACK) / beatsPerBar);
      const at = beat - bar * beatsPerBar;
      const room = Math.min(left, beatsPerBar - at);
      const length = WRITABLE.find((value) => value <= room + SLACK) ?? room;
      left -= length;
      beat += length;
      const isTied = notes.length > 0;
      pieces.push({ item, bar, at, beats: length, notes, isEnd: isTied && isEnd, isStart: isTied && left > SLACK });
      isEnd = true;
    }
  });
  return pieces;
}

const barCount = ({ items, beatsPerBar }) => Math.max(1, Math.ceil(items.reduce((sum, { beats }) => sum + beats, 0) / beatsPerBar - SLACK));

/** The sheet in the shape practice reads (readScore.js). */
export function scoreOf(draft) {
  const { title, beatsPerBar, clef, items } = draft;
  let beat = 0;
  const steps = items.flatMap(({ beats, notes }) => {
    const at = beat;
    beat += beats;
    if (!notes.length) return [];
    return [{ beat: at, measure: Math.floor((at + SLACK) / beatsPerBar), notes: notes.map((note) => ({ ...note, midi: midiOf(note), letter: letterAt(note.diatonic), staff: 0, beats })) }];
  });
  const measures = Array.from({ length: barCount(draft) }, (_, i) => ({ beat: i * beatsPerBar, label: String(i + 1) }));
  return { title, isPrinted: false, parts: [{ name: null, clefs: [{ sign: clef, base: clefBase(clef) }], measures, steps }] };
}

// Editing. state: { draft, at, isOn, past }. at: the item that is chosen (isOn), or the one new notes are put before.

export const startEditing = (draft) => ({ draft, at: draft.items.length, isOn: false, past: [] });
const MOST_UNDO = 200;

/** A change of the music, which can be taken back. */
function change(state, items, at, isOn) {
  const { draft, past } = state;
  return { draft: { ...draft, items }, at, isOn, past: [...past, { draft, at: state.at, isOn: state.isOn }].slice(-MOST_UNDO) };
}

const replace = (items, at, item) => items.map((old, i) => (i === at ? item : old));
const isSame = (a) => (b) => midiOf(a) === midiOf(b);

const ACTIONS = {
  /** A key was pressed. isTogether: it joins the note chosen or written last, or leaves it when it is there already. */
  note(state, { note, beats, isTogether }) {
    const { draft: { items }, at, isOn } = state;
    const target = isOn ? at : at - 1;
    if (isTogether && items[target]?.notes.length) {
      const { notes } = items[target];
      const rest = notes.filter((other) => !isSame(note)(other));
      if (!rest.length) return state;
      const next = rest.length < notes.length ? rest : [...notes, note].sort((a, b) => midiOf(a) - midiOf(b));
      return change(state, replace(items, target, { ...items[target], notes: next }), at, isOn);
    }
    if (isOn) return change(state, replace(items, at, { ...items[at], notes: [note] }), at, true);
    if (items.length >= MOST_ITEMS) return state;
    return change(state, items.toSpliced(at, 0, { beats, notes: [note] }), at + 1, false);
  },
  rest(state, { beats }) {
    const { draft: { items }, at, isOn } = state;
    if (isOn) return change(state, replace(items, at, { ...items[at], notes: [] }), at, true);
    if (items.length >= MOST_ITEMS) return state;
    return change(state, items.toSpliced(at, 0, { beats, notes: [] }), at + 1, false);
  },
  beats(state, { beats }) {
    const { draft: { items }, at, isOn } = state;
    return isOn && items[at].beats !== beats ? change(state, replace(items, at, { ...items[at], beats }), at, true) : state;
  },
  spell(state, { isFlat }) {
    const { draft: { items }, at, isOn } = state;
    return isOn && items[at].notes.some(({ alter }) => alter) ? change(state, replace(items, at, { ...items[at], notes: items[at].notes.map((note) => respelt(note, isFlat)) }), at, true) : state;
  },
  /** The note chosen, or the one before the place for new ones. */
  remove(state) {
    const { draft: { items }, at, isOn } = state;
    const target = isOn ? at : at - 1;
    return items[target] ? change(state, items.toSpliced(target, 1), target, false) : state;
  },
  undo(state) {
    const last = state.past.at(-1);
    return last ? { ...last, draft: { ...last.draft, title: state.draft.title }, past: state.past.slice(0, -1) } : state;
  },
  choose: (state, { at }) => ({ ...state, at, isOn: true }),
  place: (state, { at }) => ({ ...state, at, isOn: false }),
  /** One step to the left or right: from a gap to the note beside it, and on to the next gap. */
  move(state, { by }) {
    const { draft: { items }, at, isOn } = state;
    if (isOn) return { ...state, at: by > 0 ? at + 1 : at, isOn: false };
    const next = by > 0 ? at : at - 1;
    return items[next] ? { ...state, at: next, isOn: true } : state;
  },
  title: (state, { title }) => ({ ...state, draft: { ...state.draft, title } }),
  metre: (state, { beatsPerBar }) => ({ ...change(state, state.draft.items, state.at, state.isOn), draft: { ...state.draft, beatsPerBar } }),
  clef: (state, { clef }) => ({ ...change(state, state.draft.items, state.at, state.isOn), draft: { ...state.draft, clef } }),
};

export const edit = (state, action) => ACTIONS[action.type](state, action);
