// Web Worker that finds the band in the camera picture (messages: vision/serveDetector.js).
// It uses ONNX Runtime's newer WebGPU build, like the sound models. The vision lab's 'all' build cannot run D-FINE on
// the GPU (its MaxPool and MatMul lack what the model needs), and after that failure not on the CPU either.
import { RawImage, env, pipeline } from '@huggingface/transformers';
import { detectorThreads, serveDetector } from '../vision/serveDetector.js';

env.allowLocalModels = false; // otherwise the dev server's HTML is mistaken for model files
if (env.backends.onnx?.wasm) env.backends.onnx.wasm.numThreads = detectorThreads(self);

serveDetector(self, { pipeline, RawImage, warmUp: true });
