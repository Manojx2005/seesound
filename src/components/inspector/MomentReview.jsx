import { parameterById } from '../../sound/registry.js';
import { t } from '../../ui/i18n/index.js';
import { paramText } from '../../ui/i18n/params.js';
import { ReadingValue, RowReview, reviewRowOf, savedVerdict, useLiveHistory } from './ParamRow.jsx';
import { useRef } from 'react';

/** The readings most worth checking first; every other one is in the full list below. */
export const MOMENT_IDS = Object.freeze(['harmony.chord', 'harmony.key', 'rhythm.tempo', 'style.genre', 'pitch.melody', 'affect.valence']);
const MOMENT_PARAMS = MOMENT_IDS.map(parameterById);

/** The main values of one moment, each with Correct, Wrong and Not sure. children: what to do when done. */
export function MomentReview({ store, frozen, verdicts, onRecord, children }) {
  const ref = useRef(null);
  const history = useLiveHistory(store, frozen, ref);
  const snapshot = history.at(-1);
  const rows = MOMENT_PARAMS.map((param) => {
    const row = reviewRowOf(snapshot, param);
    return { param, row, saved: savedVerdict(verdicts, row) };
  });
  return (
    <div className="moment" ref={ref}>
      <section aria-labelledby="moment-title">
        <header className="section-head">
          <h2 id="moment-title">{frozen ? t('moment.at', { seconds: snapshot.elapsed.toFixed(1) }) : t('moment.live')}</h2>
          <p>{t('moment.marked', { count: rows.filter(({ saved }) => saved).length, total: rows.length })}</p>
        </header>
        <ul className="moment-list">
          {rows.map(({ param, row, saved }) => {
            const { label } = paramText(param);
            return (
              <li key={param.id}>
                <div className="moment-value"><span>{label}</span><b><ReadingValue raw={snapshot?.frame.params[param.id]?.raw} unit={param.unit} kind={param.kind} /></b></div>
                <RowReview label={label} row={row} saved={saved} onRecord={(entry) => onRecord(entry, history)} />
              </li>
            );
          })}
        </ul>
      </section>
      <aside className="moment-done">{children}</aside>
    </div>
  );
}
