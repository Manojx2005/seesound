// Oracle mode: replace the model with the ground-truth boxes.
// The later stages (NMS, assignment, position) then get perfect input, so any
// error left is a bug or weakness in those stages, not in the detector.
// Labelled audience goes in as people too, so the audience filter is tested.
import { PERSON } from '../classes.js';
import { toCorners } from '../geometry.js';

/** Raw detections (pixel boxes, score 1) built from one annotated image. */
export function oracleDetections(image, { width, height }) {
  const raw = (cls, box) => ({ label: cls, score: 1, box: toCorners(box, width, height) });
  return [
    ...image.performers.map((p) => raw(PERSON, p.box)),
    ...(image.audience ?? []).map((box) => raw(PERSON, box)),
    ...image.performers.filter((p) => p.instrument && p.instrumentBox).map((p) => raw(p.instrument, p.instrumentBox)),
    ...image.looseInstruments.map((item) => raw(item.instrument, item.box)),
  ];
}
