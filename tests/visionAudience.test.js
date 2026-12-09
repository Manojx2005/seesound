import { describe, expect, test } from 'vitest';
import { BOTTOM_EDGE_MARGIN, REASONS, assignWithAudience, isBelowStage, isProof, looksLikeAudience, stageLevel } from '../src/vision/audience.js';
import { PERSON } from '../src/vision/classes.js';
import { parseAnnotations } from '../src/vision/eval/annotations.js';
import { toAnnotationDraft } from '../src/vision/eval/draft.js';
import { aggregate, evaluateImage } from '../src/vision/eval/metrics.js';
import { formatReport } from '../src/vision/eval/report.js';
import { evaluateSet } from '../src/vision/eval/runEval.js';
import { DEFAULT_CONFIG, resolveConfig, runPipeline } from '../src/vision/pipeline.js';
import { BAND_IMAGE, SIZE, rawDet } from './fixtures/visionScene.js';

const det = (cls, box, score = 0.5) => ({ cls, label: cls, score, box });
/** Heads and shoulders of people in front of the camera: low in the frame, cut off by the bottom edge. */
const CROWD = [[0.0, 0.7, 0.2, 0.3], [0.3, 0.62, 0.25, 0.38], [0.7, 0.75, 0.3, 0.25]];
const LINE = DEFAULT_CONFIG.audienceLine;
const FILTER_OFF = { audienceLine: 1, belowStage: 1 };

/** The band from the fixture, seen from behind three audience members. */
const crowdRaw = () => [
  ...BAND_IMAGE.performers.map((p) => rawDet(PERSON, 0.4, p.box)),
  ...BAND_IMAGE.performers.map((p) => rawDet(p.instrument, 0.3, p.instrumentBox)),
  ...CROWD.map((box) => rawDet(PERSON, 0.45, box)),
];
const crowdImage = () => parseAnnotations({ version: 1, images: [{ ...structuredClone(BAND_IMAGE), audience: CROWD }] }).images[0];

describe('looksLikeAudience', () => {
  test.each([
    ['head and shoulders at the bottom', [0.3, 0.62, 0.25, 0.38], true],
    ['a performer standing higher up', [0.4, 0.2, 0.2, 0.6], false],
    ['a close-up performer cut off at the bottom but starting high', [0.3, 0.1, 0.4, 0.9], false],
    ['low but not touching the bottom edge', [0.3, 0.62, 0.25, 0.3], false],
    ['just inside the bottom-edge margin', [0.3, 0.62, 0.25, 0.38 - BOTTOM_EDGE_MARGIN / 2], true],
  ])('%s', (_, box, expected) => expect(looksLikeAudience(box, LINE)).toBe(expected));

  test('audienceLine 1 turns the filter off', () => {
    expect(looksLikeAudience([0, 0.9, 0.2, 0.1], 1)).toBe(false);
  });
});

describe('assignWithAudience', () => {
  const head = [0.3, 0.62, 0.25, 0.38];

  test('a head in front of the drum kit does not steal it from the drummer', () => {
    const drummer = det(PERSON, [0.42, 0.25, 0.16, 0.45], 0.3);
    const kit = det('Drum kit', [0.3, 0.45, 0.3, 0.5]);
    const { performers, audience } = assignWithAudience([drummer, det(PERSON, head, 0.6), kit], DEFAULT_CONFIG);
    expect(performers.map((p) => [p.person.box, p.instrument?.cls])).toEqual([[drummer.box, 'Drum kit']]);
    expect(audience).toEqual([{ person: expect.objectContaining({ box: head }), reason: REASONS.front }]);
  });

  test('someone low in front who holds a real instrument nobody else has is a performer', () => {
    const { performers, audience } = assignWithAudience([det(PERSON, head), det('Violin', [0.35, 0.7, 0.1, 0.1])], DEFAULT_CONFIG);
    expect(performers.map((p) => p.instrument.cls)).toEqual(['Violin']);
    expect(audience).toEqual([]);
  });

  test('a mic stand in front of the crowd does not make a performer, and is returned unassigned', () => {
    const mic = det('Microphone', [0.35, 0.65, 0.05, 0.1]);
    const { performers, audience, unassigned } = assignWithAudience([det(PERSON, head), mic], DEFAULT_CONFIG);
    expect(performers).toEqual([]);
    expect(audience).toHaveLength(1);
    expect(unassigned).toEqual([mic]);
    expect(isProof(mic)).toBe(false);
  });
});

describe('pipeline with an audience', () => {
  test('the crowd in front is removed; the band is kept with positions and instruments', () => {
    const { stages, sceneFrame } = runPipeline(crowdRaw(), SIZE, DEFAULT_CONFIG);
    expect(stages.audience).toHaveLength(3);
    expect(sceneFrame.performers.map((p) => [p.instrument, p.position])).toEqual([['Electric guitar', 'left'], ['Drum kit', 'center'], ['Bass guitar', 'right']]);
  });

  test('with both rules off, the crowd counts as performers', () => {
    const { sceneFrame } = runPipeline(crowdRaw(), SIZE, resolveConfig(FILTER_OFF));
    expect(sceneFrame.performers).toHaveLength(6);
  });
});

describe('evaluating the audience filter', () => {
  const score = (config) => evaluateImage(crowdImage(), runPipeline(crowdRaw(), SIZE, resolveConfig(config)), { matchIou: 0.5 });

  test('labelled audience that is removed counts as removed, with no errors', () => {
    const e = score({});
    expect(e.errors).toEqual([]);
    expect(e.audience).toEqual({ labelled: 3, removed: 3 });
    expect(aggregate([e]).audience).toEqual({ labelled: 3, removed: 3, removalRate: 1 });
  });

  test('audience kept as performers is blamed on the audience stage', () => {
    const e = score(FILTER_OFF);
    // with the filter off, the head in front of the kit also takes it from the drummer
    expect(e.errors.map((x) => `${x.kind}:${x.cause}`).sort()).toEqual(['extra-person:audience', 'extra-person:audience', 'extra-person:audience', 'wrong-instrument:assignment']);
    expect(e.audience.removed).toBe(0);
  });

  test('a performer wrongly removed as audience is blamed on the audience stage', () => {
    // a keyboard player sitting low, cut off by the bottom edge, whose keyboard was not detected
    const keyboardist = { box: [0.3, 0.55, 0.2, 0.45], instrument: null };
    const image = parseAnnotations({ version: 1, images: [{ file: 'k.jpg', performers: [keyboardist] }] }).images[0];
    const e = evaluateImage(image, runPipeline([rawDet(PERSON, 0.5, keyboardist.box)], SIZE, DEFAULT_CONFIG), { matchIou: 0.5 });
    expect(e.errors).toEqual([expect.objectContaining({ kind: 'missed-person', cause: 'audience' })]);
  });

  test('oracle mode feeds labelled audience in, so it tests the filter', async () => {
    const run = await evaluateSet({ images: [crowdImage()], mode: 'oracle', getSize: async () => SIZE });
    expect(run.report.audience.removalRate).toBe(1);
    expect(run.report.endToEnd.accuracy).toBe(1);
    expect(formatReport(run)).toMatch(/Audience removed \(labelled audience\) \| 100\.0% \(3\/3\)/);
  });

  test('labels: audience boxes are validated, and drafts include the removed audience', () => {
    const bad = parseAnnotations({ version: 1, images: [{ file: 'a.jpg', performers: [], audience: [[0, 0, 2, 1]] }, { file: 'b.jpg', performers: [], audience: 'crowd' }] });
    expect(bad.errors).toEqual([expect.stringMatching(/audience\[0\]: box must be/), expect.stringMatching(/"audience" must be a list/)]);
    const draft = toAnnotationDraft([{ file: 'x.jpg', stages: runPipeline(crowdRaw(), SIZE, DEFAULT_CONFIG).stages }]);
    expect(draft.images[0].audience).toHaveLength(3);
    expect(parseAnnotations(draft).errors).toEqual([]);
  });
});

describe('rule 2: below the stage', () => {
  const guitarist = det(PERSON, [0.1, 0.3, 0.12, 0.4]);
  const guitar = det('Electric guitar', [0.08, 0.45, 0.16, 0.1]);
  const singer = det(PERSON, [0.45, 0.32, 0.1, 0.38]);
  /** A seated crowd further back: low in the frame but not cut off by the bottom edge. */
  const seated = [det(PERSON, [0.2, 0.62, 0.08, 0.2]), det(PERSON, [0.6, 0.58, 0.1, 0.25])];

  test('the stage level comes from the highest person holding a real instrument', () => {
    expect(stageLevel([{ person: guitarist, instrument: guitar }, { person: singer, instrument: det('Microphone', [0, 0, 0.1, 0.1]) }])).toEqual({ top: 0.3, height: 0.4 });
    expect(stageLevel([{ person: singer, instrument: null }])).toBeNull();
    expect(isBelowStage([0, 0.9, 0.1, 0.1], null, 0.35)).toBe(false);
  });

  test('a seated crowd is removed; the singer at band level stays', () => {
    const { performers, audience } = assignWithAudience([guitarist, guitar, singer, ...seated], DEFAULT_CONFIG);
    expect(performers.map((p) => p.person)).toEqual([guitarist, singer]);
    expect(audience).toEqual(seated.map((person) => ({ person, reason: REASONS.belowStage })));
  });

  test('belowStage 1 is lenient enough to keep them; with no instrument player the rule does nothing', () => {
    expect(assignWithAudience([guitarist, guitar, singer, ...seated], resolveConfig({ belowStage: 1 })).audience).toEqual([]);
    expect(assignWithAudience([singer, ...seated], DEFAULT_CONFIG).audience).toEqual([]);
  });

  test('someone below the stage who holds a real instrument is kept', () => {
    const cellist = det(PERSON, [0.7, 0.6, 0.1, 0.3]);
    const cello = det('Cello', [0.7, 0.65, 0.08, 0.2]);
    const { performers } = assignWithAudience([guitarist, guitar, cellist, cello], DEFAULT_CONFIG);
    expect(performers.map((p) => p.instrument.cls)).toEqual(['Electric guitar', 'Cello']);
  });
});
