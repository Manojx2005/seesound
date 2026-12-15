import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../ui/i18n/index.js';
import { createAudioEngine } from '../audio/audioEngine.js';
import { normalizeLoudness, toDbfs } from '../audio/loudness.js';
import { createRingBuffer } from '../audio/ringBuffer.js';
import { resample, rms } from '../audio/resample.js';
import { smoothScores, summarize, toMusicFrame } from '../genre/scoring.js';
import { applyHarmonyEvents, initialHarmony } from '../harmony/state.js';
import { createHarmonyTracker } from '../harmony/tracker.js';
import { summarizeMaest } from '../maest/styles.js';
import { initialInstruments, shownInstruments, updateInstruments } from '../sound/instruments.js';
import styleEmbeddings from '../style/styleEmbeddings.json';
import { japaneseSummary, loadStyleVectors, scoreStyles } from '../style/styles.js';
import { auraFamilies, fuseJapanese, genreRows, headlineCandidate } from '../ui/display.js';
import { emaAlpha, hysteresis, meterLevel, stableOrder, stickyChoice } from '../ui/stabilize.js';
import { useAudioInputs } from './useAudioInputs.js';

const AST_RATE = 16000; // AST and MAEST expect 16 kHz mono
const CLAP_RATE = 48000; // CLAP expects 48 kHz mono
const STYLE_VECTORS = loadStyleVectors(styleEmbeddings);

const BUFFER_SECONDS = 30; // MAEST listens to the last 30 s
const FAST_WINDOW_SECONDS = 6; // AST + CLAP use the last 6 s, so they react quickly to a new song
const MIN_SECONDS = 2; // first fast analysis after this much audio
const DEEP_MIN_SECONDS = 8; // first MAEST analysis after this much audio
const DEEP_INTERVAL_MS = 5000; // MAEST at most this often…
const DEEP_INTERVAL_KNOWN_MS = 15000; // …and less often once the song is identified (frees the CPU)
const SONG_CLIP_RATE = 16000; // sample rate of clips sent for song identification
const TICK_MS = 250;
const SILENCE_DBFS = -68;
const SILENT_TICKS = 4; // ~1 s of silence before the status says so (avoids flicker between notes)
const TAU = Object.freeze({ fast: 2500, style: 3500, deep: 6000 }); // smoothing time constants (ms)
const JAPANESE_SWITCH = Object.freeze({ on: 0.55, off: 0.4 });
const BOOST_SWITCH = Object.freeze({ on: 9, off: 4 }); // dB of boost before the "quiet input" hint shows / hides
const ORDER_MARGIN = 0.04; // list rows swap only when one beats the other by 4 points

function newRunState() {
  return {
    fast: null, fastAt: 0, style: null, styleAt: 0, deep: null, deepAt: 0,
    summary: null, japan: null, deepSummary: null, instruments: initialInstruments, hasInstruments: false,
    headline: null, rowOrder: [], isJapanese: false, isBoosted: false, silentTicks: 0, gainDb: 0, ms: null, deepMs: null,
  };
}

/**
 * Runs the audio engine and both model workers, and turns live audio into a
 * steady display (headline, genre rows, Japanese verdict, aura).
 * session.status: 'idle' | 'starting' | 'listening' | 'silent' | 'ended' | 'stopped' | 'error'
 */
export function useGenreListener(onChunk) {
  const [model, setModel] = useState({ status: 'loading', loaded: 0, total: 0, error: null, runtime: null });
  const [deepStatus, setDeepStatus] = useState({ status: 'waiting', loaded: 0, total: 0 });
  const [styleStatus, setStyleStatus] = useState('loading');
  const [session, setSession] = useState({ status: 'idle', source: null, error: null });
  const [display, setDisplay] = useState(null);
  const [level, setLevel] = useState(0);
  const [harmony, setHarmony] = useState(initialHarmony); // key, chord, tempo and coloured beats
  const [player, setPlayer] = useState(null);
  const [sessionKey, setSessionKey] = useState(0); // changes whenever a new source starts
  const [currentFile, setCurrentFile] = useState(null); // the audio file being analysed (null for the mic)
  const { inputs, inputId, setInputId, refreshInputs } = useAudioInputs();
  const live = useRef({
    fastWorker: null, deepWorker: null, engine: null, buffer: null, harmony: null, active: false,
    fastBusy: false, deepBusy: false, isModelReady: false, isStyleReady: false, isDeepReady: false,
    lastDeepAt: 0, levelFrame: 0, level: 0, shownLevel: 0, shownAt: 0, run: newRunState(), sessionRef: { status: 'idle', source: null }, deepIntervalMs: DEEP_INTERVAL_MS,
  });
  live.current.sessionRef = session;


  /** Recompute what the screen shows from the latest model outputs, holding it steady. */
  const publish = useCallback(() => {
    const state = live.current;
    const { run } = state;
    if (!run.summary) return;
    const now = performance.now();
    const japanese = fuseJapanese(run.japan, run.deepSummary);
    run.isJapanese = hysteresis(run.isJapanese, japanese?.japanese ?? 0, JAPANESE_SWITCH);
    run.isBoosted = hysteresis(run.isBoosted, run.gainDb, BOOST_SWITCH);
    const rows = stableOrder(run.rowOrder, genreRows(run.summary, run.deepSummary), ORDER_MARGIN);
    run.rowOrder = rows.map((r) => r.label);
    const candidate = headlineCandidate({
      summary: run.summary, session: state.sessionRef, deep: run.deepSummary, japanese, isJapanese: run.isJapanese, order: run.rowOrder,
    });
    run.headline = stickyChoice(run.headline, candidate.key, candidate, now);
    setDisplay({
      headline: run.headline.value,
      rows,
      japanese,
      isJapanese: run.isJapanese,
      aura: auraFamilies(run.summary, run.deepSummary),
      music: run.summary.music,
      frame: toMusicFrame(now, run.summary),
      gainDb: run.gainDb,
      isBoosted: run.isBoosted,
      ms: run.ms,
      deepMs: run.deepMs,
      hasDeep: Boolean(run.deepSummary),
      instruments: run.hasInstruments ? shownInstruments(run.instruments) : null,
    });
  }, []);

  const smoothInto = (key, scores, tau) => {
    const { run } = live.current;
    const now = performance.now();
    run[key] = smoothScores(run[key], scores, emaAlpha(run[`${key}At`] ? now - run[`${key}At`] : 0, tau));
    run[`${key}At`] = now;
    return run[key];
  };

  // Fast worker (AST + CLAP) and deep worker (MAEST).
  useEffect(() => {
    const state = live.current;
    const fast = new Worker(new URL('../model/classifier.worker.js', import.meta.url), { type: 'module' });
    const deep = new Worker(new URL('../model/deep.worker.js', import.meta.url), { type: 'module' });
    state.fastWorker = fast;
    state.deepWorker = deep;

    fast.onmessage = ({ data }) => {
      if (data.type === 'progress') setModel((m) => ({ ...m, loaded: data.loaded, total: data.total }));
      else if (data.type === 'ready') {
        state.isModelReady = true;
        setModel((m) => ({ ...m, status: 'ready', runtime: data.runtime ?? null }));
        setDeepStatus((d) => ({ ...d, status: 'loading' }));
        deep.postMessage({ type: 'load' }); // start the big download only after the fast model works
      } else if (data.type === 'style-ready') {
        state.isStyleReady = true;
        setStyleStatus('ready');
      } else if (data.type === 'style-error') setStyleStatus('error');
      else if (data.type === 'result') {
        state.fastBusy = Boolean(data.hasStyle);
        if (!state.active) return;
        state.run.summary = summarize(smoothInto('fast', data.scores, TAU.fast));
        if (data.heads) {
          state.run.instruments = updateInstruments(state.run.instruments, data.heads, performance.now());
          state.run.hasInstruments = true;
        }
        if (state.lensJob?.id === data.id && state.lensJob.run === state.run) {
          state.run.lensModel = {
            heads: data.heads,
            genre: toMusicFrame(0, state.run.summary).genre,
            detail: state.run.lensModel?.detail ?? null,
            embedding: state.run.lensModel?.embedding ?? null,
          };
        }
        state.run.ms = data.ms;
        publish();
      } else if (data.type === 'style') {
        state.fastBusy = false;
        if (!state.active || STYLE_VECTORS.length === 0) return;
        if (state.lensJob?.id === data.id && state.lensJob.run === state.run) {
          state.run.lensModel = {
            ...(state.run.lensModel ?? {}),
            embedding: Array.from(data.embedding),
          };
        }
        state.run.japan = japaneseSummary(smoothInto('style', scoreStyles(data.embedding, STYLE_VECTORS).probs, TAU.style), STYLE_VECTORS);
        publish();
      } else if (data.type === 'error') {
        state.fastBusy = false;
        if (data.id === undefined) setModel((m) => ({ ...m, status: 'error', error: data.message }));
        else setSession((s) => ({ ...s, status: 'error', error: data.message }));
      }
    };
    fast.onerror = (event) => setModel((m) => ({ ...m, status: 'error', error: t('error.workerCrashed', { message: event.message }) }));

    deep.onmessage = ({ data }) => {
      if (data.type === 'progress') setDeepStatus((d) => ({ ...d, loaded: data.loaded, total: data.total }));
      else if (data.type === 'ready') {
        state.isDeepReady = true;
        setDeepStatus((d) => ({ ...d, status: 'ready' }));
      } else if (data.type === 'result') {
        state.deepBusy = false;
        if (!state.active) return;
        state.run.deepSummary = summarizeMaest(smoothInto('deep', data.scores, TAU.deep));
        const topDetail = state.run.deepSummary?.top;
        state.run.lensModel = {
          ...(state.run.lensModel ?? {}),
          detail: topDetail ? {
            top: topDetail.style,
            genre: topDetail.genre,
            label: `${topDetail.genre} · ${topDetail.style}`,
            score: topDetail.score,
          } : null,
        };
        state.run.deepMs = data.ms;
        publish();
      } else if (data.type === 'error') {
        state.deepBusy = false;
        if (data.id === undefined) setDeepStatus((d) => ({ ...d, status: 'error' }));
      }
    };
    deep.onerror = () => setDeepStatus((d) => ({ ...d, status: 'error' }));

    fast.postMessage({ type: 'load' });
    return () => {
      fast.terminate();
      deep.terminate();
      state.engine?.stop();
    };
  }, [publish]);

  // Analysis loop: runs only while a source is active.
  const isActive = session.status === 'listening' || session.status === 'silent';
  useEffect(() => {
    if (!isActive) return undefined;
    const timer = setInterval(() => {
      const state = live.current;
      const { buffer, engine, run } = state;
      const rate = engine.sampleRate;
      if (!state.isModelReady || buffer.size < rate * MIN_SECONDS) return;
      const recent = buffer.latest(rate * FAST_WINDOW_SECONDS);
      const isSilent = toDbfs(rms(recent)) < SILENCE_DBFS;
      run.silentTicks = isSilent ? run.silentTicks + 1 : 0;
      const status = run.silentTicks >= SILENT_TICKS ? 'silent' : 'listening';
      setSession((s) => (s.status === status ? s : { ...s, status }));
      if (isSilent) return;

      if (!state.fastBusy) {
        // Quiet input is boosted to a steady level so the models hear it like normal music.
        const { samples: audio, gainDb } = normalizeLoudness(resample(recent, rate, AST_RATE));
        run.gainDb = gainDb;
        const audio48k = state.isStyleReady ? normalizeLoudness(resample(recent, rate, CLAP_RATE)).samples : null;
        state.fastBusy = true;
        const id = Date.now();
        state.lensJob = { id, run };
        state.fastWorker.postMessage({ type: 'classify', id, audio, audio48k }, audio48k ? [audio.buffer, audio48k.buffer] : [audio.buffer]);
      }

      const now = performance.now();
      if (state.isDeepReady && !state.deepBusy && buffer.size >= rate * DEEP_MIN_SECONDS && now - state.lastDeepAt >= state.deepIntervalMs) {
        const audio = normalizeLoudness(resample(buffer.latest(rate * BUFFER_SECONDS), rate, AST_RATE)).samples;
        state.deepBusy = true;
        state.lastDeepAt = now;
        state.deepWorker.postMessage({ type: 'classify', id: Date.now(), audio }, [audio.buffer]);
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isActive]);

  const ensureEngine = useCallback(async () => {
    const state = live.current;
    if (state.engine) return state.engine;
    state.engine = await createAudioEngine({
      onChunk: (chunk, quality) => {
        state.buffer.push(chunk);
        state.level = rms(chunk);
        if (state.active && state.harmony) {
          const receivedAt = quality?.presentAt ?? performance.now();
          const events = state.harmony.push(chunk); // ~1 ms per chunk, so it runs right here
          const elapsed = state.harmony.elapsed();
          if (events.length > 0) setHarmony((h) => applyHarmonyEvents(h, events.map((event) => event.type === 'beat'
            ? { ...event, flashAt: receivedAt + (event.time - elapsed) * 1000 } : event)));
          onChunk?.(chunk, { sampleRate: state.engine.sampleRate, run: state.run, events, quality, model: state.run.lensModel ?? null });
        }
        // Coalesce ~20 chunks/s into at most one render per frame.
        state.levelFrame ||= requestAnimationFrame((now) => {
          state.levelFrame = 0;
          state.shownLevel = meterLevel(state.shownLevel, state.level, now - state.shownAt);
          state.shownAt = now;
          setLevel(state.shownLevel);
        });
      },
    });
    state.buffer = createRingBuffer(Math.ceil(state.engine.sampleRate * BUFFER_SECONDS));
    state.harmony = createHarmonyTracker({ sampleRate: state.engine.sampleRate });
    return state.engine;
  }, [onChunk]);

  /** Forget everything heard so far (new source or new microphone). */
  const resetRun = () => {
    const state = live.current;
    state.buffer?.clear();
    state.harmony?.reset();
    setHarmony(initialHarmony);
    state.run = newRunState();
    state.lastDeepAt = 0;
    setDisplay(null);
    setSessionKey((k) => k + 1);
  };

  /** Run MAEST less often once the song is identified, to keep the CPU free. */
  const setSongKnown = useCallback((isKnown) => {
    live.current.deepIntervalMs = isKnown ? DEEP_INTERVAL_KNOWN_MS : DEEP_INTERVAL_MS;
  }, []);

  /** The last `seconds` of audio at `rate` Hz, level-normalised (for song identification), or null if not enough yet. */
  const getClip = useCallback((seconds, rate = SONG_CLIP_RATE) => {
    const { buffer, engine, active } = live.current;
    if (!active || !buffer || buffer.size < engine.sampleRate * seconds) return null;
    const samples = normalizeLoudness(resample(buffer.latest(engine.sampleRate * seconds), engine.sampleRate, rate)).samples;
    return { samples, sampleRate: rate };
  }, []);

  const start = useCallback(async (connect, source) => {
    const state = live.current;
    setSession({ status: 'starting', source, error: null });
    setPlayer(null);
    try {
      const engine = await ensureEngine();
      resetRun();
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
        ? t('error.micBlocked')
        : t('error.startAudio', { message: error.message });
      setSession({ status: 'error', source, error: message });
    }
  }, [ensureEngine]);

  const startMicrophone = useCallback(() => start(async (engine) => {
    setCurrentFile(null);
    try {
      await engine.useMicrophone(inputId);
    } catch (error) {
      if (!inputId || error.name !== 'OverconstrainedError') throw error;
      setInputId(null); // the saved mic was unplugged: fall back to the default one
      await engine.useMicrophone(null);
    }
    refreshInputs(); // device names become readable once permission is granted
  }, 'microphone'), [start, inputId, setInputId, refreshInputs]);

  const chooseInput = useCallback((id) => {
    setInputId(id);
    if (live.current.active && session.source === 'microphone') {
      live.current.engine.useMicrophone(id || null)
        .then(resetRun)
        .catch((error) => setSession((s) => ({ ...s, status: 'error', error: t('error.switchMic', { message: error.message }) })));
    }
  }, [session.source, setInputId]);

  const startFile = useCallback((file) => {
    if (!file.type.startsWith('audio/') && !file.type.startsWith('video/')) {
      setSession({ status: 'error', source: null, error: t('error.notAudio') });
      return;
    }
    setCurrentFile(file);
    start((engine) => engine.useFile(file), file.name);
  }, [start]);

  const stop = useCallback(() => {
    live.current.active = false;
    live.current.engine?.stop();
    setPlayer(null);
    setLevel(0);
    setSession((s) => ({ ...s, status: 'stopped' }));
  }, []);

  return {
    model, deepStatus, styleStatus, session, display, harmony, level, player, sessionKey, getClip, setSongKnown, currentFile,
    inputs, inputId, chooseInput, startMicrophone, startFile, stop,
  };
}
