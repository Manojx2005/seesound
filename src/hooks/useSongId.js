import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../ui/i18n/index.js';
import { decodeFile } from '../audio/decode.js';
import { LANDMARK_RATE } from '../library/landmark.js';
import { DEFAULT_ONLINE, fetchOnlineConfig, identifySamples } from '../song/api.js';
import { initChromaprint } from '../song/chromaprint.js';
import { songGenreInfo } from '../song/genres.js';
import { fetchLyrics } from '../song/lyrics.js';
import { confirmsCandidate, hasSongEnded, nextIdentifyAt } from '../song/schedule.js';
import { SOURCES, acoustidEnabled, enrichSong, identifyWithAcoustid, libraryHit } from '../song/sources.js';
import { useSongProgressions } from '../progressions/useSongProgressions.js';
import chromaprintWasmUrl from 'rusty-chromaprint-wasm/dist/rusty_chromaprint_wasm_bg.wasm?url';

const ENABLED_KEY = 'seesound.songId';
const CHECK_MS = 1000;
const LIBRARY_EVERY_MS = 3000; // local matching is cheap, so check often
const LIBRARY_CLIP_SECONDS = 8;
const ACOUSTID_RATE = 11025; // Chromaprint works at 11,025 Hz internally
const readEnabled = () => { try { return localStorage.getItem(ENABLED_KEY) === 'on'; } catch { return false; } };
const saveEnabled = (on) => { try { localStorage.setItem(ENABLED_KEY, on ? 'on' : 'off'); } catch { /* storage may be blocked */ } };
const BLOCKING_CODES = new Set(['key', 'quota']); // missing/invalid key or monthly allowance used: stop automatic attempts
const NO_CHANGES = Object.freeze([]);

// status: 'idle' | 'identifying' | 'candidate' (online hit being double-checked) | 'match' | 'no-match' | 'error'
const initialState = () => ({ status: 'idle', match: null, candidate: null, lyrics: null, error: null, lastAttemptAt: null, noMatchStreak: 0, isBlocked: false });

/**
 * Song identification from three sources, best first:
 * 1. your offline library (landmark fingerprints, on this device),
 * 2. AcoustID for audio files (Chromaprint; needs a free key on the server),
 * 3. Shazam or AudioTag online, whichever the server has a key for (opt-in: sends a short clip).
 * Adds album art, store genre and synced lyrics. getClip(seconds, rate) → { samples, sampleRate } | null.
 * file / player: the audio file being analysed and its <audio> element (null for the mic).
 */
export function useSongId({ getClip, isListening, sessionKey, library, file = null, player = null, changes = NO_CHANGES }) {
  const [enabled, setEnabledState] = useState(readEnabled);
  const [state, setState] = useState(initialState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const requestRef = useRef(0);
  const libraryCandidate = useRef(null);
  const songRevision = useRef(0);
  const matchLibrary = library.match; // stable (useCallback), unlike the library object itself
  const [online, setOnline] = useState(DEFAULT_ONLINE); // the server's recognition service and its clip format

  useEffect(() => {
    let cancelled = false;
    fetchOnlineConfig().then((config) => { if (!cancelled) setOnline(config); });
    return () => { cancelled = true; };
  }, []);

  // A new source means a new song: forget the old one.
  useEffect(() => {
    requestRef.current += 1;
    libraryCandidate.current = null;
    setState(initialState());
  }, [sessionKey]);

  /** Show a confirmed hit, then fill in art, genre and lyrics (once per song). */
  const showMatch = useCallback(async (hit, requestId) => {
    const previous = stateRef.current.match;
    const isSameSong = previous && previous.libraryId === hit.libraryId
      && previous.song.title === hit.song.title && previous.song.artist === hit.song.artist;
    if (isSameSong) {
      setState((s) => ({ ...s, status: 'match', candidate: null,
        match: { ...s.match, ...hit, song: { ...s.match.song, timecode: hit.song.timecode } } }));
      return;
    }
    const revision = ++songRevision.current;
    setState((s) => ({ ...s, status: 'match', candidate: null, noMatchStreak: 0, error: null, match: { ...hit, genre: songGenreInfo(hit.song.genres) }, lyrics: null }));
    const song = await enrichSong(hit.song).catch(() => hit.song);
    if (requestId !== requestRef.current || revision !== songRevision.current) return;
    setState((s) => ({ ...s, match: { ...s.match, song, genre: songGenreInfo(song.genres) } }));
    const lyrics = song.artist ? await fetchLyrics(song).catch(() => null) : null;
    if (requestId === requestRef.current && revision === songRevision.current) setState((s) => ({ ...s, lyrics }));
  }, []);

  // 1. Offline library: match the last 8 s every 3 s; two consistent matches confirm.
  const hasLibrary = library.songs.length > 0;
  useEffect(() => {
    if (!hasLibrary || !isListening) return undefined;
    let busy = false;
    const timer = setInterval(async () => {
      const clip = busy ? null : getClip(LIBRARY_CLIP_SECONDS, LANDMARK_RATE);
      if (!clip) return;
      busy = true;
      const requestId = requestRef.current;
      const clipEndedAt = Date.now();
      const result = await matchLibrary(clip.samples);
      busy = false;
      if (!result || requestId !== requestRef.current) return;
      const hit = libraryHit(result, LIBRARY_CLIP_SECONDS, clipEndedAt);
      const current = stateRef.current.match;
      if (confirmsCandidate(libraryCandidate.current, hit) || (current?.source === SOURCES.library && confirmsCandidate(current, hit))) {
        libraryCandidate.current = null;
        showMatch(hit, requestId);
      } else libraryCandidate.current = hit;
    }, LIBRARY_EVERY_MS);
    return () => clearInterval(timer);
  }, [hasLibrary, isListening, getClip, matchLibrary, showMatch]);

  // 2. Audio files: Chromaprint + AcoustID (whole-file fingerprint, so one confident answer is enough).
  useEffect(() => {
    if (!file) return undefined;
    let cancelled = false;
    (async () => {
      if (!(await acoustidEnabled())) return;
      const requestId = requestRef.current;
      await initChromaprint(fetch(chromaprintWasmUrl));
      const result = await identifyWithAcoustid(await decodeFile(file, ACOUSTID_RATE));
      if (cancelled || requestId !== requestRef.current || stateRef.current.match?.source === SOURCES.library) return;
      if (result.status === 'match') {
        const hit = { song: result.song, source: SOURCES.acoustid, identifiedAt: Date.now(), clipStartedAt: Date.now(), getPosition: () => player?.currentTime ?? null };
        showMatch(hit, requestId);
      } else if (result.status === 'error') setState((s) => ({ ...s, error: result.error }));
    })().catch((error) => { if (!cancelled) setState((s) => ({ ...s, error: { message: t('error.acoustid', { message: error.message }) } })); });
    return () => { cancelled = true; };
  }, [file, player, showMatch]);

  // 3. Online (Shazam or AudioTag, opt-in). A first hit is a candidate until a second one ~6 s later names the same song.
  const identify = useCallback(async () => {
    const { clipSeconds, clipRate } = online;
    const clip = getClip(clipSeconds, clipRate);
    if (!clip) {
      setState((s) => ({ ...s, error: { message: t('error.listenFirst', { seconds: clipSeconds }) } }));
      return;
    }
    const requestId = ++requestRef.current;
    const startedAt = Date.now();
    setState((s) => ({ ...s, status: 'identifying', error: null, lastAttemptAt: startedAt }));
    const result = await identifySamples(clip.samples, clip.sampleRate);
    if (requestId !== requestRef.current) return; // the source changed meanwhile

    const previous = stateRef.current;
    if (result.status === 'match') {
      const hit = { song: result.song, source: online.provider ?? SOURCES.audiotag, identifiedAt: Date.now(), clipStartedAt: startedAt - clipSeconds * 1000 };
      if (confirmsCandidate(previous.candidate, hit) || confirmsCandidate(previous.match, hit)) {
        showMatch(hit, requestId);
        return;
      }
      const ended = hasSongEnded(previous.match, Date.now());
      const disagrees = Boolean(previous.candidate); // a second guess that doesn't confirm the first
      setState((s) => ({
        ...s, status: 'candidate', candidate: hit, noMatchStreak: disagrees ? s.noMatchStreak + 1 : 0,
        match: ended ? null : s.match, lyrics: ended ? null : s.lyrics,
      }));
    } else if (result.status === 'no-match') {
      const ended = hasSongEnded(previous.match, Date.now());
      setState((s) => ({ ...s, status: 'no-match', candidate: null, noMatchStreak: s.noMatchStreak + 1, match: ended ? null : s.match, lyrics: ended ? null : s.lyrics }));
    } else {
      const code = result.error?.code;
      setState((s) => ({ ...s, status: 'error', error: result.error ?? { message: t('error.identifyFailed') }, isBlocked: s.isBlocked || BLOCKING_CODES.has(code) }));
    }
  }, [getClip, showMatch, online]);

  // Automatic online identification while listening (skipped while the library has the song).
  useEffect(() => {
    if (!enabled || !isListening) return undefined;
    const timer = setInterval(() => {
      if (stateRef.current.match?.source === SOURCES.library) return;
      const at = nextIdentifyAt({ ...stateRef.current, enabled });
      if (at !== null && Date.now() >= at && getClip(online.clipSeconds)) identify();
    }, CHECK_MS);
    return () => clearInterval(timer);
  }, [enabled, isListening, identify, getClip, online.clipSeconds]);

  const setEnabled = useCallback((on) => {
    saveEnabled(on);
    setEnabledState(on);
    if (on) setState((s) => ({ ...s, isBlocked: false }));
  }, []);

  const progressions = useSongProgressions(state.match, state.candidate, changes);
  const libraryMatch = state.match?.chart?.segments.length && library.songs.some((s) => s.id === state.match.libraryId)
    ? state.match : null;
  return { enabled, setEnabled, identifyNow: identify, online, libraryMatch, ...state, ...progressions };
}
