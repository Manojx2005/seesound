// How far below its written notes an instrument sounds. A printed page does not say, so it is guessed from the part's name and can be changed.
import { writtenPitch } from './capoSheet.js';

const TREBLE = 30; // the base of a plain treble clef: one with an 8 below already says it

export const SOUNDS_AS = Object.freeze([
  { id: 'written', shift: 0 },
  { id: 'bassOctave', shift: -12, names: /contrabass|double ?bass|bass guitar|electric bass|コントラバス|ベース/i },
  { id: 'octave', shift: -12, names: /guitar|ギター|\bgtr/i },
  { id: 'bFlat', shift: -2, names: /trumpet|cornet|clarinet|soprano sax|トランペット|クラリネット|コルネット|ソプラノサックス/i },
  { id: 'tenorSax', shift: -14, names: /tenor sax|テナーサックス/i },
  { id: 'eFlat', shift: -9, names: /alto sax|アルトサックス/i },
  { id: 'f', shift: -7, names: /french horn|horn in f|\bhorn|english horn|cor anglais|ホルン/i },
]);

const OCTAVE_LOWER = SOUNDS_AS.find(({ id }) => id === 'octave');
const BASS_OCTAVE = SOUNDS_AS.find(({ id }) => id === 'bassOctave');
const BASS_LOWEST = 40; // as written
const BASS_NAME = /^\s*((electric|acoustic|double|string|e\.?) ?)?bass( guitar)?\.?\s*\d*\s*$|ベース|コントラバス/i;
const VIOLIN_LOWEST = 55;
const GUITAR_LOWEST = 50; // as written, with the lowest string tuned down to D
const OTHER_KEYS = /\bin (a|c|d|e|g)\b|bass clarinet|バスクラリネット/i;

/** One plain treble staff that goes below a violin's lowest string, but not below a guitar's, is a guitar's. */
function looksLikeGuitar({ clefs, steps = [] }) {
  const lowest = steps.reduce((least, { notes }) => Math.min(least, ...notes.map(({ midi }) => midi)), Infinity);
  return clefs.length === 1 && clefs[0].base === TREBLE && lowest < VIOLIN_LOWEST && lowest >= GUITAR_LOWEST;
}

/** Whether the notes already sound as their instrument does: the file said so, or its notes were moved when it was read. */
const isSettled = ({ isExact, steps = [] }) => Boolean(isExact) || steps.some(({ notes }) => notes.some((note) => note.midi !== writtenPitch(note)));

/** A guitarist reads a plain treble staff an octave above what sounds. A page for a trumpet or saxophone is left to its player. */
function isForGuitar({ name, clefs, steps = [] }) {
  const isOther = SOUNDS_AS.some(({ id, names }) => id !== 'octave' && names?.test(name ?? ''));
  return !isOther && clefs.length === 1 && clefs[0].base === TREBLE && !OTHER_KEYS.test(name ?? '') && steps.every(({ notes }) => notes.every(({ midi }) => midi >= GUITAR_LOWEST));
}

/** Bass music is written an octave above what sounds too. A page that names another instrument, or goes lower than a bass is written, is taken at its word. */
function isForBass({ name, clefs, steps = [] }) {
  return clefs.length === 1 && clefs[0].sign === 'F' && (!name || BASS_NAME.test(name)) && steps.every(({ notes }) => notes.every(({ midi }) => midi >= BASS_LOWEST));
}

/**
 * How a part sounds, or null when its file says it. instrument: what the player reads the page for. isPrinted: read from its
 * looks alone; a file that does not name a transposing instrument's key is taken at its word, but for a guitar or a bass.
 */
export function guessSound(part, { instrument = null, isPrinted = true } = {}) {
  if (isSettled(part)) return null;
  const sound = isPrinted ? guessByName(part) : null;
  if ((sound?.id ?? 'written') !== 'written') return sound;
  if (instrument === 'guitar' && isForGuitar(part)) return OCTAVE_LOWER;
  return ['bass', 'doubleBass'].includes(instrument) && isForBass(part) ? BASS_OCTAVE : sound;
}

function guessByName(part) {
  const { name, clefs } = part;
  if (!name && looksLikeGuitar(part)) return OCTAVE_LOWER;
  if (!name || OTHER_KEYS.test(name)) return SOUNDS_AS[0];
  const found = SOUNDS_AS.find(({ names }) => names?.test(name)) ?? SOUNDS_AS[0];
  return found.id === 'octave' && clefs[0]?.base !== TREBLE ? SOUNDS_AS[0] : found;
}

/** Whether a part could be a guitar's or ukulele's, played with a capo: one treble staff, not of a wind instrument or a bass. */
export const canHaveCapo = ({ clefs }, soundId) => clefs.length === 1 && clefs[0].sign === 'G' && [null, 'written', 'octave'].includes(soundId);

export function shiftSteps(steps, shift) {
  if (!shift) return steps;
  return steps.map((step) => ({ ...step, notes: step.notes.map((note) => ({ ...note, midi: note.midi + shift })) }));
}
