import { useRef, useSyncExternalStore } from 'react';
import { DESCRIPTOR_PROMPTS } from '../../sound/extractors/descriptorPrompts.js';
import { useInView } from './ParamRow.jsx';
import { t, useLang } from '../../ui/i18n/index.js';
import { paramText } from '../../ui/i18n/params.js';
import { parameterById } from '../../sound/registry.js';
import { averageLevel } from './closerLook.js';

const EMPTY = [];
const getEmpty = () => EMPTY;
const ignore = () => () => {};
const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2, minimumFractionDigits: 2, useGrouping: false });
const fmtSigned = (value) => (value > 0 ? '+' : '') + number.format(value).replace('-', '−');

const WIDTH = 200;
const HEIGHT = 140;
const CX = WIDTH / 2;
const CY = HEIGHT / 2;
const RX = 82;
const RY = 52;
const toX = (valence) => CX + valence * RX;
const toY = (arousal) => CY - arousal * RY;

export function affectQuadrant(valence, arousal) {
  if (!Number.isFinite(valence) || !Number.isFinite(arousal)) return t('emotion.waiting');
  if (valence >= 0 && arousal >= 0) return t('emotion.bright');
  if (valence >= 0 && arousal < 0) return t('emotion.warm');
  if (valence < 0 && arousal >= 0) return t('emotion.tense');
  return t('emotion.sombre');
}

export function affectTrail(history) {
  const end = history.at(-1)?.frame.t ?? 0;
  const points = [];
  for (const entry of history) {
    const t = entry?.frame?.t;
    if (!Number.isFinite(t) || t < end - 10000) continue;
    const v = entry.frame.params?.['affect.valence']?.raw;
    const a = entry.frame.params?.['affect.arousal']?.raw;
    if (!Number.isFinite(v) || !Number.isFinite(a)) continue;
    points.push({ t, valence: v, arousal: a, x: toX(v), y: toY(a) });
  }
  return points.slice(-40);
}

function descriptorLabel(id, label) {
  const param = parameterById('descriptor.' + id);
  return param ? paramText(param).label : label;
}

/** A −1 to 1 reading averaged over the last few seconds, so the numbers and the words beside them agree. */
const steadyAffect = (history, id) => {
  const level = averageLevel(history, id);
  return level === null ? undefined : level * 2 - 1;
};

export function topDescriptors(params, limit = 3) {
  if (!params) return [];
  return DESCRIPTOR_PROMPTS
    .map(({ id, label }) => ({ id, label: descriptorLabel(id, label), raw: params['descriptor.' + id]?.raw }))
    .filter(({ raw }) => Number.isFinite(raw))
    .sort((a, b) => b.raw - a.raw)
    .slice(0, limit);
}

export function EmotionPanel({ store, frozen }) {
  useLang();
  const ref = useRef(null);
  const visible = useInView(ref);
  const live = useSyncExternalStore(visible && !frozen ? store.subscribe : ignore, visible && !frozen ? store.snapshot : getEmpty);
  const history = frozen ?? (visible ? live : store.snapshot());
  const params = history.at(-1)?.frame.params;
  const valenceSample = params?.['affect.valence'];
  const arousalSample = params?.['affect.arousal'];
  const valence = steadyAffect(history, 'affect.valence');
  const arousal = steadyAffect(history, 'affect.arousal');
  const hasAffect = Number.isFinite(valence) && Number.isFinite(arousal);
  const quadrant = affectQuadrant(valence, arousal);
  const maxConf = Math.max(valenceSample?.conf ?? 0, arousalSample?.conf ?? 0);
  const sourceLabel = !hasAffect ? '—' : maxConf > 0.45 ? 'CLAP head' : t('emotion.estimate');
  const trail = affectTrail(history);
  const descriptors = topDescriptors(params);
  const ariaSummary = hasAffect
    ? t('emotion.aria', { valence: fmtSigned(valence), arousal: fmtSigned(arousal), quadrant, count: trail.length })
    : t('emotion.ariaWaiting');

  return <section className="lens-emotion-panel" aria-label={t('emotion.panel')} ref={ref}>
    <dl className="lens-emotion-now">
      <div><dt>{t('emotion.valence')}</dt><dd>{Number.isFinite(valence) ? fmtSigned(valence) : '—'}</dd></div>
      <div><dt>{t('emotion.arousal')}</dt><dd>{Number.isFinite(arousal) ? fmtSigned(arousal) : '—'}</dd></div>
      <div><dt>{t('emotion.feel')}</dt><dd>{quadrant}</dd></div>
      <div><dt>{t('emotion.source')}</dt><dd>{sourceLabel}</dd></div>
    </dl>
    <svg className="lens-emotion-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={ariaSummary}>
      <rect x="12" y="12" width={WIDTH - 24} height={HEIGHT - 24} rx="6" fill="none" stroke="currentColor" strokeOpacity="0.22" />
      <line x1="12" y1={CY} x2={WIDTH - 12} y2={CY} stroke="currentColor" strokeOpacity="0.28" strokeDasharray="3 3" />
      <line x1={CX} y1="12" x2={CX} y2={HEIGHT - 12} stroke="currentColor" strokeOpacity="0.28" strokeDasharray="3 3" />
      <text x="16" y="23" className="lens-emotion-axis">{t('emotion.axisTense')}</text>
      <text x={WIDTH - 16} y="23" textAnchor="end" className="lens-emotion-axis">{t('emotion.axisEnergetic')}</text>
      <text x="16" y={HEIGHT - 16} className="lens-emotion-axis">{t('emotion.axisSombre')}</text>
      <text x={WIDTH - 16} y={HEIGHT - 16} textAnchor="end" className="lens-emotion-axis">{t('emotion.axisCalm')}</text>
      {trail.length > 1 && <polyline fill="none" stroke="#cbb2f5" strokeOpacity="0.55" strokeWidth="1.5"
        points={trail.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')} />}
      {trail.slice(0, -1).map((point, index) => (
        <circle key={point.t + '-' + index} cx={point.x} cy={point.y} r="2.2"
          fill="#cbb2f5" fillOpacity={0.18 + 0.5 * ((index + 1) / trail.length)} />
      ))}
      {hasAffect && <circle cx={toX(valence)} cy={toY(arousal)} r="5" fill="#dac5f2" stroke="#15121d" strokeWidth="1.5" />}
    </svg>
    {descriptors.length ? <ul className="lens-descriptor-chips" aria-label={t('emotion.descriptors')}>
      {descriptors.map(({ id, label, raw }) => <li key={id}>{label} {fmtSigned(raw)}</li>)}
    </ul> : <p className="lens-emotion-empty">{t('emotion.empty')}</p>}
  </section>;
}
