// Joins the systems of all pages into one score, in the shape readScore gives.
import { placeByName } from './placeParts.js';
import { timeSystem, usualLength } from './timing.js';

const LETTERS = 'CDEFGAB';
const IS_NAME = /^[^\p{Cc}\p{Co}]*\p{L}{2}[^\p{Cc}\p{Co}]*$/u; // not a bar number, nor text in a font without letters
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];

/** systems: from readPage, of every page in order. Returns the parts, which share their bars and beats. */
export function joinSystems(systems) {
  const placed = placeByName(systems.map(({ parts }) => parts));
  let meter = null;
  const timed = placed.map((parts) => {
    const bars = timeSystem(parts, meter);
    meter = bars.at(-1).meter;
    return bars;
  });
  const { measures, startOf } = measuresOf(timed);
  return (placed[0] ?? []).map((_, index) => joinPart(placed.map((parts) => parts[index]), { measures, startOf, timed }));
}

/** The bars of the whole piece. startOf(system, bar): { measure, beat }. */
function measuresOf(timed) {
  const usual = usualLength(timed.flat());
  const measures = [{ beat: 0, label: '1' }];
  const starts = timed.map(() => []);
  let beat = 0;
  let isOpen = true; // the last measure has nothing in it yet
  timed.forEach((bars, system) => bars.forEach(({ x, length, hasRest, moments, meter }, bar) => {
    starts[system][bar] = { measure: measures.length - 1, beat };
    // A line before the first note only begins a repeat; the space after the last line is no bar.
    if (!moments.length && !(hasRest && x < Infinity)) return;
    beat += length || meter || usual;
    isOpen = false;
    if (x < Infinity) { measures.push({ beat, label: String(measures.length + 1) }); isOpen = true; }
  }));
  if (isOpen && measures.length > 1) measures.pop();
  return { measures, startOf: (system, bar) => starts[system][bar] };
}

/** Where the moment stands that a name is written over: the note it begins with, or a little after it. */
function beatUnder(x, bars, startOf) {
  const moments = bars.flatMap((bar, index) => bar.moments.map((moment) => ({ x: moment.x, beat: startOf(index).beat + moment.beat })));
  return moments.find((moment, i) => x < (moment.x + (moments[i + 1]?.x ?? Infinity)) / 2)?.beat ?? null;
}

function joinPart(lines, { measures, startOf, timed }) {
  const steps = [];
  const chords = [];
  let waiting = []; // notes a line break holds over
  lines.forEach((line, system) => {
    if (!line) return;
    const { columns, held, cut, names = [] } = line;
    const at = (bar) => startOf(system, bar);
    for (const { x, chord } of names) {
      const beat = beatUnder(x, timed[system], at);
      if (beat !== null) chords.push({ beat, chord });
    }
    const heldNotes = new Map(held.map(([from, to]) => [to, from]));
    columns.forEach((column, i) => {
      const notes = [];
      for (const head of column.notes) {
        if (head.isSmall) continue;
        const from = heldNotes.get(head) ?? (i === 0 && cut.end.includes(head) ? waiting.find((note) => note.diatonic === head.diatonic && note.staffIndex === head.staffIndex) : null);
        if (from && !head.isMarked) head.alter = from.alter;
        if (from?.written && from.alter === head.alter) { from.written.beats += head.beats; head.written = from.written; continue; }
        const letter = ((head.diatonic % 7) + 7) % 7;
        const note = { midi: 12 * (Math.floor(head.diatonic / 7) + 1 + head.octave) + SEMITONES[letter] + head.alter, diatonic: head.diatonic, letter: LETTERS[letter], alter: head.alter, staff: head.staffIndex, beats: head.beats, ...(head.place ? { place: head.place } : {}) };
        head.written = note;
        if (!notes.some(({ midi }) => midi === note.midi)) notes.push(note);
      }
      if (notes.length) steps.push({ beat: at(column.bar).beat + column.beat, measure: at(column.bar).measure, notes });
    });
    waiting = cut.start;
  });
  const own = lines.filter(Boolean);
  return { name: own.map(({ label }) => label).find((label) => IS_NAME.test(label)) ?? null, clefs: own[0]?.clefs ?? [], measures, steps, chords };
}
