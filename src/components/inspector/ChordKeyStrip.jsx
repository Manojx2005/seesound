import { useRef, useSyncExternalStore } from 'react';
import { chordStyle } from '../../harmony/ink.js';
import { shortLabel } from '../../harmony/theory.js';
import { harmonyColor } from '../../harmony/colors.js';
import { useInView } from './ParamRow.jsx';
import { t, useLang } from '../../ui/i18n/index.js';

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

/** The chord on each recent beat, as blocks of its colour. */
export function ChordKeyStrip({ store, frozen }) {
  useLang();
  const ref = useRef(null);
  const visible = useInView(ref);
  const live = useSyncExternalStore(visible && !frozen ? store.subscribe : ignore, visible && !frozen ? store.snapshot : getEmpty);
  const history = frozen ?? (visible ? live : store.snapshot());
  const strip = chordsByBeat(history);
  return <section className="lens-harmony-strip" aria-label={t('strip.label')} ref={ref}>
    {strip.length ? <ol className="lens-chord-beats" aria-label={t('strip.beats')}>
      {strip.map(({ beat, chord: onBeat }) => {
        const color = onBeat && harmonyColor(onBeat.root, MINOR_SHAPES.has(onBeat.quality) ? 'minor' : 'major');
        return <li key={beat} style={chordStyle(color)}
          aria-label={t('strip.beatAria', { seconds: beat.toFixed(2), chord: onBeat?.label ?? t('strip.noChord') })}>
          {onBeat ? shortLabel(onBeat.label) : '—'}
        </li>;
      })}
    </ol> : <p className="lens-beats-empty">{t('strip.empty')}</p>}
  </section>;
}
