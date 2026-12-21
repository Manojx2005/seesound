import { useCallback, useEffect, useRef, useState } from 'react';
import { createAudioEngine } from '../audio/audioEngine.js';
import { applyHarmonyEvents, initialHarmony } from '../harmony/state.js';
import { t } from '../ui/i18n/index.js';
import { renderDemo } from './demoSong.js';
import { createHarmonyRun } from './harmonyRun.js';
import { isMelodyOff } from './phone.js';

const EMPTY_STATS = Object.freeze({ levelDb: -Infinity, processMs: 0, melodyMs: 0, chunks: 0, leadMs: null });
const RESUME_TIMEOUT_MS = 800;
const DEMO_CACHE = new Map();

function demoSamplesFor(sampleRate) {
  if (!DEMO_CACHE.has(sampleRate)) DEMO_CACHE.set(sampleRate, renderDemo(sampleRate, 4));
  return DEMO_CACHE.get(sampleRate);
}

function audioErrorMessage(error) {
  if (error?.name === 'NotAllowedError') return t('error.micBlocked');
  if (error?.name === 'NotSupportedError') return t('ar.audioUnsupported');
  return t('error.startAudio', { message: error?.message ?? String(error) });
}

/** Synchronously creates and resumes an AudioContext inside the tap gesture (required on iOS Safari). */
function unlockAudio(state) {
  if (!state.context) {
    const AudioCtx = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AudioCtx) throw Object.assign(new Error('no Web Audio'), { name: 'NotSupportedError' });
    state.context = new AudioCtx();
  }
  state.context.resume?.().catch(() => {});
  return state.context;
}

async function waitForRunning(context) {
  let timer = null;
  try {
    await Promise.race([
      Promise.resolve(context.resume?.()).catch(() => {}),
      new Promise((resolve) => { timer = setTimeout(resolve, RESUME_TIMEOUT_MS); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
  return context?.state === 'running';
}

async function ensureEngine(state, onChunk) {
  if (state.engine) return state.engine;
  if (!state.enginePromise) {
    state.enginePromise = createAudioEngine({ onChunk, context: state.context }).catch((error) => {
      state.enginePromise = null;
      throw error;
    });
  }
  const engine = await state.enginePromise;
  state.engine = engine;
  state.run ??= createHarmonyRun({ sampleRate: engine.sampleRate, enableMelody: !isMelodyOff() });
  return engine;
}

/**
 * Lightweight audio listener for the AR view: runs only the audio capture worklet and the
 * harmony tracker (no ML model workers or downloads).
 * session.status: 'idle' | 'starting' | 'listening' | 'silent' | 'paused' | 'stopped' | 'error'
 */
export function useHarmonyListener() {
  const [session, setSession] = useState({ status: 'idle', source: null, error: null });
  const [harmony, setHarmony] = useState(initialHarmony);
  const [melody, setMelody] = useState(null);
  const [isMusic, setIsMusic] = useState(false);
  const live = useRef({
    context: null, engine: null, enginePromise: null, run: null,
    active: false, source: null, pausedSource: null, runId: 0,
  });

  const handleChunk = useCallback((chunk, quality) => {
    const state = live.current;
    if (!state.active || !state.run) return;
    const { events, isSilent, isMusic: heardMusic, melody: next } = state.run.push(chunk, quality);
    setIsMusic((prev) => (prev === heardMusic ? prev : heardMusic));
    if (events.length > 0) setHarmony((prev) => applyHarmonyEvents(prev, events));
    setMelody((prev) => (prev?.midi === next?.midi ? prev : next));
    const status = isSilent ? 'silent' : 'listening';
    setSession((prev) => (prev.status === status ? prev : { ...prev, status }));
  }, []);

  const start = useCallback(async (connect, source, options = {}) => {
    const state = live.current;
    const runId = state.runId + 1;
    state.runId = runId;
    state.pausedSource = null;
    state.source = source;
    setSession({ status: 'starting', source, error: null });
    try {
      unlockAudio(state);
      const engine = await ensureEngine(state, handleChunk);
      if (runId !== state.runId) return false;
      state.run.reset();
      if (!options.keepHarmony) {
        setHarmony(initialHarmony);
        setMelody(null);
    setIsMusic(false);
      }
      await connect(engine, runId);
      if (runId !== state.runId) {
        engine.stop();
        return false;
      }
      state.active = true;
      setSession({ status: 'listening', source, error: null });
      return true;
    } catch (error) {
      if (runId === state.runId) {
        state.active = false;
        setSession({ status: 'error', source, error: audioErrorMessage(error) });
      }
      return false;
    }
  }, [handleChunk]);

  const connectFor = useCallback((source) => {
    if (source === 'microphone') return (engine) => engine.useMicrophone(null);
    if (source === 'demo') {
      return (engine, runId) => {
        const samples = demoSamplesFor(engine.sampleRate);
        const isCurrent = () => live.current.runId === runId;
        const play = () => engine.useBuffer(samples, isCurrent, () => {
          if (live.current.active && isCurrent()) {
            play().catch((error) => {
              if (isCurrent()) {
                live.current.active = false;
                setSession({ status: 'error', source: 'demo', error: audioErrorMessage(error) });
              }
            });
          }
        });
        return play();
      };
    }
    return null;
  }, []);

  const startMicrophone = useCallback(() => start(connectFor('microphone'), 'microphone'), [start, connectFor]);
  const startDemo = useCallback(() => start(connectFor('demo'), 'demo'), [start, connectFor]);

  const pause = useCallback(() => {
    const state = live.current;
    if (!state.active && !state.source) return;
    const source = state.source;
    state.active = false;
    state.pausedSource = source;
    state.runId += 1;
    state.engine?.stop();
    state.context?.suspend?.().catch(() => {});
    setSession({ status: 'paused', source, error: null });
  }, []);

  const resume = useCallback(async () => {
    const state = live.current;
    const source = state.pausedSource;
    if (!source) return false;
    try {
      const ctx = unlockAudio(state);
      const running = await waitForRunning(ctx);
      if (!running) {
        setSession({ status: 'paused', source, error: null, blocked: true });
        return false;
      }
      const connect = connectFor(source);
      if (!connect) return false;
      return start(connect, source, { keepHarmony: true });
    } catch (error) {
      setSession({ status: 'error', source, error: audioErrorMessage(error) });
      return false;
    }
  }, [connectFor, start]);

  const stop = useCallback(() => {
    const state = live.current;
    state.active = false;
    state.pausedSource = null;
    state.runId += 1;
    state.engine?.stop();
    setMelody(null);
    setIsMusic(false);
    setSession((prev) => ({ ...prev, status: 'stopped' }));
  }, []);

  const getStats = useCallback(() => {
    const state = live.current;
    const base = state.run ? state.run.stats() : EMPTY_STATS;
    return { ...base, sampleRate: state.engine?.sampleRate ?? null, contextState: state.context?.state ?? null, source: state.source };
  }, []);

  useEffect(() => () => {
    const state = live.current;
    state.active = false;
    state.runId += 1;
    state.engine?.stop();
    state.context?.close?.();
  }, []);

  return { session, harmony, melody, isMusic, startMicrophone, stop, startDemo, pause, resume, getStats };
}
