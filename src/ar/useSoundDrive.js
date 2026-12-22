import { useEffect, useRef } from 'react';
import { beatPulse } from './screenFx.js';
import { useReducedMotion } from '../hooks/useReducedMotion.js';

// Fast attack, slower release. Reserve headroom for beats even in compressed recordings.
export function soundDrive(previous, levelDb, pulse, elapsed) {
  const level = Math.max(0, Math.min(1, (levelDb + 54) / 48));
  const target = Math.min(1, level * 0.62 + pulse * 0.42);
  const time = target > previous ? 60 : 280;
  return previous + (target - previous) * (1 - Math.exp(-elapsed / time));
}

// Share one smoothed envelope between the CSS lights and WebGL, without rendering React per frame.
export function useSoundDrive(root, level, beat, active) {
  const reduced = useReducedMotion();
  const drive = useRef(0.5);
  const beatAt = useRef(null);
  beatAt.current = beat?.flashAt;
  useEffect(() => {
    const el = root.current;
    if (!active || reduced || !level) return;
    let last = performance.now();
    let frame;
    function tick(now) {
      if (now - last >= 30) {
        drive.current = soundDrive(drive.current, level.current, beatPulse(now, beatAt.current), now - last);
        el.style.setProperty('--drive', drive.current.toFixed(2));
        last = now;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      drive.current = 0.5;
      el.style.removeProperty('--drive');
    };
  }, [root, level, active, reduced]);
  return drive;
}
