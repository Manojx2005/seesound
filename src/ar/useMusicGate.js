import { useEffect, useState } from 'react';

/** Music must stay quiet this long before the AR light switches off, so a short pause between songs doesn't blink. */
export const MUSIC_HOLD_MS = 1500;

/**
 * True while music plays: on at once when it starts, off only after `holdMs` of silence.
 * @param {boolean} isPlaying what the listener hears right now
 */
export function useMusicGate(isPlaying, holdMs = MUSIC_HOLD_MS) {
  const [isOn, setOn] = useState(isPlaying);
  useEffect(() => {
    if (isPlaying) {
      setOn(true);
      return undefined;
    }
    const timer = setTimeout(() => setOn(false), holdMs);
    return () => clearTimeout(timer);
  }, [isPlaying, holdMs]);
  return isOn;
}
