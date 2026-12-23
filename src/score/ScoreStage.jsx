import { memo } from 'react';
import { chordColor } from '../harmony/colors.js';
import { inkOn } from '../harmony/ink.js';
import { shortName } from '../harmony/theory.js';
import { ChordDiagram, NoteDiagram } from '../learn/ChordDiagram.jsx';
import { STRINGED } from '../learn/instruments.js';
import { placesOf } from '../learn/shapes.js';
import { t } from '../ui/i18n/index.js';
import { colourOf, colourStyle, letterOf, syllableOf } from './noteNames.js';
import { placeWords } from './placeWords.js';

const MANY = 3; // notes at once: their tiles are too narrow for the syllable

/** The notes to play now, low to high, with what a drawing needs of them. Null when the instrument cannot play them. */
function marksOf(notes, instrument, capo) {
  const places = STRINGED[instrument] ? placesOf(notes, capo, instrument) : notes.map(({ midi }) => ({ midi }));
  return places && notes.map((note, i) => ({ ...places[i], label: letterOf(note), color: colourOf(note) }));
}

const PlaceWords = ({ place, instrument }) => <p className="note-place">{placeWords(place, instrument).map((words) => <span key={words}>{words}</span>)}</p>;

const NotesToPlay = memo(function NotesToPlay({ step, heard, instrument, capo }) {
  const notes = step.notes.toSorted((a, b) => a.midi - b.midi);
  const marks = marksOf(notes, instrument, capo);
  return (
    <>
      <ul className="note-tiles" style={{ '--count': notes.length }}>
        {notes.map((note) => (
          <li key={note.midi} className="note-tile" data-heard={heard.includes(note.midi)} data-wide={note.alter !== 0} style={colourStyle(note)}>
            {letterOf(note)}
            {notes.length < MANY && <small>{syllableOf(note)}</small>}
            {STRINGED[instrument] && marks && notes.length === 1 && <PlaceWords place={marks[0]} instrument={instrument} />}
          </li>
        ))}
      </ul>
      <NoteDiagram marks={marks} instrument={instrument} />
    </>
  );
});

function ChordToPlay({ chord, musicalKey, instrument, isEasy, isNamed }) {
  const name = shortName(chord, { key: musicalKey });
  const colour = chordColor(chord);
  return (
    <>
      <div className="note-tiles" style={{ '--count': 1 }} aria-label={t(isNamed ? 'score.chordNamed' : 'score.chord')} role="group">
        <strong className="note-tile is-chord" data-long={name.length} style={{ '--c': colour, '--on-c': inkOn(colour) }}>{name}</strong>
      </div>
      <ChordDiagram chord={chord} instrument={instrument} isEasy={isEasy} />
    </>
  );
}

/** What to play now and how: the note and its place, or the chord and its shape. Never both, which contradict each other. */
export function ScoreStage({ step, chord, heard = [], practice, isEasy }) {
  const { musicalKey, instrument, capo, areNamed } = practice;
  return (
    <div className="score-now">
      {chord ? <ChordToPlay chord={chord} musicalKey={musicalKey} instrument={instrument} isEasy={isEasy} isNamed={areNamed} />
        : <NotesToPlay step={step} heard={heard} instrument={instrument} capo={capo} />}
    </div>
  );
}
