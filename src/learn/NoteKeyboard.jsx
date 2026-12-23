import { PITCH_NAMES } from '../harmony/chroma.js';
import { chordStyle } from '../harmony/ink.js';
import { setNoteColor } from '../harmony/palette.js';
import { chordPitches } from '../harmony/theory.js';
import { usePalette } from '../hooks/usePalette.js';
import { t } from '../ui/i18n/index.js';

const WHITE_KEYS = 7;
const BLACK_AT = { 1: 1, 3: 2, 6: 4, 8: 5, 10: 6 }; // a black key sits on the line after this many white keys

/** One octave of a piano in the notes' own colours; the notes sounding now carry a dot. A press on a key opens the colour picker. */
export function NoteKeyboard({ chord, label }) {
  const palette = usePalette();
  const sounding = new Set(chord ? chordPitches(chord) : []);
  return (
    <ol className="note-keyboard" aria-label={label}>
      {PITCH_NAMES.map((name, pitch) => {
        const at = BLACK_AT[pitch];
        return (
          <li key={name} className={`${at ? 'is-black' : ''}${sounding.has(pitch) ? ' is-sounding' : ''}`}
            style={{ ...chordStyle(palette[pitch]), ...(at && { left: `${(100 * at) / WHITE_KEYS}%` }) }}>
            <span className={at ? 'sr-only' : undefined}>{name}</span>
            <input type="color" value={palette[pitch]} aria-label={t('colours.of', { note: name })} onChange={(event) => setNoteColor(pitch, event.target.value)} />
          </li>
        );
      })}
    </ol>
  );
}
