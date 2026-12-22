// Web Worker for the vision lab: runs the detector off the main thread.
// In:  { type: 'load', modelId, device }    Out: progress | ready | error   (device: 'wasm' | 'webgpu')
// In:  { type: 'detect', id, blob }         Out: result { id, width, height, raw, ms } | error { id }
// Its own copy of transformers.js, on ONNX Runtime's 'all' build: see server/visionRuntimePlugin.js.
import { RawImage, env, pipeline } from 'virtual:transformers-ort-all';
import { createDetector } from './detector.js';
import { describeLoadFailure } from './downloadStatus.js';

env.allowLocalModels = false; // otherwise the dev server's HTML is mistaken for model files

// transformers.js points ONNX Runtime at the .wasm made for its webgpu build; the
// 'all' build needs its own (jsep). Same CDN and version transformers.js uses.
const ortEnv = env.backends.onnx;
// Leave CPU time for camera compositing, audio analysis and tracking on mobile.
const MAX_THREADS = self.navigator.maxTouchPoints > 0 || /Android|iPhone|iPad/i.test(self.navigator.userAgent) ? 2 : 4;
if (ortEnv?.wasm) {
  if (ortEnv.versions?.web) {
    const cdn = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortEnv.versions.web}/dist/`;
    ortEnv.wasm.wasmPaths = { mjs: `${cdn}ort-wasm-simd-threaded.jsep.mjs`, wasm: `${cdn}ort-wasm-simd-threaded.jsep.wasm` };
  }
  ortEnv.wasm.numThreads = self.crossOriginIsolated ? Math.min(MAX_THREADS, navigator.hardwareConcurrency || 1) : 1;
}

let detector = null;
const fileProgress = new Map();

function onProgress(event) {
  if (!event.file) return;
  // Every status is kept ('initiate', 'download', 'progress', 'done'), so a failed load can name the file it was on.
  fileProgress.set(event.file, { ...fileProgress.get(event.file), ...event });
  if (event.status !== 'progress' || !event.total) return;
  const files = [...fileProgress.values()].filter((f) => f.total > 0);
  self.postMessage({ type: 'progress', loaded: files.reduce((s, f) => s + (f.loaded ?? 0), 0), total: files.reduce((s, f) => s + f.total, 0) });
}

async function load(modelId, device) {
  try {
    fileProgress.clear();
    detector = await createDetector({ pipeline, modelId, device, onProgress });
    self.postMessage({ type: 'ready', modelId, device });
  } catch (error) {
    detector = null;
    self.postMessage({ type: 'error', message: `Could not load ${modelId}: ${describeLoadFailure(fileProgress, error.message)}` });
  }
}

async function detect(id, blob) {
  try {
    if (!detector) throw new Error('model is not loaded');
    const image = await RawImage.fromBlob(blob);
    const start = performance.now();
    const raw = await detector.detect(image);
    self.postMessage({ type: 'result', id, width: image.width, height: image.height, raw, ms: Math.round(performance.now() - start) });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: error.message });
  }
}

self.onmessage = ({ data }) => {
  if (data?.type === 'load') load(data.modelId, data.device);
  else if (data?.type === 'detect') detect(data.id, data.blob);
};
