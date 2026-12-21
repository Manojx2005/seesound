import { useCallback, useEffect, useRef } from 'react';
import { keepsListeningWhenHidden } from './musicSources.js';
import { useCamera } from './useCamera.js';
import { useHarmonyListener } from './useHarmonyListener.js';
import { useWakeLock } from './useWakeLock.js';

const ACTIVE = new Set(['starting', 'listening', 'silent', 'paused']);
const RUNNING_AUDIO = new Set(['starting', 'listening', 'silent']);
const LIVE = new Set(['listening', 'silent']);

/**
 * Coordinates the AR session lifecycle on a phone: camera, lightweight audio listener,
 * Screen Wake Lock, and pausing/resuming when the page is hidden.
 */
export function useArSession({ doc = globalThis.document } = {}) {
  const camera = useCamera();
  const listener = useHarmonyListener();
  const hiddenPauseRef = useRef({ audio: false, camera: false });
  const statusRef = useRef({ audio: listener.session.status, camera: camera.status, source: listener.session.source });
  statusRef.current = { audio: listener.session.status, camera: camera.status, source: listener.session.source };

  const isListening = LIVE.has(listener.session.status);
  const isActive = ACTIVE.has(listener.session.status)
    || camera.status === 'starting' || camera.status === 'on' || camera.status === 'paused';
  const isRunning = RUNNING_AUDIO.has(listener.session.status) || camera.status === 'on';
  const wakeLock = useWakeLock(isRunning, { doc });

  /** Starts listening to one source: 'microphone' | 'demo' | 'song' (with the file) | 'computer'. */
  const listenTo = useCallback((mode, file = null) => {
    if (mode === 'demo') return listener.startDemo();
    if (mode === 'song') return listener.startSong(file);
    if (mode === 'computer') return listener.startComputerAudio();
    return listener.startMicrophone();
  }, [listener]);

  const begin = useCallback((mode = 'microphone', file = null) => {
    hiddenPauseRef.current = { audio: false, camera: false };
    // Start audio first while the tap still counts as a user gesture (required on iOS Safari).
    listenTo(mode, file);
    camera.start(camera.facing);
  }, [listenTo, camera]);

  /** Changes what the AR view listens to, keeping the camera running. */
  const switchSource = useCallback((mode, file = null) => {
    hiddenPauseRef.current = { ...hiddenPauseRef.current, audio: false };
    return listenTo(mode, file);
  }, [listenTo]);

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
        // This computer's sound plays on while the person looks at another tab: keep listening to it.
        if (RUNNING_AUDIO.has(current.audio) && !keepsListeningWhenHidden(current.source)) {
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

  return { camera, listener, wakeLock, isActive, isListening, begin, switchSource, end, resumeFromTap };
}
