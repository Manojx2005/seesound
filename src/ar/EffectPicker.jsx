import { t } from '../ui/i18n/index.js';
import { EFFECTS, TARGETS } from './screenFx.js';

/**
 * The effect buttons and the Band / Speaker switch. A row at the bottom in portrait; a column on the right edge in
 * landscape (the layout is CSS only, so turning the phone never re-renders anything).
 */
export function EffectPicker({ effect, target, onEffect, onTarget }) {
  return (
    <div className="fx-picker">
      <div className="fx-group" role="group" aria-label={t('ar.fx.label')}>
        {EFFECTS.map((id) => (
          <button key={id} type="button" className="fx-option" aria-pressed={effect === id} onClick={() => onEffect(id)}>
            {t(`ar.fx.${id}`)}
          </button>
        ))}
      </div>
      <div className="fx-group is-target" role="group" aria-label={t('ar.fx.target')}>
        {TARGETS.map((id) => (
          <button key={id} type="button" className="fx-option" aria-pressed={target === id} onClick={() => onTarget(id)}>
            {t(`ar.fx.${id}`)}
          </button>
        ))}
      </div>
    </div>
  );
}
