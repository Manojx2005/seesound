import { useCallback, useEffect, useState } from 'react';
import { phoneAccess, phoneArAddress } from './phoneAddress.js';

export const POLL_MS = 1000;
export const MAX_POLLS = 100; // the tunnel gives up after 90 s; this is a safety net on top
const CHECK_MS = 10_000; // a tunnel that is up may still be replaced

const FAILURE_KEYS = Object.freeze({ missing: 'arQr.failed.missing', 'rate-limited': 'arQr.failed.rate-limited' });
export const failureKey = (reason) => FAILURE_KEYS[reason] ?? 'arQr.failed.other';

const STARTING = Object.freeze({ state: 'starting', phone: null, reason: null });

/**
 * Starts phone access while mounted (a Cloudflare tunnel to this dev server, or the `npm run dev:phone` address when
 * that is running) and follows it until it is ready or has failed.
 * Returns { access: { state, phone: { kind, app, ar } | null, reason }, retry }. fetcher and location: for tests.
 */
export function usePhoneAccess({ fetcher = globalThis.fetch, location = globalThis.location } = {}) {
  const [access, setAccess] = useState(STARTING);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    // Already on an address phones can reach (a tunnel or a deployed site): show it, start nothing.
    const base = import.meta.env.BASE_URL;
    const here = phoneArAddress(location, base, null);
    if (here) {
      setAccess({ state: 'ready', phone: { kind: 'here', app: location.origin + base, ar: here.url }, reason: null });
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
        timer = setTimeout(() => phoneAccess(fetcher).then(settle), CHECK_MS);
        return;
      }
      if (next.state !== 'starting') return;
      polls += 1;
      timer = setTimeout(() => phoneAccess(fetcher).then(settle), POLL_MS);
    };
    setAccess(STARTING);
    phoneAccess(fetcher, { start: true }).then(settle);
    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [fetcher, location, attempt]);

  return { access, retry };
}
