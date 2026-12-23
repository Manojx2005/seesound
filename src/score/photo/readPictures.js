// Pictures of pages to lines of music, through the worker.
const LONGEST_SIDE = 2300; // pixels: enough for the staves of a full page

/** source: anything a canvas can draw, already the right way up. Returns { width, height, data }, one byte per pixel. */
export function greyOf(source, width, height) {
  const scale = Math.min(1, LONGEST_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [Math.round(width * scale), Math.round(height * scale)];
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const grey = new Uint8Array(canvas.width * canvas.height);
  for (let i = 0; i < grey.length; i += 1) grey[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  return { width: canvas.width, height: canvas.height, data: grey };
}

export async function openPicture(file) {
  const bitmap = await createImageBitmap(file); // turned the way the camera was held
  try { return greyOf(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
}

const makeWorker = () => new Worker(new URL('./photo.worker.js', import.meta.url), { type: 'module' });

/** pages: from greyOf. onProgress({ loading } | { reading }), each 0 to 1. signal: stops the work. Resolves to the systems. */
export function readPictures(pages, { onProgress = () => {}, signal, createWorker = makeWorker } = {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted();
    const worker = createWorker();
    const stop = () => finish(reject, signal.reason);
    function finish(settle, value) {
      worker.terminate();
      signal?.removeEventListener('abort', stop);
      settle(value);
    }
    signal?.addEventListener('abort', stop);
    worker.onerror = (event) => finish(reject, new Error(event.message || 'The score reader stopped'));
    worker.onmessage = ({ data }) => {
      if (data.systems) finish(resolve, data.systems);
      else if (data.error) finish(reject, Object.assign(new Error(data.error), { key: 'score.error.model' }));
      else onProgress(data);
    };
    worker.postMessage({ pages }, pages.map(({ data }) => data.buffer));
  });
}
