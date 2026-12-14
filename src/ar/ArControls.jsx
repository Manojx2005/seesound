import { t } from '../ui/i18n/index.js';

/** Bottom sheet with the light legend, status notes and AR controls. */
export function ArControls({
  isFlipDisabled, isFlashOn, isMelodyOn = false, isResumeBlocked = false, wakeLockError = null,
  onFlip, onFlashChange, onResume, onStop,
}) {
  return (
    <section className="ar-sheet-bottom">
      <p className="ar-legend">{t(isMelodyOn ? 'ar.legendMelody' : 'ar.legend')}</p>
      {isResumeBlocked && <p className="ar-note" role="status">{t('ar.resumeBlocked')}</p>}
      {wakeLockError && <p className="ar-note">{t('ar.wakeLockFailed')}</p>}
      <nav className="ar-actions" aria-label={t('ar.actions')}>
        <button type="button" className="ar-pill" onClick={onFlip} disabled={isFlipDisabled}>{t('ar.flip')}</button>
        <label className="ar-toggle">
          <input type="checkbox" checked={isFlashOn} onChange={(event) => onFlashChange(event.target.checked)} />
          <span>{t('ar.flash')}</span>
        </label>
        {isResumeBlocked && (
          <button type="button" className="ar-pill is-solid" onClick={onResume}>{t('ar.resume')}</button>
        )}
        <button type="button" className={`ar-pill${isResumeBlocked ? '' : ' is-solid'}`} onClick={onStop}>{t('ar.stop')}</button>
      </nav>
    </section>
  );
}
