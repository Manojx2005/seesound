import { CLAP_DESCRIPTOR_MODEL, CLAP_DIM } from './descriptorPrompts.js';
import { unitVector } from './descriptors.js';

export const SILENCE_DB = -68;
export const MAX_HEURISTIC_CONF = 0.45;

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

const VALENCE_MOODS = Object.freeze([
  ['Happy music', 1.0],
  ['Funny music', 0.65],
  ['Tender music', 0.35],
  ['Exciting music', 0.25],
  ['Sad music', -1.0],
  ['Angry music', -0.85],
  ['Scary music', -0.80],
]);

const AROUSAL_MOODS = Object.freeze([
  ['Exciting music', 1.0],
  ['Angry music', 0.90],
  ['Happy music', 0.55],
  ['Scary music', 0.50],
  ['Funny music', 0.30],
  ['Tender music', -0.85],
  ['Sad music', -0.75],
]);

function moodAxisScore(moodScores, weights) {
  if (!moodScores || typeof moodScores !== 'object') return { score: null, mass: 0 };
  let weighted = 0;
  let total = 0;
  for (const [label, weight] of weights) {
    const score = moodScores[label];
    if (!Number.isFinite(score) || score <= 0) continue;
    weighted += score * weight;
    total += score;
  }
  if (!(total > 0)) return { score: null, mass: 0 };
  return { score: clamp(weighted / total, -1, 1), mass: Math.min(1, total) };
}

function combineCues(cues) {
  let sum = 0;
  let totalWeight = 0;
  for (const [value, weight] of cues) {
    if (!Number.isFinite(value) || !(weight > 0)) continue;
    sum += clamp(value, -1, 1) * weight;
    totalWeight += weight;
  }
  if (!(totalWeight > 0)) return { raw: null, conf: 0 };
  return {
    raw: clamp(sum / totalWeight, -1, 1),
    conf: Math.min(MAX_HEURISTIC_CONF, 0.2 + 0.25 * Math.min(1, totalWeight)),
  };
}

/**
 * Low-confidence heuristic estimate of valence and arousal when no fitted CLAP
 * regressor is active. Returns null readings during silence.
 */
export function affectEstimate({ heads, level, onsetRate, mode, tempo } = {}) {
  if (!Number.isFinite(level) || level < SILENCE_DB) {
    return { valence: { raw: null, conf: 0 }, arousal: { raw: null, conf: 0 } };
  }
  const mood = heads?.mood;
  const moodValence = moodAxisScore(mood, VALENCE_MOODS);
  const moodArousal = moodAxisScore(mood, AROUSAL_MOODS);

  const valence = combineCues([
    [moodValence.score, 0.75 * moodValence.mass],
    [mode, 0.35],
  ]);

  const arousal = combineCues([
    [(level + 27.5) / 17.5, 0.30],
    [Number.isFinite(onsetRate) ? (onsetRate - 3) / 3 : null, 0.30],
    [Number.isFinite(tempo) ? (tempo - 120) / 60 : null, 0.25],
    [moodArousal.score, 0.45 * moodArousal.mass],
  ]);

  return { valence, arousal };
}

function validateAxis(axis, name) {
  if (!axis || typeof axis !== 'object' || !Array.isArray(axis.weights) || axis.weights.length !== CLAP_DIM) {
    throw new Error(`Invalid affect head ${name} weights`);
  }
  if (!axis.weights.every(Number.isFinite) || !Number.isFinite(axis.bias)) {
    throw new Error(`Non-finite affect head ${name} parameter`);
  }
  return Object.freeze({ weights: Float32Array.from(axis.weights), bias: axis.bias });
}

function axisConfidence(r) {
  return Number.isFinite(r) ? clamp(0.5 + 0.45 * Math.max(0, r), 0.5, 0.95) : 0.75;
}

/** Validate and freeze a fitted linear valence/arousal head exported by Python. */
export function prepareAffectHead(head) {
  if (!head || typeof head !== 'object' || head.version !== 1 || head.model !== CLAP_DESCRIPTOR_MODEL || head.dim !== CLAP_DIM) {
    throw new Error('Invalid affect head metadata');
  }
  const valence = validateAxis(head.valence, 'valence');
  const arousal = validateAxis(head.arousal, 'arousal');
  const confidence = Object.freeze({
    valence: axisConfidence(head.metrics?.valenceR),
    arousal: axisConfidence(head.metrics?.arousalR),
  });
  return Object.freeze({ version: 1, model: head.model, dim: head.dim, valence, arousal, confidence });
}

function linearAxis(unit, axis) {
  let dot = axis.bias;
  for (let i = 0; i < CLAP_DIM; i += 1) dot += unit[i] * axis.weights[i];
  return clamp(dot, -1, 1);
}

/** Apply a prepared linear affect head to a 512-d CLAP audio embedding. */
export function fittedAffect(embedding, preparedHead) {
  if (!preparedHead?.valence?.weights || !preparedHead?.arousal?.weights) return null;
  const unit = unitVector(embedding, CLAP_DIM);
  if (!unit) return null;
  return {
    valence: { raw: linearAxis(unit, preparedHead.valence), conf: preparedHead.confidence.valence },
    arousal: { raw: linearAxis(unit, preparedHead.arousal), conf: preparedHead.confidence.arousal },
  };
}
