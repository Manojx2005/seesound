import { useCallback, useState } from 'react';
import { POSTER_STYLES, defaultStyle } from './drawArt.js';

const STORE = 'seesound.posters';

/** A saved choice: the name of a style, or { style, version } once another version was asked for. Null when it is neither. */
function readChoice(saved) {
  const { style, version = 0 } = typeof saved === 'string' ? { style: saved } : saved ?? {};
  return POSTER_STYLES.includes(style) && Number.isSafeInteger(version) && version >= 0 ? { style, version } : null;
}

function readChoices() {
  try {
    const saved = Object.entries(JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {});
    return Object.fromEntries(saved.map(([id, choice]) => [id, readChoice(choice)]).filter(([, choice]) => choice));
  } catch {
    return {}; // no storage, or not ours: every song gets its own default
  }
}

const toSave = (choices) => Object.fromEntries(Object.entries(choices).map(([id, { style, version }]) => [id, version ? { style, version } : style]));

/** The poster style and version chosen for each song, kept in this browser. A song without a choice has a style of its own. */
export function usePosterStyles() {
  const [choices, setChoices] = useState(readChoices);
  const styleOf = (id) => choices[id]?.style ?? defaultStyle(id);
  const versionOf = (id) => choices[id]?.version ?? 0;
  const setStyle = useCallback((id, style, version = 0) => {
    const next = { ...readChoices(), [id]: { style, version } };
    setChoices(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(toSave(next)));
    } catch {
      // Private mode: the choice lasts until the page closes.
    }
  }, []);
  return { styleOf, versionOf, setStyle };
}
