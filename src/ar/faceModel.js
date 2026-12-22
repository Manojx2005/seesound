import { setWasmPaths, setThreadsCount } from '@tensorflow/tfjs-backend-wasm/dist/index.js';
import basic from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm.wasm?url';
import simd from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-simd.wasm?url';
import threaded from '@tensorflow/tfjs-backend-wasm/dist/tfjs-backend-wasm-threaded-simd.wasm?url';
import * as api from '@vladmandic/face-api/dist/face-api.esm-nobundle.js';
import detector from '@vladmandic/face-api/model/tiny_face_detector_model-weights_manifest.json';
import detectorUrl from '@vladmandic/face-api/model/tiny_face_detector_model.bin?url';
import landmarks from '@vladmandic/face-api/model/face_landmark_68_tiny_model-weights_manifest.json';
import landmarksUrl from '@vladmandic/face-api/model/face_landmark_68_tiny_model.bin?url';
import recognition from '@vladmandic/face-api/model/face_recognition_model-weights_manifest.json';
import recognitionUrl from '@vladmandic/face-api/model/face_recognition_model.bin?url';

// Only the weights are cached. Frames and descriptors never leave the current camera session.
async function load(net, url, manifest) {
  if (net.isLoaded) return;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Face model unavailable');
  net.loadFromWeightMap(api.tf.io.decodeWeights(await response.arrayBuffer(), manifest[0].weights));
}

const options = new api.TinyFaceDetectorOptions({ inputSize: 256, scoreThreshold: 0.32 });

const detailOptions = new api.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.32 });

async function scan(input, recognize, detail) {
  const task = api.detectAllFaces(input, detail ? detailOptions : options);
  const results = await (recognize ? task.withFaceLandmarks(true).withFaceDescriptors() : task);
  return results.map((result) => {
    const { x, y, width, height } = (result.detection ?? result).relativeBox;
    return { box: [x, y, width, height], score: (result.detection ?? result).score, descriptor: result.descriptor };
  }).sort((a, b) => b.box[2] - a.box[2]);
}

// Inference runs on CPU in a dedicated worker so it cannot queue work on the camera's WebGL context.
api.env.setEnv({ Canvas: self.OffscreenCanvas ?? class {}, Image: class {}, Video: class {}, ImageData });
async function init() {
  // Avoid starting a second pool of workers when the page is cross-origin isolated.
  api.tf.env().set('WASM_HAS_MULTITHREAD_SUPPORT', false);
  setThreadsCount(1);
  setWasmPaths({
    'tfjs-backend-wasm.wasm': basic,
    'tfjs-backend-wasm-simd.wasm': simd,
    'tfjs-backend-wasm-threaded-simd.wasm': threaded,
  });
  if (!await api.tf.setBackend('wasm')) await api.tf.setBackend('cpu');
  await load(api.nets.tinyFaceDetector, detectorUrl, detector);
  self.postMessage({ ready: true });
  // Detect immediately while the larger recognition weights load in the background.
  Promise.all([
    load(api.nets.faceLandmark68TinyNet, landmarksUrl, landmarks),
    load(api.nets.faceRecognitionNet, recognitionUrl, recognition),
  ]).catch(() => console.warn('Using position-only face tracking'));
}
init().catch((error) => self.postMessage({ error: error.message }));
self.onmessage = async ({ data }) => {
  const input = api.tf.browser.fromPixels(data.pixels);
  try {
    self.postMessage({ faces: await scan(input, data.recognize && api.nets.faceLandmark68TinyNet.isLoaded && api.nets.faceRecognitionNet.isLoaded, data.detail) });
  } catch (error) {
    self.postMessage({ error: error.message });
  } finally {
    input.dispose();
  }
};
