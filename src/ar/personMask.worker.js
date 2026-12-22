// Finds people's outlines on the CPU, off the main thread. Pictures never leave the device; only the model is fetched.
// In: { pictures: Uint8ClampedArray[] }   Out: { ready } | { masks: Uint8Array[] } | { error }
import * as ort from 'onnxruntime-web/wasm';
import { MASK_SIDE, toBytes, toPlanes } from './personMask.js';

// MediaPipe Selfie Segmentation (Google, Apache-2.0), 0.45 MB, pinned to one revision.
const MODEL_URL = 'https://huggingface.co/onnx-community/mediapipe_selfie_segmentation/resolve/be49485c8e027524be38591817fc5cd31bd9d00e/onnx/model.onnx';
const INTEGRITY = 'sha256-MkGsStiqNb2vM5Rndtsp98KDpBOqCw2suUg1lLRTGq0=';
const LOAD_TIMEOUT_MS = 20_000;
ort.env.wasm.numThreads = 1; // leave the other cores to the camera and the sound analysis

async function loadModel() {
  const response = await fetch(MODEL_URL, { integrity: INTEGRITY, signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error('The people model could not be downloaded');
  return ort.InferenceSession.create(new Uint8Array(await response.arrayBuffer()), { executionProviders: ['wasm'] });
}

const model = loadModel();
model.then(() => self.postMessage({ ready: true }), (error) => self.postMessage({ error: error.message }));

async function outline(session, pixels) {
  const input = new ort.Tensor('float32', toPlanes(pixels), [1, 3, MASK_SIDE, MASK_SIDE]);
  const output = await session.run({ [session.inputNames[0]]: input });
  return toBytes(output[session.outputNames[0]].data);
}

self.onmessage = async ({ data }) => {
  try {
    const session = await model;
    const masks = [];
    for (const pixels of data.pictures) masks.push(await outline(session, pixels));
    self.postMessage({ masks }, masks.map((mask) => mask.buffer));
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
