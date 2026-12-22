import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseSongFileName } from '../library/landmark.js';
import { MIN_KEEP_S, addChanges, chartSong, newTake, takeSong } from './take.js';
import { putHeard, readHeard, writeHeard } from './heardStore.js';

const NO_MUSIC = 0.15; // the "is it music?" score under which nobody is playing
const BREAK_MS = 8000; // this long without music, and the next chords are another song
const LEVEL_MS = 1000;

/** True after a real pause in the music: silence, or talking and applause for a while. */
function useIsBreak(session, music) {
  const [isBreak, setBreak] = useState(false);
  const isSilent = session.status === 'silent';
  const isQuiet = isSilent || (session.status === 'listening' && music != null && music < NO_MUSIC);
  useEffect(() => {
    if (!isQuiet) { setBreak(false); return undefined; }
    const timer = setTimeout(() => setBreak(true), isSilent ? 0 : BREAK_MS); // silence is only reported once it has lasted
    return () => clearTimeout(timer);
  }, [isQuiet, isSilent]);
  return isBreak;
}

/** The song in the air: its chords since it began. The microphone may hear several songs; a file is always one. */
function useTake({ session, sessionKey, harmony, levelStore, music, file }) {
  const isBreak = useIsBreak(session, music) && !file;
  const [take, setTake] = useState(null);
  const levels = useRef([]);
  const wasBreak = useRef(false);
  const isCounting = session.status === 'listening' && !isBreak;
  useEffect(() => {
    levels.current = [];
    wasBreak.current = false;
    const now = Date.now();
    setTake(sessionKey > 0 ? newTake(`heard-${now}`, now) : null);
  }, [sessionKey]);
  const lastChange = harmony.changes.at(-1)?.id ?? 0;
  useEffect(() => {
    if (wasBreak.current && !isBreak) {
      levels.current = [];
      const now = Date.now();
      setTake(newTake(`heard-${now}`, now, lastChange));
    }
    wasBreak.current = isBreak;
  }, [isBreak]); // eslint-disable-line react-hooks/exhaustive-deps -- only the end of a break starts a song
  useEffect(() => {
    if (!isBreak) setTake((current) => current && addChanges(current, harmony.changes, harmony.key?.label));
  }, [harmony.changes, isBreak]); // eslint-disable-line react-hooks/exhaustive-deps -- the key is read when a chord arrives
  useEffect(() => {
    if (!isCounting) return undefined;
    const timer = setInterval(() => { levels.current = [...levels.current, levelStore.get()]; }, LEVEL_MS);
    return () => clearInterval(timer);
  }, [isCounting, levelStore]);
  return { take, levels };
}

const fileId = (file) => `file-${file.name}-${file.size}`; // the same file again is the same song

/**
 * Posters for whatever is played: the song in the air now (`current`, null until it has a few chords) and the last
 * ones heard (`songs`, kept by themselves). A file is read whole as soon as its chart is ready.
 * ownSong: the listener's own copy of the song playing, which already has its poster in the library.
 */
export function useHeardSongs({ session, sessionKey, harmony, levelStore, music, file, chart, match, ownSong }) {
  const { take, levels } = useTake({ session, sessionKey, harmony, levelStore, music, file });
  const [songs, setSongs] = useState(readHeard);
  const dismissed = useRef(new Set());
  const change = useCallback((update) => {
    const next = update(readHeard());
    writeHeard(next);
    setSongs(next);
  }, []);

  const heard = useMemo(() => {
    if (!take) return null;
    const live = takeSong(take, levels.current);
    return file ? chartSong(fileId(file), take.startedAt, chart) ?? (live && { ...live, id: fileId(file) }) : live;
  }, [take, file, chart, levels]);
  // A match from before this song began is about the last one.
  const found = match && take && (file || match.identifiedAt >= take.startedAt) ? match : null;
  const own = found && ownSong ? ownSong : null;
  const title = found?.song.title ?? (file ? parseSongFileName(file.name).title : null);
  const artist = found?.song.artist || (file && !found ? parseSongFileName(file.name).artist : null) || null;
  const song = useMemo(() => heard && { ...heard, title, artist }, [heard, title, artist]);

  const ownId = own?.id;
  useEffect(() => {
    if (!song) return;
    if (ownId) {
      if (readHeard().some(({ id }) => id === song.id)) change((list) => list.filter(({ id }) => id !== song.id));
    } else if (song.durationS >= MIN_KEEP_S && !dismissed.current.has(song.id)) change((list) => putHeard(list, song));
  }, [song, ownId, change]);

  const remove = useCallback((id) => {
    dismissed.current.add(id);
    change((list) => list.filter((entry) => entry.id !== id));
  }, [change]);
  const rename = useCallback((entry, name) => {
    dismissed.current.delete(entry.id);
    change((list) => putHeard(list, { ...entry, name }));
  }, [change]);

  const kept = songs.find(({ id }) => id === song?.id);
  return { current: own ?? (song && { ...song, name: kept?.name ?? null }), isOwn: Boolean(own), songs, remove, rename };
}
