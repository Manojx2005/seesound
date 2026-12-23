// How a written note is named for the player: its letter and its syllable. No octave number, which says nothing to most people.
import { noteColor } from '../harmony/palette.js';
import { inkOn } from '../harmony/ink.js';
import { spellNote } from '../sound/notes/spelling.js';
import { t } from '../ui/i18n/index.js';

const LETTERS = 'CDEFGAB';
const accidental = (alter) => (alter < 0 ? '♭' : '♯').repeat(Math.abs(alter));
const pitchClass = (midi) => ((midi % 12) + 12) % 12;

export const letterOf = ({ letter, alter }) => letter + accidental(alter);
export const syllableOf = ({ letter, alter }) => t('score.syllables').split(' ')[LETTERS.indexOf(letter)] + accidental(alter);
/** The same for a note that was heard, for a message: { letter, solfege }. */
export function heardNames(midi) {
  const { letter, fixedDo } = spellNote(midi);
  const withoutOctave = (name) => name.replace(/-?\d+$/, '');
  return { letter: withoutOctave(letter), solfege: withoutOctave(fixedDo) };
}
export const colourOf = (note) => noteColor(pitchClass(note.shown ?? note.midi));
/** A note's colour, and the ink that can be read on it. */
export const colourStyle = (note) => ({ '--c': colourOf(note), '--on-c': inkOn(colourOf(note)) });
