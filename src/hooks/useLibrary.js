import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../ui/i18n/index.js';
import { decodeFile } from '../audio/decode.js';
import { LANDMARK_RATE, parseSongFileName } from '../library/landmark.js';

const MAX_SONG_SECONDS = 20 * 60; // skip very long files (whole albums, podcasts)
const newId = () => (globalThis.crypto?.randomUUID?.() ?? `song-${Date.now()}-${Math.random().toString(36).slice(2)}`);

/**
 * The user's offline song library: add audio files (fingerprinted on this device),
 * remove them, and match live audio against them.
 */
export function useLibrary() {
  const [songs, setSongs] = useState([]);
  const [adding, setAdding] = useState([]); // titles being added
  const [error, setError] = useState(null);
  const workerRef = useRef(null);
  const pendingMatches = useRef(new Map()); // song matches and saved charts, by request id
  const pendingAdds = useRef(new Map());
  const requestId = useRef(0);

  useEffect(() => {
    const worker = new Worker(new URL('../model/library.worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const pending = pendingMatches.current;
    const imports = pendingAdds.current;
    worker.onmessage = ({ data }) => {
      if (data.type === 'songs') setSongs(data.songs);
      else if (data.type === 'added' || data.type === 'add-error') {
        setAdding((list) => list.filter((item) => item.id !== data.id));
        if (data.type === 'add-error') setError(data.message);
        imports.get(data.id)?.();
        imports.delete(data.id);
      } else if (data.type === 'error') setError(data.message);
      else if (data.type === 'match' || data.type === 'chart') {
        pending.get(data.requestId)?.(data.result);
        pending.delete(data.requestId);
      }
    };
    const shutdown = () => {
      workerRef.current = null;
      worker.terminate();
      imports.forEach((resolve) => resolve());
      imports.clear();
      pending.forEach((resolve) => resolve(null));
      pending.clear();
    };
    worker.onerror = (event) => {
      shutdown();
      setAdding([]);
      setError(t('error.libraryCrashed', { message: event.message }));
    };
    worker.postMessage({ type: 'init' });
    return shutdown;
  }, []);

  const addFiles = useCallback(async (files) => {
    setError(null);
    for (const file of files) {
      const worker = workerRef.current;
      if (!worker) return;
      const id = newId();
      const { title, artist } = parseSongFileName(file.name);
      setAdding((list) => [...list, { id, title }]);
      try {
        const { samples, sampleRate, seconds } = await decodeFile(file, LANDMARK_RATE);
        if (seconds > MAX_SONG_SECONDS) throw new Error('it is longer than 20 minutes');
        if (worker !== workerRef.current) return;
        // Bound memory for a large selection by waiting before decoding the next file.
        await new Promise((resolve) => {
          worker.postMessage({ type: 'add', id, title, artist, samples, sampleRate }, [samples.buffer]);
          pendingAdds.current.set(id, resolve);
        });
      } catch (decodeError) {
        setAdding((list) => list.filter((item) => item.id !== id));
        setError(t('error.addSong', { title, message: decodeError.message }));
      }
    }
  }, []);

  const removeSong = useCallback((id) => workerRef.current?.postMessage({ type: 'remove', id }), []);

  /** Ask the worker something; resolves its answer, or null when the library is not running. */
  const ask = useCallback((message, transfer = []) => new Promise((resolve) => {
    if (!workerRef.current) { resolve(null); return; }
    const id = ++requestId.current;
    pendingMatches.current.set(id, resolve);
    workerRef.current.postMessage({ ...message, requestId: id }, transfer);
  }), []);

  /** Match mono samples at 22,050 Hz. Resolves the matched song (with position, s) or null. */
  const match = useCallback((samples) => ask({ type: 'match', samples }, [samples.buffer]), [ask]);

  /** The saved chord chart of a song ({ segments, key, beatSeconds }), or null. */
  const loadChart = useCallback((id) => ask({ type: 'chart', id }), [ask]);

  return { songs, adding, error, addFiles, removeSong, match, loadChart };
}
