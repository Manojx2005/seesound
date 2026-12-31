import { useCallback, useEffect, useRef, useState } from 'react';
import { describePageChange, withViewTransition } from '../../ui/viewTransition.js';

const readHash = () => (globalThis.location?.hash ?? '').replace(/^#/, '');

/** The current tab, kept in the URL hash so a link can open a tab directly. Unknown hashes fall back to tabs[0]. */
export function useHashTab(tabs) {
  const [hash, setHash] = useState(readHash);
  const tab = tabs.includes(hash) ? hash : tabs[0];
  const shown = useRef(hash);
  useEffect(() => {
    const placeOf = (name) => Math.max(0, tabs.indexOf(name)); // an unknown hash shows tabs[0]
    const onHashChange = () => withViewTransition(() => {
      const next = readHash();
      describePageChange(placeOf(next) - placeOf(shown.current), globalThis.scrollY);
      shown.current = next;
      setHash(next);
      if (globalThis.scrollY > 0) globalThis.scrollTo(0, 0); // each page starts at its top
    });
    globalThis.addEventListener('hashchange', onHashChange);
    return () => globalThis.removeEventListener('hashchange', onHashChange);
  }, [tabs]);
  const setTab = useCallback((next) => {
    if (!tabs.includes(next)) return;
    // replaceState would not fire hashchange; assigning keeps back/forward working between tabs.
    globalThis.location.hash = next;
  }, [tabs]);
  return [tab, setTab];
}
