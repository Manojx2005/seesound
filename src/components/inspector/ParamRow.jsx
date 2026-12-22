import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PITCH_NAMES } from '../../harmony/chroma.js';
import { shortLabel } from '../../harmony/theory.js';
import { VERDICTS, sameReviewRow } from '../../sound/review.js';
import { referenceComparison } from '../../sound/references.js';
import { Icon } from '../../ui/icons.jsx';
import { t, useLang } from '../../ui/i18n/index.js';
import { paramText } from '../../ui/i18n/params.js';
import { keyLabel, visualWord } from '../../ui/i18n/terms.js';

const EMPTY = [];
const emptySnapshot = () => EMPTY;
const ignore = () => () => {};
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2, useGrouping: false });
const fmt = (value) => number.format(value).replace('-', '−');
const percent = (value) => Math.round(100 * value) + '%';
const rowVisibility = new WeakMap();
let observer;

const BAND_KEYS = ['sub', 'bass', 'lowMid', 'mid', 'highMid', 'presence', 'air'];

export function formatReading(raw, unit, kind) {
  if (raw === null || raw === undefined) return '—';
  if (kind === 'events') return raw.length ? raw.map(({ name }) => name.letter + ' / ' + name.fixedDo).join(' · ') : t('reading.noNotes');
  if (Array.isArray(raw)) {
    if (raw.length === 7 && unit === 'dB') {
      return raw.map((value, i) => t('band.' + BAND_KEYS[i]) + ' ' + fmt(value) + ' dB').join(' · ');
    }
    if (raw.length === 13) return raw.map((value, i) => 'c' + i + ' ' + fmt(value)).join(' · ');
    return raw.map((value, pc) => PITCH_NAMES[pc] + ' ' + percent(value)).join(' · ');
  }
  if (typeof raw === 'number') return fmt(raw) + (unit ? ' ' + unit : '');
  if ('bpm' in raw) {
    const alternatives = (raw.alternatives ?? []).map(({ bpm }) => Math.round(bpm)).join(' / ');
    return fmt(raw.bpm) + ' ' + unit + (alternatives ? t('reading.alternative', { list: alternatives }) : '');
  }
  if ('hnr' in raw) return fmt(raw.hnr) + ' ' + unit + ' · ' + t('reading.harmonicEnergy', { percent: percent(raw.fraction) });
  if ('tristimulus' in raw) {
    return t('reading.harmonics', { count: raw.count }) + ' · T1/T2/T3 ' + raw.tristimulus.map(percent).join(' / ');
  }
  if ('rate' in raw && 'depth' in raw) return fmt(raw.rate) + ' Hz · ±' + fmt(raw.depth) + ' cents';
  if ('logAttack' in raw && 'ms' in raw) return fmt(raw.ms) + ' ms (' + fmt(raw.logAttack) + ' ' + unit + ')';
  if ('lra' in raw && 'crest' in raw) return fmt(raw.lra) + ' ' + unit + ' · ' + t('reading.crest', { db: fmt(raw.crest) });
  if ('rise' in raw) return raw.rise > 0 ? '+' + fmt(raw.rise) + ' ' + unit : t('reading.noAccent');
  if ('time' in raw) return fmt(raw.time) + ' ' + unit;
  if ('root' in raw) return shortLabel(raw.label); // a chord, not a key
  return keyLabel(raw.label) ?? raw.top ?? t('reading.unclear');
}

/**
 * A list reading (pitch classes, bands, MFCC) as one cell per entry. The count of cells is fixed per parameter, so
 * the row keeps its height as values change; one long string re-wrapped onto a different number of lines instead.
 */
export function ReadingValue({ raw, unit, kind }) {
  const text = formatReading(raw, unit, kind);
  if (Array.isArray(raw) && kind !== 'events' && raw.length > 1) {
    return <span className="lens-reading-cells" data-count={raw.length} title={text}>
      {text.split(' · ').map((part, i) => <span key={i}>{part}</span>)}
    </span>;
  }
  return <span className="lens-reading-value" title={text}>{text}</span>;
}

function Sparkline({ history, id, plot }) {
  const end = history.at(-1)?.frame.t ?? 0;
  const points = history.map(({ frame }) => {
    const reading = frame.params[id];
    const y = plot === 'confidence' && reading.raw !== null ? reading.conf : reading.value;
    return y === null ? null : [Math.max(0, (frame.t - end + 10000) / 100), 24 * (1 - y)];
  });
  const path = points.map((point, i) => point ? (points[i - 1] ? 'L' : 'M') + point.join(',') : '').join(' ');
  return <svg className="lens-spark" viewBox="0 0 100 24" role="img" aria-label={t('row.spark')}>
    <path d={path} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" />
  </svg>;
}

export function useInView(ref) {
  const [visible, setVisible] = useState(!globalThis.IntersectionObserver);
  useEffect(() => {
    if (!globalThis.IntersectionObserver) return undefined;
    observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) rowVisibility.get(entry.target)?.(entry.isIntersecting);
    });
    const row = ref.current;
    rowVisibility.set(row, setVisible);
    observer.observe(row);
    return () => {
      observer.unobserve(row);
      rowVisibility.delete(row);
    };
  }, [ref]);
  return visible;
}

/** The history to draw: frozen if marked, live while on screen, and a one-off read while scrolled away. */
export function useLiveHistory(store, frozen, ref) {
  const visible = useInView(ref);
  const live = useSyncExternalStore(visible && !frozen ? store.subscribe : ignore, visible && !frozen ? store.snapshot : emptySnapshot);
  return frozen ?? (visible ? live : store.snapshot());
}

/** What a verdict is recorded against: this reading at this moment, or null without a reading. */
export function reviewRowOf(snapshot, param) {
  const raw = snapshot?.frame.params[param.id]?.raw;
  if (raw == null) return null;
  return { generation: snapshot.generation, clip: snapshot.clip, t: Math.round(snapshot.elapsed * 1000) / 1000, param: param.id, shown: raw };
}

export const savedVerdict = (verdicts, row) => (row ? verdicts.find((item) => sameReviewRow(row, item)) ?? null : null);

/** Always mounted while reviewing: without a reading the buttons are disabled instead of vanishing. */
export function RowReview({ label, row, saved, onRecord }) {
  return <div className="lens-verdict">
    <div className="segmented" role="group" aria-label={t('row.answer', { label })}>{Object.keys(VERDICTS).map((verdict) => {
      const text = t('verdict.' + verdict);
      return <button key={verdict} type="button" disabled={!row} aria-pressed={saved?.verdict === verdict}
        data-verdict={verdict} aria-label={t('row.verdictLabel', { label, verdict: text })}
        onClick={() => onRecord({ ...row, verdict })}>{text}</button>;
    })}</div>
    {saved && <div className="lens-review-fields">
      <label>{t('row.correction')} <input className="field" aria-label={t('row.correctionLabel', { label })} value={saved.correction ?? ''}
        onChange={(event) => onRecord({ ...saved, correction: event.target.value })} /></label>
      <label>{t('row.comment')} <input className="field" aria-label={t('row.commentLabel', { label })} value={saved.comment ?? ''}
        onChange={(event) => onRecord({ ...saved, comment: event.target.value })} /></label>
    </div>}
  </div>;
}

export const ParamRow = memo(function ParamRow({ param, store, frozen, reviewing, verdicts, onRecord }) {
  useLang();
  const [isHelpOpen, setHelpOpen] = useState(false);
  const text = paramText(param);
  const ref = useRef(null);
  const visible = useInView(ref);
  const live = useSyncExternalStore(visible && !frozen ? store.subscribe : ignore, visible && !frozen ? store.snapshot : emptySnapshot);
  // Keep the DOM shape stable outside the viewport, with values refreshed on intersection.
  const history = frozen ?? (visible ? live : store.snapshot());
  const snapshot = history.at(-1);
  const sample = snapshot?.frame.params[param.id];
  const value = sample?.value ?? (param.plot === 'confidence' && sample?.raw != null ? sample.conf : null);
  const row = reviewRowOf(snapshot, param);
  const saved = reviewing ? savedVerdict(verdicts, row) : null;
  const expected = snapshot?.expected?.[param.id];
  const comparison = expected ? referenceComparison(snapshot.clip, param.id, sample?.raw, snapshot.elapsed) : null;
  return <li className="lens-row" ref={ref}>
    <div className="lens-row-heading">
      <span className="lens-row-name">{text.label}</span>
      <button type="button" className="lens-info" aria-expanded={isHelpOpen} aria-label={t('row.about', { label: text.label })} onClick={() => setHelpOpen(!isHelpOpen)}><Icon name="info" size={16} /></button>
      <ReadingValue raw={sample?.raw} unit={param.unit} kind={param.kind} />
    </div>
    <meter min="0" max="1" value={value ?? 0} aria-label={t('row.normalised', { label: text.label })} />
    {expected && <div className="lens-expected">{t('row.expected', { value: expected })}
      {comparison !== null && <span className="lens-reference-result" data-matches={comparison}>
        {comparison ? t('row.matches') : t('row.differs')}
      </span>}
    </div>}
    {isHelpOpen && <div className="lens-help">
      <div className="lens-trends">
        <span>{sample?.raw != null ? t('row.confidence', { percent: percent(sample.conf) }) : t('row.noConfidence')}</span>
        <Sparkline history={visible ? history : EMPTY} id={param.id} plot={param.plot} />
      </div>
      <p>{text.explain}</p>
      <p>{text.method}</p>
      <p>{t('row.research', { visual: param.visual.map(visualWord).join(', '), research: param.research.join(', ') })}</p>
      <p className="lens-badge" data-status={param.verification.status}>
        {[t('verification.' + param.verification.status), param.verification.checks[0]].filter(Boolean).join(' · ')}
      </p>
    </div>}
    {reviewing && <RowReview label={text.label} row={row} saved={saved} onRecord={(entry) => onRecord(entry, history)} />}
  </li>;
});
