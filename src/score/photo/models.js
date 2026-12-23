// Fetches the two halves of the reading model once and keeps them in this browser.
// Weights: homr (github.com/liebharc/homr), CC BY-SA 4.0.
const BASE = import.meta.env?.VITE_SCORE_MODELS_URL || '/score-models/';
const CACHE = 'seesound-score-models';
export const MODELS = Object.freeze([
  { name: 'encoder.onnx', size: 52827838, sha256: '5d3e126bf82659119f043d02e175049fb6caee258d10722655baa2e5dbbc0101' },
  { name: 'decoder.onnx', size: 47357593, sha256: 'a9ec701ded132e720807b1d0910bc6ee0677cba1c2807a4d4c82cdf5ba48c691' },
]);

async function download(url, size, onBytes) {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error('The score model could not be downloaded');
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const reader = response.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > size) throw new Error('The score model has the wrong size');
    bytes.set(value, at);
    at += value.length;
    onBytes(value.length);
  }
  if (at !== size) throw new Error('The score model has the wrong size');
  return bytes;
}

async function isGenuine(bytes, sha256) {
  if (!globalThis.crypto?.subtle) return true; // only on secure pages; the size was checked
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('') === sha256;
}

/** onProgress(0 to 1), only while something has to be downloaded. Resolves to the bytes of both files. */
export async function loadModels(onProgress = () => {}) {
  const cache = await globalThis.caches?.open(CACHE).catch(() => null);
  const total = MODELS.reduce((sum, { size }) => sum + size, 0);
  const kept = await Promise.all(MODELS.map(({ sha256 }) => cache?.match(`/${sha256}`).catch(() => null)));
  let done = MODELS.reduce((sum, { size }, i) => sum + (kept[i] ? size : 0), 0);
  return Promise.all(MODELS.map(async ({ name, size, sha256 }, i) => {
    if (kept[i]) return new Uint8Array(await kept[i].arrayBuffer());
    const bytes = await download(BASE + name, size, (count) => { done += count; onProgress(done / total); });
    if (!await isGenuine(bytes, sha256)) throw new Error('The score model is damaged');
    await cache?.put(`/${sha256}`, new Response(bytes)).catch(() => {}); // no room: it is downloaded again next time
    return bytes;
  }));
}
