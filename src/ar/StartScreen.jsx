import { t } from '../ui/i18n/index.js';
import { RibbonBackdrop } from './RibbonBackdrop.jsx';
import { SongPicker } from './SongPicker.jsx';

/**
 * Initial AR overlay before camera and audio start: listen with the microphone (a band, a speaker in the room), try it
 * with music already playing on this device (Spotify, YouTube Music: heard through the microphone, no stage light), play a
 * song from this device, listen to this computer's own sound, or the demo. Effects start by themselves once music is
 * heard. phone: on a computer, the QR code panel for opening it on a phone.
 */
export function StartScreen({ errorKey, audioError, onStart, onDemo, onSong = null, onComputer = null, onDevice = null, onGarden = null, phone = null }) {
  return (
    <section className={`ar-intro${phone ? ' has-phone' : ''}`}>
      <RibbonBackdrop />
      <div className="ar-intro-main">
        <h1 className="ar-intro-title">{t('ar.title')}</h1>
        <p className="ar-intro-lead">{t('ar.introStage')}</p>
        {errorKey && <p className="ar-error" role="alert">{t(errorKey)}</p>}
        {audioError && <p className="ar-error" role="alert">{audioError}</p>}
        <div className="ar-intro-actions">
          <button type="button" className="ar-primary" onClick={onStart}>{t('ar.start')}</button>
          {onDevice && <button type="button" className="ar-secondary" onClick={onDevice}>{t('ar.device.try')}</button>}
          {onSong && <SongPicker label={t('ar.song.play')} onSong={onSong} />}
          {onComputer && <button type="button" className="ar-secondary" onClick={onComputer}>{t('ar.computer.listen')}</button>}
          {onDemo && <button type="button" className="ar-secondary" onClick={onDemo}>{t('ar.demo')}</button>}
          {onGarden && <button type="button" className="ar-secondary" onClick={onGarden}>{t('garden.title')}</button>}
        </div>
        <details className="ar-help">
          <summary>{t('ar.sourcesHelp')}</summary>
          <p>{t(onComputer ? 'ar.sourcesHint.computer' : 'ar.sourcesHint.phone')}</p>
        </details>
      </div>
      {phone}
    </section>
  );
}
