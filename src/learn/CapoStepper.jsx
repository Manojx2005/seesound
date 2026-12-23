import { t } from '../ui/i18n/index.js';
import { Icon } from '../ui/icons.jsx';
import { CAPO_FRETS } from './capo.js';

/** The capo fret, one step at a time. */
export function CapoStepper({ capo, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={t('learn.capo')}>
      <button type="button" aria-label={t('learn.capoDown')} disabled={capo === 0} onClick={() => onChange(capo - 1)}><Icon name="minus" /></button>
      <output>{t('learn.capoFret', { fret: capo })}</output>
      <button type="button" aria-label={t('learn.capoUp')} disabled={capo === CAPO_FRETS.at(-1)} onClick={() => onChange(capo + 1)}><Icon name="plus" /></button>
    </div>
  );
}
