// Match ground-truth boxes to predicted boxes, one-to-one, best overlap first.
import { iou } from '../geometry.js';

/**
 * @param {number[][]} gtBoxes
 * @param {number[][]} predBoxes
 * @param {number} minIou a pair needs at least this overlap (0.5 is the usual choice)
 * @returns {{ matches: { gt: number, pred: number, iou: number }[], missed: number[], extra: number[] }}
 */
export function matchBoxes(gtBoxes, predBoxes, minIou) {
  const pairs = gtBoxes.flatMap((g, gi) => predBoxes.map((p, pi) => ({ gt: gi, pred: pi, iou: iou(g, p) })))
    .filter((pair) => pair.iou >= minIou)
    .sort((a, b) => b.iou - a.iou);
  const usedGt = new Set();
  const usedPred = new Set();
  const matches = [];
  for (const pair of pairs) {
    if (usedGt.has(pair.gt) || usedPred.has(pair.pred)) continue;
    usedGt.add(pair.gt);
    usedPred.add(pair.pred);
    matches.push(pair);
  }
  return {
    matches,
    missed: gtBoxes.map((_, i) => i).filter((i) => !usedGt.has(i)),
    extra: predBoxes.map((_, i) => i).filter((i) => !usedPred.has(i)),
  };
}
