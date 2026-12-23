// Reads pictures of pages off the main thread. The pictures never leave the device; only the model is fetched.
// In: { pages: [{ width, height, data }] }   Out: { loading: 0..1 } | { reading: 0..1 } | { systems } | { error }
import * as ort from 'onnxruntime-web/wasm';
import { loadModels } from './models.js';
import { cutPage } from './pageImage.js';
import { readSymbols } from './readSymbols.js';
import { createStaffReader } from './staffReader.js';

const USUAL_LENGTH = 90; // symbols on a line, to show progress within it
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, navigator.hardwareConcurrency - 1)) : 1;

async function loadReader() {
  const [encoder, decoder] = await loadModels((loading) => self.postMessage({ loading }));
  const options = { executionProviders: ['wasm'] };
  return createStaffReader({ ort, encoder: await ort.InferenceSession.create(encoder, options), decoder: await ort.InferenceSession.create(decoder, options) });
}

async function readPages({ data: { pages } }) {
  const cuts = pages.flatMap(cutPage);
  if (!cuts.length) { self.postMessage({ systems: [] }); return; }
  try {
    const read = await loadReader();
    const total = cuts.flat().length;
    let done = 0;
    const systems = [];
    for (const system of cuts) {
      const parts = [];
      for (const { picture, staves } of system) {
        self.postMessage({ reading: done / total });
        const symbols = await read(picture, (count) => { if (count % 10 === 0) self.postMessage({ reading: (done + Math.min(0.95, count / USUAL_LENGTH)) / total }); });
        parts.push(readSymbols(symbols, staves));
        done += 1;
      }
      systems.push({ parts });
    }
    self.postMessage({ systems });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
}

// The runtime starts this same file again for each of its threads, under this name: those listen to the runtime only.
if (!self.name.startsWith('em-pthread')) self.onmessage = readPages;
