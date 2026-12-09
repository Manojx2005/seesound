// Accuracy for one image, and for a whole test set.
// Every error says which stage most likely caused it (its "cause"), so a bad
// score points at the code or setting to look at:
//   detector  – the model never found it
//   threshold – found, but below the score threshold
//   nms       – found, then removed as a duplicate
//   assignment – found, but given to the wrong person (or nobody)
//   audience  – a performer taken for audience, or an audience member kept as a performer
//   position  – right person, wrong stage column
//   unknown   – the label has no instrumentBox, so the cause can't be traced
import { PERSON, familyOf } from '../classes.js';
import { iou } from '../geometry.js';
import { hasAllInstrumentBoxes } from './annotations.js';
import { matchBoxes } from './match.js';

export const NONE = 'none';
export const MISSED = '(missed)';
/** An instrument counts as "found somewhere" when a box of its class overlaps its label this much. */
export const FOUND_IOU = 0.3;

const bestOverlap = (list, cls, box) => list.reduce((best, d) => (d.cls === cls ? Math.max(best, iou(d.box, box)) : best), 0);

/** Which stage lost an object of class `cls` at `box`, or 'found' if it survived to the end. */
export function traceStage(stages, cls, box, minIou = FOUND_IOU) {
  if (bestOverlap(stages.deduped, cls, box) >= minIou) return 'found';
  if (bestOverlap(stages.scored, cls, box) >= minIou) return 'nms';
  if (bestOverlap(stages.normalized, cls, box) >= minIou) return 'threshold';
  return 'detector';
}

function instrumentError(gt, pred, stages) {
  const expected = gt.instrument ?? NONE;
  const got = pred.instrument ?? NONE;
  if (!gt.instrument) return { kind: 'extra-instrument', cause: 'assignment', expected, got, box: pred.box };
  if (!gt.instrumentBox) return { kind: 'wrong-instrument', cause: 'unknown', expected, got, box: pred.box };
  const stage = traceStage(stages, gt.instrument, gt.instrumentBox);
  return { kind: 'wrong-instrument', cause: stage === 'found' ? 'assignment' : stage, expected, got, box: gt.instrumentBox };
}

function instrumentDetection(image, stages, matchIou) {
  if (!hasAllInstrumentBoxes(image)) return null;
  const gt = [
    ...image.performers.filter((p) => p.instrument).map((p) => ({ cls: p.instrument, box: p.instrumentBox })),
    ...image.looseInstruments.map((item) => ({ cls: item.instrument, box: item.box })),
  ];
  const pred = stages.deduped.filter((d) => d.cls !== PERSON);
  const classes = new Set([...gt.map((g) => g.cls), ...pred.map((p) => p.cls)]);
  const perClass = {};
  for (const cls of classes) {
    const g = gt.filter((x) => x.cls === cls).map((x) => x.box);
    const p = pred.filter((x) => x.cls === cls).map((x) => x.box);
    const { matches, missed, extra } = matchBoxes(g, p, matchIou);
    perClass[cls] = { tp: matches.length, fp: extra.length, fn: missed.length };
  }
  return perClass;
}

/**
 * Score one image.
 * @param {object} image an annotated image (parseAnnotations)
 * @param {{ stages: object, sceneFrame: object }} result runPipeline output
 * @param {{ matchIou: number }} options
 */
export function evaluateImage(image, result, { matchIou }) {
  const { stages, sceneFrame } = result;
  const gts = image.performers;
  const preds = sceneFrame.performers;
  const { matches, missed, extra } = matchBoxes(gts.map((g) => g.box), preds.map((p) => p.box), matchIou);
  const errors = [];
  const pairs = [];
  let positionCorrect = 0;
  let positionTotal = 0;
  let performersCorrect = 0;

  for (const m of matches) {
    const gt = gts[m.gt];
    const pred = preds[m.pred];
    const instrumentOk = (gt.instrument ?? null) === (pred.instrument ?? null);
    pairs.push({ expected: gt.instrument ?? NONE, got: pred.instrument ?? NONE });
    if (!instrumentOk) errors.push(instrumentError(gt, pred, stages));
    let positionOk = true;
    if (gt.position) {
      positionTotal += 1;
      positionOk = gt.position === pred.position;
      if (positionOk) positionCorrect += 1;
      else errors.push({ kind: 'wrong-position', cause: 'position', expected: gt.position, got: pred.position, box: gt.box });
    }
    if (instrumentOk && positionOk) performersCorrect += 1;
  }
  for (const gi of missed) {
    const gt = gts[gi];
    pairs.push({ expected: gt.instrument ?? NONE, got: MISSED });
    const stage = traceStage(stages, PERSON, gt.box, matchIou);
    const removedAsAudience = stages.audience.some((a) => iou(a.person.box, gt.box) >= matchIou);
    const cause = removedAsAudience ? 'audience' : stage === 'found' ? 'matching' : stage;
    errors.push({ kind: 'missed-person', cause, expected: gt.instrument ?? NONE, box: gt.box });
  }
  const labelledAudience = image.audience ?? [];
  for (const pi of extra) {
    const isAudience = labelledAudience.some((box) => iou(box, preds[pi].box) >= matchIou);
    errors.push({ kind: 'extra-person', cause: isAudience ? 'audience' : 'detector', got: preds[pi].instrument ?? NONE, box: preds[pi].box });
  }
  const audienceRemoved = labelledAudience.filter((box) => stages.audience.some((a) => iou(a.person.box, box) >= matchIou)).length;

  return {
    file: image.file,
    person: { tp: matches.length, fp: extra.length, fn: missed.length, ious: matches.map((m) => m.iou) },
    pairs,
    position: { correct: positionCorrect, total: positionTotal },
    count: { gt: gts.length, pred: preds.length },
    audience: { labelled: labelledAudience.length, removed: audienceRemoved },
    performersCorrect,
    instrumentDetection: instrumentDetection(image, stages, matchIou),
    errors,
  };
}

const ratio = (a, b) => (b > 0 ? a / b : null);

/** Precision, recall and F1. null when undefined (nothing to count). */
export function prf({ tp, fp, fn }) {
  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  const f1 = precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : (tp + fp + fn > 0 ? 0 : null);
  return { tp, fp, fn, precision, recall, f1 };
}

const sumBy = (list, pick) => list.reduce((s, x) => s + pick(x), 0);
const countBy = (list, key) => list.reduce((acc, x) => ({ ...acc, [x[key]]: (acc[x[key]] ?? 0) + 1 }), {});

function confusionMatrix(pairs) {
  const matrix = {};
  for (const { expected, got } of pairs) {
    matrix[expected] = { ...(matrix[expected] ?? {}), [got]: (matrix[expected]?.[got] ?? 0) + 1 };
  }
  return matrix;
}

function aggregateInstrumentDetection(evals) {
  const used = evals.filter((e) => e.instrumentDetection);
  const totals = {};
  for (const e of used) {
    for (const [cls, c] of Object.entries(e.instrumentDetection)) {
      const t = totals[cls] ?? { tp: 0, fp: 0, fn: 0 };
      totals[cls] = { tp: t.tp + c.tp, fp: t.fp + c.fp, fn: t.fn + c.fn };
    }
  }
  const perClass = Object.fromEntries(Object.entries(totals).sort(([a], [b]) => a.localeCompare(b)).map(([cls, c]) => [cls, prf(c)]));
  const all = Object.values(totals);
  return { imagesUsed: used.length, perClass, micro: prf({ tp: sumBy(all, (c) => c.tp), fp: sumBy(all, (c) => c.fp), fn: sumBy(all, (c) => c.fn) }) };
}

/** Combine per-image results into one report. */
export function aggregate(evals) {
  const ious = evals.flatMap((e) => e.person.ious);
  const pairs = evals.flatMap((e) => e.pairs);
  const matchedPairs = pairs.filter((p) => p.got !== MISSED);
  const familyCorrect = matchedPairs.filter((p) => familyOf(p.expected) === familyOf(p.got)).length;
  const errors = evals.flatMap((e) => e.errors);
  const gtPerformers = sumBy(evals, (e) => e.count.gt);
  return {
    images: evals.length,
    person: { ...prf({ tp: sumBy(evals, (e) => e.person.tp), fp: sumBy(evals, (e) => e.person.fp), fn: sumBy(evals, (e) => e.person.fn) }), meanIou: ious.length ? sumBy(ious, (x) => x) / ious.length : null },
    performerInstrument: {
      correct: matchedPairs.filter((p) => p.expected === p.got).length,
      total: matchedPairs.length,
      accuracy: ratio(matchedPairs.filter((p) => p.expected === p.got).length, matchedPairs.length),
      familyCorrect,
      familyAccuracy: ratio(familyCorrect, matchedPairs.length),
      confusion: confusionMatrix(pairs),
    },
    position: { correct: sumBy(evals, (e) => e.position.correct), total: sumBy(evals, (e) => e.position.total), accuracy: ratio(sumBy(evals, (e) => e.position.correct), sumBy(evals, (e) => e.position.total)) },
    count: {
      exact: evals.filter((e) => e.count.gt === e.count.pred).length,
      accuracy: ratio(evals.filter((e) => e.count.gt === e.count.pred).length, evals.length),
      meanAbsError: evals.length ? sumBy(evals, (e) => Math.abs(e.count.gt - e.count.pred)) / evals.length : null,
    },
    audience: {
      labelled: sumBy(evals, (e) => e.audience.labelled),
      removed: sumBy(evals, (e) => e.audience.removed),
      removalRate: ratio(sumBy(evals, (e) => e.audience.removed), sumBy(evals, (e) => e.audience.labelled)),
    },
    endToEnd: { correct: sumBy(evals, (e) => e.performersCorrect), total: gtPerformers, accuracy: ratio(sumBy(evals, (e) => e.performersCorrect), gtPerformers) },
    instrumentDetection: aggregateInstrumentDetection(evals),
    errorsByKind: countBy(errors, 'kind'),
    errorsByCause: countBy(errors, 'cause'),
  };
}
