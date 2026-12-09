import { describe, expect, test } from 'vitest';
import { cacheName, combineCaches, compareCaches, formatComparison, parseCombo } from '../scripts/lib/compareVision.js';
import { INSTRUMENT_NAMES, PERSON, VOCABULARIES, classOf, familyOf } from '../src/vision/classes.js';
import { parseAnnotations } from '../src/vision/eval/annotations.js';
import { formatReport } from '../src/vision/eval/report.js';
import { evaluateSet, speedOf } from '../src/vision/eval/runEval.js';
import { BAND_IMAGE, SIZE, rawDet } from './fixtures/visionScene.js';

const images = parseAnnotations({ version: 1, images: [{ ...BAND_IMAGE, file: 'a.jpg' }, { ...BAND_IMAGE, file: 'b.jpg' }] }).images;
const people = () => BAND_IMAGE.performers.map((p) => rawDet(PERSON, 0.5, p.box));
const instruments = (names = BAND_IMAGE.performers.map((p) => p.instrument)) => BAND_IMAGE.performers.map((p, i) => rawDet(names[i], 0.5, p.instrumentBox));
const cache = (modelId, raw, ms) => ({ version: 1, modelId, images: { 'a.jpg': { ...SIZE, raw, ms }, 'b.jpg': { ...SIZE, raw, ms } } });

describe('classes: vocabularies and families', () => {
  test('fixed-class model labels map through their vocabulary only', () => {
    expect(classOf('Drum', 'objects365')).toBe('Drum kit');
    expect(classOf('Piano', 'objects365')).toBe('Keyboard');
    expect(classOf('Keyboard', 'objects365')).toBeNull(); // a computer keyboard there
    expect(classOf('person', 'coco')).toBe(PERSON);
    expect(classOf('person', 'nope')).toBeNull();
    expect(classOf('person')).toBeNull();
    expect(Object.values(VOCABULARIES.objects365).every((c) => c === PERSON || INSTRUMENT_NAMES.includes(c))).toBe(true);
  });

  test('instrument families group what models confuse', () => {
    expect(familyOf('Bass guitar')).toBe(familyOf('Guitar'));
    expect(familyOf('Bass guitar')).not.toBe(familyOf('Violin'));
    expect(familyOf('none')).toBe('none');
  });
});

describe('family accuracy and speed', () => {
  test('a generic "Guitar" counts for the family, not the exact instrument', async () => {
    const raw = [...people(), ...instruments(['Guitar', 'Drum kit', 'Guitar'])];
    const run = await evaluateSet({ images, mode: 'model', getRaw: async () => ({ ...SIZE, raw, ms: 40 }) });
    expect(run.report.performerInstrument).toMatchObject({ correct: 2, total: 6, familyCorrect: 6, familyAccuracy: 1 });
    expect(run.speed).toMatchObject({ images: 2, meanMs: 40, p95Ms: 40, fps: 25 });
    expect(formatReport(run)).toMatch(/Instrument family right .*100\.0% \(6\/6\)/);
    expect(formatReport(run)).toMatch(/Model speed \| 40 ms\/image mean/);
  });

  test('speed is null without timings, and p95 picks the slow tail', () => {
    expect(speedOf([{ ms: null }])).toBeNull();
    const times = Array.from({ length: 20 }, (_, i) => ({ ms: i + 1 }));
    expect(speedOf(times)).toMatchObject({ p95Ms: 19, maxMs: 20, meanMs: 10.5 });
  });
});

describe('compareVision', () => {
  test('combining takes people from one model and instruments from the other, adding times', () => {
    const personOnly = cache('rfdetr', [...people(), ...instruments(['Violin', 'Violin', 'Violin'])], 10);
    const instrumentOnly = { ...cache('dfine', [rawDet(PERSON, 0.9, [0, 0, 1, 1]), ...instruments()], 30), name: 'D-FINE' };
    const both = combineCaches(personOnly, instrumentOnly);
    expect(both.name).toBe('rfdetr + D-FINE');
    expect(both.images['a.jpg'].raw.filter((d) => d.label === PERSON)).toHaveLength(3);
    expect(both.images['a.jpg'].raw.map((d) => d.label)).not.toContain('Violin');
    expect(both.images['a.jpg'].ms).toBe(40);
    const noTimes = combineCaches(cache('x', [], undefined), cache('y', [], 5));
    expect(noTimes.images['a.jpg'].ms).toBeUndefined();
    expect(() => combineCaches(cache('x', [], 1), { version: 1, images: { 'a.jpg': { width: 1, height: 1, raw: [] } } })).toThrow(/different sizes/);
  });

  test('parseCombo needs exactly two names', () => {
    expect(parseCombo('a + b')).toEqual({ person: 'a', instrument: 'b' });
    expect(() => parseCombo('a')).toThrow(/personModel\+instrumentModel/);
    expect(() => parseCombo('a+')).toThrow();
  });

  test('ranks models best first, faster wins ties, and reports missing images', async () => {
    const caches = {
      slow: cache('slow', [...people(), ...instruments()], 100),
      fast: cache('fast', [...people(), ...instruments()], 10),
      weak: cache('weak', people(), 5),
      partial: { version: 1, modelId: 'partial', images: { 'a.jpg': { ...SIZE, raw: [...people(), ...instruments()] } } },
    };
    const rows = await compareCaches(images, caches);
    expect(rows.map((r) => r.key)).toEqual(['fast', 'slow', 'partial', 'weak']);
    expect(rows[2].run.failures).toEqual([{ file: 'b.jpg', message: 'no output for this image' }]);
    const table = formatComparison(rows);
    expect(table).toMatch(/\| 1 \| fast \| \*\*100%\*\* \| 100% \| 100% \| 100% \| 100% \| 100% \| – \| 10 \| 100\.0 \|/);
    expect(table).toMatch(/\| 3 \| partial \|.*\| – \| – \| 1 \|/);
    expect(cacheName({}, 'file-key')).toBe('file-key');
  });

  test('bad caches are refused with the reason', async () => {
    await expect(compareCaches(images, { bad: { version: 9 } })).rejects.toThrow(/version/);
  });
});

describe('threshold sweep', () => {
  test('finds the thresholds that suit each model, and the table shows both scores', async () => {
    // A DETR-style model: real people score 0.8, plus weak duplicate "people" at 0.3 that ruin the default setting.
    const ghosts = [rawDet(PERSON, 0.3, [0.3, 0.05, 0.1, 0.3]), rawDet(PERSON, 0.3, [0.6, 0.05, 0.1, 0.3])];
    const detr = cache('detr', [...people().map((d) => ({ ...d, score: 0.8 })), ...ghosts, ...instruments()], 20);
    const [row] = await compareCaches(images, { detr }, { sweep: true });
    expect(row.run.report.person.precision).toBeCloseTo(0.6);
    expect(row.tuned.report.person.precision).toBe(1);
    expect(row.tuned.config.personThreshold).toBeGreaterThan(0.3);
    const table = formatComparison([row]);
    expect(table).toMatch(/Fully right \(best\) \| at default \| best thresholds/);
    expect(table).toMatch(/\| 1 \| detr \| \*\*100%\*\* \| 100% \| 0\.4 \/ 0\.05 \|/);
    expect(table).toMatch(/optimistic/);
  });

  test('without a sweep the table keeps its simple form', () => {
    expect(formatComparison([])).not.toMatch(/best thresholds/);
  });
});
