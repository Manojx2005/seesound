import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createAudioEngine } from '../audio/audioEngine.js';
import { afterListening } from '../harmony/listening.js';

const EMPTY = Object.freeze([]);
const LIVE = 'live';

export function useSoundLens() {
  const worker = useRef(null);
  const latest = useRef(EMPTY);
  const subscribers = useRef(new Set());
  const stream = useRef(null);
  const generation = useRef(0);
  const reference = useRef({ active: false, engine: null, opening: null, request: 0 });
  const publish = useCallback((history) => {
    latest.current = history;
    subscribers.current.forEach((changed) => changed());
  }, []);

  const store = useMemo(() => ({
    subscribe(changed) {
      subscribers.current.add(changed);
      return () => subscribers.current.delete(changed);
    },
    snapshot: () => latest.current,
  }), []);

  useEffect(() => {
    const instance = new Worker(new URL('../sound/lens.worker.js', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }) => {
      if (data.generation !== generation.current) return;
      publish([...latest.current.filter(({ frame }) => frame.t >= data.frame.t - 10000), data]);
    };
    // After the page's own listening code: chords come first on a slow connection.
    const callOff = afterListening(() => instance.postMessage({ type: 'warm' }));
    return () => {
      callOff();
      instance.terminate();
      worker.current = null;
      const state = reference.current;
      state.active = false;
      state.request += 1;
      state.engine?.stop();
      state.opening?.then((engine) => engine.close()).catch(() => {});
      state.engine = state.opening = null;
    };
  }, [publish]);

  const send = useCallback((samples, { sampleRate, run, events, quality, model, clip = LIVE }) => {
    const port = worker.current;
    if (!port) return;
    if (stream.current?.run !== run || stream.current?.sampleRate !== sampleRate) {
      const trackHere = clip !== LIVE;
      stream.current = { run, sampleRate, elapsed: 0, model: null, clip,
        origin: Math.max(0, (quality?.capturedAt ?? performance.now()) - samples.length * 1000 / sampleRate) };
      generation.current += 1;
      publish(EMPTY);
      port.postMessage({ type: 'reset', generation: generation.current, sampleRate, trackHere });
    }
    const current = stream.current;
    if (current.finished) return;
    current.elapsed += samples.length / sampleRate;
    port.postMessage({
      type: 'chunk', generation: generation.current, samples, events, quality, clip,
      t: current.origin + current.elapsed * 1000, elapsed: current.elapsed,
      model: model === current.model ? undefined : model,
    }, [samples.buffer]);
    current.model = model;
  }, [publish]);

  const stopReference = useCallback(() => {
    const state = reference.current;
    state.active = false;
    state.request += 1;
    state.engine?.stop();
  }, []);

  const onChunk = useCallback((samples, meta) => {
    if (reference.current.active) stopReference();
    send(samples, meta);
  }, [send, stopReference]);

  const finishLive = useCallback(() => {
    const current = stream.current;
    if (current?.clip === LIVE && !current.finished) {
      current.finished = true;
      worker.current?.postMessage({ type: 'finish', generation: generation.current });
    }
  }, []);

  const replayLive = useCallback(() => {
    if (stream.current?.clip === LIVE && stream.current.finished) stream.current = null;
  }, []);

  const playReference = useCallback(async (clip) => {
    stopReference();
    const state = reference.current;
    const request = state.request;
    try {
      state.opening ??= createAudioEngine({
        onChunk: (samples, quality) => {
          if (state.active) send(samples, { sampleRate: state.engine.sampleRate, run: state.run, clip: state.clip, quality });
        },
      }).catch((error) => {
        state.opening = null;
        throw error;
      });
      const engine = await state.opening;
      if (request !== state.request) return;
      state.engine = engine;
      state.run = {};
      state.clip = clip.id;
      state.active = true;
      await engine.useBuffer(clip.samples(engine.sampleRate), () => request === state.request, () => {
        if (request === state.request) worker.current?.postMessage({ type: 'finish', generation: generation.current });
      });
    } catch (error) {
      if (request === state.request) stopReference();
      throw error;
    }
  }, [send, stopReference]);

  return useMemo(() => ({ onChunk, store, playReference, stopReference, finishLive, replayLive }),
    [onChunk, store, playReference, stopReference, finishLive, replayLive]);
}
