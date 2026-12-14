import { t } from '../ui/i18n/index.js';

/** Initial AR overlay before camera and audio start. */
export function StartScreen({ errorKey, audioError, onStart }) {
  return (
    <section className="ar-intro">
      <h1 className="ar-intro-title">{t('ar.title')}</h1>
      <p>{t('ar.introStage')}</p>
      {errorKey && <p className="ar-error" role="alert">{t(errorKey)}</p>}
      {audioError && <p className="ar-error" role="alert">{audioError}</p>}
      <button type="button" className="ar-primary" onClick={onStart}>{t('ar.start')}</button>
    </section>
  );
}
