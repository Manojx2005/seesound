import { useEffect, useState } from 'react';

function releaseSentinel(sentinel) {
  if (!sentinel) return;
  try {
    Promise.resolve(sentinel.release()).catch(() => {});
  } catch {
    // Ignore errors when releasing an already-released sentinel.
  }
}

/**
 * Keeps the phone screen awake via the Screen Wake Lock API while `isOn` is true and the page is visible.
 * Releases explicitly when stopped or hidden, and re-acquires when returning to the foreground.
 */
export function useWakeLock(isOn, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  const supported = Boolean(nav?.wakeLock?.request);
  const [state, setState] = useState({ held: false, error: null });

  useEffect(() => {
    if (!isOn || !supported) {
      setState((s) => (s.held || s.error ? { held: false, error: null } : s));
      return undefined;
    }
    let cancelled = false;
    let current = null;

    function drop() {
      const prev = current;
      current = null;
      releaseSentinel(prev);
      if (!cancelled) setState((s) => (s.held ? { ...s, held: false } : s));
    }

    async function acquire() {
      if (cancelled || current || doc?.visibilityState === 'hidden') return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled || doc?.visibilityState === 'hidden') {
          releaseSentinel(sentinel);
          return;
        }
        current = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (current !== sentinel) return;
          current = null;
          if (!cancelled) setState((s) => (s.held ? { ...s, held: false } : s));
        });
        setState((s) => (s.held && !s.error ? s : { held: true, error: null }));
      } catch (err) {
        const name = err?.name || 'Error';
        if (!cancelled) setState((s) => (!s.held && s.error === name ? s : { held: false, error: name }));
      }
    }

    function onVisibility() {
      if (doc?.visibilityState === 'hidden') drop();
      else if (doc?.visibilityState === 'visible') acquire();
    }

    acquire();
    doc?.addEventListener?.('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      doc?.removeEventListener?.('visibilitychange', onVisibility);
      releaseSentinel(current);
      current = null;
    };
  }, [isOn, supported, nav, doc]);

  return { supported, held: state.held, error: state.error };
}
