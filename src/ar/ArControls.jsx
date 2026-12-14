import { t } from '../ui/i18n/index.js';

/** Bottom sheet with the light legend and AR controls. */
export function ArControls({ isFlipDisabled, isFlashOn, onFlip, onFlashChange, onStop }) {
  return (
    <section className="ar-sheet-bottom">
      <p className="ar-legend">{t('ar.legend')}</p>
      <nav className="ar-actions" aria-label={t('ar.actions')}>
        <button type="button" className="ar-pill" onClick={onFlip} disabled={isFlipDisabled}>{t('ar.flip')}</button>
        <label className="ar-toggle">
          <input type="checkbox" checked={isFlashOn} onChange={(event) => onFlashChange(event.target.checked)} />
          <span>{t('ar.flash')}</span>
        </label>
        <button type="button" className="ar-pill is-solid" onClick={onStop}>{t('ar.stop')}</button>
      </nav>
    </section>
  );
}
