import { useCallback, useState } from 'react';
import { DEFAULT_STYLE, POSTER_STYLES } from './drawArt.js';

const STORE = 'seesound.posters';

function readStyles() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? '{}');
    return Object.fromEntries(Object.entries(saved ?? {}).filter(([, style]) => POSTER_STYLES.includes(style)));
  } catch {
    return {}; // no storage, or not ours: every song gets the default
  }
}

/** The poster style chosen for each song, kept in this browser. */
export function usePosterStyles() {
  const [styles, setStyles] = useState(readStyles);
  const setStyle = useCallback((id, style) => {
    const next = { ...readStyles(), [id]: style };
    setStyles(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // Private mode: the choice lasts until the page closes.
    }
  }, []);
  return { styleOf: (id) => styles[id] ?? DEFAULT_STYLE, setStyle };
}
