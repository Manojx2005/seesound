import { useState } from 'react';
import { t, useLang } from '../../ui/i18n/index.js';
import { canShareFile, shareFile } from '../../ui/shareFile.js';
import { clipTime } from './clip.js';

/** The finished clip: watch it, then save or share it. Closing it unsaved asks first. It does not play by itself: music may still be on. */
export function ClipSheet({ clip, onClose }) {
  useLang();
  const [isKept, setKept] = useState(false);
  const [isAsking, setAsking] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const share = async () => {
    setFailed(false);
    const result = await shareFile(clip.file);
    if (result === 'shared') setKept(true);
    if (result === 'failed') setFailed(true);
  };
  return (
    <section className="clip" aria-label={t('ar.rec.done')}>
      <video className="clip-video" src={`${clip.url}#t=0.05`} controls playsInline preload="auto" />
      <button type="button" className="hud-icon clip-close" aria-label={t('ar.close')} onClick={() => (isKept ? onClose() : setAsking(true))}>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </button>
      <div className="clip-panel">
        <div className="clip-head"><h1>{t(isAsking ? 'ar.rec.discardAsk' : 'ar.rec.done')}</h1><span>{clipTime(clip.seconds)}</span></div>
        <div className="clip-colours" aria-hidden="true">{clip.colours.map((part, i) => <span key={i} style={{ flexGrow: part.seconds * 1000, background: part.color }} />)}</div>
        {hasFailed && <p className="clip-error" role="alert">{t('ar.rec.shareFailed')}</p>}
        <div className="clip-actions">
          {isAsking ? (
            <>
              <button type="button" onClick={onClose}>{t('ar.rec.discard')}</button>
              <button type="button" className="is-main" onClick={() => setAsking(false)}>{t('ar.rec.keep')}</button>
            </>
          ) : (
            <>
              <a className={canShareFile(clip.file) ? undefined : 'is-main'} href={clip.url} download={clip.file.name} onClick={() => setKept(true)}>{t('ar.rec.save')}</a>
              {canShareFile(clip.file) && <button type="button" className="is-main" onClick={share}>{t('ar.rec.share')}</button>}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
