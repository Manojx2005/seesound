// The whole vision pipeline after the model, as a chain of small pure stages.
// Every intermediate result is returned, so a wrong answer can be traced to the
// stage that caused it (label mapping, threshold, NMS, assignment, audience or position).
//
//   raw detections ─► normalize ─► score filter ─► NMS ─► assign instruments + drop audience ─► place ─► SceneFrame
import { assignWithAudience } from './audience.js';
import { isSoundSource } from './classes.js';
import { filterByScore, nms, normalizeDetections } from './postprocess.js';
import { placePerformers } from './position.js';

/**
 * Defaults for OWL-ViT, whose scores are low (0.1–0.4 is a confident hit).
 * personThreshold 0.2: below it, person boxes were mostly fragments on real gig
 * photos. Only checked on a handful of images: re-tune on the real test set.
 * audienceLine 0.5: people cut off by the bottom edge whose box starts in the
 * lower half, with no instrument, are audience (1 turns this rule off).
 * belowStage 0.35: people with no instrument who start more than 0.35 of a
 * performer's height below the highest instrument player are audience.
 */
export const DEFAULT_CONFIG = Object.freeze({
  personThreshold: 0.2,
  instrumentThreshold: 0.1,
  nmsIou: 0.45,
  personExpand: 0.15,
  minAssociation: 0.3,
  audienceLine: 0.5,
  belowStage: 0.35,
});

const CONFIG_RANGES = Object.freeze({
  personThreshold: [0, 1], instrumentThreshold: [0, 1], nmsIou: [0, 1], personExpand: [0, 1], minAssociation: [0, 1], audienceLine: [0, 1], belowStage: [0, 1],
});

/** Merge overrides into the defaults; throws on an unknown key or an out-of-range value. */
export function resolveConfig(overrides = {}) {
  const config = { ...DEFAULT_CONFIG };
  for (const [key, value] of Object.entries(overrides)) {
    if (!(key in CONFIG_RANGES)) throw new Error(`unknown setting "${key}"`);
    const [min, max] = CONFIG_RANGES[key];
    if (!Number.isFinite(value) || value < min || value > max) throw new Error(`setting "${key}" must be a number from ${min} to ${max}, got ${value}`);
    config[key] = value;
  }
  return Object.freeze(config);
}

/** The SceneFrame for placed performers (format in README "shared data formats"). */
export function toSceneFrame(placed, t = 0) {
  return {
    t,
    performers: placed.map((p, i) => ({
      id: i + 1,
      box: p.person.box,
      instrument: p.instrument ? p.instrument.cls : null,
      conf: p.instrument ? p.instrument.score : p.person.score,
      playing: null, // unknown until pose / audio matching exists
      position: p.position,
    })),
  };
}

/**
 * Run every stage after the detector.
 * @param {import('./postprocess.js').RawDetection[]} raw
 * @param {{ width: number, height: number }} size image size in pixels
 * @param {object} [config] see DEFAULT_CONFIG
 * @param {number} [t] timestamp for the SceneFrame
 */
export function runPipeline(raw, size, config = DEFAULT_CONFIG, t = 0) {
  const { detections: normalized, dropped } = normalizeDetections(raw, size);
  const scored = filterByScore(normalized, config);
  const deduped = nms(scored, config.nmsIou);
  // Loudspeakers are sound sources, not instruments: kept out of the assignment so nobody "holds" one.
  const sources = deduped.filter((d) => isSoundSource(d.cls));
  const { performers, audience, unassigned } = assignWithAudience(deduped.filter((d) => !isSoundSource(d.cls)), config);
  const placed = placePerformers(performers);
  return {
    stages: { normalized, dropped, scored, deduped, performers: placed, audience, unassigned, sources },
    sceneFrame: toSceneFrame(placed, t),
  };
}
