// The detector worker's messages, for either copy of transformers.js.
// In:  { type: 'load', modelId, device }    Out: progress | ready | error   (device: 'wasm' | 'webgpu')
// In:  { type: 'detect', id, blob }         Out: result { id, width, height, raw, ms } | error { id }
import { createDetector } from './detector.js';
import { describeLoadFailure } from './downloadStatus.js';

const WARM_UP_SIDE = 64;

/** CPU threads for the detector: leaves time for camera compositing, audio analysis and tracking on mobile. */
export function detectorThreads(scope = globalThis) {
  const { maxTouchPoints, userAgent, hardwareConcurrency } = scope.navigator;
  const most = maxTouchPoints > 0 || /Android|iPhone|iPad/i.test(userAgent) ? 2 : 4;
  return scope.crossOriginIsolated ? Math.min(most, hardwareConcurrency || 1) : 1;
}

/**
 * Answers the page's messages on `scope`, a worker.
 * @param {{ pipeline: Function, RawImage: Function, warmUp?: boolean }} options warmUp: run once on the GPU before
 *   'ready'. The first run compiles the shaders and is far slower, and a GPU that cannot run the model fails here.
 */
export function serveDetector(scope, { pipeline, RawImage, warmUp = false }) {
  let detector = null;
  const fileProgress = new Map();

  function onProgress(event) {
    if (!event.file) return;
    // Every status is kept ('initiate', 'download', 'progress', 'done'), so a failed load can name the file it was on.
    fileProgress.set(event.file, { ...fileProgress.get(event.file), ...event });
    if (event.status !== 'progress' || !event.total) return;
    const files = [...fileProgress.values()].filter((f) => f.total > 0);
    scope.postMessage({ type: 'progress', loaded: files.reduce((s, f) => s + (f.loaded ?? 0), 0), total: files.reduce((s, f) => s + f.total, 0) });
  }

  async function load(modelId, device) {
    try {
      fileProgress.clear();
      detector = await createDetector({ pipeline, modelId, device, onProgress });
      if (warmUp && device === 'webgpu') {
        await detector.detect(new RawImage(new Uint8ClampedArray(WARM_UP_SIDE * WARM_UP_SIDE * 3), WARM_UP_SIDE, WARM_UP_SIDE, 3));
      }
      scope.postMessage({ type: 'ready', modelId, device });
    } catch (error) {
      detector = null;
      scope.postMessage({ type: 'error', message: `Could not load ${modelId}: ${describeLoadFailure(fileProgress, error.message)}` });
    }
  }

  async function detect(id, blob) {
    try {
      if (!detector) throw new Error('model is not loaded');
      const image = await RawImage.fromBlob(blob);
      const start = performance.now();
      const raw = await detector.detect(image);
      scope.postMessage({ type: 'result', id, width: image.width, height: image.height, raw, ms: Math.round(performance.now() - start) });
    } catch (error) {
      scope.postMessage({ type: 'error', id, message: error.message });
    }
  }

  scope.onmessage = ({ data }) => {
    if (data?.type === 'load') load(data.modelId, data.device);
    else if (data?.type === 'detect') detect(data.id, data.blob);
  };
}
