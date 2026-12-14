// Stage 4: who holds which instrument, and who is just audience.
// Two rules, each with its own setting and reason, so the lab and the reports
// show which one fired:
//  1. Front edge: people cut off by the bottom edge of the image who start low
//     in the frame (heads in front of the camera).            setting: audienceLine
//  2. Below the stage: people holding a real instrument mark the stage level;
//     anyone without one whose box starts well below that level is
//     crowd (a seated or standing audience further back).     setting: belowStage
// Holding a real instrument always makes someone a performer. A microphone
// doesn't: mic stands stand in front of the crowd.
//
// Order matters: heads in front of the stage overlap the instruments behind
// them, so people on stage choose instruments first, and people who look like
// audience only get what is left.
import { assignInstruments } from './assign.js';
import { PERSON } from './classes.js';

/** A box this close to the bottom edge counts as cut off by it. */
export const BOTTOM_EDGE_MARGIN = 0.02;
export const REASONS = Object.freeze({
  front: 'in front of the camera: cut off by the bottom edge, no instrument',
  belowStage: 'below the performers holding instruments, no instrument',
});

/** Instruments that prove someone is a performer. */
export const isProof = (instrument) => Boolean(instrument) && instrument.cls !== 'Microphone';

/** Rule 1: cut off by the bottom edge and starting below audienceLine (0 = top, 1 = bottom; 1 = off). */
export function looksLikeAudience([, y, , h], audienceLine) {
  return y + h >= 1 - BOTTOM_EDGE_MARGIN && y > audienceLine;
}

/**
 * The stage level: the top of the highest person holding a real instrument,
 * and their height. null when nobody holds one (then rule 2 can't apply).
 */
export function stageLevel(performers) {
  const anchors = performers.filter((p) => isProof(p.instrument)).map((p) => p.person.box);
  if (anchors.length === 0) return null;
  const [, top, , height] = anchors.reduce((best, box) => (box[1] < best[1] ? box : best));
  return { top, height };
}

/** Rule 2: the box starts more than belowStage × a performer's height below the stage level (1 = most lenient). */
export function isBelowStage([, y], level, belowStage) {
  return level !== null && y > level.top + belowStage * level.height;
}

const audienceEntries = (list, reason) => list.map((p) => ({ person: p.person, reason }));

/**
 * @param {import('./postprocess.js').Detection[]} detections after NMS
 * @param {{ personExpand: number, minAssociation: number, audienceLine: number, belowStage: number }} config
 * @returns {{ performers: object[], audience: { person: object, reason: string }[], unassigned: object[] }}
 */
export function assignWithAudience(detections, config) {
  const persons = detections.filter((d) => d.cls === PERSON);
  const instruments = detections.filter((d) => d.cls !== PERSON);
  const front = persons.filter((p) => looksLikeAudience(p.box, config.audienceLine));
  const rest = persons.filter((p) => !front.includes(p));

  // A first pass finds who holds what, to locate the stage.
  const draft = assignInstruments([...rest, ...instruments], config).performers;
  const level = stageLevel(draft);
  const below = draft.filter((p) => !isProof(p.instrument) && isBelowStage(p.person.box, level, config.belowStage)).map((p) => p.person);
  const onStage = rest.filter((p) => !below.includes(p));

  // People on stage choose first; the rest only get leftovers.
  const first = assignInstruments([...onStage, ...instruments], config);
  const second = assignInstruments([...front, ...below, ...first.unassigned], config);
  const keep = second.performers.filter((p) => isProof(p.instrument));
  const drop = second.performers.filter((p) => !isProof(p.instrument));

  return {
    performers: [...first.performers, ...keep],
    audience: [
      ...audienceEntries(drop.filter((p) => front.includes(p.person)), REASONS.front),
      ...audienceEntries(drop.filter((p) => below.includes(p.person)), REASONS.belowStage),
    ],
    unassigned: [...second.unassigned, ...drop.filter((p) => p.instrument).map((p) => p.instrument)],
  };
}
