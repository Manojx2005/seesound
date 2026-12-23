import { QrCode } from '../ar/PhoneQr.jsx';
import { failureKey, usePhoneAccess } from '../ar/usePhoneAccess.js';
import { Sheet } from '../ui/Sheet.jsx';
import { t } from '../ui/i18n/index.js';

/** What to say under the code. here: this page's own address; the others come from the dev server. */
function noteOf({ state, phone, reason }) {
  if (state === 'failed') return t(failureKey(reason));
  if (state === 'ready') return t(phone.kind === 'here' ? 'phone.note.here' : `arQr.note.${phone.kind}`);
  return t(state === 'unavailable' ? 'arQr.unavailable' : 'arQr.starting');
}

/** A QR code that opens SeeSound on a phone. Opening it is what starts phone access: until then nothing is public. */
export function PhoneSheet({ onClose, fetcher, location }) {
  const { access, retry } = usePhoneAccess({ fetcher, location });
  const url = access.state === 'ready' ? access.phone.app : null;
  const isFailed = access.state === 'failed';
  return (
    <Sheet title={t('arQr.title')} className="is-narrow" onClose={onClose}>
      <div className="phone-link">
        <div className="phone-link-code" data-state={access.state}>
          {url && <QrCode url={url} label={t('phone.codeLabel')} />}
          {isFailed && <button type="button" className="pill" onClick={retry}>{t('arQr.retry')}</button>}
        </div>
        <p className="phone-link-url">{url && <a href={url}>{url}</a>}</p>
        <p className="phone-link-note" role={isFailed ? 'alert' : 'status'} data-tone={isFailed ? 'error' : undefined}>{noteOf(access)}</p>
        {access.phone?.kind === 'tunnel' && <p className="phone-link-note">{t('phone.public')}</p>}
      </div>
    </Sheet>
  );
}
