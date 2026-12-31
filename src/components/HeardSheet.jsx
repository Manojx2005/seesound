import { useMemorySaver } from '../hooks/memorySaver.js';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';
import { InstrumentList } from './Instruments.jsx';
import { JapanCard } from './JapanCard.jsx';
import { GenreList } from './Scores.jsx';

/** Everything behind the style named on the Listen page: the likely styles, Japanese styles and instruments. */
export function HeardSheet({ display, styleStatus, onClose }) {
  if (useMemorySaver()) return <Sheet title={t('heard.title')} onClose={onClose}><p>{t('saver.off')}</p></Sheet>;
  return (
    <Sheet title={t('heard.title')} onClose={onClose}>
      <div className="heard">
        <GenreList rows={display?.rows} />
        <JapanCard japanese={display?.japanese ?? null} isJapanese={display?.isJapanese ?? false} status={styleStatus} />
        <InstrumentList instruments={display?.instruments ?? null} />
      </div>
    </Sheet>
  );
}
