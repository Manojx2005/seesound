// Music written for something else, as another instrument can play it: one note at a time, in the octave where its hand lies best.
import { playsLine, STRINGED } from '../learn/instruments.js';
import { placeNotes } from '../learn/shapes.js';

const OCTAVES = [0, -12, 12, -24, 24, -36, 36];
const STAY = 0.5; // the page's own octave is kept unless another is clearly easier
const NOT_PLAYABLE = 10;
const HIGH = 1 / 3; // for every semitone past the first position

const mod12 = (n) => ((n % 12) + 12) % 12;

/** How hard a note is: nothing in first position, more the higher the hand has to go, most where there is none. */
function effort(midi, { tuning, last, span }) {
  const steps = Math.min(...tuning.map((open) => midi - open).filter((above) => above >= 0 && above <= last));
  return steps === Infinity ? NOT_PLAYABLE : Math.max(0, steps - span) * HIGH;
}

function octaveFor(steps, instrument) {
  const midis = steps.flatMap(({ notes }) => notes.map(({ midi }) => midi));
  const cost = (by) => midis.reduce((sum, midi) => sum + effort(midi + by, instrument), 0) / midis.length + (by ? STAY : 0);
  return OCTAVES.reduce((best, by) => (cost(by) < cost(best) ? by : best));
}

const topOf = (notes) => notes.reduce((top, note) => (note.midi > top.midi ? note : top));

/** The chords of a song on an instrument that strums none: the root of each, on its lowest string. */
function rootsOf(steps, { tuning }) {
  const lowest = Math.min(...tuning);
  return steps.map((step) => {
    const [root] = step.notes;
    const midi = lowest + mod12(root.midi - lowest);
    return { ...step, notes: [{ ...root, midi, diatonic: root.diatonic + 7 * (midi - root.midi) / 12 }] };
  });
}

const moved = (steps, by) => (by ? steps.map((step) => ({ ...step, notes: step.notes.map((note) => ({ ...note, midi: note.midi + by })) })) : steps);
/** Whether a part was written for the instrument: it says so, or it names nobody, is in the instrument's clef and can be played as it stands. */
function isOwnPart(steps, { instrument, name, clefs }) {
  const { isPart, clef } = STRINGED[instrument];
  if (name) return isPart.test(name);
  return clefs.length === 1 && clefs[0].sign === clef && steps.every(({ notes }) => placeNotes(notes.map(({ midi }) => midi), instrument));
}

/**
 * { steps, by }: what the instrument plays of a part's steps, and how many semitones it was moved. A part written for the
 * instrument stays as it is, and so does everything for a guitar or a piano. isSettled: the player chose how the page sounds.
 */
export function fitSteps(steps, { instrument, name = null, clefs = [], isSong = false, isSettled = false }) {
  const strings = STRINGED[instrument];
  if (!strings || instrument === 'guitar' || !steps.length) return { steps, by: 0 };
  if (isSong) return { steps: playsLine(instrument) ? rootsOf(steps, strings) : steps, by: 0 };
  if (isOwnPart(steps, { instrument, name, clefs })) return { steps, by: 0 };
  const line = steps.map((step) => (step.notes.length > 1 ? { ...step, notes: [topOf(step.notes)] } : step));
  const by = isSettled ? 0 : octaveFor(line, strings);
  return { steps: moved(line, by), by };
}
