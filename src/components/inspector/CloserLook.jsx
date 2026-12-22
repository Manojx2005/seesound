import { useEffect, useMemo, useState } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';
import { PARAMETERS, parameterById } from '../../sound/registry.js';
import { Icon } from '../../ui/icons.jsx';
import { t, useLang } from '../../ui/i18n/index.js';
import { paramText } from '../../ui/i18n/params.js';
import { genreName, keyLabel } from '../../ui/i18n/terms.js';
import { InstrumentList } from '../Instruments.jsx';
import { ChordKeyStrip } from './ChordKeyStrip.jsx';
import { LOOK_SECTIONS, levelWord } from './closerLook.js';
import { EmotionPanel } from './EmotionPanel.jsx';
import { NoteRoll } from './NoteRoll.jsx';
import { KEY_READINGS, RANKED, rankPresent } from './overview.js';
import { PlainReadings, TopReadings, TopStyles } from './OverviewRows.jsx';
import { chordPace, melodyCertainty, noteName, repeatsHeard } from './plainReadings.js';
import { ParamRow } from './ParamRow.jsx';
import { useSteadySummary } from './useSteadySummary.js';

const EVERY_MS = 1000;
const ONE_COLUMN = '(max-width: 1000px)'; // the chosen group opens under its own row there
const PHONE = '(max-width: 720px)'; // the list starts with a few groups there
const PHONE_GROUPS = ['instrument', 'harmony', 'rhythm'];
const STYLE_SLOTS = 3;
const PREVIEW_INSTRUMENTS = 3;
const bySection = (id) => PARAMETERS.filter((param) => param.section === id);
const RANKED_GROUPS = ['voice', 'context'];
const NONE = Object.freeze([]);
const NO_REVIEW = Object.freeze({ reviewing: false, verdicts: NONE });
const PICTURES = { harmony: ChordKeyStrip, notes: NoteRoll, emotion: EmotionPanel };

/** The preview words that come straight from the readings, refreshed once a second. */
function readPreviews(history) {
  const words = ['level', 'timbre', 'space', 'structure'].map((id) => {
    const word = levelWord(history, id);
    return [id, word === null ? null : t(`look.${id}.${word}`)];
  });
  const ranked = RANKED_GROUPS.map((id) => [id, rankPresent(history, bySection(id), 1).map(({ param }) => paramText(param).label)[0] ?? null]);
  const raw = history.at(-1)?.frame.params['pitch.melody']?.raw;
  return Object.fromEntries([...words, ...ranked, ['pitch', raw == null ? null : noteName(raw)]]);
}

function usePreviews(store, instruments) {
  const lang = useLang();
  const summary = useSteadySummary(store);
  const [read, setRead] = useState(() => readPreviews(store.snapshot()));
  useEffect(() => {
    const update = () => setRead((shown) => {
      const next = readPreviews(store.snapshot());
      return Object.keys(next).every((id) => next[id] === shown[id]) ? shown : next;
    });
    update();
    const timer = setInterval(update, EVERY_MS);
    return () => clearInterval(timer);
  }, [store, lang]);
  return {
    ...read,
    harmony: summary.key && keyLabel(summary.key),
    rhythm: summary.tempo && t('summary.bpm', { bpm: summary.tempo.bpm }),
    instrument: (instruments === undefined
      ? summary.instruments.map((param) => paramText(param).label)
      : (instruments ?? NONE).slice(0, PREVIEW_INSTRUMENTS).map((heard) => t('instrument.' + heard.id))).join(', ') || null,
    emotion: summary.feel && t(`summary.feel.${summary.feel}`),
    style: summary.style && genreName(summary.style),
    notes: t('look.notes'),
  };
}

/** Rows that come from the whole song so far rather than from one reading. */
function extraRows(id, changes, music) {
  if (id === 'harmony') return [{ id: 'harmony.changeRate', read: () => chordPace(changes) }];
  if (id === 'pitch') return [{ id: 'melodyCertainty', read: melodyCertainty }];
  if (id === 'structure') {
    const count = repeatsHeard(changes);
    return [{ id: 'repeats', read: () => (count === null ? null : { key: 'plain.repeats.count', vars: { count }, value: null }) }];
  }
  if (id === 'context') return [{ id: 'music', read: () => (music === null ? null : { key: `plain.music.${music >= 0.5 ? 1 : 0}`, value: music }) }];
  return null;
}

/** What the panel says first: the few readings a listener would ask about. */
function ShortReadings({ id, params, store, frozen, changes, music, instruments }) {
  const keyIds = KEY_READINGS[id] ?? NONE;
  const keyParams = useMemo(() => keyIds.map(parameterById).filter(Boolean), [keyIds]);
  const extra = useMemo(() => extraRows(id, changes, music), [id, changes, music]);
  const ranked = RANKED[id];
  if (id === 'instrument' && instruments !== undefined) return <InstrumentList instruments={instruments} />;
  return <>
    {keyParams.length > 0 && <PlainReadings params={keyParams} store={store} frozen={frozen} extra={extra} />}
    {id === 'style' && <TopStyles slots={STYLE_SLOTS} store={store} frozen={frozen} />}
    {ranked && <TopReadings params={params.filter((param) => param.id.startsWith(ranked.prefix))} slots={ranked.slots} store={store} frozen={frozen} />}
  </>;
}

/** The chosen group: what it means and a few readings, or every reading of it in the same place. */
function GroupPanel({ id, store, frozen, changes, music, instruments, isFull, onToggleFull, review }) {
  const params = useMemo(() => bySection(id), [id]);
  const Picture = id === 'notes' || isFull ? PICTURES[id] : null;
  const name = t('group.' + id);
  return (
    <section className="look-panel" data-section={id} aria-labelledby="look-title">
      <h3 id="look-title">{name}</h3>
      {isFull && <p>{t('look.about.' + id)}</p>}
      {Picture && <Picture store={store} frozen={frozen} />}
      {isFull
        ? <ul className="lens-rows">{params.map((param) => <ParamRow key={param.id} param={param} store={store} frozen={frozen} {...review} />)}</ul>
        : <ShortReadings id={id} params={params} store={store} frozen={frozen} changes={changes} music={music} instruments={instruments} />}
      <button className="text-button" type="button" aria-expanded={isFull} onClick={onToggleFull}
        aria-label={isFull ? undefined : t('overview.showAllLabel', { group: name, count: params.length })}>
        {isFull ? t('overview.showFewer') : t('overview.showAll', { count: params.length })}<Icon name="chevron" size={16} />
      </button>
    </section>
  );
}

function GroupRow({ id, preview, isOpen, onSelect, children }) {
  return (
    <>
      <button type="button" aria-pressed={children === undefined ? isOpen : undefined} aria-expanded={children === undefined ? undefined : isOpen} onClick={() => onSelect(id)}>
        <b>{t('group.' + id)}</b><span>{preview ?? '…'}</span>{children !== undefined && <Icon name="chevron" size={18} />}
      </button>
      {children}
    </>
  );
}

/**
 * Every group of readings with one plain word each, and the chosen one opened: beside the list on a wide screen, under
 * its own row on a narrow one. A phone starts with the three groups people ask about most.
 * isFull: every reading of the group instead of the few plain ones. review: { reviewing, verdicts, onRecord } for those rows.
 */
export function CloserLook({ store, frozen, startGroup = null, changes = NONE, music = null, instruments, isFull = false, onToggleFull, review = NO_REVIEW }) {
  const isOneColumn = useMediaQuery(ONE_COLUMN);
  const isPhone = useMediaQuery(PHONE);
  const previews = usePreviews(store, instruments);
  const [chosen, setChosen] = useState(startGroup);
  const [isLong, setLong] = useState(startGroup !== null && !PHONE_GROUPS.includes(startGroup));
  const selected = chosen ?? (isOneColumn ? null : 'harmony');
  const isShort = isPhone && !isLong;
  const select = (id) => setChosen(isOneColumn && id === selected ? null : id);
  const panel = selected && <GroupPanel key={selected} id={selected} store={store} frozen={frozen} changes={changes} music={music} instruments={instruments}
    isFull={isFull} onToggleFull={onToggleFull} review={review} />;
  const row = (id) => (
    <GroupRow key={id} id={id} preview={previews[id]} isOpen={id === selected} onSelect={select}>
      {isOneColumn ? id === selected && panel : undefined}
    </GroupRow>
  );
  return (
    <div className="closer-look">
      <div className="look-list">
        {isShort
          ? <div>{PHONE_GROUPS.map(row)}<button type="button" className="look-more" onClick={() => setLong(true)}><b>{t('look.all')}</b><Icon name="chevron" size={18} /></button></div>
          : LOOK_SECTIONS.map(([section, groups]) => <div key={section}><h3>{t('look.section.' + section)}</h3>{groups.map(row)}</div>)}
      </div>
      {!isOneColumn && <div className="look-side">{panel}</div>}
    </div>
  );
}
