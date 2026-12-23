import { memo } from 'react';
import { noteColor } from '../harmony/palette.js';
import { usePalette } from '../hooks/usePalette.js';
import { t } from '../ui/i18n/index.js';
import { CLEFS, SPACE, clefHeight, stemsOf } from './staffLayout.js';

const BEHIND = 14; // columns kept on either side of the note being played: a long score stays light
const AHEAD = 40;
const HOLLOW_BEATS = 2;
const LINES = [0, 1, 2, 3, 4];
const FAR = 4000;

const Column = memo(function Column({ column, staves, top, bottom, state, label }) {
  usePalette();
  return (
    <g className="staff-column" data-state={state}>
      {column.bar !== null && <path className="staff-line" d={`M${column.bar} ${staves[0].y - 4 * SPACE}V${bottom}`} />}
      {label && <text className="staff-chord" x={column.x - 7} y={top + 15} fill={label.color}>{label.name}</text>}
      {stemsOf(column, staves).map(({ x, from, to }) => <path key={x + ':' + from} className="staff-stem" d={`M${x} ${from}V${to}`} />)}
      {column.notes.map(({ midi, shown = midi, y, dx, alter, beats, ledgers }) => {
        const x = column.x + dx;
        const colour = noteColor(((shown % 12) + 12) % 12);
        const isHollow = beats >= HOLLOW_BEATS;
        return (
          <g key={midi}>
            {ledgers.map((line) => <path key={line} className="staff-ledger" d={`M${x - 12} ${line}h24`} />)}
            {alter !== 0 && <text className="staff-accidental" x={column.x - 11} y={y + 5} textAnchor="end">{(alter > 0 ? '♯' : '♭').repeat(Math.abs(alter))}</text>}
            <ellipse cx={x} cy={y} rx="7" ry="5.2" transform={`rotate(-20 ${x} ${y})`} fill={isHollow ? 'var(--bg)' : colour} stroke={isHollow ? colour : 'var(--ink)'} strokeWidth={isHollow ? 3 : 1} />
          </g>
        );
      })}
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
        {staves.map((staff) => (
          <g key={staff.index} className="staff-clef" transform={`translate(20 ${staff.y + clefHeight(staff)})`}>
            <path d={CLEFS[staff.sign].d} />
            {CLEFS[staff.sign].dots.map(([x, y]) => <circle key={x + ':' + y} cx={x} cy={y} r="2.2" />)}
          </g>
        ))}
      </svg>
    </div>
  );
}
