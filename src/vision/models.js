// Detectors the browser lab can run (transformers.js), kept apart from
// detector.js so pages can list them without loading the model library.
// The GPU bench (eval/vision_bench) runs these and many more in Python.
//   task 'zero-shot-object-detection' + prompts 'clip': OWL-ViT / OWLv2, one query per prompt
//   task 'zero-shot-object-detection' + prompts 'nouns': Grounding DINO, plain class names
//   task 'object-detection' + vocabulary: fixed classes, mapped through classes.json
//     (Objects365 includes instruments; COCO has people only)
const ZERO_SHOT = 'zero-shot-object-detection';
const FIXED = 'object-detection';

export const DETECTOR_MODELS = Object.freeze([
  { id: 'Xenova/owlvit-base-patch32', label: 'OWL-ViT B/32 · people + instruments · fast', task: ZERO_SHOT, prompts: 'clip', dtype: 'q8' },
  { id: 'Xenova/owlvit-base-patch16', label: 'OWL-ViT B/16 · people + instruments', task: ZERO_SHOT, prompts: 'clip', dtype: 'q8' },
  { id: 'Xenova/owlv2-base-patch16-ensemble', label: 'OWLv2 B/16 · people + instruments · slow', task: ZERO_SHOT, prompts: 'clip', dtype: 'q8' },
  { id: 'onnx-community/grounding-dino-tiny-ONNX', label: 'Grounding DINO tiny · people + instruments · slow', task: ZERO_SHOT, prompts: 'nouns', dtype: 'q8' },
  { id: 'onnx-community/dfine_s_obj365-ONNX', label: 'D-FINE S Objects365 · people + instruments · real-time', task: FIXED, vocabulary: 'objects365', dtype: 'fp32' },
  { id: 'onnx-community/dfine_m_obj365-ONNX', label: 'D-FINE M Objects365 · people + instruments', task: FIXED, vocabulary: 'objects365', dtype: 'fp32' },
  { id: 'onnx-community/rfdetr_nano-ONNX', label: 'RF-DETR Nano · people only · real-time', task: FIXED, vocabulary: 'coco', dtype: 'fp32' },
  { id: 'onnx-community/rfdetr_small-ONNX', label: 'RF-DETR Small · people only', task: FIXED, vocabulary: 'coco', dtype: 'fp32' },
  { id: 'onnx-community/rfdetr_medium-ONNX', label: 'RF-DETR Medium · people only', task: FIXED, vocabulary: 'coco', dtype: 'fp32' },
  { id: 'onnx-community/rtdetr_v2_r18vd-ONNX', label: 'RT-DETR v2 R18 · people only', task: FIXED, vocabulary: 'coco', dtype: 'fp32' },
].map(Object.freeze));

export const DEFAULT_MODEL_ID = DETECTOR_MODELS[0].id;
export const DEVICES = Object.freeze([
  { id: 'wasm', label: 'CPU (WebAssembly)' },
  { id: 'webgpu', label: 'GPU (WebGPU)' },
]);

/** The spec for a model id; throws for an unknown id. */
export function modelSpec(id) {
  const spec = DETECTOR_MODELS.find((m) => m.id === id);
  if (!spec) throw new Error(`unknown detector model "${id}"`);
  return spec;
}

/**
 * Raw output keeps everything above this score. Real thresholds are applied
 * later (pipeline.js), so they can be tuned without running the model again.
 */
export const RAW_THRESHOLD = 0.04;
