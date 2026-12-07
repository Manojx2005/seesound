import { useCallback, useEffect, useRef, useState } from 'react';
import { createAudioEngine, listAudioInputs } from '../audio/audioEngine.js';
import { normalizeLoudness, toDbfs } from '../audio/loudness.js';
import { createRingBuffer } from '../audio/ringBuffer.js';
import { resample, rms } from '../audio/resample.js';
import { smoothScores, summarize, toMusicFrame } from '../genre/scoring.js';
import styleEmbeddings from '../style/styleEmbeddings.json';
import { japaneseSummary, loadStyleVectors, scoreStyles } from '../style/styles.js';

const MODEL_SAMPLE_RATE = 16000; // AST expects 16 kHz mono
const CLAP_SAMPLE_RATE = 48000; // CLAP expects 48 kHz mono
const STYLE_VECTORS = loadStyleVectors(styleEmbeddings);
const WINDOW_SECONDS = 6; // recent audio per analysis; shorter reacts faster when the song changes
const MIN_SECONDS = 2; // wait for this much audio before the first analysis
const TICK_MS = 250; // how often to check whether the model is free for the next analysis
const SMOOTHING = 0.6; // 0 = frozen, 1 = no smoothing
const SILENCE_DBFS = -68; // quieter than this counts as silence (external mics can sit around -50 to -60 dBFS)
const INPUT_KEY = 'seesound.inputId';

const readSavedInput = () => { try { return localStorage.getItem(INPUT_KEY); } catch { return null; } };
const saveInput = (id) => { try { if (id) localStorage.setItem(INPUT_KEY, id); else localStorage.removeItem(INPUT_KEY); } catch { /* storage may be blocked */ } };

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
  const [inputs, setInputs] = useState([]); // [{ id, label }]
  const [styleStatus, setStyleStatus] = useState('loading'); // 'loading' | 'ready' | 'error'
  const [inputId, setInputId] = useState(readSavedInput);
  const live = useRef({ worker: null, engine: null, buffer: null, busy: false, smoothed: null, active: false, levelFrame: 0, level: 0, isModelReady: false, isStyleReady: false, styleSmoothed: null, gainDb: 0 });

  const refreshInputs = useCallback(async () => {
    try { setInputs(await listAudioInputs()); } catch { setInputs([]); }
  }, []);

  // Keep the microphone list current when devices are plugged in or out.
  useEffect(() => {
    refreshInputs();
    const devices = navigator.mediaDevices;
    devices?.addEventListener?.('devicechange', refreshInputs);
    return () => devices?.removeEventListener?.('devicechange', refreshInputs);
  }, [refreshInputs]);

  // Model worker: load once, receive results.
  useEffect(() => {
    const worker = new Worker(new URL('../model/classifier.worker.js', import.meta.url), { type: 'module' });
    live.current.worker = worker;
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') setModel((m) => ({ ...m, loaded: data.loaded, total: data.total }));
      else if (data.type === 'ready') {
        live.current.isModelReady = true; // the analysis loop may already be running
        setModel((m) => ({ ...m, status: 'ready', runtime: data.runtime ?? null }));
      }
      else if (data.type === 'style-ready') {
        live.current.isStyleReady = true;
        setStyleStatus('ready');
      } else if (data.type === 'style-error') setStyleStatus('error');
      else if (data.type === 'result') handleResult(data);
      else if (data.type === 'style') handleStyle(data);
      else if (data.type === 'error') handleWorkerError(data);
    };
    worker.onerror = (event) => setModel((m) => ({ ...m, status: 'error', error: `The model worker crashed: ${event.message}` }));
    worker.postMessage({ type: 'load' });
    return () => {
      worker.terminate();
      live.current.engine?.stop();
    };
  }, []);

  function handleResult({ scores, ms, hasStyle }) {
    const state = live.current;
    state.busy = hasStyle; // stay busy until the style result arrives, so runs don't pile up
    if (!state.active) return; // stopped while the model was busy
    state.smoothed = smoothScores(state.smoothed, scores, SMOOTHING);
    const summary = summarize(state.smoothed);
    setAnalysis((previous) => ({ ...previous, summary, frame: toMusicFrame(performance.now(), summary), ms, gainDb: state.gainDb }));
  }

  function handleStyle({ embedding }) {
    const state = live.current;
    state.busy = false;
    if (!state.active || STYLE_VECTORS.length === 0) return;
    state.styleSmoothed = smoothScores(state.styleSmoothed, scoreStyles(embedding, STYLE_VECTORS).probs, SMOOTHING);
    const japan = japaneseSummary(state.styleSmoothed, STYLE_VECTORS);
    setAnalysis((previous) => (previous ? { ...previous, japan } : previous));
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
      const isSilent = toDbfs(rms(recent)) < SILENCE_DBFS;
      setSession((s) => (s.status === (isSilent ? 'silent' : 'listening') ? s : { ...s, status: isSilent ? 'silent' : 'listening' }));
      if (isSilent) return;
      // Quiet input is boosted to a steady level so the model hears it like normal music.
      const { samples: audio, gainDb } = normalizeLoudness(resample(recent, engine.sampleRate, MODEL_SAMPLE_RATE));
      state.gainDb = gainDb;
      const audio48k = state.isStyleReady
        ? normalizeLoudness(resample(recent, engine.sampleRate, CLAP_SAMPLE_RATE)).samples
        : null;
      state.busy = true;
      const transfer = audio48k ? [audio.buffer, audio48k.buffer] : [audio.buffer];
      state.worker.postMessage({ type: 'classify', id: Date.now(), audio, audio48k }, transfer);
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
      state.styleSmoothed = null;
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

  const startMicrophone = useCallback(() => start(async (engine) => {
    try {
      await engine.useMicrophone(inputId);
    } catch (error) {
      if (!inputId || error.name !== 'OverconstrainedError') throw error;
      saveInput(null); // the saved mic was unplugged: fall back to the default one
      setInputId(null);
      await engine.useMicrophone(null);
    }
    refreshInputs(); // device names become readable once permission is granted
  }, 'microphone'), [start, inputId, refreshInputs]);

  const chooseInput = useCallback((id) => {
    const next = id || null;
    saveInput(next);
    setInputId(next);
    if (live.current.active && session.source === 'microphone') {
      live.current.engine.useMicrophone(next).catch((error) => setSession((s) => ({ ...s, status: 'error', error: `Could not switch microphone: ${error.message}` })));
      live.current.buffer.clear();
    }
  }, [session.source]);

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

  return { model, styleStatus, session, analysis, level, player, inputs, inputId, chooseInput, startMicrophone, startFile, stop };
}
