import { chordStyle } from '../../harmony/ink.js';
import { harmonyColor } from '../../harmony/colors.js';
import { parseKeyLabel } from '../../harmony/theory.js';
import { Bar } from '../../ui/BarList.jsx';
import { Icon } from '../../ui/icons.jsx';
import { t, useLang } from '../../ui/i18n/index.js';
import { genreName } from '../../ui/i18n/terms.js';
import { useNoInstruments } from '../Instruments.jsx';
import { RecentChords } from '../RecentChords.jsx';
import { useSteadySummary } from '../inspector/useSteadySummary.js';
import { MoodMap } from './MoodMap.jsx';

const INSTRUMENT_SLOTS = [0, 1, 2];

/** "Bright, upbeat J-pop": how it feels, how it moves and what it is, leaving out what is not known yet. */
export function summaryTitle({ style, tempo, feel, key }) {
  if (!style && !tempo && !feel) return t(key ? 'head.listening' : 'summary.waiting');
  return t('summary.title', { pace: tempo?.pace ?? null, style: style && genreName(style), feel });
}

/** One fact. The heading's button covers the whole tile and opens every reading behind it. */
function Tile({ id, group, onOpen, className = '', style, children }) {
  return (
    <section className={`tile tile-${id} ${className}`} style={style}>
      <h2><button type="button" onClick={() => onOpen(group)}>{t('explore.' + id)}</button></h2>
      {children}
    </section>
  );
}

function Instruments({ instruments }) {
  const note = useNoInstruments(instruments);
  if (!instruments?.length) return <p className="tile-note">{note}</p>;
  return (
    <ol className="tile-bars">
      {INSTRUMENT_SLOTS.map((i) => {
        const row = instruments?.[i];
        return <li key={i} aria-hidden={row ? undefined : 'true'}><span>{row ? t('instrument.' + row.id) : ''}</span><Bar value={row?.score ?? 0} /></li>;
      })}
    </ol>
  );
}

/** Not heard yet: small and quiet, because a dash in the display type is a block. */
const NoValue = () => <p className="tile-value is-empty"><small>…</small></p>;

function KeyName({ musicalKey }) {
  if (!musicalKey) return <NoValue />;
  return <p className="tile-value">{musicalKey.name}<small>{t('mode.' + musicalKey.mode)}</small></p>;
}

/**
 * The Explore page: one short line for the whole song and four facts to look at: its mood, instruments, speed and key,
 * over the chords just heard. Everything else is one click away (onOpen(group), or null for the full list).
 */
export function Explore({ store, instruments, harmony, onOpen }) {
  useLang();
  const summary = useSteadySummary(store);
  const musicalKey = parseKeyLabel(summary.key);
  return (
    <div className="explore">
      <header className="page-head">
        <h1>{summaryTitle(summary)}</h1>
        <button type="button" className="text-button" onClick={() => onOpen(null)}>{t('explore.all')}<Icon name="chevron" size={17} /></button>
      </header>
      <div className="tiles">
        <Tile id="mood" group="emotion" onOpen={onOpen}><MoodMap store={store} /></Tile>
        <Tile id="instruments" group="instrument" onOpen={onOpen}><Instruments instruments={instruments} /></Tile>
        <Tile id="speed" group="rhythm" onOpen={onOpen}>{summary.tempo ? <p className="tile-value">{summary.tempo.bpm}<small>BPM</small></p> : <NoValue />}</Tile>
        <Tile id="key" group="harmony" onOpen={onOpen} className={musicalKey ? 'is-coloured' : ''}
          style={musicalKey ? chordStyle(harmonyColor(musicalKey.tonic, musicalKey.mode)) : undefined}>
          <KeyName musicalKey={musicalKey} />
        </Tile>
      </div>
      <RecentChords harmony={harmony} />
    </div>
  );
}
