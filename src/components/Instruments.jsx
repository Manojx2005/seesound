import { useMemorySaver } from '../hooks/memorySaver.js';
import { INSTRUMENT_DEFAULTS } from '../sound/instruments.js';
import { BarList } from '../ui/BarList.jsx';
import { t, useLang } from '../ui/i18n/index.js';

const SHOWN = Math.min(3, INSTRUMENT_DEFAULTS.slots);

/** Why no instrument is named. */
export function useNoInstruments(instruments) {
  const isSaving = useMemorySaver();
  if (isSaving) return t('saver.off');
  return t(instruments ? 'instruments.none' : 'instruments.empty');
}

/** The instruments heard now, strongest first. instruments: [{ id, score }] from shownInstruments(), or null before the model runs. */
export function InstrumentList({ instruments, onMore }) {
  useLang();
  const note = useNoInstruments(instruments);
  const rows = (instruments ?? []).slice(0, SHOWN).map(({ id, score }) => ({ id, label: t('instrument.' + id), score }));
  return (
    <BarList title={t('instruments.title')} rows={rows} slots={SHOWN} note={note}
      more={onMore && { label: t('instruments.more'), onClick: onMore }} />
  );
}
