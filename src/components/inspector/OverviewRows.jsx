import { memo, useRef } from 'react';
import { Bar, percent } from '../../ui/BarList.jsx';
import { t, useLang } from '../../ui/i18n/index.js';
import { paramText } from '../../ui/i18n/params.js';
import { genreName } from '../../ui/i18n/terms.js';
import { LOW_CONFIDENCE, rankPresent } from './overview.js';
import { useLiveHistory } from './ParamRow.jsx';
import { certaintyIndex, plainReading, topStyles } from './plainReadings.js';

const NO_READING = '—';

/** One line in plain words: a name, a word or number, and a bar when a bar says something. */
export function PlainRow({ label, reading, title, isDoubtful = false }) {
  const text = reading ? reading.text ?? t(reading.key, reading.vars) : NO_READING;
  return <li className="lens-compact" data-doubtful={isDoubtful} title={title}>
    <span className="lens-compact-label">{label}</span>
    <span className="lens-reading-value">{text}</span>
    {reading?.value != null && <Bar value={reading.value} />}
  </li>;
}

/** The chosen readings of a group, in plain words. A doubtful one is dimmed; its exact value is under All readings. */
export const PlainReadings = memo(function PlainReadings({ params, store, frozen, extra }) {
  useLang();
  const ref = useRef(null);
  const history = useLiveHistory(store, frozen, ref);
  const latest = history.at(-1)?.frame.params;
  return <ul className="lens-compact-list" ref={ref}>
    {params.map((param) => {
      const sample = latest?.[param.id];
      const hasReading = sample?.raw != null;
      const confidence = hasReading ? t('row.confidence', { percent: percent(sample.conf) }) : t('row.noConfidence');
      return <PlainRow key={param.id} label={t('plain.' + param.id)} reading={plainReading(history, param.id)}
        title={`${paramText(param).explain}\n${confidence}`} isDoubtful={hasReading && sample.conf < LOW_CONFIDENCE} />;
    })}
    {extra?.map(({ id, read }) => <PlainRow key={id} label={t('plain.' + id)} reading={read(history)} />)}
  </ul>;
});

/** Names with a score, strongest first, on a fixed number of lines so the panel keeps its height. */
function RankedRows({ rows, slots, listRef }) {
  if (rows.length === 0) {
    return <ol className="lens-top" ref={listRef} aria-label={t('overview.top')}>
      <li className="lens-compact lens-top-empty">{t('overview.none')}</li>
    </ol>;
  }
  const empty = Array.from({ length: slots - rows.length }, (_, i) => i);
  return <ol className="lens-top" ref={listRef} aria-label={t('overview.top')}>
    {rows.map(({ id, label, score }) => (
      <PlainRow key={id} label={label} title={percent(score)} reading={{ key: `plain.certainty.${certaintyIndex(score)}`, value: score }} />
    ))}
    {empty.map((i) => <li key={'empty-' + i} className="lens-compact lens-top-empty" aria-hidden="true" />)}
  </ol>;
}

/** The few detectors most present over the last two seconds. */
export function TopReadings({ params, slots, store, frozen }) {
  useLang();
  const ref = useRef(null);
  const history = useLiveHistory(store, frozen, ref);
  const rows = rankPresent(history, params, slots).map(({ param, score }) => ({ id: param.id, label: paramText(param).label, score }));
  return <RankedRows rows={rows} slots={slots} listRef={ref} />;
}

/** The styles heard most, strongest first. */
export function TopStyles({ slots, store, frozen }) {
  useLang();
  const ref = useRef(null);
  const history = useLiveHistory(store, frozen, ref);
  const rows = topStyles(history, slots).map(({ name, score }) => ({ id: name, label: genreName(name), score }));
  return <RankedRows rows={rows} slots={slots} listRef={ref} />;
}
