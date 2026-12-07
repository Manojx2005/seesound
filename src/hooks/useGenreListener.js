import { useCallback, useEffect, useRef, useState } from 'react';
import { createAudioEngine } from '../audio/audioEngine.js';
import { createRingBuffer } from '../audio/ringBuffer.js';
import { resample, rms } from '../audio/resample.js';
import { smoothScores, summarize, toMusicFrame } from '../genre/scoring.js';

const MODEL_SAMPLE_RATE = 16000; // AST expects 16 kHz mono
const WINDOW_SECONDS = 8; // audio the model sees per analysis (it was trained on 10 s clips)
const MIN_SECONDS = 3; // wait for this much audio before the first analysis
const TICK_MS = 750; // how often to check whether a new analysis can start
const SMOOTHING = 0.45; // 0 = frozen, 1 = no smoothing
const SILENCE_RMS = 0.003;

/**
 * Owns the model worker and the audio engine, and turns live audio into
 * smoothed genre summaries.
 *
 * session.status: 'idle' | 'starting' | 'listening' | 'silent' | 'ended' | 'stopped' | 'error'
 */
export function useGenreListener() {
  const [model, setModel] = useState({ status: 'loading', loaded: 0, total: 0, error: null });
  const [session, setSession] = useState({ status: 'idle', source: null, error: null });
  const [analysis, setAnalysis] = useState(null); // { summary, frame, ms }
  const [level, setLevel] = useState(0);
  const [player, setPlayer] = useState(null);
  const live = useRef({ worker: null, engine: null, buffer: null, busy: false, smoothed: null, active: false, levelFrame: 0, level: 0, isModelReady: false });

  // Model worker: load once, receive results.
  useEffect(() => {
    const worker = new Worker(new URL('../model/classifier.worker.js', import.meta.url), { type: 'module' });
    live.current.worker = worker;
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') setModel((m) => ({ ...m, loaded: data.loaded, total: data.total }));
      else if (data.type === 'ready') {
        live.current.isModelReady = true; // the analysis loop may already be running
        setModel((m) => ({ ...m, status: 'ready' }));
      }
      else if (data.type === 'result') handleResult(data);
      else if (data.type === 'error') handleWorkerError(data);
    };
    worker.onerror = (event) => setModel((m) => ({ ...m, status: 'error', error: `The model worker crashed: ${event.message}` }));
    worker.postMessage({ type: 'load' });
    return () => {
      worker.terminate();
      live.current.engine?.stop();
    };
  }, []);

  function handleResult({ scores, ms }) {
    const state = live.current;
    state.busy = false;
    if (!state.active) return; // stopped while the model was busy
    state.smoothed = smoothScores(state.smoothed, scores, SMOOTHING);
    const summary = summarize(state.smoothed);
    setAnalysis({ summary, frame: toMusicFrame(performance.now(), summary), ms });
  }

  function handleWorkerError({ id, message }) {
    live.current.busy = false;
    if (id === undefined) setModel((m) => ({ ...m, status: 'error', error: message }));
    else setSession((s) => ({ ...s, status: 'error', error: message }));
  }

  // Analysis loop: runs only while a source is active.
  const isActive = session.status === 'listening' || session.status === 'silent';
  useEffect(() => {
    if (!isActive) return undefined;
    const timer = setInterval(() => {
      const state = live.current;
      const { buffer, engine } = state;
      if (state.busy || !state.isModelReady || buffer.size < engine.sampleRate * MIN_SECONDS) return;
      const recent = buffer.latest(engine.sampleRate * WINDOW_SECONDS);
      const isSilent = rms(recent) < SILENCE_RMS;
      setSession((s) => (s.status === (isSilent ? 'silent' : 'listening') ? s : { ...s, status: isSilent ? 'silent' : 'listening' }));
      if (isSilent) return;
      const audio = resample(recent, engine.sampleRate, MODEL_SAMPLE_RATE);
      state.busy = true;
      state.worker.postMessage({ type: 'classify', id: Date.now(), audio }, [audio.buffer]);
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isActive]);

  const ensureEngine = useCallback(async () => {
    const state = live.current;
    if (state.engine) return state.engine;
    state.engine = await createAudioEngine({
      onChunk: (chunk) => {
        state.buffer.push(chunk);
        state.level = rms(chunk);
        // Coalesce ~20 chunks/s into at most one render per frame.
        state.levelFrame ||= requestAnimationFrame(() => {
          state.levelFrame = 0;
          setLevel(state.level);
        });
      },
    });
    state.buffer = createRingBuffer(Math.ceil(state.engine.sampleRate * WINDOW_SECONDS));
    return state.engine;
  }, []);

  const start = useCallback(async (connect, source) => {
    const state = live.current;
    setSession({ status: 'starting', source, error: null });
    setPlayer(null);
    try {
      const engine = await ensureEngine();
      state.buffer.clear();
      state.smoothed = null;
      setAnalysis(null);
      const element = await connect(engine);
      state.active = true;
      if (element) {
        element.addEventListener('ended', () => setSession((s) => ({ ...s, status: 'ended' })));
        setPlayer(element);
      }
      setSession({ status: 'listening', source, error: null });
    } catch (error) {
      state.active = false;
      const message = error.name === 'NotAllowedError'
        ? 'Microphone access was blocked. Allow it in the address bar and try again.'
        : `Could not start audio: ${error.message}`;
      setSession({ status: 'error', source, error: message });
    }
  }, [ensureEngine]);

  const startMicrophone = useCallback(() => start((engine) => engine.useMicrophone(), 'microphone'), [start]);

  const startFile = useCallback((file) => {
    if (!file.type.startsWith('audio/') && !file.type.startsWith('video/')) {
      setSession({ status: 'error', source: null, error: 'That file isn’t audio. Try an MP3, WAV, M4A or OGG file.' });
      return;
    }
    start((engine) => engine.useFile(file), file.name);
  }, [start]);

  const stop = useCallback(() => {
    live.current.active = false;
    live.current.engine?.stop();
    setPlayer(null);
    setLevel(0);
    setSession((s) => ({ ...s, status: 'stopped' }));
  }, []);

  return { model, session, analysis, level, player, startMicrophone, startFile, stop };
}
