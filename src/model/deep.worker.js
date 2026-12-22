// Web Worker for MAEST (Music Audio Efficient Spectrogram Transformer, MTG-UPF):
// a music-specific model trained on Discogs that scores 400 styles over 30 s of
// audio. It is slower than the AudioSet model, so it runs in its own worker
// every few seconds while the fast model keeps the screen updating.
// Licence: CC BY-NC-SA 4.0 (non-commercial use).
import { AutoModelForAudioClassification, Tensor, env } from '@huggingface/transformers';
import { MAEST_CONFIG, maestFeatures } from '../maest/features.js';
import { modelInput } from './modelInput.js';

export const MAEST_MODEL_ID = 'Xenova/discogs-maest-30s-pw-73e-ts';
const DTYPE = 'q8'; // ~92 MB, cached by the browser after the first download
const MAEST_RATE = 16000; // MAEST expects 16 kHz mono
const MAX_THREADS = 4;

env.allowLocalModels = false;
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(MAX_THREADS, navigator.hardwareConcurrency || 1) : 1;
}

let model = null;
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

const sigmoid = (x) => 1 / (1 + Math.exp(-x));

async function run(audio) {
  const { maxFrames, numMelBins } = MAEST_CONFIG;
  const input = new Tensor('float32', maestFeatures(audio), [1, maxFrames, numMelBins]);
  const { logits } = await model({ input_values: input });
  const labels = model.config.id2label;
  return Object.fromEntries(Array.from(logits.data, (logit, i) => [labels[i], sigmoid(logit)]));
}

async function load() {
  try {
    model = await AutoModelForAudioClassification.from_pretrained(MAEST_MODEL_ID, { dtype: DTYPE, progress_callback: onProgress });
    self.postMessage({ type: 'ready' });
  } catch (error) {
    self.postMessage({ type: 'error', message: `Detailed style analysis is unavailable: ${error.message}` });
  }
}

async function classify({ id, audio, sampleRate }) {
  try {
    const started = performance.now();
    const scores = await run(modelInput(audio, sampleRate, MAEST_RATE).samples);
    self.postMessage({ type: 'result', id, scores, ms: performance.now() - started });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: `Detailed style analysis failed: ${error.message}` });
  }
}

self.onmessage = ({ data }) => {
  if (data.type === 'load') load();
  else if (data.type === 'classify') classify(data);
};
