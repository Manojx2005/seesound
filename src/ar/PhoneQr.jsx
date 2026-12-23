import { t } from '../ui/i18n/index.js';
import { qrPath } from './phoneAddress.js';
import { failureKey, usePhoneAccess } from './usePhoneAccess.js';

export function QrCode({ url, label }) {
  const { d, size } = qrPath(url);
  return (
    <svg className="phone-qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#0a0806" />
    </svg>
  );
}

/** The AR page's panel on a computer: starts phone access as soon as it opens, then shows a QR code for the AR camera. fetcher and location: for tests. */
export function PhoneQr({ fetcher, location }) {
  const { access, retry } = usePhoneAccess({ fetcher, location });
  return (
    <aside className="phone-qr" aria-labelledby="phone-qr-title">
      <h2 id="phone-qr-title" className="phone-qr-title">{t('arQr.title')}</h2>
      {access.state === 'ready' && access.phone && (
        <>
          <QrCode url={access.phone.ar} label={t('arQr.codeLabel')} />
          <p className="phone-qr-url"><a href={access.phone.ar}>{access.phone.ar}</a></p>
          <p className="phone-qr-note">{t(`arQr.note.${access.phone.kind}`)}</p>
        </>
      )}
      {access.state === 'starting' && (
        <>
          <div className="phone-qr-placeholder" aria-hidden="true" />
          <p className="phone-qr-note" role="status">{t('arQr.starting')}</p>
        </>
      )}
      {access.state === 'failed' && (
        <>
          <p className="phone-qr-note ar-error" role="alert">{t(failureKey(access.reason))}</p>
          <button type="button" className="ar-secondary" onClick={retry}>{t('arQr.retry')}</button>
        </>
      )}
      {access.state === 'unavailable' && <p className="phone-qr-note">{t('arQr.unavailable')}</p>}
    </aside>
  );
}
