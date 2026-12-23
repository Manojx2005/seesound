import { memo, useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { usePalette } from '../hooks/usePalette.js';
import { t, useLang } from '../ui/i18n/index.js';
import { inkOn } from '../harmony/ink.js';
import { MUTED, guitarShape, isShown, pianoKeys, placeNotes } from './shapes.js';

const STORAGE_KEY = 'seesound.learn.instrument';
export const INSTRUMENTS = Object.freeze(['guitar', 'piano']);

const readInstrument = () => {
  try { return INSTRUMENTS.includes(localStorage.getItem(STORAGE_KEY)) ? localStorage.getItem(STORAGE_KEY) : 'guitar'; } catch { return 'guitar'; }
};

/** Which instrument the diagrams show, remembered between visits. */
export function useInstrument() {
  const [instrument, setInstrument] = useState(readInstrument);
  const choose = (next) => {
    setInstrument(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage may be blocked */ }
  };
  return [instrument, choose];
}

// Guitar grid, in SVG units: 6 strings across, `span` frets down.
const G = Object.freeze({ left: 22, top: 26, gap: 18, fret: 26, dot: 7 });
const FAR_ROW = Object.freeze({ fret: 20, gap: 6 }); // with one more row, all rows are lower, so the drawing keeps its size

/** A note to play now, over the chord: its letter in its own colour. */
function Mark({ x, y, r, mark }) {
  return (
    <g className="note-mark">
      <circle cx={x} cy={y} r={r} fill={mark.color} />
      <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill={inkOn(mark.color)} fontSize={r * (mark.label.length > 1 ? 1.05 : 1.45)}>{mark.label}</text>
    </g>
  );
}

/** The frets a drawing shows, top to bottom: those of the chord, and the one of a note higher or lower on the neck. */
function rowsOf({ baseFret, span }, far) {
  const rows = Array.from({ length: span }, (_, i) => baseFret + i);
  if (far === undefined) return rows;
  return far < baseFret ? [far, ...rows] : [...rows, far];
}

/** The drawing with notes marked on it. One that is far from the chord gets a row of its own, with its number. */
function MarkedGuitar({ chord, color, marks }) {
  const shape = guitarShape(chord);
  const places = placeNotes(marks.map(({ midi }) => midi), shape) ?? [];
  const [far, ...others] = [...new Set(places.map(({ fret }) => fret).filter((fret) => !isShown(fret, shape)))];
  return <GuitarDiagram chord={chord} color={color} far={far} marks={places.filter(({ fret }) => !others.includes(fret)).map((place) => ({ ...place, ...marks.find(({ midi }) => midi === place.midi) }))} />;
}

function GuitarDiagram({ chord, color, marks = [], far }) {
  const { frets, baseFret, span, barre } = guitarShape(chord);
  const width = G.left * 2 + G.gap * 5;
  const height = G.top + G.fret * span + 10;
  const x = (string) => G.left + string * G.gap;
  const rows = rowsOf({ baseFret, span }, far);
  const rowHeight = far === undefined ? G.fret : FAR_ROW.fret;
  const farIndex = rows.indexOf(far);
  const isAfterGap = (index) => farIndex >= 0 && index > 0 && index >= (farIndex || 1);
  const top = (index) => G.top + index * rowHeight + (isAfterGap(index) ? FAR_ROW.gap : 0);
  const y = (fret) => top(rows.indexOf(fret)) + rowHeight / 2;
  const blocks = far === undefined ? [[0, span]] : farIndex === 0 ? [[0, 1], [1, span + 1]] : [[0, span], [span, span + 1]];
  const label = frets.map((f) => (f === MUTED ? 'x' : f)).join(' ');
  return (
    <svg className="chord-diagram" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t('learn.diagramGuitar', { frets: label })}>
      {baseFret === 1
        ? <rect x={G.left} y={G.top - 4} width={G.gap * 5} height={4} fill="currentColor" />
        : <text x={G.left - 8} y={y(baseFret) + 4} textAnchor="end" className="chord-diagram-fret">{baseFret}</text>}
      {far !== undefined && <text x={G.left - 8} y={y(far) + 5} textAnchor="end" className="chord-diagram-far">{far}</text>}
      {blocks.map(([from, to]) => (
        <g key={from}>
          {Array.from({ length: to - from + 1 }, (_, i) => (
            <line key={`f${i}`} x1={G.left} x2={G.left + G.gap * 5} y1={top(from) + i * rowHeight} y2={top(from) + i * rowHeight} className="chord-diagram-line" />
          ))}
          {frets.map((_, s) => <line key={`s${s}`} x1={x(s)} x2={x(s)} y1={top(from)} y2={top(from) + (to - from) * rowHeight} className="chord-diagram-line" />)}
        </g>
      ))}
      {barre && <rect x={x(barre.from) - G.dot} y={y(barre.fret) - G.dot} width={x(barre.to) - x(barre.from) + G.dot * 2}
        height={G.dot * 2} rx={G.dot} fill={color} className="chord-diagram-dot" />}
      {frets.map((fret, s) => {
        if (fret === MUTED) return <text key={s} x={x(s)} y={G.top - 10} textAnchor="middle" className="chord-diagram-mark">×</text>;
        if (fret === 0) return <circle key={s} cx={x(s)} cy={G.top - 14} r={4.5} className="chord-diagram-open" />;
        if (barre && fret === barre.fret) return null;
        return <circle key={s} cx={x(s)} cy={y(fret)} r={G.dot} fill={color} className="chord-diagram-dot" />;
      })}
      {marks.map((mark) => <Mark key={mark.midi} x={x(mark.string)} y={mark.fret === 0 ? G.top - 14 : y(mark.fret)} r={G.dot + 3} mark={mark} />)}
    </svg>
  );
}

// Two octaves of keys, from C4 or from the note to play; black keys sit between the white ones.
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const P = Object.freeze({ white: 16, height: 70, black: 10, blackHeight: 44 });

function PianoDiagram({ chord, color, marks = [] }) {
  const lowest = marks.length ? Math.floor(Math.min(...marks.map(({ midi }) => midi)) / 12) * 12 : 60;
  const pressed = new Set(pianoKeys(chord).map((midi) => midi - 60 + lowest));
  const whites = [];
  const blacks = [];
  for (let midi = lowest; midi < lowest + 24; midi += 1) {
    const pc = midi % 12;
    const octave = Math.floor((midi - lowest) / 12);
    if (WHITE.includes(pc)) {
      whites.push({ midi, x: (octave * 7 + WHITE.indexOf(pc)) * P.white });
    } else {
      blacks.push({ midi, x: (octave * 7 + WHITE.indexOf(pc - 1) + 1) * P.white - P.black / 2 });
    }
  }
  const names = [...pressed].map((midi) => ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'][midi % 12]).join(' ');
  return (
    <svg className="chord-diagram is-piano" viewBox={`0 0 ${P.white * 14} ${P.height}`} role="img" aria-label={t('learn.diagramPiano', { notes: names })}>
      {whites.map(({ midi, x }) => (
        <rect key={midi} x={x + 0.5} y={0.5} width={P.white - 1} height={P.height - 1} rx={2}
          fill={pressed.has(midi) ? color : '#f4f1ea'} className="chord-diagram-key" />
      ))}
      {blacks.map(({ midi, x }) => (
        <rect key={midi} x={x} y={0.5} width={P.black} height={P.blackHeight} rx={1.5}
          fill={pressed.has(midi) ? color : '#16141c'} className="chord-diagram-key" />
      ))}
      {[...whites.map((key) => ({ ...key, at: P.white / 2, y: P.height - 12 })), ...blacks.map((key) => ({ ...key, at: P.black / 2, y: P.blackHeight - 11 }))].flatMap(({ midi, x, at, y }) => (
        marks.filter((mark) => mark.midi === midi).map((mark) => <Mark key={midi} x={x + at} y={y} r={8} mark={mark} />)
      ))}
    </svg>
  );
}

/** How to play a chord on the chosen instrument. A fixed-size empty box when there is no chord. marks: notes to point out, [{ midi, label, color }]. */
export const ChordDiagram = memo(function ChordDiagram({ chord, instrument, size = 'large', marks }) {
  useLang();
  usePalette();
  const color = chord ? harmonyColor(chord.root, chord.quality) : 'transparent';
  const Guitar = marks ? MarkedGuitar : GuitarDiagram;
  const Diagram = instrument === 'piano' ? PianoDiagram : Guitar;
  return <div className={`chord-shape is-${size}`} data-marked={Boolean(marks)} data-instrument={instrument}>{chord && <Diagram chord={chord} color={color} marks={marks} />}</div>;
});

/** Guitar or piano diagrams. */
export function InstrumentSwitch({ instrument, onChange }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={t('learn.instrument')}>
      {INSTRUMENTS.map((id) => (
        <button key={id} type="button" role="radio" aria-checked={instrument === id} onClick={() => onChange(id)}>
          {t(`learn.instrument.${id}`)}
        </button>
      ))}
    </div>
  );
}
