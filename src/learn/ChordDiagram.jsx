import { memo, useCallback, useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { usePalette } from '../hooks/usePalette.js';
import { t, useLang } from '../ui/i18n/index.js';
import { inkOn } from '../harmony/ink.js';
import { pitchName } from '../harmony/theory.js';
import { INSTRUMENTS, isBowed, playsLine, STRINGED } from './instruments.js';
import { MUTED, chordPlaces, chordShape, pianoKeys, placesShape } from './shapes.js';

const STORAGE_KEY = 'seesound.learn.instrument';

export const readInstrument = () => {
  try { return INSTRUMENTS.includes(localStorage.getItem(STORAGE_KEY)) ? localStorage.getItem(STORAGE_KEY) : 'guitar'; } catch { return 'guitar'; }
};

/** Which instrument the diagrams show, remembered between visits. */
export function useInstrument() {
  const [instrument, setInstrument] = useState(readInstrument);
  const choose = useCallback((next) => {
    setInstrument(next);
    try { localStorage.setItem(STORAGE_KEY, next); } catch { /* storage may be blocked */ }
  }, []);
  return [instrument, choose];
}

// The grid of strings, in SVG units: strings side by side, `span` frets down. Fewer strings stand further apart.
const G = Object.freeze({ top: 26, middle: 67, fret: 26, dot: 7, names: 146 });
const gapOf = (strings) => (strings > 4 ? 18 : 24);
const PAST_LAST = 0.7; // rows below the last line of a fingerboard without frets, so a finger on it is seen whole

/** A note to play now: its letter in its own colour. */
function Mark({ x, y, r, mark }) {
  return (
    <g className="note-mark">
      <circle cx={x} cy={y} r={r} fill={mark.color} />
      <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fill={inkOn(mark.color)} fontSize={r * (mark.label.length > 1 ? 1.05 : 1.45)}>{mark.label}</text>
    </g>
  );
}

/**
 * Strings and where fingers go. shape: from chordShape or placesShape. dots: more places, [{ string, fret }]. marks: notes with a
 * place, [{ midi, string, fret, label, color }]. Without frets a finger lies on its line, and the lines are dashed.
 */
function StringDiagram({ instrument, shape: { frets, baseFret, span, barre }, color, dots = [], marks = [], label }) {
  const { tuning, names } = STRINGED[instrument];
  const isFretless = isBowed(instrument);
  const gap = gapOf(tuning.length);
  const left = G.middle - gap * (tuning.length - 1) / 2;
  const right = G.middle * 2 - left;
  const bottom = G.top + G.fret * 4;
  const rowHeight = G.fret * 4 / (span + (isFretless ? PAST_LAST : 0)); // a wide reach has more rows, and the drawing keeps its size
  const x = (string) => left + string * gap;
  const y = (fret) => G.top + (fret - baseFret + (isFretless ? 1 : 0.5)) * rowHeight;
  return (
    <svg className="chord-diagram" viewBox={`0 0 ${G.middle * 2} ${names ? G.names + 4 : bottom + 10}`} role="img" aria-label={label}>
      {baseFret === 1
        ? <rect x={left} y={G.top - 4} width={right - left} height={4} fill="currentColor" />
        : <text x={left - 14} y={y(baseFret) + 4} textAnchor="end" className="chord-diagram-fret">{baseFret}</text>}
      {Array.from({ length: span + 1 }, (_, i) => (
        <line key={`f${i}`} x1={left} x2={right} y1={G.top + i * rowHeight} y2={G.top + i * rowHeight} className={isFretless ? 'chord-diagram-line is-dashed' : 'chord-diagram-line'} />
      ))}
      {tuning.map((_, s) => {
        const mark = marks.find(({ string }) => string === s);
        return <line key={`s${s}`} x1={x(s)} x2={x(s)} y1={G.top} y2={bottom} className="chord-diagram-line" style={mark && { stroke: mark.color, strokeWidth: 3 }} />;
      })}
      {names && tuning.map((_, s) => <text key={`n${s}`} x={x(s)} y={G.names} textAnchor="middle" className="chord-diagram-fret">{names[s]}</text>)}
      {barre && <rect x={x(barre.from) - G.dot} y={y(barre.fret) - G.dot} width={x(barre.to) - x(barre.from) + G.dot * 2}
        height={G.dot * 2} rx={G.dot} fill={color} className="chord-diagram-dot" />}
      {[...frets.map((fret, string) => ({ string, fret })), ...dots].map(({ string, fret }) => {
        const key = `${string}:${fret}`;
        if (fret === MUTED) return <text key={key} x={x(string)} y={G.top - 10} textAnchor="middle" className="chord-diagram-mark">×</text>;
        if (fret === 0) return <circle key={key} cx={x(string)} cy={G.top - 14} r={4.5} className="chord-diagram-open" />;
        if (barre && fret === barre.fret) return null;
        return <circle key={key} cx={x(string)} cy={y(fret)} r={G.dot} fill={color} className="chord-diagram-dot" />;
      })}
      {marks.map((mark) => <Mark key={mark.midi} x={x(mark.string)} y={mark.fret === 0 ? G.top - 14 : y(mark.fret)} r={G.dot + 4} mark={mark} />)}
    </svg>
  );
}

// One or two octaves of keys, from C4 or from the note to play; black keys sit between the white ones.
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const P = Object.freeze({ white: 16, height: 70, black: 10, blackHeight: 44 });

function PianoDiagram({ chord = null, color, marks = [], label }) {
  const lowest = marks.length ? Math.floor(Math.min(...marks.map(({ midi }) => midi)) / 12) * 12 : 60;
  const pressed = new Set(pianoKeys(chord));
  const octaves = chord || marks.some(({ midi }) => midi >= lowest + 12) ? 2 : 1; // the fewer keys, the larger they are
  const whites = [];
  const blacks = [];
  for (let midi = lowest; midi < lowest + 12 * octaves; midi += 1) {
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
    <svg className="chord-diagram is-piano" viewBox={`0 0 ${P.white * 7 * octaves} ${P.height}`} role="img" aria-label={label ?? t('learn.diagramPiano', { notes: names })}>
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

function StringChord({ chord, instrument, color, isEasy }) {
  if (playsLine(instrument)) return <ChordNotes chord={chord} instrument={instrument} color={color} />;
  const shape = chordShape(chord, instrument, isEasy);
  const frets = shape.frets.map((f) => (f === MUTED ? 'x' : f)).join(' ');
  return <StringDiagram instrument={instrument} shape={shape} color={color} label={instrument === 'guitar' ? t('learn.diagramGuitar', { frets }) : t('learn.diagramStrings', { instrument: t(`learn.instrument.${instrument}`), frets })} />;
}

/** The notes of a chord for an instrument that plays one after another: the root with its letter, the others as dots. */
function ChordNotes({ chord, instrument, color }) {
  const [root, ...others] = chordPlaces(chord, instrument);
  const label = pitchName(chord.root);
  return <StringDiagram instrument={instrument} shape={placesShape([root, ...others], instrument)} dots={others} marks={[{ ...root, label, color }]} color={color} label={t('learn.diagramNotes', { root: label })} />;
}

/** How to play a chord on the chosen instrument. A fixed-size empty box when there is no chord. isEasy: on a guitar, with fewer strings and fingers. */
export const ChordDiagram = memo(function ChordDiagram({ chord, instrument, size = 'large', isEasy = false }) {
  useLang();
  usePalette();
  const color = chord ? harmonyColor(chord.root, chord.quality) : 'transparent';
  const Diagram = instrument === 'piano' ? PianoDiagram : StringChord;
  return <div className={`chord-shape is-${size}`} data-instrument={instrument}>{chord && <Diagram chord={chord} instrument={instrument} color={color} isEasy={isEasy} />}</div>;
});

/** Where notes are played, and nothing else. marks: [{ midi, label, color }], with { string, fret } on strings. Empty when it cannot play them. */
export function NoteDiagram({ marks, instrument }) {
  const label = marks?.map((mark) => mark.label).join(' ');
  return (
    <div className="chord-shape" data-instrument={instrument}>
      {marks && (instrument === 'piano' ? <PianoDiagram marks={marks} label={label} /> : <StringDiagram instrument={instrument} shape={placesShape(marks, instrument)} marks={marks} label={label} />)}
    </div>
  );
}

/** Which instrument the diagrams show. */
export function InstrumentSwitch({ instrument, onChange }) {
  return (
    <select className="select" aria-label={t('learn.instrument')} value={instrument} onChange={(event) => onChange(event.target.value)}>
      {INSTRUMENTS.map((id) => <option key={id} value={id}>{t(`learn.instrument.${id}`)}</option>)}
    </select>
  );
}
