import { memo, useRef } from 'react';
import { t, useLang } from '../../ui/i18n/index.js';
import { paramText } from '../../ui/i18n/params.js';
import { LOW_CONFIDENCE, rankPresent } from './overview.js';
import { ReadingValue, useLiveHistory } from './ParamRow.jsx';

const clamp01 = (value) => Math.min(1, Math.max(0, value));
const percent = (value) => Math.round(100 * value) + '%';

function Bar({ value }) {
  return <span className="lens-bar" aria-hidden="true">
    <span style={{ transform: `scaleX(${clamp01(value ?? 0)})` }} />
  </span>;
}

/** One reading on one line: name, value and a bar. A doubtful reading is dimmed rather than given its own column. */
export const CompactRow = memo(function CompactRow({ param, store, frozen }) {
  useLang();
  const ref = useRef(null);
  const history = useLiveHistory(store, frozen, ref);
  const sample = history.at(-1)?.frame.params[param.id];
  const text = paramText(param);
  const hasReading = sample?.raw != null;
  const value = sample?.value ?? (hasReading && param.plot === 'confidence' ? sample.conf : null);
  const isDoubtful = hasReading && sample.conf < LOW_CONFIDENCE;
  const confidence = hasReading ? t('row.confidence', { percent: percent(sample.conf) }) : t('row.noConfidence');
  return <li className="lens-compact" ref={ref} data-doubtful={isDoubtful} title={`${text.explain}\n${confidence}`}>
    <span className="lens-compact-label">{text.label}</span>
    <ReadingValue raw={sample?.raw} unit={param.unit} kind={param.kind} />
    <Bar value={value} />
  </li>;
});

/**
 * The few detectors most present over the last two seconds. With nothing detected it is one line; once something
 * is, it keeps a fixed number of slots, so one instrument or four give the card the same height.
 */
export function TopReadings({ params, slots, store, frozen }) {
  useLang();
  const ref = useRef(null);
  const history = useLiveHistory(store, frozen, ref);
  const ranked = rankPresent(history, params, slots);
  if (ranked.length === 0) {
    return <ol className="lens-top" ref={ref} aria-label={t('overview.top')}>
      <li className="lens-compact lens-top-empty">{t('overview.none')}</li>
    </ol>;
  }
  const empty = Array.from({ length: slots - ranked.length }, (_, i) => i);
  return <ol className="lens-top" ref={ref} aria-label={t('overview.top')}>
    {ranked.map(({ param, score }) => <li key={param.id} className="lens-compact">
      <span className="lens-compact-label">{paramText(param).label}</span>
      <span className="lens-reading-value">{percent(score)}</span>
      <Bar value={score} />
    </li>)}
    {empty.map((i) => <li key={'empty-' + i} className="lens-compact lens-top-empty" aria-hidden="true" />)}
  </ol>;
}
