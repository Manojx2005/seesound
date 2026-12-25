// The trained chord model (scripts/chord-model/train.py) in plain JS: the last `window` frames of the semitone
// spectrum (spectrum.js semitoneSpectrum) -> probabilities of 37 classes: root * 3 + (major, minor, dim), 36 = none.
// Causal (it only looks back), so the same model serves live listening and file charts.
import { CHORD_TEMPLATES } from './chord.js';
import { decodePacked } from '../packedLayer.js';

export const MODEL_FAMILIES = Object.freeze(['major', 'minor', 'dim']);
export const MODEL_NO_CHORD = 36;

function decodeLayer(layer) {
  if (layer.q) return decodePacked(layer);
  const { w, b } = layer;
  const rows = w.length;
  const cols = w[0].length;
  const weights = new Float32Array(rows * cols);
  w.forEach((row, r) => weights.set(row, r * cols));
  return { rows, cols, weights, bias: Float32Array.from(b) };
}

/**
 * out = layer(input), with ReLU when `relu`. Four rows at a time: the processor adds to four sums at once, and each is still
 * added up in the same order, so the result is the same to the last bit.
 */
function dense(layer, input, out, relu) {
  const { rows, cols, weights, bias } = layer;
  let r = 0;
  for (; r + 3 < rows; r += 4) {
    let a = bias[r];
    let b = bias[r + 1];
    let c = bias[r + 2];
    let d = bias[r + 3];
    for (let i = 0, at = r * cols; i < cols; i += 1, at += 1) {
      const x = input[i];
      a += weights[at] * x;
      b += weights[at + cols] * x;
      c += weights[at + 2 * cols] * x;
      d += weights[at + 3 * cols] * x;
    }
    out[r] = relu && a < 0 ? 0 : a;
    out[r + 1] = relu && b < 0 ? 0 : b;
    out[r + 2] = relu && c < 0 ? 0 : c;
    out[r + 3] = relu && d < 0 ? 0 : d;
  }
  for (; r < rows; r += 1) {
    let sum = bias[r];
    const base = r * cols;
    for (let c = 0; c < cols; c += 1) sum += weights[base + c] * input[c];
    out[r] = relu && sum < 0 ? 0 : sum;
  }
  return out;
}

/** Softmax of logits into probabilities (in place on `out`). */
function softmax(logits, out) {
  let max = -Infinity;
  for (const value of logits) max = Math.max(max, value);
  let total = 0;
  for (let i = 0; i < logits.length; i += 1) { out[i] = Math.exp(logits[i] - max); total += out[i]; }
  for (let i = 0; i < out.length; i += 1) out[i] /= total;
  return out;
}

/**
 * A running model: push(frameFeatures) after every analysis frame returns that frame's class probabilities
 * (Float32Array(37), reused between calls: copy it to keep it). reset() forgets the context (new input).
 */
export function createChordModel(doc) {
  const [frameLayer, ...body] = doc.layers.map(decodeLayer);
  const { window } = doc;
  const perFrame = frameLayer.rows;
  const history = new Float32Array(window * perFrame); // per-frame outputs, oldest first
  const hidden = body.slice(0, -1).map((layer) => new Float32Array(layer.rows));
  const logits = new Float32Array(body.at(-1).rows);
  const probs = new Float32Array(body.at(-1).rows);
  const frameOut = new Float32Array(perFrame);
  // Before any audio the context is silent frames (all-zero features), as training padded the start of a song.
  const silent = dense(frameLayer, new Float32Array(frameLayer.cols), new Float32Array(perFrame), true);
  const reset = () => { for (let i = 0; i < window; i += 1) history.set(silent, i * perFrame); };
  reset();
  return {
    classes: logits.length,
    push(features) {
      history.copyWithin(0, perFrame);
      dense(frameLayer, features, frameOut, true);
      history.set(frameOut, (window - 1) * perFrame);
      let input = history;
      body.slice(0, -1).forEach((layer, i) => { input = dense(layer, input, hidden[i], true); });
      dense(body.at(-1), input, logits, false);
      return softmax(logits, probs);
    },
    reset,
  };
}

const FAMILY_INDEX = Object.freeze({ major: 0, 7: 0, maj7: 0, aug: 0, minor: 1, m7: 1, dim: 2 });
const PROB_FLOOR = 1e-6;

export const MODEL_MIX = Object.freeze({
  weight: 0.2, // score per nat of model log-probability (the rules' scores live on about a 0–1 scale)
  ruleMix: 0.3, // share of the rule score kept, only to tell C from C7 or Cmaj7 inside one family
  neutralShare: 0.3, // sus and power chords: this share of the likelier of major and minor on the same root
  ruleBlend: 0.4, // share of the full rule score added to every chord: the rules still read clean tones and low bass well
});

/**
 * Chord observation scores (chordCandidates' shape: { scores: [templates..., no chord], bass }) from the model's
 * class probabilities, so smoothing, clarity and labels work as before. `rules` is chordCandidates' output.
 */
export function modelObservation(probs, rules, mix = MODEL_MIX) {
  const logp = (p) => Math.log(Math.max(PROB_FLOOR, p));
  const triadRule = new Map();
  CHORD_TEMPLATES.forEach((template, i) => {
    const family = FAMILY_INDEX[template.quality];
    if (family === undefined) return;
    const key = template.root * 3 + family;
    triadRule.set(key, Math.max(triadRule.get(key) ?? -Infinity, rules.scores[i]));
  });
  const scores = CHORD_TEMPLATES.map((template, i) => {
    const family = FAMILY_INDEX[template.quality];
    if (family === undefined) {
      const p = mix.neutralShare * Math.max(probs[template.root * 3], probs[template.root * 3 + 1]);
      return 1 + mix.weight * logp(p) + mix.ruleBlend * rules.scores[i];
    }
    const key = template.root * 3 + family;
    return 1 + mix.weight * logp(probs[key]) + mix.ruleMix * (rules.scores[i] - triadRule.get(key)) + mix.ruleBlend * rules.scores[i];
  });
  scores.push(1 + mix.weight * logp(probs[MODEL_NO_CHORD]) + mix.ruleBlend * rules.scores.at(-1));
  return { scores, bass: rules.bass };
}
