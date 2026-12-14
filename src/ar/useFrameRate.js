import { useEffect, useState } from 'react';

const WINDOW_MS = 1000;

/** Measures requestAnimationFrame rate (updated once per second) while `enabled` is true. */
export function useFrameRate(enabled) {
  const [fps, setFps] = useState(null);

  useEffect(() => {
    if (!enabled || typeof requestAnimationFrame !== 'function') {
      setFps(null);
      return undefined;
    }
    let handle = 0;
    let frames = 0;
    let start = null;

    function tick(now) {
      if (start === null) start = now;
      else frames += 1;
      const elapsed = now - start;
      if (elapsed >= WINDOW_MS) {
        setFps(Math.round((frames * 1000) / elapsed));
        frames = 0;
        start = now;
      }
      handle = requestAnimationFrame(tick);
    }

    handle = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(handle);
  }, [enabled]);

  return fps;
}
