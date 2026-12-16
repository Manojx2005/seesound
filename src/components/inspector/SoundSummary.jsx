import { useRef } from 'react';
import { PARAMETERS } from '../../sound/registry.js';
import { t, useLang } from '../../ui/i18n/index.js';
import { paramText } from '../../ui/i18n/params.js';
import { genreName, keyLabel } from '../../ui/i18n/terms.js';
import { useLiveHistory } from './ParamRow.jsx';
import { plainSummary } from './summary.js';

const INSTRUMENT_PARAMS = PARAMETERS.filter((param) => param.section === 'instrument');
const WAITING = '…';

/** One fixed-height row: a plain label and a big answer, or a quiet placeholder until the answer is sure. */
function Row({ label, value, detail = null }) {
  return (
    <div className="plain-row">
      <dt>{label}</dt>
      <dd className={value ? '' : 'is-waiting'}>
        <span className="plain-value">{value ?? WAITING}</span>
        {detail && <span className="plain-detail">{detail}</span>}
      </dd>
    </div>
  );
}

/** "In plain words": style, key, speed, feel, instruments and chords, for someone who doesn't read LUFS or MIDI. */
export function SoundSummary({ store }) {
  useLang();
  const ref = useRef(null);
  const history = useLiveHistory(store, null, ref);
  const summary = plainSummary(history, INSTRUMENT_PARAMS);
  const instruments = summary.instruments.map((param) => paramText(param).label);
  return (
    <section className="panel plain-summary" ref={ref} aria-labelledby="plain-summary-title">
      <header className="plain-head">
        <h2 id="plain-summary-title">{t('summary.title')}</h2>
        <p>{t('summary.lede')}</p>
      </header>
      <dl className="plain-grid">
        <Row label={t('summary.style')} value={summary.style && genreName(summary.style)} />
        <Row label={t('summary.key')} value={summary.key && keyLabel(summary.key)} />
        <Row label={t('summary.speed')} value={summary.tempo && t(`summary.pace.${summary.tempo.pace}`)}
          detail={summary.tempo && t('summary.bpm', { bpm: summary.tempo.bpm })} />
        <Row label={t('summary.feel')} value={summary.feel && t(`summary.feel.${summary.feel}`)} />
        <Row label={t('summary.instruments')} value={instruments.length ? instruments.join(', ') : null} />
        <Row label={t('summary.chords')} value={summary.chords.length ? summary.chords.join(' → ') : null} />
      </dl>
    </section>
  );
}
