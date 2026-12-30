// The shapes music is written with, for the staff that is practised from and the one that is written on.
import { noteColor } from '../harmony/palette.js';
import { CLEFS, clefHeight } from './staffLayout.js';

const HOLLOW_BEATS = 2;
const DOTTED = [6, 3, 1.5, 0.75, 0.375];
const NEAR = 0.02;
const FLAG_GAP = 6;
const isNear = (a, b) => Math.abs(a - b) < NEAR;
const mod12 = (midi) => ((midi % 12) + 12) % 12;

const isDotted = (beats) => DOTTED.some((length) => isNear(beats, length));

export const Clef = ({ staff }) => (
  <g className="staff-clef" transform={`translate(20 ${staff.y + clefHeight(staff)})`}>
    <path d={CLEFS[staff.sign].d} />
    {CLEFS[staff.sign].dots.map(([x, y]) => <circle key={x + ':' + y} cx={x} cy={y} r="2.2" />)}
  </g>
);

/** stem: from stemsOf(). */
export function Stem({ stem: { x, from, to, flags } }) {
  const down = to < from ? 1 : -1; // flags hang towards the note
  return (
    <g>
      <path className="staff-stem" d={`M${x} ${from}V${to}`} />
      {Array.from({ length: flags }, (_, i) => <path key={i} className="staff-flag" d={`M${x} ${to + down * i * FLAG_GAP}q9 ${8 * down} 5 ${18 * down}`} />)}
    </g>
  );
}

/** One note in its colour. x: its column; note: { y, dx, midi, shown?, alter, beats, ledgers }. */
export function NoteHead({ x: column, note: { midi, shown = midi, y, dx, alter, beats, ledgers } }) {
  const x = column + dx;
  const colour = noteColor(mod12(shown));
  const isHollow = beats >= HOLLOW_BEATS;
  return (
    <g>
      {ledgers.map((line) => <path key={line} className="staff-ledger" d={`M${x - 12} ${line}h24`} />)}
      {alter !== 0 && <text className="staff-accidental" x={column - 11} y={y + 5} textAnchor="end">{(alter > 0 ? '♯' : '♭').repeat(Math.abs(alter))}</text>}
      <ellipse cx={x} cy={y} rx="7" ry="5.2" transform={`rotate(-20 ${x} ${y})`} fill={isHollow ? 'var(--bg)' : colour} stroke={isHollow ? colour : 'var(--ink)'} strokeWidth={isHollow ? 3 : 1} />
      {isDotted(beats) && <circle className="staff-dot" cx={x + 13} cy={y % 10 === 0 ? y - 4 : y} r="2" />}
    </g>
  );
}

const RESTS = { // y = 0 is the staff's bottom line
  4: <rect x="-6" y="-30" width="12" height="5.500" />,
  2: <rect x="-6" y="-25.500" width="12" height="5.500" />,
  1: <path className="is-line" d="M-3-33L4-25Q-4-20 4-13Q-6-15-1-7" />,
  0.5: <><circle cx="-3" cy="-25" r="2.600" /><path className="is-line" d="M-3-24Q2-23 5-27L0-9" /></>,
  0.25: <><circle cx="-2" cy="-25" r="2.600" /><circle cx="-4" cy="-16" r="2.600" /><path className="is-line" d="M-2-24Q3-23 6-27L0-3M-4-15Q0-14 3-17" /></>,
};
const REST_LENGTHS = [4, 2, 1, 0.5, 0.25];

export function Rest({ x, beats }) {
  const length = REST_LENGTHS.find((value) => value <= beats + NEAR) ?? 0.25;
  return <g className="staff-rest" transform={`translate(${x} 0)`}>{RESTS[length]}{isDotted(beats) && <circle cx="12" cy="-24" r="2" />}</g>;
}
