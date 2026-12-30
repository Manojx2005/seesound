import { memo } from 'react';
import { usePalette } from '../hooks/usePalette.js';
import { t } from '../ui/i18n/index.js';
import { Clef, NoteHead, Stem } from './noteShapes.jsx';
import { SPACE, stemsOf } from './staffLayout.js';

const BEHIND = 14; // columns kept on either side of the note being played: a long score stays light
const AHEAD = 40;
const LINES = [0, 1, 2, 3, 4];
const FAR = 4000;

const Column = memo(function Column({ column, staves, top, bottom, state, label }) {
  usePalette();
  return (
    <g className="staff-column" data-state={state}>
      {column.bar !== null && <path className="staff-line" d={`M${column.bar} ${staves[0].y - 4 * SPACE}V${bottom}`} />}
      {label && <text className="staff-chord" x={column.x - 7} y={top + 15} fill={label.color}>{label.name}</text>}
      {stemsOf(column, staves).map((stem) => <Stem key={stem.x + ':' + stem.from} stem={stem} />)}
      {column.notes.map((note) => <NoteHead key={note.midi} x={column.x} note={note} />)}
      {state === 'missed' && <path className="staff-missed" d={`M${column.x - 6} ${bottom + 20}h12`} />}
    </g>
  );
});

function stateOf(i, index, missed) {
  if (i === index) return 'now';
  if (i > index) return 'next';
  return missed.includes(i) ? 'missed' : 'past';
}

/** The staff, sliding under a fixed place for the note to play now. labels: chord names above it, by column. */
export function StaffStrip({ layout, index, missed, labels }) {
  const { staves, columns, top, height, bottom } = layout;
  const box = `0 ${top} ${height} ${height}`; // square, so x and y share one scale and x can be given in % of its own width
  const first = Math.max(0, index - BEHIND);
  return (
    <div className="score-strip" role="img" aria-label={t('score.staff')} style={{ '--units': height }}>
      <svg className="staff-lines" viewBox={box} aria-hidden="true">
        {staves.map(({ index: id, y }) => LINES.map((line) => <path key={id + ':' + line} className="staff-line" d={`M-${FAR} ${y - line * SPACE}H${FAR}`} />))}
      </svg>
      <div className="score-strip-now" />
      <div className="staff-window"><svg className="staff-notes" viewBox={box} aria-hidden="true" style={{ '--x': `${-100 * columns[index].x / height}%` }}>
        {columns.slice(first, index + AHEAD).map((column, i) => (
          <Column key={first + i} column={column} staves={staves} top={top} bottom={bottom} label={labels.get(first + i)} state={stateOf(first + i, index, missed)} />
        ))}
      </svg></div>
      <svg viewBox={box} aria-hidden="true">
        {staves.map((staff) => <Clef key={staff.index} staff={staff} />)}
      </svg>
    </div>
  );
}
