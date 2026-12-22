import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseSongFileName } from '../library/landmark.js';
import { MIN_KEEP_S, addChanges, chartSong, isSameMatch, newTake, songBeganAt, splitTake, takeSong } from './take.js';
import { putHeard, readHeard, writeHeard } from './heardStore.js';

const NO_MUSIC = 0.15; // the "is it music?" score under which nobody is playing
const BREAK_MS = 8000; // this long without music, and the next chords are another song
const LEVEL_MS = 1000;
const levelsOf = (samples) => samples.map(({ level }) => level);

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
    const timer = setInterval(() => { levels.current = [...levels.current, { at: Date.now(), level: levelStore.get() }]; }, LEVEL_MS);
    return () => clearInterval(timer);
  }, [isCounting, levelStore]);
  return { take, setTake, levels };
}

const fileId = (file) => `file-${file.name}-${file.size}`; // the same file again is the same song

/**
 * Posters for whatever is played: the song in the air now (`current`, null until it has a few chords) and the last
 * ones heard (`songs`, kept by themselves). A file is read whole as soon as its chart is ready.
 * ownSong: the listener's own copy of the song playing, which already has its poster in the library.
 */
export function useHeardSongs({ session, sessionKey, harmony, levelStore, music, file, chart, match, ownSong }) {
  const { take, setTake, levels } = useTake({ session, sessionKey, harmony, levelStore, music, file });
  const [songs, setSongs] = useState(readHeard);
  const dismissed = useRef(new Set());
  const change = useCallback((update) => {
    const next = update(readHeard());
    writeHeard(next);
    setSongs(next);
  }, []);

  const heard = useMemo(() => {
    if (!take) return null;
    const live = takeSong(take, levelsOf(levels.current));
    return file ? chartSong(fileId(file), take.startedAt, chart) ?? (live && { ...live, id: fileId(file) }) : live;
  }, [take, file, chart, levels]);
  // A match from before this song began is about the last one.
  const fresh = match && take && (file || match.identifiedAt >= take.startedAt) ? match : null;
  // Songs can follow each other without a pause: another confirmed song ends this one, which keeps its own name.
  const isNext = Boolean(!file && fresh && take.match && !isSameMatch(fresh, take.match));
  const found = isNext ? take.match : fresh ?? (file ? null : take?.match) ?? null;
  useEffect(() => {
    if (!fresh || file) return;
    if (!isNext) { setTake((current) => current && { ...current, match: fresh }); return; }
    // Joined halfway through, it seems to have begun long ago: the song before was still playing when last recognised.
    const beganAt = Math.max(songBeganAt(fresh), take.match.identifiedAt);
    const nextId = `heard-${Date.now()}`;
    const cut = (current) => splitTake(current, beganAt, nextId, fresh);
    const before = takeSong(cut(take)[0], levelsOf(levels.current.filter(({ at }) => at <= beganAt)));
    // The song before was kept with the first chords of this one in it: keep it again without them.
    if (readHeard().some(({ id }) => id === take.id)) {
      change((list) => (before ? putHeard(list, { ...before, title: found.song.title, artist: found.song.artist || null }) : list.filter(({ id }) => id !== take.id)));
    }
    levels.current = levels.current.filter(({ at }) => at > beganAt);
    setTake((current) => current && cut(current)[1]);
  }, [fresh]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new match names or ends a song
  const own = found && !isNext && ownSong ? ownSong : null;
  const title = found?.song.title ?? (file ? parseSongFileName(file.name).title : null);
  const artist = found?.song.artist || (file && !found ? parseSongFileName(file.name).artist : null) || null;
  const song = useMemo(() => heard && { ...heard, title, artist }, [heard, title, artist]);

  const ownId = own?.id;
  useEffect(() => {
    if (!song || isNext) return;
    if (ownId) {
      if (readHeard().some(({ id }) => id === song.id)) change((list) => list.filter(({ id }) => id !== song.id));
    } else if (song.durationS >= MIN_KEEP_S && !dismissed.current.has(song.id)) change((list) => putHeard(list, song));
  }, [song, ownId, isNext, change]);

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
