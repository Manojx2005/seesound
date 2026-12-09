import { useRef, useSyncExternalStore } from 'react';
import { harmonyColor } from '../../harmony/colors.js';
import { useInView } from './ParamRow.jsx';

const EMPTY = [];
const getEmpty = () => EMPTY;
const ignore = () => () => {};
const MINOR_SHAPES = new Set(['minor', 'm7', 'dim']);
const BEAT_SETTLE_SECONDS = .24;

export function chordsByBeat(history) {
  const end = history.at(-1)?.elapsed ?? 0;
  const resolved = [];
  const seen = new Set();
  for (const entry of history) {
    const beat = entry.frame.params['rhythm.beat'].raw?.time;
    if (beat === undefined || seen.has(beat) || beat > end) continue;
    seen.add(beat);
    const sample = history.findLast(({ elapsed }) => elapsed <= Math.min(end, beat + BEAT_SETTLE_SECONDS));
    if (!sample || sample.elapsed < beat - .18) continue;
    resolved.push({ beat, chord: sample.frame.params['harmony.chord'].raw });
  }
  return resolved.slice(-12);
}

export function ChordKeyStrip({ store, frozen }) {
  const ref = useRef(null);
  const visible = useInView(ref);
  const live = useSyncExternalStore(visible && !frozen ? store.subscribe : ignore, visible && !frozen ? store.snapshot : getEmpty);
  const history = frozen ?? (visible ? live : store.snapshot());
  const params = history.at(-1)?.frame.params;
  const key = params?.['harmony.key'].raw;
  const clarity = params?.['harmony.keyClarity'].raw;
  const chord = params?.['harmony.chord'].raw;
  const strip = chordsByBeat(history);
  return <section className="lens-harmony-strip" aria-label="Chord and key history" ref={ref}>
    <dl className="lens-harmony-now">
      <div><dt>Now</dt><dd>{chord?.label ?? '—'}</dd></div>
      <div><dt>Key</dt><dd>{key?.label ?? '—'}</dd></div>
      <div><dt>Clarity</dt><dd>{clarity != null ? Math.round(clarity * 100) + '%' : '—'}</dd></div>
    </dl>
    {strip.length ? <ol className="lens-chord-beats" aria-label="Recent chords by beat">
      {strip.map(({ beat, chord: onBeat }) => {
        const color = onBeat && harmonyColor(onBeat.root, MINOR_SHAPES.has(onBeat.quality) ? 'minor' : 'major');
        return <li key={beat} style={color ? { '--beat-accent': color } : undefined}
          aria-label={beat.toFixed(2) + ' seconds, ' + (onBeat?.label ?? 'no chord')}>
          {onBeat?.label ?? '—'}
        </li>;
      })}
    </ol> : <p className="lens-beats-empty">Chord history appears once a beat is detected.</p>}
  </section>;
}
