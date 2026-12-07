// Web Worker: runs the models off the main thread so the visuals stay smooth.
// 1. AST (AudioSet) for genres: required, loaded first.
// 2. CLAP audio model for Japanese styles: optional, loaded after AST. If it
//    fails, genre detection keeps working without it.
import {
  AutoModelForAudioClassification, AutoProcessor, ClapAudioModelWithProjection, env,
} from '@huggingface/transformers';
import { pickScores } from '../genre/scoring.js';
import { RELEVANT_LABELS } from '../genre/taxonomy.js';

export const MODEL_ID = 'Xenova/ast-finetuned-audioset-10-10-0.4593';
export const CLAP_MODEL_ID = 'Xenova/clap-htsat-unfused';
const DTYPE = 'q8'; // CPU: AST ~91 MB, CLAP audio ~34 MB; cached by the browser after the first download
const CPU_RUNTIME = Object.freeze({ device: 'wasm', dtype: DTYPE, label: 'CPU' });

env.allowLocalModels = false; // otherwise the dev server's index.html is mistaken for model files

// Use several CPU threads when the page is cross-origin isolated (see vite.config.js); 1 otherwise.
const MAX_THREADS = 4;
const threads = self.crossOriginIsolated ? Math.min(MAX_THREADS, navigator.hardwareConcurrency || 1) : 1;
if (env.backends?.onnx?.wasm) env.backends.onnx.wasm.numThreads = threads;
const WARMUP_SAMPLES = 16000; // 1 s of silence: the first run is slow, so do it before the user is waiting

const models = { astProcessor: null, ast: null, clapProcessor: null, clap: null };
const fileProgress = new Map();

function onProgress(event) {
  if (event.status !== 'progress' || !event.total) return;
  fileProgress.set(event.file, { loaded: event.loaded, total: event.total });
  let loaded = 0;
  let total = 0;
  for (const file of fileProgress.values()) {
    loaded += file.loaded;
    total += file.total;
  }
  self.postMessage({ type: 'progress', loaded, total });
}

async function loadClap() {
  try {
    [models.clapProcessor, models.clap] = await Promise.all([
      AutoProcessor.from_pretrained(CLAP_MODEL_ID),
      ClapAudioModelWithProjection.from_pretrained(CLAP_MODEL_ID, { dtype: DTYPE }),
    ]);
    self.postMessage({ type: 'style-ready' });
  } catch (error) {
    self.postMessage({ type: 'style-error', message: `Japanese-style detection is unavailable: ${error.message}` });
  }
}

/**
 * With WebGPU, the 4-bit model (51 MB) runs on the graphics card, which is much faster.
 * It is a little less confident than 8-bit but ranks genres the same way.
 */
async function pickGpuRuntime() {
  try {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return null;
    return { device: 'webgpu', dtype: adapter.features.has('shader-f16') ? 'q4f16' : 'q4', label: 'GPU' };
  } catch {
    return null;
  }
}

async function loadAst(runtime) {
  const [processor, ast] = await Promise.all([
    AutoProcessor.from_pretrained(MODEL_ID, { progress_callback: onProgress }),
    AutoModelForAudioClassification.from_pretrained(MODEL_ID, { device: runtime.device, dtype: runtime.dtype, progress_callback: onProgress }),
  ]);
  await ast(await processor(new Float32Array(WARMUP_SAMPLES))); // warm-up, and proves the runtime works
  return { processor, ast };
}

async function load() {
  try {
    const gpu = await pickGpuRuntime();
    let runtime = gpu ?? CPU_RUNTIME;
    let loaded;
    try {
      loaded = await loadAst(runtime);
    } catch (error) {
      if (!gpu) throw error;
      runtime = CPU_RUNTIME; // the GPU path failed on this machine: fall back to the CPU
      fileProgress.clear();
      loaded = await loadAst(runtime);
    }
    models.astProcessor = loaded.processor;
    models.ast = loaded.ast;
    self.postMessage({ type: 'ready', runtime: runtime.label, threads });
  } catch (error) {
    self.postMessage({ type: 'error', message: `Could not load the model: ${error.message}` });
    return;
  }
  loadClap();
}

async function embedStyle(audio48k) {
  if (!audio48k || !models.clap) return null;
  const { audio_embeds: embeds } = await models.clap(await models.clapProcessor(audio48k));
  return embeds.data;
}

// The genre result is posted first so it isn't held up by the style model.
async function classify({ id, audio, audio48k }) {
  try {
    const started = performance.now();
    const { logits } = await models.ast(await models.astProcessor(audio));
    const scores = pickScores(logits.data, models.ast.config.id2label, RELEVANT_LABELS);
    self.postMessage({ type: 'result', id, scores, ms: performance.now() - started, hasStyle: Boolean(audio48k && models.clap) });
    const embedding = await embedStyle(audio48k);
    if (embedding) self.postMessage({ type: 'style', id, embedding }, [embedding.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', id, message: `Classification failed: ${error.message}` });
  }
}

self.onmessage = ({ data }) => {
  if (data.type === 'load') load();
  else if (data.type === 'classify') classify(data);
};
