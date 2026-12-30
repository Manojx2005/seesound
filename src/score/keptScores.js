// Scores opened before and sheets written here, in this browser only (IndexedDB).
import { useCallback, useEffect, useState } from 'react';
import { createLibraryStore } from '../library/store.js';
import { scoreOf } from './write/draft.js';

const STORE_NAME = 'seesound-scores';
const KEPT = 12; // of the opened ones; a sheet someone wrote is never dropped
const OWN = 'own:';

let shared = null;
const store = () => (shared ??= globalThis.indexedDB ? createLibraryStore(undefined, STORE_NAME) : null);

export const newOwnId = () => OWN + (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`);
export const isOwn = ({ id }) => id.startsWith(OWN);

/** The score of a sheet written here, with what is needed to go on writing it. */
export const ownScore = (id, draft) => ({ ...scoreOf(draft), own: { id, draft } });

/** Keeps a sheet written here. False when this browser would not store it. */
export async function keepOwn(id, draft) {
  try {
    await store().put({ id, score: ownScore(id, draft), openedAt: Date.now() });
    return true;
  } catch { return false; }
}

/** Without storage (a private window) a score still opens; it is just not kept. */
export function useKeptScores() {
  const [kept, setKept] = useState([]);
  useEffect(() => {
    let isCurrent = true;
    store()?.all().then((all) => { if (isCurrent) setKept(all.toSorted((a, b) => b.openedAt - a.openedAt)); }, () => {});
    return () => { isCurrent = false; };
  }, []);
  const remove = useCallback(async (id) => {
    await store().remove(id).catch(() => {});
    setKept((all) => all.filter((item) => item.id !== id));
  }, []);
  const keep = async (id, score) => {
    try {
      await store()?.put({ id, score, openedAt: Date.now() });
      await Promise.all(kept.filter((item) => item.id !== id && !isOwn(item)).slice(KEPT - 1).map((item) => store().remove(item.id)));
    } catch { /* not kept: the person can open the file again */ }
  };
  return { opened: kept.filter((item) => !isOwn(item)), own: kept.filter(isOwn), keep, remove };
}
