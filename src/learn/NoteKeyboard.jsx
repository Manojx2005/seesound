import { PITCH_NAMES } from '../harmony/chroma.js';
import { harmonyColor } from '../harmony/colors.js';
import { chordStyle } from '../harmony/ink.js';
import { chordPitches } from '../harmony/theory.js';

const WHITE_KEYS = 7;
const BLACK_AT = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 }; // a black key sits on the line after this many white keys

/** One octave of a piano in the notes' own colours; the notes sounding now carry a dot. */
export function NoteKeyboard({ chord, label }) {
  const sounding = new Set(chord ? chordPitches(chord) : []);
  return (
    <ol className="note-keyboard" aria-label={label}>
      {PITCH_NAMES.map((name, pitch) => {
        const at = BLACK_AT[pitch];
        return (
          <li key={name} className={`${at ? 'is-black' : ''}${sounding.has(pitch) ? ' is-sounding' : ''}`}
            style={{ ...chordStyle(harmonyColor(pitch, 'major')), ...(at && { left: `${(100 * at) / WHITE_KEYS}%` }) }}>
            <span className={at ? 'sr-only' : undefined}>{name}</span>
          </li>
        );
      })}
    </ol>
  );
}
