import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';
import { InstrumentList } from './Instruments.jsx';
import { JapanCard } from './JapanCard.jsx';
import { DeepNote, GenreList } from './Scores.jsx';

/** Everything behind the style named on the Listen page: the likely styles, Japanese styles and instruments. */
export function HeardSheet({ display, deepStatus, styleStatus, onClose }) {
  return (
    <Sheet title={t('heard.title')} onClose={onClose}>
      <div className="heard">
        <div>
          <GenreList rows={display?.rows} isDetailed={display?.hasDeep} />
          <DeepNote status={deepStatus} />
        </div>
        <JapanCard japanese={display?.japanese ?? null} isJapanese={display?.isJapanese ?? false} status={styleStatus} />
        <InstrumentList instruments={display?.instruments ?? null} />
      </div>
    </Sheet>
  );
}
