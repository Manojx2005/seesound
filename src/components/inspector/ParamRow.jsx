import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PITCH_NAMES } from '../../harmony/chroma.js';
import { VERDICTS, sameReviewRow } from '../../sound/review.js';
import { referenceComparison } from '../../sound/references.js';

const EMPTY = [];
const emptySnapshot = () => EMPTY;
const ignore = () => () => {};
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2, useGrouping: false });
const fmt = (value) => number.format(value).replace('-', '−');
const percent = (value) => Math.round(100 * value) + '%';
const rowVisibility = new WeakMap();
let observer;

export function formatReading(raw, unit, kind) {
  if (raw === null || raw === undefined) return '—';
  if (kind === 'events') return raw.length ? raw.map(({ name }) => name.letter + ' / ' + name.fixedDo).join(' · ') : 'No notes';
  if (Array.isArray(raw)) return raw.map((value, pc) => PITCH_NAMES[pc] + ' ' + percent(value)).join(' · ');
  if (typeof raw === 'number') return fmt(raw) + (unit ? ' ' + unit : '');
  if ('bpm' in raw) {
    const alternatives = (raw.alternatives ?? []).map(({ bpm }) => Math.round(bpm)).join(' / ');
    return fmt(raw.bpm) + ' ' + unit + (alternatives ? ' · alternative ' + alternatives + ' BPM' : '');
  }
  if ('hnr' in raw) return fmt(raw.hnr) + ' ' + unit + ' · ' + percent(raw.fraction) + ' harmonic energy';
  if ('tristimulus' in raw) {
    const name = raw.count === 1 ? 'harmonic' : 'harmonics';
    return raw.count + ' ' + name + ' · T1/T2/T3 ' + raw.tristimulus.map(percent).join(' / ');
  }
  if ('rise' in raw) return raw.rise > 0 ? '+' + fmt(raw.rise) + ' ' + unit : 'No accent';
  if ('time' in raw) return fmt(raw.time) + ' ' + unit;
  return raw.label ?? raw.top ?? 'Unclear';
}

function Sparkline({ history, id, plot }) {
  const end = history.at(-1)?.frame.t ?? 0;
  const points = history.map(({ frame }) => {
    const reading = frame.params[id];
    const y = plot === 'confidence' && reading.raw !== null ? reading.conf : reading.value;
    return y === null ? null : [Math.max(0, (frame.t - end + 10000) / 100), 24 * (1 - y)];
  });
  const path = points.map((point, i) => point ? (points[i - 1] ? 'L' : 'M') + point.join(',') : '').join(' ');
  return <svg className="lens-spark" viewBox="0 0 100 24" role="img" aria-label="Last 10 seconds">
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

function RowReview({ label, row, saved, onRecord }) {
  return <div className="lens-verdict">
    {Object.entries(VERDICTS).map(([verdict, text]) => (
      <button className="lens-button" key={verdict} type="button" aria-pressed={saved?.verdict === verdict}
        aria-label={label + ' — ' + text} onClick={() => onRecord({ ...row, verdict })}>{text}</button>
    ))}
    {saved && <div className="lens-review-fields">
      <label>Correction <input aria-label={label + ' correction'} value={saved.correction ?? ''}
        onChange={(event) => onRecord({ ...saved, correction: event.target.value })} /></label>
      <label>Comment <input aria-label={label + ' comment'} value={saved.comment ?? ''}
        onChange={(event) => onRecord({ ...saved, comment: event.target.value })} /></label>
    </div>}
  </div>;
}

export function ParamRow({ param, store, frozen, reviewing, verdicts, onRecord }) {
  const ref = useRef(null);
  const visible = useInView(ref);
  const live = useSyncExternalStore(visible && !frozen ? store.subscribe : ignore, visible && !frozen ? store.snapshot : emptySnapshot);
  // Keep the DOM shape stable outside the viewport, with values refreshed on intersection.
  const history = frozen ?? (visible ? live : store.snapshot());
  const snapshot = history.at(-1);
  const sample = snapshot?.frame.params[param.id];
  const value = sample?.value ?? (param.plot === 'confidence' && sample?.raw != null ? sample.conf : null);
  const row = snapshot && sample?.raw != null ? {
    generation: snapshot.generation, clip: snapshot.clip, t: Math.round(snapshot.elapsed * 1000) / 1000, param: param.id, shown: sample.raw,
  } : null;
  const saved = reviewing && row ? verdicts.find((item) => sameReviewRow(row, item)) : null;
  const expected = snapshot?.expected?.[param.id];
  const comparison = expected ? referenceComparison(snapshot.clip, param.id, sample?.raw, snapshot.elapsed) : null;
  return <li className="lens-row" ref={ref}>
    <div className="lens-row-heading">
      <strong title={param.explain}>{param.label}</strong>
      <span className="lens-badge">{[param.verification.status, param.verification.checks[0]].filter(Boolean).join(' · ')}</span>
    </div>
    <div className="lens-reading">
      <span>{formatReading(sample?.raw, param.unit, param.kind)}</span>
      <span className="lens-confidence">{sample?.raw != null ? percent(sample.conf) + ' confidence' : '— confidence'}</span>
    </div>
    {expected && <div className="lens-expected">Expected {expected}
      {comparison !== null && <span className="lens-reference-result" data-matches={comparison}>
        {comparison ? '✓ Matches' : '✗ Differs'}
      </span>}
    </div>}
    <div className="lens-trends">
      <meter min="0" max="1" value={value ?? 0} aria-label={param.label + ' normalised level'} />
      <Sparkline history={visible ? history : EMPTY} id={param.id} plot={param.plot} />
    </div>
    <details className="lens-help">
      <summary aria-label={'About ' + param.label}>?</summary>
      <p>{param.explain}</p>
      <p>{param.method}</p>
      <p>Research links this to {param.visual.join(', ')}. {param.research.join(', ')}.</p>
    </details>
    {reviewing && row && <RowReview label={param.label} row={row} saved={saved} onRecord={(entry) => onRecord(entry, history)} />}
  </li>;
}
