// Web Worker: loads the AudioSet AST model once and classifies 16 kHz audio
// windows off the main thread so the visuals stay smooth.
import { AutoModelForAudioClassification, AutoProcessor, env } from '@huggingface/transformers';
import { pickScores } from '../genre/scoring.js';
import { RELEVANT_LABELS } from '../genre/taxonomy.js';

export const MODEL_ID = 'Xenova/ast-finetuned-audioset-10-10-0.4593';
const MODEL_DTYPE = 'q8'; // ~91 MB, cached by the browser after the first download

env.allowLocalModels = false; // otherwise the dev server's index.html is mistaken for model files

let processor = null;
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

async function load() {
  try {
    [processor, model] = await Promise.all([
      AutoProcessor.from_pretrained(MODEL_ID, { progress_callback: onProgress }),
      AutoModelForAudioClassification.from_pretrained(MODEL_ID, { dtype: MODEL_DTYPE, progress_callback: onProgress }),
    ]);
    self.postMessage({ type: 'ready' });
  } catch (error) {
    self.postMessage({ type: 'error', message: `Could not load the model: ${error.message}` });
  }
}

async function classify({ id, audio }) {
  try {
    const started = performance.now();
    const inputs = await processor(audio);
    const { logits } = await model(inputs);
    const scores = pickScores(logits.data, model.config.id2label, RELEVANT_LABELS);
    self.postMessage({ type: 'result', id, scores, ms: performance.now() - started });
  } catch (error) {
    self.postMessage({ type: 'error', id, message: `Classification failed: ${error.message}` });
  }
}

self.onmessage = ({ data }) => {
  if (data.type === 'load') load();
  else if (data.type === 'classify') classify(data);
};
