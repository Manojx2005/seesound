import { useCallback, useSyncExternalStore } from 'react';

const subscribe = (listener) => {
  globalThis.addEventListener?.('hashchange', listener);
  return () => globalThis.removeEventListener?.('hashchange', listener);
};
const readHash = () => (globalThis.location?.hash ?? '').replace(/^#/, '');

/** The current tab, kept in the URL hash so a link can open a tab directly. Unknown hashes fall back to tabs[0]. */
export function useHashTab(tabs) {
  const hash = useSyncExternalStore(subscribe, readHash, () => '');
  const tab = tabs.includes(hash) ? hash : tabs[0];
  const setTab = useCallback((next) => {
    if (!tabs.includes(next)) return;
    // replaceState would not fire hashchange; assigning keeps back/forward working between tabs.
    globalThis.location.hash = next;
  }, [tabs]);
  return [tab, setTab];
}
