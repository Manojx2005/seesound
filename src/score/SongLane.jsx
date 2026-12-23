import { memo } from 'react';
import { chordColor } from '../harmony/colors.js';
import { chordStyle } from '../harmony/ink.js';
import { shortName } from '../harmony/theory.js';
import { usePalette } from '../hooks/usePalette.js';
import { t } from '../ui/i18n/index.js';

const BEHIND = 6; // chords kept on either side: a long song stays light
const AHEAD = 14;

const Chord = memo(function Chord({ chord, musicalKey, at, state }) {
  usePalette();
  const name = shortName(chord, { key: musicalKey });
  return <li data-state={state} data-long={name.length > 2} style={{ '--at': at, ...chordStyle(chordColor(chord)) }}><span>{name}</span></li>;
});

function stateOf(i, index, missed) {
  if (i === index) return 'now';
  if (i > index) return 'next';
  return missed.includes(i) ? 'missed' : 'past';
}

/** The chords of a song without a sheet, sliding under a fixed place for the one to play now. */
export function SongLane({ chords, musicalKey, index, missed }) {
  const first = Math.max(0, index - BEHIND);
  return (
    <div className="song-lane" role="img" aria-label={t('score.song.lane')}>
      <ol style={{ '--index': index }} aria-hidden="true">
        {chords.slice(first, index + AHEAD).map(({ beat, chord }, i) => (
          <Chord key={beat} chord={chord} musicalKey={musicalKey} at={first + i} state={stateOf(first + i, index, missed)} />
        ))}
      </ol>
    </div>
  );
}
