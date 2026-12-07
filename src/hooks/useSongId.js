import { useCallback, useEffect, useRef, useState } from 'react';
import { identifySamples, lookupItunes } from '../song/api.js';
import { songGenreInfo } from '../song/genres.js';
import { fetchLyrics } from '../song/lyrics.js';
import { SONG_ID, confirmsCandidate, hasSongEnded, nextIdentifyAt } from '../song/schedule.js';

const ENABLED_KEY = 'seesound.songId';
const CHECK_MS = 1000;
const readEnabled = () => { try { return localStorage.getItem(ENABLED_KEY) === 'on'; } catch { return false; } };
const saveEnabled = (on) => { try { localStorage.setItem(ENABLED_KEY, on ? 'on' : 'off'); } catch { /* storage may be blocked */ } };
const BLOCKING_CODES = new Set([900, 901]); // invalid token / free limit reached: stop automatic attempts

// status: 'idle' | 'identifying' | 'candidate' (one hit, being double-checked) | 'match' (confirmed) | 'no-match' | 'error'
const initialState = () => ({ status: 'idle', match: null, candidate: null, lyrics: null, error: null, lastAttemptAt: null, noMatchStreak: 0, isBlocked: false });

/**
 * Online song identification (opt-in: sends 10 s of audio to AudD through our
 * server route), plus album art, store genre and synced lyrics.
 * getClip(seconds) → { samples, sampleRate } | null; sessionKey changes on every new source.
 */
export function useSongId({ getClip, isListening, sessionKey }) {
  const [enabled, setEnabledState] = useState(readEnabled);
  const [state, setState] = useState(initialState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const requestRef = useRef(0);

  // A new source means a new song: forget the old one.
  useEffect(() => {
    requestRef.current += 1;
    setState(initialState());
  }, [sessionKey]);

  const identify = useCallback(async () => {
    const clip = getClip(SONG_ID.clipSeconds);
    if (!clip) {
      setState((s) => ({ ...s, error: { message: `Listen for at least ${SONG_ID.clipSeconds} seconds first.` } }));
      return;
    }
    const requestId = ++requestRef.current;
    const startedAt = Date.now();
    const clipStartedAt = startedAt - SONG_ID.clipSeconds * 1000;
    setState((s) => ({ ...s, status: 'identifying', error: null, lastAttemptAt: startedAt }));
    const result = await identifySamples(clip.samples, clip.sampleRate);
    if (requestId !== requestRef.current) return; // the source changed meanwhile

    if (result.status === 'match') {
      const song = { ...result.song };
      if (!song.artwork || song.genres.length === 0) {
        const extra = await lookupItunes(song);
        song.artwork ??= extra.artwork;
        if (song.genres.length === 0) song.genres = extra.genres;
      }
      if (requestId !== requestRef.current) return;
      const hit = { song, genre: songGenreInfo(song.genres), identifiedAt: Date.now(), clipStartedAt };
      const previous = stateRef.current;
      const confirmed = confirmsCandidate(previous.candidate, hit) || confirmsCandidate(previous.match, hit);
      if (!confirmed) {
        // First sighting (or a different song): double-check before showing it as the song.
        const ended = hasSongEnded(previous.match, Date.now());
        const disagrees = Boolean(previous.candidate); // a second guess that doesn't confirm the first
        setState((s) => ({
          ...s, status: 'candidate', candidate: hit, noMatchStreak: disagrees ? s.noMatchStreak + 1 : 0,
          match: ended ? null : s.match, lyrics: ended ? null : s.lyrics,
        }));
        return;
      }
      const isSameAsShown = previous.match && confirmsCandidate(previous.match, hit);
      setState((s) => ({ ...s, status: 'match', match: hit, candidate: null, noMatchStreak: 0, lyrics: isSameAsShown ? s.lyrics : null }));
      if (isSameAsShown) return;
      const lyrics = await fetchLyrics(song).catch(() => null);
      if (requestId === requestRef.current) setState((s) => ({ ...s, lyrics }));
    } else if (result.status === 'no-match') {
      const ended = hasSongEnded(stateRef.current.match, Date.now());
      setState((s) => ({ ...s, status: 'no-match', candidate: null, noMatchStreak: s.noMatchStreak + 1, match: ended ? null : s.match, lyrics: ended ? null : s.lyrics }));
    } else {
      const code = result.error?.code;
      setState((s) => ({ ...s, status: 'error', error: result.error ?? { message: 'Identification failed.' }, isBlocked: s.isBlocked || BLOCKING_CODES.has(code) }));
    }
  }, [getClip]);

  // Automatic identification while listening.
  useEffect(() => {
    if (!enabled || !isListening) return undefined;
    const timer = setInterval(() => {
      const at = nextIdentifyAt({ ...stateRef.current, enabled });
      if (at !== null && Date.now() >= at && getClip(SONG_ID.clipSeconds)) identify();
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [enabled, isListening, identify, getClip]);

  const setEnabled = useCallback((on) => {
    saveEnabled(on);
    setEnabledState(on);
    if (on) setState((s) => ({ ...s, isBlocked: false }));
  }, []);

  return { enabled, setEnabled, identifyNow: identify, ...state };
}
