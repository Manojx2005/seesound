import { describe, expect, test } from 'vitest';
import { PERSON } from '../src/vision/classes.js';
import { DEFAULT_CONFIG, runPipeline } from '../src/vision/pipeline.js';
import { hasAllInstrumentBoxes, parseAnnotations } from '../src/vision/eval/annotations.js';
import { matchBoxes } from '../src/vision/eval/match.js';
import { MISSED, NONE, aggregate, evaluateImage, prf, traceStage } from '../src/vision/eval/metrics.js';
import { oracleDetections } from '../src/vision/eval/oracle.js';
import { formatReport } from '../src/vision/eval/report.js';
import { evaluateSet, makeRawCache, readRawCache } from '../src/vision/eval/runEval.js';
import { parseVisionArgs, resolveImagePath } from '../scripts/lib/visionArgs.js';
import { BAND_IMAGE, SIZE, rawDet } from './fixtures/visionScene.js';

const labels = (images) => ({ version: 1, images });
const image = (overrides = {}) => ({ ...structuredClone(BAND_IMAGE), ...overrides });
const [guitarist, drummer, bassist] = BAND_IMAGE.performers;

/** Model output that gets the band right. */
const goodRaw = () => [
  ...BAND_IMAGE.performers.map((p) => rawDet(PERSON, 0.4, p.box)),
  ...BAND_IMAGE.performers.map((p) => rawDet(p.instrument, 0.3, p.instrumentBox)),
];
const run = (raw, img = image()) => evaluateImage(img, runPipeline(raw, SIZE, DEFAULT_CONFIG), { matchIou: 0.5 });

describe('parseAnnotations', () => {
  test('accepts a valid file and fills in looseInstruments', () => {
    const { images, errors, warnings } = parseAnnotations(labels([{ file: 'a.jpg', performers: [] }, image()]));
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(images[0].looseInstruments).toEqual([]);
  });

  test('lists every problem with where it is', () => {
    const { images, errors } = parseAnnotations(labels([
      { file: 'a.jpg', performers: [{ box: [0, 0, 2, 1], instrument: 'Kazoo', position: 'up' }] },
      { file: 'a.jpg', performers: [{ box: [0, 0, 1, 1], instrument: null, instrumentBox: [0, 0, 1, 1] }] },
      { file: 'b.jpg', performers: [{ box: [0, 0, 1, 1], instrument: 'Violin', instrumentBox: [0, 0, 0, 1] }], looseInstruments: [{ instrument: 'Kazoo', box: [] }] },
      { performers: [] },
      { file: 'c.jpg' },
    ]));
    expect(images).toEqual([]);
    expect(errors.join('\n')).toMatch(/images\[0\] \(a\.jpg\) performers\[0\]: box/);
    expect(errors.join('\n')).toMatch(/unknown instrument "Kazoo"/);
    expect(errors.join('\n')).toMatch(/position must be one of/);
    expect(errors.join('\n')).toMatch(/listed twice/);
    expect(errors.join('\n')).toMatch(/instrumentBox given but instrument is empty/);
    expect(errors.join('\n')).toMatch(/b\.jpg\) performers\[0\]: instrumentBox must be/);
    expect(errors.join('\n')).toMatch(/looseInstruments\[0\]: unknown instrument/);
    expect(errors.join('\n')).toMatch(/looseInstruments\[0\]: box must be/);
    expect(errors.join('\n')).toMatch(/"file" is required/);
    expect(errors.join('\n')).toMatch(/"performers" must be a list/);
  });

  test('checks version and images, and warns about missing instrument boxes', () => {
    expect(parseAnnotations({ images: [] }).errors).toEqual(['"version" must be 1']);
    expect(parseAnnotations({ version: 1 }).errors).toEqual(['"images" must be a list']);
    expect(parseAnnotations(null).errors).toHaveLength(2);
    expect(parseAnnotations(labels([])).warnings).toEqual(['no images listed']);
    const noBox = { file: 'x.jpg', performers: [{ box: [0, 0, 1, 1], instrument: 'Violin' }] };
    expect(parseAnnotations(labels([noBox])).warnings[0]).toMatch(/1 image\(s\) have an instrument without instrumentBox/);
    expect(hasAllInstrumentBoxes(noBox)).toBe(false);
  });
});

describe('matchBoxes', () => {
  test('pairs one-to-one, best overlap first', () => {
    const gt = [[0, 0, 0.2, 0.2], [0.5, 0.5, 0.2, 0.2]];
    const pred = [[0.01, 0, 0.2, 0.2], [0, 0, 0.2, 0.2], [0.9, 0.9, 0.1, 0.1]];
    const { matches, missed, extra } = matchBoxes(gt, pred, 0.5);
    expect(matches.map((m) => [m.gt, m.pred])).toEqual([[0, 1]]);
    expect(missed).toEqual([1]);
    expect(extra).toEqual([0, 2]);
  });
});

describe('oracle', () => {
  test('turns labels into pixel detections the pipeline maps back exactly', () => {
    const raw = oracleDetections(image(), SIZE);
    expect(raw).toHaveLength(7);
    expect(raw[0]).toMatchObject({ label: PERSON, score: 1 });
    const result = runPipeline(raw, SIZE, DEFAULT_CONFIG);
    expect(result.sceneFrame.performers.map((p) => p.instrument)).toEqual(['Electric guitar', 'Drum kit', 'Bass guitar']);
  });
});

describe('evaluateImage', () => {
  test('perfect output scores perfectly', () => {
    const e = run(goodRaw());
    expect(e.errors).toEqual([]);
    expect(e.person).toMatchObject({ tp: 3, fp: 0, fn: 0 });
    expect(e.performersCorrect).toBe(3);
    expect(e.position).toEqual({ correct: 3, total: 3 });
    expect(e.instrumentDetection['Microphone']).toEqual({ tp: 0, fp: 0, fn: 1 });
  });

  test('a person the model never saw is blamed on the detector', () => {
    const e = run(goodRaw().filter((_, i) => i !== 2));
    expect(e.errors).toEqual([expect.objectContaining({ kind: 'missed-person', cause: 'detector', expected: 'Bass guitar' })]);
    expect(e.pairs).toContainEqual({ expected: 'Bass guitar', got: MISSED });
  });

  test('a person found with a low score is blamed on the threshold', () => {
    const raw = goodRaw();
    raw[2] = rawDet(PERSON, 0.05, bassist.box);
    expect(run(raw).errors[0]).toMatchObject({ kind: 'missed-person', cause: 'threshold' });
  });

  test('a wrong instrument is blamed on assignment when the right one was detected', () => {
    // a big keyboard covering the guitarist wins the person; the guitar is still detected
    const raw = [...goodRaw(), rawDet('Keyboard', 0.9, [0.02, 0.15, 0.27, 0.8])];
    const e = run(raw);
    expect(e.errors).toContainEqual(expect.objectContaining({ kind: 'wrong-instrument', cause: 'assignment', expected: 'Electric guitar', got: 'Keyboard' }));
  });

  test('a wrong instrument is blamed on the detector when it was never found', () => {
    const raw = goodRaw().filter((d) => d.label !== 'Electric guitar');
    expect(run(raw).errors).toEqual([expect.objectContaining({ kind: 'wrong-instrument', cause: 'detector', expected: 'Electric guitar', got: NONE })]);
  });

  test('an instrument removed by NMS is blamed on NMS', () => {
    const stages = { deduped: [], scored: [{ cls: 'Violin', box: [0, 0, 0.2, 0.2] }], normalized: [{ cls: 'Violin', box: [0, 0, 0.2, 0.2] }] };
    expect(traceStage(stages, 'Violin', [0, 0, 0.2, 0.2])).toBe('nms');
    expect(traceStage({ ...stages, deduped: stages.scored }, 'Violin', [0, 0, 0.2, 0.2])).toBe('found');
  });

  test('an instrument on someone who holds nothing, a wrong column, and an extra person', () => {
    const img = image({ performers: [{ ...guitarist, instrument: null, instrumentBox: undefined, position: 'center' }, drummer, bassist] });
    const raw = [...goodRaw(), rawDet(PERSON, 0.5, [0.3, 0.05, 0.08, 0.3])];
    const kinds = run(raw, img).errors.map((e) => `${e.kind}:${e.cause}`);
    expect(kinds).toEqual(expect.arrayContaining(['extra-instrument:assignment', 'wrong-position:position', 'extra-person:detector']));
  });

  test('without an instrumentBox the cause is unknown and detection is not scored', () => {
    const img = image({ performers: [{ ...guitarist, instrumentBox: undefined }, drummer, bassist] });
    const e = run(goodRaw().filter((d) => d.label !== 'Electric guitar'), img);
    expect(e.errors[0]).toMatchObject({ kind: 'wrong-instrument', cause: 'unknown' });
    expect(e.instrumentDetection).toBeNull();
  });
});

describe('aggregate and prf', () => {
  test('prf handles empty counts', () => {
    expect(prf({ tp: 0, fp: 0, fn: 0 })).toMatchObject({ precision: null, recall: null, f1: null });
    expect(prf({ tp: 0, fp: 1, fn: 1 })).toMatchObject({ precision: 0, recall: 0, f1: 0 });
    expect(prf({ tp: 1, fp: 1, fn: 0 }).f1).toBeCloseTo(2 / 3);
  });

  test('sums images into one report with a confusion matrix', () => {
    const report = aggregate([run(goodRaw()), run(goodRaw().filter((d) => d.label !== 'Electric guitar'))]);
    expect(report.images).toBe(2);
    expect(report.person).toMatchObject({ tp: 6, fp: 0, fn: 0, precision: 1, recall: 1 });
    expect(report.person.meanIou).toBeCloseTo(1);
    expect(report.performerInstrument).toMatchObject({ correct: 5, total: 6 });
    expect(report.performerInstrument.confusion['Electric guitar']).toEqual({ 'Electric guitar': 1, [NONE]: 1 });
    expect(report.endToEnd.accuracy).toBeCloseTo(5 / 6);
    expect(report.count).toMatchObject({ exact: 2, accuracy: 1, meanAbsError: 0 });
    expect(report.instrumentDetection.perClass['Electric guitar']).toMatchObject({ tp: 1, fn: 1 });
    expect(report.errorsByCause).toEqual({ detector: 1 });
  });

  test('an empty set gives nulls, not NaN', () => {
    const report = aggregate([]);
    expect(report.endToEnd.accuracy).toBeNull();
    expect(report.person.meanIou).toBeNull();
    expect(report.count.meanAbsError).toBeNull();
  });
});

describe('evaluateSet', () => {
  const images = [image(), image({ file: 'broken.jpg' })];

  test('model mode scores every image and records failures without stopping', async () => {
    const getRaw = async (img) => {
      if (img.file === 'broken.jpg') throw new Error('cannot decode');
      return { ...SIZE, raw: goodRaw() };
    };
    const progress = [];
    const result = await evaluateSet({ images, mode: 'model', getRaw, onImage: (done, total) => progress.push(`${done}/${total}`) });
    expect(result.report.endToEnd.accuracy).toBe(1);
    expect(result.failures).toEqual([{ file: 'broken.jpg', message: 'cannot decode' }]);
    expect(progress).toEqual(['1/2', '2/2']);
    expect(result.perImage[0].stages.deduped).toHaveLength(6);
  });

  test('oracle mode needs only image sizes', async () => {
    const result = await evaluateSet({ images: [image()], mode: 'oracle', getSize: async () => SIZE, config: { minAssociation: 0.2 } });
    expect(result.report.endToEnd.accuracy).toBe(1);
    expect(result.config.minAssociation).toBe(0.2);
  });

  test('rejects an unknown mode and bad settings', async () => {
    await expect(evaluateSet({ images: [], mode: 'magic' })).rejects.toThrow(/mode must be/);
    await expect(evaluateSet({ images: [], mode: 'oracle', config: { foo: 1 } })).rejects.toThrow(/unknown setting/);
  });

  test('raw caches round-trip and bad ones are refused', () => {
    const cache = makeRawCache('m', [['a.jpg', { ...SIZE, raw: [] }]]);
    expect(readRawCache(cache)).toBe(cache);
    expect(() => readRawCache({ version: 2 })).toThrow(/version/);
    expect(() => readRawCache({ version: 1 })).toThrow(/no "images"/);
    expect(() => readRawCache({ version: 1, images: { 'a.jpg': { width: 0, raw: [] } } })).toThrow(/a\.jpg/);
  });
});

describe('formatReport', () => {
  test('writes the summary, causes, confusion matrix and the images with errors', async () => {
    const result = await evaluateSet({
      images: [image(), image({ file: 'two.jpg' }), image({ file: 'gone.jpg' })],
      mode: 'model',
      getRaw: async (img) => {
        if (img.file === 'gone.jpg') throw new Error('missing file');
        return { ...SIZE, raw: img.file === 'two.jpg' ? goodRaw().filter((d) => d.label !== 'Electric guitar') : goodRaw() };
      },
    });
    const md = formatReport(result, { modelId: 'test/model', date: '2026-12-09' });
    expect(md).toMatch(/Performer fully right.*83\.3%.*\(5\/6\)/);
    expect(md).toMatch(/Model: `test\/model`/);
    expect(md).toMatch(/\| detector \| 1 \|/);
    expect(md).toMatch(/\| Electric guitar \| .*1 \| 1 \|/);
    expect(md).toMatch(/\*\*two\.jpg\*\*: wrong-instrument \[detector\] expected Electric guitar got none/);
    expect(md).toMatch(/\*\*gone\.jpg\*\*: could not be processed: missing file/);
    expect(md).toMatch(/1 failed to load/);
  });

  test('says so when there is nothing to show', async () => {
    const result = await evaluateSet({ images: [], mode: 'oracle', getSize: async () => SIZE });
    const md = formatReport(result);
    expect(md).toMatch(/oracle/);
    expect(md).toMatch(/_No errors._/);
    expect(md).toMatch(/_No labelled performers._/);
    expect(md).toMatch(/_None._/);
  });
});

describe('eval-vision CLI options', () => {
  test('parses flags, settings and numbers', () => {
    const o = parseVisionArgs(['--labels', 'l.json', '--images', 'img', '--set', 'nmsIou=0.3', '--set', 'personThreshold=0.2', '--match-iou', '0.4', '--fail-below', '0.6', '--raw-out', 'r.json']);
    expect(o).toMatchObject({ labels: 'l.json', images: 'img', mode: 'model', matchIou: 0.4, failBelow: 0.6, rawOut: 'r.json', set: { nmsIou: 0.3, personThreshold: 0.2 } });
    expect(parseVisionArgs(['--help']).help).toBe(true);
    expect(parseVisionArgs(['--labels', 'l.json', '--mode', 'oracle', '--raw-in', 'r.json']).rawIn).toBe('r.json');
  });

  test('explains bad input', () => {
    expect(() => parseVisionArgs([])).toThrow(/--labels is required/);
    expect(() => parseVisionArgs(['--labels'])).toThrow(/needs a value/);
    expect(() => parseVisionArgs(['--labelz', 'x'])).toThrow(/unknown option/);
    expect(() => parseVisionArgs(['--labels', 'l', '--images', 'i', '--mode', 'x'])).toThrow(/model or oracle/);
    expect(() => parseVisionArgs(['--labels', 'l'])).toThrow(/needs --images/);
    expect(() => parseVisionArgs(['--labels', 'l', '--mode', 'oracle'])).toThrow(/image size/);
    expect(() => parseVisionArgs(['--labels', 'l', '--images', 'i', '--set', 'nmsIou'])).toThrow(/key=value/);
    expect(() => parseVisionArgs(['--labels', 'l', '--images', 'i', '--match-iou', 'abc'])).toThrow(/needs a number/);
  });

  test('image paths cannot leave the images folder', () => {
    expect(resolveImagePath('img', 'gig/a.jpg')).toMatch(/img[\\/]gig[\\/]a\.jpg$/);
    expect(() => resolveImagePath('img', '../secret.jpg')).toThrow(/outside/);
    expect(() => resolveImagePath('img', '.')).toThrow(/outside/);
  });
});
