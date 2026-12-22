import { useCallback, useEffect, useState } from 'react';
import { t } from '../ui/i18n/index.js';
import { phoneAccess, phoneArAddress, qrPath } from './phoneAddress.js';

export const POLL_MS = 1000;
export const MAX_POLLS = 100; // the tunnel gives up after 90 s; this is a safety net on top

const FAILURE_KEYS = Object.freeze({ missing: 'arQr.failed.missing', 'rate-limited': 'arQr.failed.rate-limited' });
const failureKey = (reason) => FAILURE_KEYS[reason] ?? 'arQr.failed.other';

function QrCode({ url }) {
  const { d, size } = qrPath(url);
  return (
    <svg className="phone-qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('arQr.codeLabel')} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={d} fill="#0a0806" />
    </svg>
  );
}

/**
 * Starts phone access as soon as the AR page opens on the computer (a Cloudflare tunnel to this dev server, or the
 * `npm run dev:phone` address when that is running), then shows a QR code for it. Polls until ready or failed.
 * @param {{ fetcher?: typeof fetch, location?: Location }} props injectable for tests
 */
export function PhoneQr({ fetcher = globalThis.fetch, location = globalThis.location }) {
  const [access, setAccess] = useState({ state: 'starting', phone: null, reason: null });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    // Already on an address phones can reach (a tunnel or a deployed site): show it, start nothing.
    const here = phoneArAddress(location, import.meta.env.BASE_URL, null);
    if (here) {
      setAccess({ state: 'ready', phone: { kind: 'here', ar: here.url }, reason: null });
      return undefined;
    }
    let isCancelled = false;
    let timer = null;
    let polls = 0;
    const settle = (next) => {
      if (isCancelled) return;
      // The tunnel stopped while starting, or never answered: show it as failed, with Try again.
      if (next.state === 'off') return setAccess({ state: 'failed', phone: null, reason: 'exit' });
      if (next.state === 'starting' && polls >= MAX_POLLS) return setAccess({ state: 'failed', phone: null, reason: 'timeout' });
      setAccess(next);
      if (next.state === 'ready' && next.phone?.kind === 'tunnel') {
        polls = 0;
        timer = setTimeout(() => phoneAccess(fetcher).then(settle), 10000);
        return;
      }
      if (next.state !== 'starting') return;
      polls += 1;
      timer = setTimeout(() => phoneAccess(fetcher).then(settle), POLL_MS);
    };
    setAccess({ state: 'starting', phone: null, reason: null });
    phoneAccess(fetcher, { start: true }).then(settle);
    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [fetcher, location, attempt]);

  return (
    <aside className="phone-qr" aria-labelledby="phone-qr-title">
      <h2 id="phone-qr-title" className="phone-qr-title">{t('arQr.title')}</h2>
      {access.state === 'ready' && access.phone && (
        <>
          <QrCode url={access.phone.ar} />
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
