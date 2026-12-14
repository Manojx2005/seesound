import { useEffect, useMemo, useState } from 'react';
import { checkSongChords, normalizedSongId } from './alignment.js';

async function loadCatalog() {
  const { default: songs } = await import('./songs.json');
  if (import.meta.env.DEV && import.meta.env.MODE === 'ufret') {
    const files = import.meta.glob('../../data/progressions/raw/ufret.local.json');
    const [load] = Object.values(files);
    if (!load) throw new Error('Missing U-FRET catalog / コード譜が見つかりません。');
    const local = await load();
    return { ...songs, ...local.default };
  }
  return songs;
}

function songCheck(hit, sequence, changes) {
  const chordCheck = typeof sequence === 'string' ? checkSongChords(changes, sequence) : null;
  return chordCheck ? { ...hit, chordCheck } : hit;
}

/** Attach advisory checks without feeding chord evidence into recognition or its timers. */
export function useSongProgressions(match, candidate, changes, load = loadCatalog) {
  const matchId = normalizedSongId(match?.song);
  const candidateId = normalizedSongId(candidate?.song);
  const lookup = matchId ?? candidateId;
  const [catalog, setCatalog] = useState(null);
  const [failedId, setFailedId] = useState(null);

  useEffect(() => {
    if (!lookup || catalog) return undefined;
    let active = true;
    load().then(
      (songs) => { if (active) setCatalog(songs); },
      () => { if (active) setFailedId(lookup); },
    );
    return () => { active = false; };
  }, [catalog, lookup, load]);

  const sequence = catalog?.[matchId] ?? null;
  const candidateSequence = catalog?.[candidateId] ?? null;
  const checkedMatch = useMemo(() => songCheck(match, sequence, changes), [match, sequence, changes]);
  const checkedCandidate = useMemo(() => songCheck(candidate, candidateSequence, changes), [candidate, candidateSequence, changes]);
  return {
    match: checkedMatch, candidate: checkedCandidate, songSequence: sequence?.excerpt ?? sequence,
    progressionError: Boolean(lookup && failedId === lookup && !catalog),
  };
}
