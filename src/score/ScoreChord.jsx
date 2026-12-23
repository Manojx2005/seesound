import { shortName } from '../harmony/theory.js';
import { ChordDiagram } from '../learn/ChordDiagram.jsx';
import { t } from '../ui/i18n/index.js';

/** The chord that goes with the notes to play now, how to hold it, and where in it those notes are. A fixed size, so nothing moves when it changes. */
export function ScoreChord({ chord, musicalKey, instrument, marks, isNamed = false }) {
  const name = chord ? shortName(chord, { key: musicalKey }) : '';
  return (
    <section className="score-chord" aria-label={t(isNamed ? 'score.chordNamed' : 'score.chord')}>
      <strong className="score-chord-name" data-long={name.length > 2}>{name}</strong>
      <ChordDiagram chord={chord} instrument={instrument} size="small" marks={marks} />
    </section>
  );
}
