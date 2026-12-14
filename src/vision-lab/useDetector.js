// Connects the lab to the detector worker: load a model, then detect(blob) → Promise.
import { useCallback, useEffect, useRef, useState } from 'react';

export function useDetector() {
  const workerRef = useRef(null);
  const pendingRef = useRef(new Map());
  const nextIdRef = useRef(1);
  const [model, setModel] = useState({ status: 'idle', modelId: null, device: null, loaded: 0, total: 0, error: null });

  useEffect(() => {
    const worker = new Worker(new URL('../vision/detector.worker.js', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const pending = pendingRef.current;
    worker.onmessage = ({ data }) => {
      if (data.id !== undefined) {
        const request = pending.get(data.id);
        pending.delete(data.id);
        if (data.type === 'result') request?.resolve(data);
        else request?.reject(new Error(data.message));
        return;
      }
      if (data.type === 'progress') setModel((m) => ({ ...m, loaded: data.loaded, total: data.total }));
      else if (data.type === 'ready') setModel({ status: 'ready', modelId: data.modelId, device: data.device, loaded: 0, total: 0, error: null });
      else if (data.type === 'error') setModel((m) => ({ ...m, status: 'error', error: data.message }));
    };
    worker.onerror = (event) => setModel((m) => ({ ...m, status: 'error', error: event.message || 'the detector worker crashed' }));
    return () => {
      worker.terminate();
      pending.forEach((request) => request.reject(new Error('detector stopped')));
      pending.clear();
    };
  }, []);

  const load = useCallback((modelId, device) => {
    setModel({ status: 'loading', modelId, device, loaded: 0, total: 0, error: null });
    workerRef.current?.postMessage({ type: 'load', modelId, device });
  }, []);

  const detect = useCallback((blob) => new Promise((resolve, reject) => {
    const id = nextIdRef.current;
    nextIdRef.current += 1;
    pendingRef.current.set(id, { resolve, reject });
    workerRef.current?.postMessage({ type: 'detect', id, blob });
  }), []);

  return { model, load, detect };
}
