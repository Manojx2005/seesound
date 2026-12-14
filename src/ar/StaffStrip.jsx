import { shortName } from '../harmony/theory.js';
import { chordVoicing, gelColor, staffStep } from '../visual/stageLight.js';

// A treble staff in a 360 × 120 box: five lines, B4 on the middle one, 4 units per diatonic step.
const MIDDLE_Y = 64;
const STEP = 4;
const LINES = [-2, -1, 0, 1, 2].map((k) => MIDDLE_Y + k * STEP * 2);
const X = Object.freeze({ now: 236, next: 306 });
const ACCIDENTAL = Object.freeze({ '♯': '♯', '♭': '♭' });

function Stack({ chord, x, isGhost }) {
  const notes = chordVoicing(chord);
  if (notes.length === 0) return null;
  const ys = notes.map((note) => MIDDLE_Y - staffStep(note) * STEP);
  const top = Math.min(...ys);
  return (
    <g className={isGhost ? 'staff-ghost' : 'staff-now'}>
      {notes.map((note, i) => {
        const y = ys[i];
        const ledgers = [];
        for (let s = 6; s <= staffStep(note); s += 2) ledgers.push(MIDDLE_Y - s * STEP);
        return (
          <g key={note.name}>
            {ledgers.map((ly) => <line key={ly} x1={x - 10} x2={x + 10} y1={ly} y2={ly} className="staff-line" />)}
            {note.accidental && <text x={x - 15} y={y + 4} className="staff-accidental">{ACCIDENTAL[note.accidental]}</text>}
            <ellipse cx={x} cy={y} rx="6.2" ry="4.3" transform={`rotate(-22 ${x} ${y})`}
              fill={isGhost ? 'rgba(10,8,6,.35)' : gelColor(note.pc, note.octave - 1)} className="staff-head" />
          </g>
        );
      })}
      <text x={x} y={top - 12} textAnchor="middle" className="staff-label">{shortName(chord)}{isGhost ? '?' : ''}</text>
    </g>
  );
}

/**
 * The chord now as a note stack at the bright line, and the likely next chord as a dashed ghost,
 * on a fine staff of light: a score a learner can read at a glance.
 * @param {{ now: object|null, next: object|null, label: string }} props
 */
export function StaffStrip({ now, next, label }) {
  return (
    <svg className="staff-strip" viewBox="0 0 360 120" role="img" aria-label={label}>
      {LINES.map((y) => <line key={y} x1="6" x2="354" y1={y} y2={y} className="staff-shadow" />)}
      {LINES.map((y) => <line key={y} x1="6" x2="354" y1={y} y2={y} className="staff-line" />)}
      <text x="8" y={MIDDLE_Y + 16} className="staff-clef" aria-hidden="true">𝄞</text>
      <line x1={X.now} x2={X.now} y1={LINES[0] - 18} y2={LINES[4] + 14} className="staff-now-line" />
      <Stack chord={now} x={X.now} isGhost={false} />
      <Stack chord={next} x={X.next} isGhost />
    </svg>
  );
}
