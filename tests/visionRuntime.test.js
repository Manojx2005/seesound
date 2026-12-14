import { describe, expect, test, vi } from 'vitest';
import { VISION_TRANSFORMERS, visionRuntimePlugin } from '../server/visionRuntimePlugin.js';
import { ALL_PROMPTS } from '../src/vision/classes.js';
import { DEFAULT_MODEL_ID, GROUNDING_CAPTION, RAW_THRESHOLD, classOfPhrase, createDetector, toRawDetections } from '../src/vision/detector.js';
import { describeLoadFailure } from '../src/vision/downloadStatus.js';
import { FRAME_MAX_VH, frameStyle } from '../src/vision-lab/ImageViewer.jsx';

describe('visionRuntimePlugin', () => {
  const plugin = visionRuntimePlugin();
  const ctx = { resolve: vi.fn(async (source) => (source === '@huggingface/transformers' ? { id: '/nm/transformers.web.js' } : { id: `/nm/${source}` })) };
  const resolveId = (source, importer) => plugin.resolveId.call(ctx, source, importer, {});

  test('the vision worker gets its own transformers copy, on the "all" runtime build', async () => {
    expect(await resolveId(VISION_TRANSFORMERS, '/src/vision/detector.worker.js')).toBe('/nm/transformers.web.js?ort-all');
    expect(await resolveId('onnxruntime-web/webgpu', '/nm/transformers.web.js?ort-all')).toEqual({ id: '/nm/onnxruntime-web/all' });
  });

  test('everything else (the audio models) is left alone', async () => {
    expect(await resolveId('onnxruntime-web/webgpu', '/nm/transformers.web.js')).toBeNull();
    expect(await resolveId('@huggingface/transformers', '/src/model/classifier.worker.js')).toBeNull();
  });

  test('says so when transformers.js cannot be found', async () => {
    const missing = { resolve: async () => null };
    await expect(plugin.resolveId.call(missing, VISION_TRANSFORMERS, 'x', {})).rejects.toThrow(/could not resolve/);
  });
});

describe('createDetector', () => {
  test('runs zero-shot detection with every prompt and returns plain copies', async () => {
    const box = { xmin: 1, ymin: 2, xmax: 3, ymax: 4 };
    const run = vi.fn(async () => [{ label: 'a photo of a violin', score: 0.4, box }]);
    const pipeline = vi.fn(async () => run);
    const onProgress = () => {};
    const detector = await createDetector({ pipeline, onProgress });

    expect(pipeline).toHaveBeenCalledWith('zero-shot-object-detection', DEFAULT_MODEL_ID, { dtype: 'q8', progress_callback: onProgress });
    const raw = await detector.detect('image');
    expect(run).toHaveBeenCalledWith('image', [...ALL_PROMPTS], { threshold: RAW_THRESHOLD });
    expect(raw).toEqual([{ label: 'a photo of a violin', score: 0.4, box }]);
    expect(raw[0].box).not.toBe(box);
    expect(detector.modelId).toBe(DEFAULT_MODEL_ID);
  });

  test('passes a device when given, and needs a pipeline', async () => {
    const pipeline = vi.fn(async () => async () => []);
    await createDetector({ pipeline, modelId: 'Xenova/owlvit-base-patch16', device: 'webgpu', dtype: 'fp16' });
    expect(pipeline).toHaveBeenCalledWith('zero-shot-object-detection', 'Xenova/owlvit-base-patch16', { dtype: 'fp16', device: 'webgpu', progress_callback: undefined });
    await expect(createDetector({})).rejects.toThrow(/pipeline function/);
    await expect(createDetector({ pipeline, modelId: 'nope/model' })).rejects.toThrow(/unknown detector model/);
  });
});

describe('frameStyle', () => {
  test('keeps the image shape and limits wide and tall images by screen height', () => {
    expect(frameStyle({ width: 1600, height: 900 })).toEqual({ aspectRatio: '1600 / 900', width: `min(100%, calc(${FRAME_MAX_VH}vh * 1600 / 900))` });
  });
});

describe('fixed-class and grounding detectors', () => {
  const box = { xmin: 0, ymin: 0, xmax: 10, ymax: 10 };

  test('an Objects365 model is called without prompts, and its labels are mapped', async () => {
    const run = vi.fn(async () => [{ label: 'Drum', score: 0.8, box }, { label: 'Car', score: 0.9, box }, { label: 'Person', score: 0.7, box }]);
    const pipeline = vi.fn(async () => run);
    const detector = await createDetector({ pipeline, modelId: 'onnx-community/dfine_s_obj365-ONNX' });
    expect(pipeline).toHaveBeenCalledWith('object-detection', 'onnx-community/dfine_s_obj365-ONNX', { dtype: 'fp32', progress_callback: undefined });
    expect(await detector.detect('img')).toEqual([{ label: 'Drum kit', score: 0.8, box }, { label: 'Person', score: 0.7, box }]);
    expect(run).toHaveBeenCalledWith('img', { threshold: RAW_THRESHOLD });
  });

  test('Grounding DINO gets plain class names and its phrases map back', async () => {
    const run = vi.fn(async () => [{ label: 'bass guitar', score: 0.5, box }, { label: 'stage light', score: 0.5, box }]);
    const detector = await createDetector({ pipeline: async () => run, modelId: 'onnx-community/grounding-dino-tiny-ONNX' });
    expect(await detector.detect('img')).toEqual([{ label: 'Bass guitar', score: 0.5, box }]);
    // one caption with every class, not a list (a list makes the model reject its input)
    expect(run.mock.calls[0][1]).toEqual([GROUNDING_CAPTION]);
    expect(GROUNDING_CAPTION).toMatch(/^person. electric guitar. .*microphone.$/);
  });

  test('toRawDetections leaves prompt labels for the pipeline to map', () => {
    expect(toRawDetections({ task: 'zero-shot-object-detection', prompts: 'clip' }, [{ label: 'a photo of a violin', score: 0.3, box }])).toEqual([{ label: 'a photo of a violin', score: 0.3, box }]);
  });
});

describe('classOfPhrase', () => {
  test.each([
    ['person', 'Person'],
    ['Bass Guitar', 'Bass guitar'],
    ['electric guitar guitar', 'Electric guitar'],
    ['drum kit drum', 'Drum kit'],
    ['guitar', 'Guitar'],
    ['stage light', null],
  ])('%s → %s', (phrase, expected) => expect(classOfPhrase(phrase)).toBe(expected));
});

describe('describeLoadFailure', () => {
  test('names the file that was still downloading, and how far it got', () => {
    const files = new Map([
      ['config.json', { status: 'done' }],
      ['onnx/model_quantized.onnx', { status: 'progress', loaded: 51e6, total: 204e6 }],
      ['tokenizer.json', { status: 'initiate' }],
    ]);
    expect(describeLoadFailure(files, 'Failed to fetch')).toBe('Failed to fetch, while downloading onnx/model_quantized.onnx (25% of 204 MB), tokenizer.json. Check the connection and press Load model again (finished files stay cached).');
  });

  test('keeps the message when every file finished (the error is elsewhere)', () => {
    const files = new Map([['a.onnx', { status: 'progress', loaded: 10, total: 10 }], ['b.json', { status: 'done' }]]);
    expect(describeLoadFailure(files, 'boom')).toBe('boom');
    expect(describeLoadFailure(new Map(), 'boom')).toBe('boom');
  });
});
