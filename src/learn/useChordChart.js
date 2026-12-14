import { useEffect, useState } from 'react';
import { decodeFile } from '../audio/decode.js';

const ANALYSIS_RATE = 22050; // the tracker decimates to ~11 kHz anyway

/**
 * The chord chart of the audio file being played, worked out in a worker.
 * status: 'none' (no file) | 'working' | 'ready' | 'error'.
 */
export function useChordChart(file) {
  const [state, setState] = useState({ status: 'none', chart: null, error: null });
  useEffect(() => {
    if (!file) {
      setState({ status: 'none', chart: null, error: null });
      return undefined;
    }
    let isCurrent = true;
    const worker = new Worker(new URL('./chart.worker.js', import.meta.url), { type: 'module' });
    setState({ status: 'working', chart: null, error: null });
    worker.onmessage = ({ data }) => {
      if (!isCurrent) return;
      setState(data.error ? { status: 'error', chart: null, error: data.error } : { status: 'ready', chart: data.chart, error: null });
      worker.terminate();
    };
    worker.onerror = (event) => {
      if (isCurrent) setState({ status: 'error', chart: null, error: event.message ?? 'worker failed' });
    };
    decodeFile(file, ANALYSIS_RATE)
      .then(({ samples, sampleRate }) => {
        if (isCurrent) worker.postMessage({ id: 1, samples, sampleRate }, [samples.buffer]);
      })
      .catch((error) => {
        if (isCurrent) setState({ status: 'error', chart: null, error: error?.message ?? String(error) });
      });
    return () => {
      isCurrent = false;
      worker.terminate();
    };
  }, [file]);
  return state;
}
