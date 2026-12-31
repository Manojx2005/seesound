import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../ui/i18n/index.js';
import { canShareComputerAudio, shareComputerAudio } from '../ar/musicSources.js';
import { isTouchDevice } from '../ar/phoneAddress.js';
import { createAudioEngine } from '../audio/audioEngine.js';
import { normalizeLoudness, toDbfs } from '../audio/loudness.js';
import { createRingBuffer } from '../audio/ringBuffer.js';
import { resample, rms } from '../audio/resample.js';
import { likelyFamilies } from '../genre/blend.js';
import { smoothScores, summarize, toMusicFrame } from '../genre/scoring.js';
import { applyHarmonyEvents, initialHarmony, isSameHarmonyView } from '../harmony/state.js';
import { afterListening, listeningParts, loadListening } from '../harmony/listening.js';
import { initialInstruments, shownInstruments, updateInstruments } from '../sound/instruments.js';
import { japaneseSummary, loadStyleVectors, scoreStyles } from '../style/styles.js';
import { genreRows, headlineCandidate } from '../ui/display.js';
import { emaAlpha, hysteresis, meterLevel, stableOrder, stickyChoice } from '../ui/stabilize.js';
import { createLevelStore } from './levelStore.js';
import { useMemorySaver } from './memorySaver.js';
import { useAudioInputs } from './useAudioInputs.js';

/** Sources that are not a file. 'device': music playing on this phone, heard through its microphone. */
const LIVE_SOURCES = new Set(['microphone', 'device', 'computer']);
const MIC_SOURCES = new Set(['microphone', 'device']);

let styleVectors = null;
const getStyleVectors = () => { styleVectors ??= loadStyleVectors(listeningParts().styleEmbeddings); return styleVectors; };

const BUFFER_SECONDS = 30; // the longest stretch of sound anything may ask for
const FAST_WINDOW_SECONDS = 6; // AST + CLAP use the last 6 s, so they react quickly to a new song
const MIN_SECONDS = 2; // first fast analysis after this much audio
const SONG_CLIP_RATE = 16000; // sample rate of clips sent for song identification
const TICK_MS = 250;
// The style models hold about half a gigabyte and use every core they get, so they are there only while something is heard,
// and rest between two runs. A browser that limits memory or processor time makes the whole page stutter otherwise.
const MODEL_KEPT_MS = 20000; // after the sound ended, for the next press
const EAGER_MS = 10000; // no rests while the first answers settle
const MODEL_REST_MS = 1500; // or as long as the run took, on a slow device
const SILENCE_DBFS = -68;
const SILENT_TICKS = 4; // ~1 s of silence before the status says so (avoids flicker between notes)
const TAU = Object.freeze({ fast: 2500, style: 3500 }); // smoothing time constants (ms)
const JAPANESE_SWITCH = Object.freeze({ on: 0.55, off: 0.4 });
const BOOST_SWITCH = Object.freeze({ on: 9, off: 4 }); // dB of boost before the "quiet input" hint shows / hides
const ORDER_MARGIN = 0.04; // list rows swap only when one beats the other by 4 points

const NO_MODEL = Object.freeze({ status: 'idle', loaded: 0, total: 0, error: null, runtime: null });

function newRunState() {
  return {
    fast: null, fastAt: 0, style: null, styleAt: 0,
    summary: null, japan: null, instruments: initialInstruments, hasInstruments: false,
    startedAt: performance.now(), headline: null, glow: null, rowOrder: [], isJapanese: false, isBoosted: false, silentTicks: 0, gainDb: 0, ms: null,
  };
}

/** A song that ends stops the listening; playing it again, from its end or anywhere else, starts it again. */
export function followPlayback(element, setSession) {
  const change = (from, to) => setSession((s) => (from.includes(s.status) ? { ...s, status: to } : s));
  element.addEventListener('ended', () => change(['listening', 'silent'], 'ended'));
  element.addEventListener('play', () => change(['ended'], 'listening'));
}

/** Why a source did not open, in words. The browser's own message is only for causes nobody can act on. */
export function startErrorText(error, { isFile = false } = {}) {
  if (error.key) return t(error.key);
  if (error.name === 'NotAllowedError') return t('error.micBlocked');
  if (error.name === 'NotFoundError') return t('error.noMic');
  if (error.name === 'NotReadableError') return t('error.micBusy');
  if (isFile && error.name === 'NotSupportedError') return t('error.notAudio');
  return t('error.startAudio', { message: error.message });
}

/** Whether a file is worth trying. Some systems give no type at all: then playing it is what tells. */
export const mayBeAudio = ({ type }) => !type || type.startsWith('audio/') || type.startsWith('video/');

/**
 * Runs the audio engine and the model worker, and turns live audio into a
 * steady display (headline, genre rows, Japanese verdict, glow).
 * model.status: 'idle' (nothing is heard, or memory is saved, so no model is held) | 'loading' | 'ready' | 'error'
 * session.status: 'idle' | 'starting' | 'listening' | 'silent' | 'ended' | 'stopped' | 'error'
 */
export function useGenreListener(onChunk) {
  const [model, setModel] = useState(NO_MODEL);
  const [styleStatus, setStyleStatus] = useState('loading');
  const [session, setSession] = useState({ status: 'idle', source: null, error: null });
  const [display, setDisplay] = useState(null);
  const [levelStore] = useState(createLevelStore);
  const [harmony, setHarmony] = useState(initialHarmony); // key, chord, tempo and coloured beats
  const [player, setPlayer] = useState(null);
  const [sessionKey, setSessionKey] = useState(0); // changes whenever a new source starts
  const [currentFile, setCurrentFile] = useState(null); // the audio file being analysed (null for the mic)
  const { inputs, inputId, setInputId, refreshInputs } = useAudioInputs();
  const live = useRef({
    fastWorker: null, callOffModel: null, restUntil: 0, engine: null, opening: null, turn: 0, needsModel: false, buffer: null, harmony: null, harmonyState: initialHarmony, active: false,
    fastBusy: false, isModelReady: false,
    levelFrame: 0, level: 0, shownLevel: 0, shownAt: 0, run: newRunState(), sessionRef: { status: 'idle', source: null },
  });
  live.current.sessionRef = session;


  /** Recompute what the screen shows from the latest model outputs, holding it steady. */
  const publish = useCallback(() => {
    const state = live.current;
    const { run } = state;
    if (!run.summary) return;
    const now = performance.now();
    const japanese = run.japan;
    run.isJapanese = hysteresis(run.isJapanese, japanese?.japanese ?? 0, JAPANESE_SWITCH);
    run.isBoosted = hysteresis(run.isBoosted, run.gainDb, BOOST_SWITCH);
    const rows = stableOrder(run.rowOrder, genreRows(run.summary), ORDER_MARGIN);
    run.rowOrder = rows.map((r) => r.label);
    const candidate = headlineCandidate({
      summary: run.summary, session: state.sessionRef, japanese, isJapanese: run.isJapanese, order: run.rowOrder,
    });
    run.headline = stickyChoice(run.headline, candidate.key, candidate, now);
    const likely = run.summary.state === 'no-music' ? [] : likelyFamilies(run.summary.families);
    run.glow = stickyChoice(run.glow, likely.map(({ id, weight }) => id + weight).join(), likely, now);
    setDisplay({
      headline: run.headline.value,
      rows,
      japanese,
      isJapanese: run.isJapanese,
      glow: run.glow.value,
      music: run.summary.music,
      frame: toMusicFrame(now, run.summary),
      gainDb: run.gainDb,
      isBoosted: run.isBoosted,
      ms: run.ms,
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

  /** Fetches the models again after a failed download: when the connection is back, or when listening starts. */
  const retryModel = useCallback(() => {
    const state = live.current;
    if (!state.needsModel) return;
    state.needsModel = false;
    setModel((m) => ({ ...m, status: 'loading', loaded: 0, total: 0, error: null }));
    state.fastWorker.postMessage({ type: 'load' });
  }, []);

  /** Gives the models' memory back: only ending their worker does. */
  const closeModel = useCallback(() => {
    const state = live.current;
    state.callOffModel?.();
    state.fastWorker?.terminate();
    Object.assign(state, { callOffModel: null, fastWorker: null, isModelReady: false, needsModel: false, fastBusy: false, restUntil: 0 });
    setModel(NO_MODEL);
    setStyleStatus('loading');
  }, []);

  // The model worker (AST + CLAP). Chords and colours work without it, so on a slow connection it lets their code come first.
  const openModel = useCallback(() => {
    const state = live.current;
    if (state.callOffModel) return;
    // A result still on its way when another song starts is about the old one.
    const isCurrentRun = () => state.active && state.lensJob?.run === state.run;
    const hearInstruments = (scores) => {
      if (!scores) return;
      state.run.instruments = updateInstruments(state.run.instruments, scores, performance.now());
      state.run.hasInstruments = true;
    };

    const finishRun = () => {
      const now = performance.now();
      state.fastBusy = false;
      state.restUntil = now - state.run.startedAt < EAGER_MS ? 0 : now + Math.max(MODEL_REST_MS, now - (state.lensJob?.at ?? now));
    };

    const hear = ({ data }) => {
      if (data.type === 'progress') setModel((m) => ({ ...m, loaded: data.loaded, total: data.total }));
      else if (data.type === 'ready') {
        state.isModelReady = true;
        setModel((m) => ({ ...m, status: 'ready', runtime: data.runtime ?? null }));
      } else if (data.type === 'style-ready') {
        setStyleStatus('ready');
      } else if (data.type === 'style-error') setStyleStatus('error');
      else if (data.type === 'result') {
        if (!data.hasStyle) finishRun(); // otherwise the style is still to come
        if (!isCurrentRun()) return;
        state.run.summary = summarize(smoothInto('fast', data.scores, TAU.fast));
        hearInstruments(data.instruments);
        if (state.lensJob?.id === data.id && state.lensJob.run === state.run) {
          state.run.lensModel = {
            heads: data.heads,
            genre: toMusicFrame(0, state.run.summary).genre,
            embedding: state.run.lensModel?.embedding ?? null,
          };
        }
        state.run.gainDb = data.gainDb;
        state.run.ms = data.ms;
        publish();
      } else if (data.type === 'style') {
        finishRun();
        if (!isCurrentRun()) return;
        hearInstruments(data.instruments);
        const vectors = getStyleVectors();
        if (vectors.length === 0) { publish(); return; }
        if (state.lensJob?.id === data.id && state.lensJob.run === state.run) {
          state.run.lensModel = {
            ...(state.run.lensModel ?? {}),
            embedding: Array.from(data.embedding),
          };
        }
        state.run.japan = japaneseSummary(smoothInto('style', scoreStyles(data.embedding, vectors).probs, TAU.style), vectors);
        publish();
      } else if (data.type === 'error') {
        state.fastBusy = false;
        if (data.id === undefined) {
          state.needsModel = true;
          setModel((m) => ({ ...m, status: 'error', error: t('error.modelLoad') }));
        }
        else if (state.active) { // the screen says it stopped, so the microphone is let go too
          state.turn += 1;
          state.active = false;
          state.engine?.stop();
          setSession((s) => ({ ...s, status: 'error', error: data.message }));
        }
      }
    };
    const crash = (event) => {
      closeModel(); // a dead worker answers nothing: the next sound gets a new one
      setModel({ ...NO_MODEL, status: 'error', error: t('error.workerCrashed', { message: event.message }) });
    };

    setModel({ ...NO_MODEL, status: 'loading' });
    state.callOffModel = afterListening(() => {
      const fast = new Worker(new URL('../model/classifier.worker.js', import.meta.url), { type: 'module' });
      state.fastWorker = fast;
      fast.onmessage = hear;
      fast.onerror = crash;
      fast.postMessage({ type: 'load' });
    });
  }, [publish, closeModel]);

  useEffect(() => {
    const state = live.current;
    globalThis.addEventListener('online', retryModel);
    return () => {
      globalThis.removeEventListener('online', retryModel);
      state.turn += 1;
      closeModel();
      state.engine?.stop();
    };
  }, [closeModel, retryModel]);

  const isSaving = useMemorySaver();
  const isModelWanted = ['starting', 'listening', 'silent'].includes(session.status);
  useEffect(() => {
    if (isSaving) { // at once, and what was heard with the models goes with them: it would stay on the screen unchanged
      closeModel();
      const { run } = live.current;
      live.current.run = Object.assign(run, { ...newRunState(), startedAt: run.startedAt, silentTicks: run.silentTicks, lensModel: null });
      setDisplay(null);
      return undefined;
    }
    if (isModelWanted) { openModel(); return undefined; }
    if (!live.current.callOffModel) return undefined;
    const timer = setTimeout(closeModel, MODEL_KEPT_MS);
    return () => clearTimeout(timer);
  }, [isSaving, isModelWanted, openModel, closeModel]);

  // Analysis loop: runs only while a source is active.
  const isActive = session.status === 'listening' || session.status === 'silent';
  useEffect(() => {
    if (!isActive) return undefined;
    const timer = setInterval(() => {
      const state = live.current;
      const { buffer, engine, run } = state;
      const rate = engine.sampleRate;
      if (buffer.size < rate * MIN_SECONDS) return;
      const recent = buffer.latest(rate * FAST_WINDOW_SECONDS);
      const isSilent = toDbfs(rms(recent)) < SILENCE_DBFS;
      run.silentTicks = isSilent ? run.silentTicks + 1 : 0;
      const status = run.silentTicks >= SILENT_TICKS ? 'silent' : 'listening';
      setSession((s) => (s.status === status ? s : { ...s, status }));
      if (isSilent) return;

      if (state.isModelReady && !state.fastBusy && performance.now() >= state.restUntil) {
        state.fastBusy = true;
        const id = Date.now();
        state.lensJob = { id, run, at: performance.now() };
        state.fastWorker.postMessage({ type: 'classify', id, audio: recent, sampleRate: rate }, [recent.buffer]);
      }
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [isActive]);

  const ensureEngine = useCallback(async () => {
    const state = live.current;
    if (state.engine) return state.engine;
    // The engine first: a phone lets sound start only inside the press.
    const opening = state.opening ? null : createAudioEngine({
      onChunk: (chunk, quality) => {
        state.buffer.push(chunk);
        state.level = rms(chunk);
        if (state.active && state.harmony) {
          const receivedAt = quality?.presentAt ?? performance.now();
          const events = state.harmony.push(chunk); // ~1 ms per chunk, so it runs right here
          const elapsed = state.harmony.elapsed();
          if (events.length > 0) {
            const before = state.harmonyState;
            state.harmonyState = applyHarmonyEvents(before, events.map((event) => event.type === 'beat'
              ? { ...event, flashAt: receivedAt + (event.time - elapsed) * 1000 } : event));
            if (!isSameHarmonyView(before, state.harmonyState)) setHarmony(state.harmonyState);
          }
          onChunk?.(chunk, { sampleRate: state.engine.sampleRate, run: state.run, events, quality, model: state.run.lensModel ?? null });
        }
        // Coalesce ~20 chunks/s into at most one meter update per frame.
        state.levelFrame ||= requestAnimationFrame((now) => {
          state.levelFrame = 0;
          state.shownLevel = meterLevel(state.shownLevel, state.level, now - state.shownAt);
          state.shownAt = now;
          levelStore.set(state.active ? state.shownLevel : 0);
        });
      },
    });
    state.opening ??= Promise.all([opening, loadListening()]).catch((error) => {
      opening.then((opened) => opened.close()).catch(() => {}); // sound opened but the code did not come
      throw error;
    });
    let engine;
    let parts;
    try {
      [engine, parts] = await state.opening;
    } finally {
      state.opening = null; // after a failure the next press tries again
    }
    if (state.engine) return state.engine; // opened by an earlier press meanwhile
    state.engine = engine;
    state.buffer = createRingBuffer(Math.ceil(state.engine.sampleRate * BUFFER_SECONDS));
    state.harmony = parts.createHarmonyTracker({ sampleRate: state.engine.sampleRate });
    return state.engine;
  }, [onChunk, levelStore]);

  /** Forget everything heard so far (new source or new microphone). */
  const resetRun = () => {
    const state = live.current;
    state.buffer?.clear();
    state.harmony?.reset();
    state.harmonyState = initialHarmony;
    setHarmony(initialHarmony);
    state.run = newRunState();
    setDisplay(null);
    setSessionKey((k) => k + 1);
  };

  /** The last `seconds` of audio at `rate` Hz, level-normalised (for song identification), or null if not enough yet. */
  const getClip = useCallback((seconds, rate = SONG_CLIP_RATE) => {
    const { buffer, engine, active } = live.current;
    if (!active || !buffer || buffer.size < engine.sampleRate * seconds) return null;
    const samples = normalizeLoudness(resample(buffer.latest(engine.sampleRate * seconds), engine.sampleRate, rate)).samples;
    return { samples, sampleRate: rate };
  }, []);

  const start = useCallback(async (connect, source) => {
    const state = live.current;
    state.turn += 1;
    const { turn } = state;
    const isWanted = () => state.turn === turn; // false once stop or another source was pressed
    state.active = false;
    setSession({ status: 'starting', source, error: null });
    setPlayer(null);
    retryModel();
    try {
      const engine = await ensureEngine();
      if (!isWanted()) return;
      resetRun();
      const element = await connect(engine);
      if (!isWanted()) return;
      state.active = true;
      if (element) {
        followPlayback(element, setSession);
        setPlayer(element);
      }
      setSession({ status: 'listening', source, error: null });
    } catch (error) {
      if (!isWanted()) return;
      state.active = false;
      state.engine?.stop();
      setSession({ status: 'error', source, error: startErrorText(error, { isFile: !LIVE_SOURCES.has(source) }) });
    }
  }, [ensureEngine, retryModel]);

  const listenByMic = useCallback((source) => start(async (engine) => {
    setCurrentFile(null);
    try {
      await engine.useMicrophone(inputId);
    } catch (error) {
      if (!inputId || error.name !== 'OverconstrainedError') throw error;
      setInputId(null); // the saved mic was unplugged: fall back to the default one
      await engine.useMicrophone(null);
    }
    refreshInputs(); // device names become readable once permission is granted
  }, source), [start, inputId, setInputId, refreshInputs]);
  const startMicrophone = useCallback(() => listenByMic('microphone'), [listenByMic]);

  const chooseInput = useCallback((id) => {
    setInputId(id);
    const state = live.current;
    if (state.active && MIC_SOURCES.has(session.source)) {
      state.turn += 1;
      const { turn } = state;
      state.engine.useMicrophone(id || null)
        .then(() => { if (state.turn === turn) resetRun(); })
        .catch((error) => {
          if (state.turn !== turn) return;
          state.active = false;
          setSession((s) => ({ ...s, status: 'error', error: t('error.switchMic', { message: error.message }) }));
        });
    }
  }, [session.source, setInputId]);

  const stop = useCallback(() => {
    live.current.turn += 1; // a source still opening is not wanted any more
    live.current.active = false;
    live.current.engine?.stop();
    setPlayer(null);
    levelStore.set(0);
    setSession((s) => ({ ...s, status: 'stopped' }));
  }, [levelStore]);

  /** Back to before the first sound: stops, and forgets any error. */
  const reset = useCallback(() => {
    stop();
    setSession({ status: 'idle', source: null, error: null });
  }, [stop]);

  /**
   * Listens to the music playing on this device. A computer shares its own sound: the browser asks what to share first,
   * inside the press. Browsers on phones cannot share sound, so there the microphone hears the phone's speaker.
   */
  const startDevice = useCallback(async () => {
    if (!canShareComputerAudio(globalThis.navigator, isTouchDevice())) { listenByMic('device'); return; }
    const state = live.current;
    const { turn } = state;
    let stream;
    try {
      stream = await shareComputerAudio();
    } catch (error) {
      if (state.turn !== turn || error.key === 'ar.computer.cancelled') return; // closing the question changes nothing
      setSession({ status: 'error', source: 'computer', error: t(error.key) });
      return;
    }
    const letGo = () => stream.getTracks().forEach((track) => track.stop());
    if (state.turn !== turn) { letGo(); return; } // another source was pressed meanwhile
    let isTaken = false;
    await start(async (engine) => {
      isTaken = true;
      setCurrentFile(null);
      const mine = state.turn;
      // The browser's own "Stop sharing" button.
      stream.getAudioTracks()[0].addEventListener('ended', () => { if (state.turn === mine) stop(); });
      await engine.useStream(stream);
    }, 'computer');
    if (!isTaken) letGo();
  }, [start, stop, listenByMic]);

  const startFile = useCallback((file) => {
    if (!mayBeAudio(file)) {
      stop(); // never "not listening" on the screen with the microphone still open
      setSession({ status: 'error', source: null, error: t('error.notAudio') });
      return;
    }
    setCurrentFile(file);
    start((engine) => engine.useFile(file), file.name);
  }, [start, stop]);

  const setMuted = useCallback((isMuted) => live.current.engine?.setMuted(isMuted), []);

  return {
    model, styleStatus, session, display, harmony, levelStore, player, sessionKey, getClip, currentFile,
    inputs, inputId, chooseInput, startMicrophone, startDevice, startFile, stop, reset, setMuted,
  };
}
