import { useEffect, useState } from 'react';
import { PARAMETERS } from '../../sound/registry.js';
import { plainSummary } from './summary.js';

const INSTRUMENT_PARAMS = PARAMETERS.filter((param) => param.section === 'instrument');
const EVERY_MS = 1000; // words change at most once a second, however often the readings arrive

const signature = (summary) => JSON.stringify({ ...summary, instruments: summary.instruments.map(({ id }) => id) });
const read = (store) => plainSummary(store.snapshot(), INSTRUMENT_PARAMS);

/** The plain-words summary of what is playing, read once a second and only re-rendered when a word changes. */
export function useSteadySummary(store) {
  const [summary, setSummary] = useState(() => read(store));
  useEffect(() => {
    const timer = setInterval(() => {
      const next = read(store);
      setSummary((shown) => (signature(shown) === signature(next) ? shown : next));
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [store]);
  return summary;
}
