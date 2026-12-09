import * as ort from 'onnxruntime-web/wasm';
import { BASIC_PITCH_URL, createBasicPitch } from './transcriber.js';
import { fallbackActivations } from './fallback.js';

const INTEGRITY = 'sha256-LDwdFEv6Ya0jbpLhacE1NciARpoSoEfU5zRR8sBZoOw=';
ort.env.wasm.numThreads = 1;

async function loadModel() {
  const response = await fetch(BASIC_PITCH_URL, { integrity: INTEGRITY, signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Basic Pitch model could not be downloaded');
  return createBasicPitch(ort, new Uint8Array(await response.arrayBuffer()));
}

let model;
let modelFailed = false;

async function analyse({ id, window, tuning }) {
  try {
    model ??= loadModel().catch(() => null);
    const predict = await model;
    if (!predict || modelFailed) throw new Error('Basic Pitch unavailable');
    const ready = performance.now();
    const frames = await predict(window, tuning);
    self.postMessage({ id, frames, source: 'basic-pitch', inferenceMs: performance.now() - ready });
    return;
  } catch {
    modelFailed = true;
  }
  const started = performance.now();
  const frames = fallbackActivations(window, tuning);
  self.postMessage({ id, frames, source: 'spectral', inferenceMs: performance.now() - started });
}

self.onmessage = ({ data }) => {
  if (data.type === 'warm') model ??= loadModel().catch(() => null);
  if (data.type === 'analyse') analyse(data);
};
