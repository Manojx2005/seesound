import { useCallback, useEffect, useRef } from 'react';
import { lockPortrait } from './phone.js';
import { useCamera } from './useCamera.js';
import { useHarmonyListener } from './useHarmonyListener.js';
import { useWakeLock } from './useWakeLock.js';

const ACTIVE = new Set(['starting', 'listening', 'silent', 'paused']);
const RUNNING_AUDIO = new Set(['starting', 'listening', 'silent']);
const LIVE = new Set(['listening', 'silent']);

/**
 * Coordinates the AR session lifecycle on a phone: camera, lightweight audio listener,
 * Screen Wake Lock, portrait orientation lock, and pausing/resuming when the page is hidden.
 */
export function useArSession({ doc = globalThis.document } = {}) {
  const camera = useCamera();
  const listener = useHarmonyListener();
  const hiddenPauseRef = useRef({ audio: false, camera: false });
  const statusRef = useRef({ audio: listener.session.status, camera: camera.status });
  statusRef.current = { audio: listener.session.status, camera: camera.status };

  const isListening = LIVE.has(listener.session.status);
  const isActive = ACTIVE.has(listener.session.status)
    || camera.status === 'starting' || camera.status === 'on' || camera.status === 'paused';
  const isRunning = RUNNING_AUDIO.has(listener.session.status) || camera.status === 'on';
  const wakeLock = useWakeLock(isRunning, { doc });

  const begin = useCallback((mode = 'microphone') => {
    hiddenPauseRef.current = { audio: false, camera: false };
    // Start audio first while the tap still counts as a user gesture (required on iOS Safari).
    if (mode === 'demo') listener.startDemo();
    else listener.startMicrophone();
    camera.start(camera.facing);
    lockPortrait();
  }, [listener, camera]);

  const end = useCallback(() => {
    hiddenPauseRef.current = { audio: false, camera: false };
    listener.stop();
    camera.stop();
  }, [listener, camera]);

  const resumeFromTap = useCallback(() => {
    hiddenPauseRef.current = { audio: false, camera: false };
    listener.resume();
    if (statusRef.current.camera === 'paused') camera.resume();
  }, [listener, camera]);

  useEffect(() => {
    if (!doc?.addEventListener) return undefined;
    function onVisibility() {
      const current = statusRef.current;
      if (doc.visibilityState === 'hidden') {
        if (RUNNING_AUDIO.has(current.audio)) {
          hiddenPauseRef.current.audio = true;
          listener.pause();
        }
        if (current.camera === 'on' || current.camera === 'starting') {
          hiddenPauseRef.current.camera = true;
          camera.pause();
        }
      } else if (doc.visibilityState === 'visible') {
        if (hiddenPauseRef.current.audio) {
          hiddenPauseRef.current.audio = false;
          listener.resume();
        }
        if (hiddenPauseRef.current.camera) {
          hiddenPauseRef.current.camera = false;
          camera.resume();
        }
      }
    }
    doc.addEventListener('visibilitychange', onVisibility);
    return () => doc.removeEventListener('visibilitychange', onVisibility);
  }, [doc, listener, camera]);

  return { camera, listener, wakeLock, isActive, isListening, begin, end, resumeFromTap };
}
