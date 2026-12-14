// Run a whole test set through the pipeline and score it.
// Shared by the browser lab (vision-lab.html) and the CLI (npm run eval:vision).
// Getting pixels and running the model are passed in, so this runs the same
// with a real model, a saved cache of model output, or ground-truth boxes (oracle).
import { RAW_THRESHOLD } from '../models.js';
import { resolveConfig, runPipeline } from '../pipeline.js';
import { aggregate, evaluateImage } from './metrics.js';
import { oracleDetections } from './oracle.js';

export const MODES = Object.freeze(['model', 'oracle']);
export const DEFAULT_MATCH_IOU = 0.5;
export const RAW_CACHE_VERSION = 1;

/**
 * @param {object} options
 * @param {object[]} options.images annotated images (parseAnnotations)
 * @param {'model'|'oracle'} options.mode model = use detector output; oracle = use the labels' own boxes
 * @param {(image: object) => Promise<{ width: number, height: number, raw: object[] }>} options.getRaw model output for an image (mode 'model')
 * @param {(image: object) => Promise<{ width: number, height: number }>} options.getSize image size (mode 'oracle')
 * @param {object} [options.config] pipeline settings (see DEFAULT_CONFIG)
 * @param {number} [options.matchIou]
 * @param {(done: number, total: number, file: string) => void} [options.onImage] progress
 */
export async function evaluateSet({ images, mode, getRaw, getSize, config = {}, matchIou = DEFAULT_MATCH_IOU, onImage }) {
  if (!MODES.includes(mode)) throw new Error(`mode must be one of ${MODES.join(', ')}, got "${mode}"`);
  const settings = resolveConfig(config);
  const perImage = [];
  const failures = [];
  for (const [index, image] of images.entries()) {
    try {
      const input = mode === 'oracle' ? { ...(await getSize(image)), raw: null } : await getRaw(image);
      perImage.push(scoreImage(image, input, { mode, settings, matchIou }));
    } catch (error) {
      failures.push({ file: image.file, message: error instanceof Error ? error.message : String(error) });
    }
    onImage?.(index + 1, images.length, image.file);
  }
  return { mode, config: settings, matchIou, report: aggregate(perImage.map((p) => p.eval)), speed: speedOf(perImage), perImage, failures };
}

/**
 * Run the pipeline on one labelled image and score it (synchronous).
 * @param {object} image annotated image
 * @param {{ width: number, height: number, raw: object[] | null }} input model output; raw is ignored in oracle mode
 * @param {{ mode: string, settings: object, matchIou: number }} options settings must already be resolved
 */
export function scoreImage(image, { width, height, raw, ms }, { mode, settings, matchIou }) {
  const detections = mode === 'oracle' ? oracleDetections(image, { width, height }) : raw;
  const result = runPipeline(detections, { width, height }, settings);
  const modelMs = mode === 'model' && Number.isFinite(ms) ? ms : null;
  return { file: image.file, width, height, ms: modelMs, stages: result.stages, sceneFrame: result.sceneFrame, eval: evaluateImage(image, result, { matchIou }) };
}

/**
 * Model time per image (from the model output's `ms`), or null when unknown
 * (oracle mode, or output saved without timings). p95: 95% of images were faster.
 */
export function speedOf(perImage) {
  const times = perImage.map((p) => p.ms).filter(Number.isFinite).sort((a, b) => a - b);
  if (times.length === 0) return null;
  const at = (q) => times[Math.min(times.length - 1, Math.ceil(q * times.length) - 1)];
  const meanMs = times.reduce((s, t) => s + t, 0) / times.length;
  return { images: times.length, meanMs, p95Ms: at(0.95), maxMs: times[times.length - 1], fps: 1000 / meanMs };
}

/** Bundle model output so later runs can skip the model. */
export function makeRawCache(modelId, entries) {
  return { version: RAW_CACHE_VERSION, modelId, rawThreshold: RAW_THRESHOLD, images: Object.fromEntries(entries) };
}

/** Check a cache file; throws with a clear message when it can't be used. */
export function readRawCache(json) {
  if (json?.version !== RAW_CACHE_VERSION) throw new Error(`raw cache "version" must be ${RAW_CACHE_VERSION}`);
  if (!json.images || typeof json.images !== 'object') throw new Error('raw cache has no "images" object');
  for (const [file, entry] of Object.entries(json.images)) {
    if (!(entry?.width > 0) || !(entry?.height > 0) || !Array.isArray(entry?.raw)) throw new Error(`raw cache entry "${file}" needs width, height and raw[]`);
  }
  return json;
}
