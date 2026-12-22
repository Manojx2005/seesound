// Web Worker for the vision lab: runs any of its detectors off the main thread (messages: serveDetector.js).
// Its own copy of transformers.js, on ONNX Runtime's 'all' build: see server/visionRuntimePlugin.js.
import { RawImage, env, pipeline } from 'virtual:transformers-ort-all';
import { detectorThreads, serveDetector } from './serveDetector.js';

env.allowLocalModels = false; // otherwise the dev server's HTML is mistaken for model files

// transformers.js points ONNX Runtime at the .wasm made for its webgpu build; the
// 'all' build needs its own (jsep). Same CDN and version transformers.js uses.
const ortEnv = env.backends.onnx;
if (ortEnv?.wasm) {
  if (ortEnv.versions?.web) {
    const cdn = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ortEnv.versions.web}/dist/`;
    ortEnv.wasm.wasmPaths = { mjs: `${cdn}ort-wasm-simd-threaded.jsep.mjs`, wasm: `${cdn}ort-wasm-simd-threaded.jsep.wasm` };
  }
  ortEnv.wasm.numThreads = detectorThreads(self);
}

serveDetector(self, { pipeline, RawImage });
