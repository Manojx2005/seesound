import { useCallback, useRef, useState } from 'react';
import { createSilentPlayer } from '../learn/silentPlayer.js';

/**
 * The library song open in Learn, or null: { song, chart, player }. loadChart(id) reads its saved chords.
 * open(song) resolves to whether the song had chords to show; only the latest request counts.
 */
export function useSavedSong(loadChart) {
  const [saved, setSaved] = useState(null);
  const latest = useRef(0);
  const open = useCallback(async (song) => {
    const request = ++latest.current;
    const chart = await loadChart(song.id);
    if (request !== latest.current || !chart?.segments.length) return false;
    setSaved({ song, chart: { status: 'ready', chart, error: null }, player: createSilentPlayer(song.durationS) });
    return true;
  }, [loadChart]);
  const close = useCallback(() => { latest.current += 1; setSaved(null); }, []);
  return { saved, open, close };
}
