import { useCallback, useEffect, useState } from 'react';
import { withViewTransition } from '../../ui/viewTransition.js';

const readHash = () => (globalThis.location?.hash ?? '').replace(/^#/, '');

/** The current tab, kept in the URL hash so a link can open a tab directly. Unknown hashes fall back to tabs[0]. */
export function useHashTab(tabs) {
  const [hash, setHash] = useState(readHash);
  const tab = tabs.includes(hash) ? hash : tabs[0];
  useEffect(() => {
    const onHashChange = () => withViewTransition(() => {
      setHash(readHash());
      if (globalThis.scrollY > 0) globalThis.scrollTo(0, 0); // each page starts at its top
    });
    globalThis.addEventListener('hashchange', onHashChange);
    return () => globalThis.removeEventListener('hashchange', onHashChange);
  }, []);
  const setTab = useCallback((next) => {
    if (!tabs.includes(next)) return;
    // replaceState would not fire hashchange; assigning keeps back/forward working between tabs.
    globalThis.location.hash = next;
  }, [tabs]);
  return [tab, setTab];
}
