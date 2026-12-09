import { describe, expect, test } from 'vitest';
import { assignInstruments, associationScore } from '../src/vision/assign.js';
import { ALL_PROMPTS, INSTRUMENT_NAMES, PERSON, classOf, instrumentWeight, isInstrument } from '../src/vision/classes.js';
import { area, center, containment, expand, fromCorners, intersection, iou, isValidBox, toCorners } from '../src/vision/geometry.js';
import { DEFAULT_CONFIG, resolveConfig, runPipeline, toSceneFrame } from '../src/vision/pipeline.js';
import { placePerformers, positionOf } from '../src/vision/position.js';
import { filterByScore, nms, normalizeDetections } from '../src/vision/postprocess.js';
import { BAND_IMAGE, SIZE, rawDet } from './fixtures/visionScene.js';

const det = (cls, box, score = 0.5) => ({ cls, label: cls, score, box });

describe('classes', () => {
  test('every prompt maps back to a class, and class names map to themselves', () => {
    for (const prompt of ALL_PROMPTS) expect(classOf(prompt)).not.toBeNull();
    expect(classOf('a photo of a bass guitar')).toBe('Bass guitar');
    expect(classOf('Drum kit')).toBe('Drum kit');
    expect(classOf(PERSON)).toBe(PERSON);
    expect(classOf('a photo of a banana')).toBeNull();
  });

  test('microphones lose ties; unknown classes weigh 1', () => {
    expect(instrumentWeight('Microphone')).toBeLessThan(instrumentWeight('Electric guitar'));
    expect(instrumentWeight('Theremin')).toBe(1);
    expect(isInstrument('Violin')).toBe(true);
    expect(isInstrument(PERSON)).toBe(false);
  });
});

describe('geometry', () => {
  test('pixel corners become clamped 0–1 boxes and back', () => {
    const close = (box) => box.map((v) => +v.toFixed(9));
    expect(close(fromCorners({ xmin: 100, ymin: 50, xmax: 300, ymax: 250 }, 1000, 500))).toEqual([0.1, 0.1, 0.2, 0.4]);
    expect(fromCorners({ xmin: -20, ymin: 0, xmax: 1200, ymax: 500 }, 1000, 500)).toEqual([0, 0, 1, 1]);
    expect(close(fromCorners({ xmin: 300, ymin: 250, xmax: 100, ymax: 50 }, 1000, 500))).toEqual([0.1, 0.1, 0.2, 0.4]);
    const c = toCorners([0.1, 0.1, 0.2, 0.4], 1000, 500);
    expect(c.xmin).toBeCloseTo(100);
    expect(c.ymax).toBeCloseTo(250);
    expect(() => fromCorners({ xmin: 0, ymin: 0, xmax: 1, ymax: 1 }, 0, 10)).toThrow(/positive/);
  });

  test('area, centre, intersection, IoU and containment', () => {
    const a = [0, 0, 0.5, 0.5];
    const b = [0.25, 0.25, 0.5, 0.5];
    expect(area(a)).toBeCloseTo(0.25);
    expect(center(a)).toEqual([0.25, 0.25]);
    expect(intersection(a, b)).toBeCloseTo(0.0625);
    expect(iou(a, b)).toBeCloseTo(0.0625 / (0.5 - 0.0625));
    expect(iou(a, a)).toBe(1);
    expect(iou(a, [0.6, 0.6, 0.1, 0.1])).toBe(0);
    expect(iou([0, 0, 0, 0], [0, 0, 0, 0])).toBe(0);
    expect(containment([0.1, 0.1, 0.1, 0.1], a)).toBe(1);
    expect(containment([0, 0, 0, 1], a)).toBe(0);
    expand([0.2, 0.2, 0.2, 0.2], 0.5).forEach((v, i) => expect(v).toBeCloseTo([0.1, 0.1, 0.4, 0.4][i]));
  });

  test('isValidBox rejects boxes outside the image or empty', () => {
    expect(isValidBox([0, 0, 1, 1])).toBe(true);
    expect(isValidBox([0.5, 0, 0.6, 1])).toBe(false);
    expect(isValidBox([0, 0, 0, 1])).toBe(false);
    expect(isValidBox([0, 0, 1])).toBe(false);
    expect(isValidBox('box')).toBe(false);
    expect(isValidBox([0, 0, NaN, 1])).toBe(false);
  });
});

describe('postprocess', () => {
  test('normalize maps prompts to classes and reports what it drops', () => {
    const { detections, dropped } = normalizeDetections([
      rawDet('a photo of an electric guitar', 0.3, [0.1, 0.1, 0.2, 0.2]),
      rawDet('a photo of a banana', 0.9, [0.1, 0.1, 0.2, 0.2]),
      { label: PERSON, score: 'high', box: { xmin: 0, ymin: 0, xmax: 10, ymax: 10 } },
      rawDet(PERSON, 0.5, [0.3, 0.3, 0, 0.2]),
      null,
    ], SIZE);
    expect(detections).toHaveLength(1);
    expect(detections[0].cls).toBe('Electric guitar');
    expect(detections[0].box.map((v) => +v.toFixed(6))).toEqual([0.1, 0.1, 0.2, 0.2]);
    expect(dropped.map((d) => d.reason)).toEqual(['unknown label', 'score is not a number', 'empty or invalid box', 'unknown label']);
    expect(normalizeDetections(undefined, SIZE)).toEqual({ detections: [], dropped: [] });
  });

  test('score filter uses separate person and instrument thresholds', () => {
    const list = [det(PERSON, [0, 0, 0.1, 0.1], 0.15), det('Violin', [0, 0, 0.1, 0.1], 0.15)];
    expect(filterByScore(list, { personThreshold: 0.2, instrumentThreshold: 0.1 }).map((d) => d.cls)).toEqual(['Violin']);
  });

  test('NMS keeps the best of overlapping same-class boxes only', () => {
    const list = [
      det(PERSON, [0.1, 0.1, 0.3, 0.6], 0.3),
      det(PERSON, [0.11, 0.1, 0.3, 0.6], 0.5),
      det('Electric guitar', [0.1, 0.1, 0.3, 0.6], 0.2),
      det(PERSON, [0.6, 0.1, 0.3, 0.6], 0.2),
    ];
    const kept = nms(list, 0.5);
    expect(kept.map((d) => [d.cls, d.score])).toEqual([[PERSON, 0.5], ['Electric guitar', 0.2], [PERSON, 0.2]]);
    expect(list[0].score).toBe(0.3); // input untouched
  });
});

describe('assign', () => {
  const [guitarist, drummer, bassist] = BAND_IMAGE.performers;

  test('a guitar on a person scores high; a far one scores 0', () => {
    expect(associationScore(guitarist.box, guitarist.instrumentBox, 0.15)).toBeGreaterThan(0.9);
    expect(associationScore(guitarist.box, bassist.instrumentBox, 0.15)).toBe(0);
  });

  test('a drummer behind a big kit still gets the kit', () => {
    expect(associationScore(drummer.box, drummer.instrumentBox, 0.15)).toBeGreaterThan(0.3);
  });

  test('each person gets one instrument, the guitar beats the mic stand, and loose ones are reported', () => {
    const list = [
      ...BAND_IMAGE.performers.map((p) => det(PERSON, p.box, 0.4)),
      ...BAND_IMAGE.performers.map((p) => det(p.instrument, p.instrumentBox, 0.3)),
      det('Microphone', BAND_IMAGE.looseInstruments[0].box, 0.35),
    ];
    const { performers, unassigned } = assignInstruments(list, DEFAULT_CONFIG);
    expect(performers.map((p) => p.instrument?.cls)).toEqual(['Electric guitar', 'Drum kit', 'Bass guitar']);
    expect(unassigned.map((d) => d.cls)).toEqual(['Microphone']);
  });

  test('a singer at the mic gets the mic; a person with nothing near gets null', () => {
    const { performers } = assignInstruments([
      det(PERSON, [0.1, 0.1, 0.2, 0.8]), det(PERSON, [0.6, 0.1, 0.2, 0.8]), det('Microphone', [0.15, 0.15, 0.05, 0.2]),
    ], DEFAULT_CONFIG);
    expect(performers.map((p) => p.instrument?.cls ?? null)).toEqual(['Microphone', null]);
    expect(performers[1].association).toBe(0);
  });
});

describe('position', () => {
  test('columns come from the box centre', () => {
    expect(positionOf([0, 0, 0.2, 1])).toBe('left');
    expect(positionOf([0.4, 0, 0.2, 1])).toBe('center');
    expect(positionOf([0.8, 0, 0.2, 1])).toBe('right');
    expect(positionOf([0.9, 0, 0.2, 1])).toBe('right');
    expect(positionOf([0.2, 0, 0.2, 1], ['a', 'b', 'c', 'd', 'e'])).toBe('b');
  });

  test('performers are ordered left to right', () => {
    const placed = placePerformers([{ person: det(PERSON, [0.7, 0, 0.1, 1]) }, { person: det(PERSON, [0.1, 0, 0.1, 1]) }]);
    expect(placed.map((p) => [p.order, p.position])).toEqual([[1, 'left'], [2, 'right']]);
  });
});

describe('pipeline', () => {
  test('raw detector output becomes a SceneFrame, with every stage kept', () => {
    const raw = [
      ...BAND_IMAGE.performers.flatMap((p) => [rawDet('a photo of a person', 0.3, p.box), rawDet('a photo of a person', 0.25, [p.box[0] + 0.01, ...p.box.slice(1)])]),
      rawDet('a photo of an electric guitar', 0.2, BAND_IMAGE.performers[0].instrumentBox),
      rawDet('a photo of drums and cymbals', 0.25, BAND_IMAGE.performers[1].instrumentBox),
      rawDet('a photo of a bass guitar', 0.15, BAND_IMAGE.performers[2].instrumentBox),
      rawDet('a photo of a violin', 0.05, [0.5, 0.1, 0.05, 0.05]),
    ];
    const { stages, sceneFrame } = runPipeline(raw, SIZE, DEFAULT_CONFIG, 1234);
    expect(stages.normalized).toHaveLength(10);
    expect(stages.scored).toHaveLength(9); // weak violin dropped
    expect(stages.deduped).toHaveLength(6); // duplicate person prompts merged
    expect(sceneFrame.t).toBe(1234);
    expect(sceneFrame.performers.map((p) => [p.id, p.instrument, p.position])).toEqual([
      [1, 'Electric guitar', 'left'], [2, 'Drum kit', 'center'], [3, 'Bass guitar', 'right'],
    ]);
    expect(sceneFrame.performers[0].conf).toBeCloseTo(0.2);
    expect(sceneFrame.performers[0].playing).toBeNull();
  });

  test('a performer with no instrument reports the person score', () => {
    const frame = toSceneFrame([{ person: det(PERSON, [0, 0, 0.1, 0.1], 0.7), instrument: null, position: 'left' }]);
    expect(frame.performers[0]).toMatchObject({ instrument: null, conf: 0.7 });
  });

  test('resolveConfig merges overrides and rejects bad ones', () => {
    expect(resolveConfig({ nmsIou: 0.3 })).toEqual({ ...DEFAULT_CONFIG, nmsIou: 0.3 });
    expect(() => resolveConfig({ nmsIOU: 0.3 })).toThrow(/unknown setting/);
    expect(() => resolveConfig({ personThreshold: 2 })).toThrow(/from 0 to 1/);
    expect(() => resolveConfig({ personThreshold: '0.2' })).toThrow(/number/);
  });

  test('INSTRUMENT_NAMES has no duplicates', () => {
    expect(new Set(INSTRUMENT_NAMES).size).toBe(INSTRUMENT_NAMES.length);
  });
});
