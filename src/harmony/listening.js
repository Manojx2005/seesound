// What only a sound needs: the chord tracker, the note reader and the trained chord model, song patterns and music styles behind them (about 380 kB compressed).
// The page is shown without them. They are fetched once it stands, and starting to listen waits for them.
import { useEffect, useSyncExternalStore } from 'react';

let parts = null;
let loading = null;
const waiting = new Set();

/** Resolves to listeningParts.js. After a failure the next call tries again. */
export function loadListening() {
  loading ??= import('./listeningParts.js').then((module) => { parts = module; waiting.forEach((changed) => changed()); return module; }, (cause) => {
    loading = null;
    throw Object.assign(new Error('The listening code did not arrive', { cause }), { key: 'error.modelLoad' });
  });
  return loading;
}

/** listeningParts.js, or null before loadListening() has finished. Never null while a sound is heard. */
export const listeningParts = () => parts;

/** The same for a screen that shows something of them without a sound: it draws again once they are there. */
export function useListeningParts() {
  useEffect(() => { loadListening().catch(() => {}); }, []);
  return useSyncExternalStore(subscribe, listeningParts);
}
function subscribe(changed) {
  waiting.add(changed);
  return () => waiting.delete(changed);
}

/** Runs start once they are here, or could not come: for large downloads that would slow them. At once if they are here. Returns a way to call it off. */
export function afterListening(start) {
  if (parts) { start(); return () => {}; }
  let isWanted = true;
  loadListening().catch(() => {}).then(() => { if (isWanted) start(); });
  return () => { isWanted = false; };
}

/** Fetches them as soon as the page's own code is here. A failure is not reported: listening asks again. */
export const loadListeningSoon = () => { loadListening().catch(() => {}); };
