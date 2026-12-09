// Stage 2 and 3: turn raw detector output into clean detections.
// Raw output is kept with a very low threshold, so these stages can be re-run
// with different settings without running the model again.
import { PERSON, classOf } from './classes.js';
import { area, fromCorners, iou } from './geometry.js';

/**
 * @typedef {{ label: string, score: number, box: { xmin: number, ymin: number, xmax: number, ymax: number } }} RawDetection
 * @typedef {{ cls: string, label: string, score: number, box: number[] }} Detection   box is 0–1 [x, y, w, h]
 */

/**
 * Map labels to classes and pixel boxes to 0–1 boxes.
 * Anything unusable is returned in `dropped` with a reason, so a bad label or
 * a broken box shows up in the lab instead of disappearing silently.
 * @param {RawDetection[]} raw
 * @param {{ width: number, height: number }} size
 * @returns {{ detections: Detection[], dropped: { label: string, reason: string }[] }}
 */
export function normalizeDetections(raw, { width, height }) {
  const detections = [];
  const dropped = [];
  for (const det of raw ?? []) {
    const cls = classOf(det?.label);
    if (!cls) { dropped.push({ label: String(det?.label), reason: 'unknown label' }); continue; }
    if (!Number.isFinite(det.score)) { dropped.push({ label: det.label, reason: 'score is not a number' }); continue; }
    const box = fromCorners(det.box ?? {}, width, height);
    if (!box.every(Number.isFinite) || area(box) <= 0) { dropped.push({ label: det.label, reason: 'empty or invalid box' }); continue; }
    detections.push({ cls, label: det.label, score: det.score, box });
  }
  return { detections, dropped };
}

/** Keep detections at or above the threshold for their kind (person or instrument). */
export function filterByScore(detections, { personThreshold, instrumentThreshold }) {
  return detections.filter((d) => d.score >= (d.cls === PERSON ? personThreshold : instrumentThreshold));
}

/**
 * Non-maximum suppression per class: the detector finds the same object
 * several times (once per prompt, and at nearby positions). Keeps the best.
 * @param {Detection[]} detections
 * @param {number} iouThreshold boxes of one class overlapping more than this are duplicates
 */
export function nms(detections, iouThreshold) {
  const sorted = [...detections].sort((a, b) => b.score - a.score);
  const kept = [];
  for (const det of sorted) {
    const duplicate = kept.some((k) => k.cls === det.cls && iou(k.box, det.box) > iouThreshold);
    if (!duplicate) kept.push(det);
  }
  return kept;
}
