import { useCallback, useSyncExternalStore } from 'react';

/** Whether a CSS media query matches now; follows changes such as turning the phone. */
export function useMediaQuery(text) {
  const subscribe = useCallback((notify) => {
    const query = globalThis.matchMedia?.(text);
    query?.addEventListener?.('change', notify);
    return () => query?.removeEventListener?.('change', notify);
  }, [text]);
  const read = () => Boolean(globalThis.matchMedia?.(text)?.matches);
  return useSyncExternalStore(subscribe, read, () => false);
}
