import { INSTRUMENT_DEFAULTS } from '../sound/instruments.js';
import { t, useLang } from '../ui/i18n/index.js';

const SLOTS = Array.from({ length: INSTRUMENT_DEFAULTS.slots }, (_, i) => i);

/**
 * The instruments heard now, strongest first. Always INSTRUMENT_DEFAULTS.slots rows tall, so the panel keeps its
 * height as instruments come and go. instruments: [{ id, score }] from shownInstruments(), or null before the model runs.
 */
export function InstrumentList({ instruments }) {
  useLang();
  const shown = instruments ?? [];
  return (
    <>
      <h2 className="list-title">{t('instruments.title')}</h2>
      <ol className="instruments" aria-live="polite">
        {SLOTS.map((slot) => {
          const item = shown[slot];
          if (item) return <li key={item.id} className="instrument">{t('instrument.' + item.id)}</li>;
          const note = slot === 0 ? t(instruments ? 'instruments.none' : 'instruments.empty') : '';
          return <li key={'empty-' + slot} className="instrument empty" aria-hidden={note ? undefined : 'true'}>{note}</li>;
        })}
      </ol>
    </>
  );
}
