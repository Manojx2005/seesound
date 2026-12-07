// Chromaprint (open-source, AcoustID's fingerprint format) via rusty-chromaprint-wasm (MIT).
// Used to identify audio FILES against the open AcoustID / MusicBrainz database.
import * as glue from 'rusty-chromaprint-wasm/dist/rusty_chromaprint_wasm_bg.js';

export const MAX_FINGERPRINT_SECONDS = 120; // AcoustID fingerprints the first 2 minutes
const GLUE_MODULE = './rusty_chromaprint_wasm_bg.js';

let ready = null;

/** Instantiate the WASM once. source: ArrayBuffer/Uint8Array of the .wasm, or a Promise<Response>. */
export function initChromaprint(source) {
  ready ??= (async () => {
    const imports = { [GLUE_MODULE]: glue };
    const { instance } = source instanceof Promise || source instanceof Response
      ? await WebAssembly.instantiateStreaming(await source, imports)
      : await WebAssembly.instantiate(source, imports);
    glue.__wbg_set_wasm(instance.exports);
    instance.exports.__wbindgen_start();
    return glue;
  })();
  return ready;
}

/** Float samples (-1..1) → Int16Array, clamped. */
export function toInt16(samples) {
  return Int16Array.from(samples, (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32768))));
}

/**
 * Fingerprint the first 2 minutes of mono audio.
 * Returns { fingerprint: base64 (AcoustID format), seconds } — call initChromaprint first.
 */
export async function chromaprintOf(samples, sampleRate) {
  const engine = await ready;
  if (!engine) throw new Error('Chromaprint is not initialised');
  const head = samples.subarray(0, Math.floor(sampleRate * MAX_FINGERPRINT_SECONDS));
  const result = engine.fingerprintFromSamples(sampleRate, 1, toInt16(head));
  const fingerprint = result.compressed;
  result.free?.();
  return { fingerprint, seconds: samples.length / sampleRate };
}
