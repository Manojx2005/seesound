// How far below its written notes an instrument sounds. A printed page does not say, so it is guessed from the part's name and can be changed.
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

const VIOLIN_LOWEST = 55;
const GUITAR_LOWEST = 50; // as written, with the lowest string tuned down to D
const OTHER_KEYS = /\bin (a|c|d|e|g)\b|bass clarinet|バスクラリネット/i;

/** One plain treble staff that goes below a violin's lowest string, but not below a guitar's, is a guitar's. */
function looksLikeGuitar({ clefs, steps = [] }) {
  const lowest = steps.reduce((least, { notes }) => Math.min(least, ...notes.map(({ midi }) => midi)), Infinity);
  return clefs.length === 1 && clefs[0].base === TREBLE && lowest < VIOLIN_LOWEST && lowest >= GUITAR_LOWEST;
}

export function guessSound(part) {
  const { name, clefs } = part;
  if (!name && looksLikeGuitar(part)) return SOUNDS_AS.find(({ id }) => id === 'octave');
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
