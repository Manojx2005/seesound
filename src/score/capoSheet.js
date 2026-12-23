// The page as it is pressed with a capo on: the song keeps sounding as printed, so every note is written `capo` semitones lower.
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const LETTERS = 'CDEFGAB';
const OCTAVE = 12;
const LETTERS_PER_SEMITONE = 7 / OCTAVE;
const TREBLE_8_BASE = 23; // the base of a treble clef with an 8 below: written where it sounds
const LOW_E = Object.freeze({ sounding: 40, written: 52 }); // a guitar's lowest string, which a plain treble clef writes an octave up

const naturalOf = (diatonic) => OCTAVE * (Math.floor(diatonic / 7) + 1) + SEMITONES[((diatonic % 7) + 7) % 7];

/** The pitch a note has on the page. */
export const writtenPitch = ({ diatonic, alter }) => naturalOf(diatonic) + alter;

/** Writes a pitch on a line or space, or on the next one where that takes fewer sharps or flats. */
function writeAt(pitch, diatonic) {
  const [best] = [diatonic, diatonic - 1, diatonic + 1].map((at) => ({ at, alter: pitch - naturalOf(at) }))
    .sort((a, b) => Math.max(1, Math.abs(a.alter)) - Math.max(1, Math.abs(b.alter)) || Math.abs(a.at - diatonic) - Math.abs(b.at - diatonic));
  return { diatonic: best.at, letter: LETTERS[((best.at % 7) + 7) % 7], alter: best.alter };
}

/** How many letters down the whole part goes, so that it needs the fewest sharps and flats and its intervals stay as they were. */
function lettersDown(notes, capo) {
  const near = Math.round(capo * LETTERS_PER_SEMITONE);
  const signs = (down) => notes.reduce((sum, note) => sum + Math.abs(writtenPitch(note) - capo - naturalOf(note.diatonic - down)) ** 2, 0);
  return [near, near - 1, near + 1].filter((down) => down >= 0).reduce((best, down) => (signs(down) < signs(best) ? down : best));
}

/**
 * steps: as they sound without a capo. A note that would lie below the open strings goes up an octave. `shown` is the pitch
 * a note's colour is taken from: that of the shape, as chords have it.
 */
export function withCapo(steps, capo, { clefs }) {
  if (!capo) return steps;
  const notes = steps.flatMap((step) => step.notes);
  const lowest = Math.min(clefs[0].base === TREBLE_8_BASE ? LOW_E.sounding : LOW_E.written, ...notes.map(writtenPitch));
  const down = lettersDown(notes, capo);
  return steps.map((step) => {
    const moved = step.notes.map((note) => {
      const isLow = writtenPitch(note) - capo < lowest;
      const written = writeAt(writtenPitch(note) - capo + (isLow ? OCTAVE : 0), note.diatonic - down + (isLow ? 7 : 0));
      return { ...note, ...written, midi: note.midi + (isLow ? OCTAVE : 0), shown: note.midi - capo };
    });
    return { ...step, notes: moved.filter(({ midi }, i) => moved.findIndex((other) => other.midi === midi) === i) };
  });
}
