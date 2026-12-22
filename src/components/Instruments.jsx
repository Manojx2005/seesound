import { INSTRUMENT_DEFAULTS } from '../sound/instruments.js';
import { BarList } from '../ui/BarList.jsx';
import { t, useLang } from '../ui/i18n/index.js';

const SHOWN = Math.min(3, INSTRUMENT_DEFAULTS.slots);

/** The instruments heard now, strongest first. instruments: [{ id, score }] from shownInstruments(), or null before the model runs. */
export function InstrumentList({ instruments, onMore }) {
  useLang();
  const rows = (instruments ?? []).slice(0, SHOWN).map(({ id, score }) => ({ id, label: t('instrument.' + id), score }));
  return (
    <BarList title={t('instruments.title')} rows={rows} slots={SHOWN} note={t(instruments ? 'instruments.none' : 'instruments.empty')}
      more={onMore && { label: t('instruments.more'), onClick: onMore }} />
  );
}
