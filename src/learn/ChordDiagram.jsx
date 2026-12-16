import { useState } from 'react';
import { harmonyColor } from '../harmony/colors.js';
import { shortName } from '../harmony/theory.js';
import { t } from '../ui/i18n/index.js';
import { MUTED, guitarShape, pianoKeys } from './shapes.js';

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

function GuitarDiagram({ chord, color }) {
  const { frets, baseFret, span, barre } = guitarShape(chord);
  const width = G.left * 2 + G.gap * 5;
  const height = G.top + G.fret * span + 10;
  const x = (string) => G.left + string * G.gap;
  const y = (fret) => G.top + (fret - baseFret + 0.5) * G.fret;
  const label = frets.map((f) => (f === MUTED ? 'x' : f)).join(' ');
  return (
    <svg className="chord-diagram" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t('learn.diagramGuitar', { frets: label })}>
      {baseFret === 1
        ? <rect x={G.left} y={G.top - 4} width={G.gap * 5} height={4} fill="currentColor" />
        : <text x={G.left - 8} y={y(baseFret) + 4} textAnchor="end" className="chord-diagram-fret">{baseFret}</text>}
      {Array.from({ length: span + 1 }, (_, i) => (
        <line key={`f${i}`} x1={G.left} x2={G.left + G.gap * 5} y1={G.top + i * G.fret} y2={G.top + i * G.fret} className="chord-diagram-line" />
      ))}
      {frets.map((_, s) => <line key={`s${s}`} x1={x(s)} x2={x(s)} y1={G.top} y2={G.top + G.fret * span} className="chord-diagram-line" />)}
      {barre && <rect x={x(barre.from) - G.dot} y={y(barre.fret) - G.dot} width={x(barre.to) - x(barre.from) + G.dot * 2}
        height={G.dot * 2} rx={G.dot} fill={color} />}
      {frets.map((fret, s) => {
        if (fret === MUTED) return <text key={s} x={x(s)} y={G.top - 10} textAnchor="middle" className="chord-diagram-mark">×</text>;
        if (fret === 0) return <circle key={s} cx={x(s)} cy={G.top - 14} r={4.5} className="chord-diagram-open" />;
        if (barre && fret === barre.fret) return null;
        return <circle key={s} cx={x(s)} cy={y(fret)} r={G.dot} fill={color} />;
      })}
    </svg>
  );
}

// Two octaves of keys from C4; black keys sit between the white ones.
const WHITE = [0, 2, 4, 5, 7, 9, 11];
const P = Object.freeze({ white: 16, height: 70, black: 10, blackHeight: 44 });

function PianoDiagram({ chord, color }) {
  const pressed = new Set(pianoKeys(chord));
  const whites = [];
  const blacks = [];
  for (let midi = 60; midi < 84; midi += 1) {
    const pc = midi % 12;
    const octave = Math.floor((midi - 60) / 12);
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
    </svg>
  );
}

/** How to play a chord on the chosen instrument. A fixed-size empty box when there is no chord. */
export function ChordDiagram({ chord, instrument, musicalKey = null, size = 'large' }) {
  const color = chord ? harmonyColor(chord.root, chord.quality) : 'transparent';
  return (
    <figure className={`chord-shape is-${size}${chord ? '' : ' is-empty'}`}>
      <figcaption>{chord ? shortName(chord, musicalKey ? { key: musicalKey } : null) : '—'}</figcaption>
      {chord && (instrument === 'piano' ? <PianoDiagram chord={chord} color={color} /> : <GuitarDiagram chord={chord} color={color} />)}
    </figure>
  );
}

/** "How to play" panel: the chord now (large) and the next one (small), with a guitar / piano switch. */
export function HowToPlay({ now, next, musicalKey }) {
  const [instrument, setInstrument] = useInstrument();
  return (
    <section className="panel how-to-play" aria-labelledby="how-to-play-title">
      <header className="how-to-play-head">
        <h2 id="how-to-play-title">{t('learn.howToPlay')}</h2>
        <div className="segmented" role="radiogroup" aria-label={t('learn.instrument')}>
          {INSTRUMENTS.map((id) => (
            <button key={id} type="button" role="radio" aria-checked={instrument === id}
              className={instrument === id ? 'is-on' : ''} onClick={() => setInstrument(id)}>
              {t(`learn.instrument.${id}`)}
            </button>
          ))}
        </div>
      </header>
      <div className="how-to-play-shapes">
        <ChordDiagram chord={now} instrument={instrument} musicalKey={musicalKey} size="large" />
        <div className="how-to-play-next">
          <p className="how-to-play-label">{t('learn.next')}</p>
          <ChordDiagram chord={next} instrument={instrument} musicalKey={musicalKey} size="small" />
        </div>
      </div>
    </section>
  );
}
