import { t } from '../ui/i18n/index.js';

/** Initial AR overlay before camera and audio start. phone: on a computer, the QR code panel for opening it on a phone. */
export function StartScreen({ errorKey, audioError, onStart, onDemo, phone = null }) {
  return (
    <section className={`ar-intro${phone ? ' has-phone' : ''}`}>
      <div className="ar-intro-main">
      <h1 className="ar-intro-title">{t('ar.title')}</h1>
      <p>{t('ar.introStage')}</p>
      {errorKey && <p className="ar-error" role="alert">{t(errorKey)}</p>}
      {audioError && <p className="ar-error" role="alert">{audioError}</p>}
      <div className="ar-intro-actions">
        <button type="button" className="ar-primary" onClick={onStart}>{t('ar.start')}</button>
        {onDemo && <button type="button" className="ar-secondary" onClick={onDemo}>{t('ar.demo')}</button>}
      </div>
      {onDemo && <p className="ar-demo-hint">{t('ar.demoHint')}</p>}
      </div>
      {phone}
    </section>
  );
}
