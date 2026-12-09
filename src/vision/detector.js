// Stage 1: the model. The only stage that is slow or needs a download.
// Two kinds of detector fit (see models.js):
//  - open vocabulary (OWL-ViT, OWLv2, Grounding DINO): finds each class from text
//  - fixed classes (D-FINE, RF-DETR, RT-DETR): their own labels, mapped to ours
// Either way the output is raw detections labelled with prompts or class names,
// which the rest of the pipeline understands. A fine-tuned detector fits the same way.
//
// The transformers.js `pipeline` function is passed in, because the browser and
// Node need different ONNX Runtime builds (see server/visionRuntimePlugin.js).
import { ALL_CLASS_NAMES, ALL_PROMPTS, classOf } from './classes.js';
import { DEFAULT_MODEL_ID, RAW_THRESHOLD, modelSpec } from './models.js';

export { DEFAULT_MODEL_ID, DETECTOR_MODELS, RAW_THRESHOLD } from './models.js';

/**
 * Grounding DINO takes ONE caption with every class ("person. electric guitar. …"),
 * not a list: as a list, transformers.js sends a batch of texts and the model
 * rejects it ("invalid dimensions for input_ids"). It answers with the words it
 * matched in the caption, sometimes merged ("electric guitar guitar").
 */
export const GROUNDING_CAPTION = `${ALL_CLASS_NAMES.map((name) => name.toLowerCase()).join('. ')}.`;
const NOUN_TO_CLASS = new Map(ALL_CLASS_NAMES.map((name) => [name.toLowerCase(), name]));

/** The class for a phrase from Grounding DINO: exact, else the longest class name it contains. */
export function classOfPhrase(phrase) {
  const text = String(phrase).trim().toLowerCase();
  if (NOUN_TO_CLASS.has(text)) return NOUN_TO_CLASS.get(text);
  const hits = [...NOUN_TO_CLASS.keys()].filter((noun) => text.includes(noun));
  return hits.length ? NOUN_TO_CLASS.get(hits.reduce((a, b) => (b.length > a.length ? b : a))) : null;
}

const copy = ({ score, box }, label) => ({ label, score, box: { ...box } });

/**
 * Turn one model's output into raw detections the pipeline understands, dropping
 * labels we don't use (a COCO model's cars and chairs).
 * @param {{ task: string, prompts?: string, vocabulary?: string }} spec
 * @param {{ label: string, score: number, box: object }[]} output
 */
export function toRawDetections(spec, output) {
  if (spec.vocabulary) {
    return output.flatMap((d) => {
      const cls = classOf(d.label, spec.vocabulary);
      return cls ? [copy(d, cls)] : [];
    });
  }
  if (spec.prompts === 'nouns') {
    return output.flatMap((d) => {
      const cls = classOfPhrase(d.label);
      return cls ? [copy(d, cls)] : [];
    });
  }
  return output.map((d) => copy(d, d.label));
}

/**
 * @param {{ pipeline: Function, modelId?: string, device?: string, dtype?: string, onProgress?: Function }} options
 * @returns {Promise<{ modelId: string, detect: (image: any) => Promise<object[]> }>}
 */
export async function createDetector({ pipeline, modelId = DEFAULT_MODEL_ID, device, dtype, onProgress }) {
  if (typeof pipeline !== 'function') throw new Error('createDetector needs the transformers.js pipeline function');
  const spec = modelSpec(modelId);
  const detector = await pipeline(spec.task, modelId, {
    dtype: dtype ?? spec.dtype, ...(device ? { device } : {}), progress_callback: onProgress,
  });
  const queries = spec.prompts === 'nouns' ? [GROUNDING_CAPTION] : [...ALL_PROMPTS];
  return {
    modelId,
    /** image: URL, path (Node), Blob, or RawImage. Boxes are in pixels. */
    async detect(image) {
      const output = spec.task === 'object-detection'
        ? await detector(image, { threshold: RAW_THRESHOLD })
        : await detector(image, queries, { threshold: RAW_THRESHOLD });
      return toRawDetections(spec, output);
    },
  };
}
