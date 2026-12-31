import { isTouchDevice } from '../ar/phoneAddress.js';
import { statusLine } from '../ui/copy.js';
import { Icon } from '../ui/icons.jsx';
import { t, useLang } from '../ui/i18n/index.js';
import { FilePicker, ListenButton, LoadProgress } from './Controls.jsx';
import { DemoSongButton } from './DemoSong.jsx';

/** Before the first sound: one thing to press, and the other ways in. */
export function StartScreen({ model, session, isReady, arHref, onMicrophone, onDevice, onFile, onPhone }) {
  useLang();
  const status = statusLine(model, session);
  const isQuiet = (model.status === 'ready' || model.status === 'idle') && status.tone !== 'error'; // nothing to say
  return (
    <section className="start">
      <h1>{t('start.title')}</h1>
      <ListenButton isHero isReady={isReady} isActive={false} onMicrophone={onMicrophone} />
      <div className="start-ways">
        <button type="button" className="text-button" disabled={!isReady} onClick={onDevice}><Icon name="device" />{t('controls.device')}</button>
        <FilePicker className="text-button" isReady={isReady} onFiles={([file]) => onFile(file)}><Icon name="file" />{t('controls.file')}</FilePicker>
        <DemoSongButton isReady={isReady} onFile={onFile} />
        <a className="text-button" href={arHref}><Icon name="camera" />{t('start.camera')}</a>
        {!isTouchDevice() && <button type="button" className="text-button" onClick={onPhone}><Icon name="phone" />{t('arQr.title')}</button>}
      </div>
      {/* Always there, so the download finishing never moves the page. */}
      <p className="status start-status" data-tone={status.tone} role="status">{isQuiet ? '' : status.text}</p>
      <LoadProgress model={model} />
    </section>
  );
}
