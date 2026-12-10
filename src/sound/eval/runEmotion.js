import { createHarmonyTracker } from '../../harmony/tracker.js';
import { createLensEngine } from '../lensEngine.js';
import { dateStamp } from '../review.js';
import { affectEstimate, fittedAffect, prepareAffectHead } from '../extractors/affect.js';
import { CLAP_DESCRIPTOR_MODEL, CLAP_DIM, DESCRIPTOR_PROMPTS } from '../extractors/descriptorPrompts.js';
import { loadDescriptorVectors, scoreDescriptors } from '../extractors/descriptors.js';
import descriptorEmbeddings from '../extractors/descriptorEmbeddings.json' with { type: 'json' };
import { RATE } from './cases.js';
import { DEGRADATIONS } from './degrade.js';
import { makePhrase } from './noteCases.js';
import { clicks } from './synthetic.js';

export const CLEAN = { id: 'clean', label: 'Clean', apply: (samples) => samples };

function emotionProbeAudio(midis, bpm, seconds = 5.5, rate = RATE) {
  const notes = midis.map((midi) => ({ midi, t0: 150, t1: (seconds - 0.2) * 1000, strength: 0.16 }));
  const tonal = makePhrase(notes, seconds, rate);
  const pulse = clicks(bpm, seconds, rate, 0.35);
  return tonal.map((sample, i) => sample + pulse[i]);
}

function syntheticEmotionProbes(rate = RATE) {
  return [
    { id: 'happy-fast', samples: emotionProbeAudio([60, 64, 67, 72], 150, 5.5, rate), mood: { 'Happy music': 0.9 } },
    { id: 'sad-slow', samples: emotionProbeAudio([57, 60, 64, 69], 72, 5.5, rate), mood: { 'Sad music': 0.9 } },
    { id: 'tense-fast', samples: emotionProbeAudio([60, 63, 66, 70], 160, 5.5, rate), mood: { 'Angry music': 0.85 } },
    { id: 'calm-slow', samples: emotionProbeAudio([53, 57, 60, 65], 68, 5.5, rate), mood: { 'Tender music': 0.85 } },
    { id: 'silence-stale-mood', samples: new Float32Array(2 * rate), mood: { 'Happy music': 0.95 }, silent: true },
  ];
}

function runProbe(probe, condition) {
  const audio = condition.apply(probe.samples, RATE);
  const timings = new Map();
  const profile = (id, micros) => timings.set(id, (timings.get(id) ?? 0) + micros);
  const engine = createLensEngine({ sampleRate: RATE, profile });
  const tracker = createHarmonyTracker({ sampleRate: RATE });
  engine.receiveModel({ heads: { mood: probe.mood } });
  let latest = null;
  let hops = 0;
  for (let i = 0; i < audio.length; i += 2048) {
    const chunk = audio.subarray(i, i + 2048);
    const events = tracker.push(chunk);
    const frames = engine.push(chunk, { events });
    hops += frames.length;
    if (frames.length) latest = frames.at(-1);
  }
  return {
    id: probe.id,
    valence: latest?.params['affect.valence']?.raw ?? null,
    arousal: latest?.params['affect.arousal']?.raw ?? null,
    valenceConf: latest?.params['affect.valence']?.conf ?? 0,
    estimateMicros: (timings.get('affect estimate') ?? 0) / Math.max(1, hops),
    hops,
  };
}

function scoreProbes(outcomes) {
  const byId = Object.fromEntries(outcomes.map((o) => [o.id, o]));
  const valenceChecks = [
    byId['happy-fast'].valence > 0,
    byId['sad-slow'].valence < 0,
    byId['happy-fast'].valence > byId['sad-slow'].valence,
    byId['calm-slow'].valence > byId['tense-fast'].valence,
  ];
  const arousalChecks = [
    byId['happy-fast'].arousal > byId['sad-slow'].arousal,
    byId['tense-fast'].arousal > byId['calm-slow'].arousal,
  ];
  const silenceGated = byId['silence-stale-mood'].valence === null && byId['silence-stale-mood'].arousal === null ? 1 : 0;
  const mean = (list) => list.reduce((sum, ok) => sum + Number(ok), 0) / list.length;
  const estimateMicros = outcomes.reduce((sum, o) => sum + o.estimateMicros, 0) / outcomes.length;
  return {
    valenceCheckRate: mean(valenceChecks),
    arousalOrderRate: mean(arousalChecks),
    silenceGating: silenceGated,
    estimateMicros,
  };
}

export function auditDescriptors() {
  const vectors = loadDescriptorVectors(descriptorEmbeddings);
  let minSelf = Infinity;
  let maxOff = -Infinity;
  for (const a of vectors) {
    const scores = scoreDescriptors(a.vector, vectors);
    for (const b of vectors) {
      const val = scores['descriptor.' + b.id].raw;
      if (a.id === b.id) minSelf = Math.min(minSelf, val);
      else maxOff = Math.max(maxOff, val);
    }
  }
  const probe = Array.from({ length: CLAP_DIM }, (_, i) => Math.sin(i + 1));
  const started = performance.now();
  for (let i = 0; i < 200; i += 1) scoreDescriptors(probe, vectors);
  const microsPerResult = (performance.now() - started) * 5;
  return {
    promptCount: DESCRIPTOR_PROMPTS.length,
    dim: CLAP_DIM,
    minSelfSimilarity: minSelf,
    maxOffDiagonalSimilarity: maxOff,
    microsPerResult,
  };
}

function pearsonR(preds, targets) {
  const n = preds.length;
  if (n < 2) return 0;
  const mp = preds.reduce((s, x) => s + x, 0) / n;
  const mt = targets.reduce((s, x) => s + x, 0) / n;
  let num = 0;
  let dp = 0;
  let dt = 0;
  for (let i = 0; i < n; i += 1) {
    const a = preds[i] - mp;
    const b = targets[i] - mt;
    num += a * b;
    dp += a * a;
    dt += b * b;
  }
  const denom = Math.sqrt(dp * dt);
  return denom > 0 ? num / denom : 0;
}

function axisStats(preds, targets) {
  const n = preds.length;
  if (!n) return { n: 0, r: null, rmse: null, mae: null };
  let sq = 0;
  let abs = 0;
  for (let i = 0; i < n; i += 1) {
    const err = preds[i] - targets[i];
    sq += err * err;
    abs += Math.abs(err);
  }
  return { n, r: pearsonR(preds, targets), rmse: Math.sqrt(sq / n), mae: abs / n };
}

export async function evaluateRatedRecordings(clips, inferHeads = null) {
  const results = [];
  for (const clip of clips) {
    const lens = createLensEngine({ sampleRate: RATE });
    const tracker = createHarmonyTracker({ sampleRate: RATE });
    const totals = { valence: [], arousal: [] };
    let nextProbe = 4;
    let nextModel = 3;
    for (let start = 0; start < clip.samples.length; start += 2048) {
      const chunk = clip.samples.subarray(start, start + 2048);
      const samples = start + chunk.length;
      const seconds = samples / RATE;
      if (inferHeads && seconds >= nextModel) {
        lens.receiveModel({ heads: await inferHeads(clip.samples.subarray(Math.max(0, samples - 4 * RATE), samples)) });
        nextModel += 8;
      }
      lens.push(chunk, { events: tracker.push(chunk), collect: false });
      if (seconds < nextProbe) continue;
      const { params } = lens.frame();
      for (const axis of ['valence', 'arousal']) {
        const value = params['affect.' + axis].raw;
        if (Number.isFinite(value)) totals[axis].push(value);
      }
      nextProbe += 1;
    }
    const prediction = Object.fromEntries(Object.entries(totals).map(([axis, values]) =>
      [axis, values.length ? values.reduce((sum, x) => sum + x, 0) / values.length : null]));
    results.push({ id: clip.id, expected: { valence: clip.valence, arousal: clip.arousal }, prediction });
  }
  const stats = (axis) => {
    const points = results.filter(({ prediction, expected }) =>
      Number.isFinite(prediction[axis]) && Number.isFinite(expected[axis]));
    return axisStats(points.map(({ prediction }) => prediction[axis]), points.map(({ expected }) => expected[axis]));
  };
  return { model: inferHeads ? 'AudioSet + DSP heuristic' : 'DSP-only heuristic',
    count: clips.length, valence: stats('valence'), arousal: stats('arousal'), results };
}

export function evaluateAffectDataset(dataset, head) {
  const prepared = prepareAffectHead(head);
  const records = Array.isArray(dataset) ? dataset : dataset?.records ?? [];
  const heldOut = records.some((r) => r.split === 'test' || r.split === 'heldout')
    ? records.filter((r) => r.split === 'test' || r.split === 'heldout')
    : records;
  const predV = [];
  const trueV = [];
  const predA = [];
  const trueA = [];
  const started = performance.now();
  for (const item of heldOut) {
    const out = fittedAffect(item.embedding, prepared);
    if (!out || !Number.isFinite(item.valence) || !Number.isFinite(item.arousal)) continue;
    predV.push(out.valence.raw);
    trueV.push(item.valence);
    predA.push(out.arousal.raw);
    trueA.push(item.arousal);
  }
  const microsPerResult = (performance.now() - started) * 1000 / Math.max(1, predV.length);
  const valence = axisStats(predV, trueV);
  const arousal = axisStats(predA, trueA);
  return {
    count: predV.length,
    valence,
    arousal,
    microsPerResult,
    targetsMet: { valence: valence.r >= 0.6, arousal: arousal.r >= 0.75 },
  };
}

function syntheticHeadCheck() {
  const wV = Array.from({ length: CLAP_DIM }, (_, i) => (i === 0 ? 0.9 : 0));
  const wA = Array.from({ length: CLAP_DIM }, (_, i) => (i === 1 ? 0.9 : 0));
  const head = {
    version: 1,
    model: CLAP_DESCRIPTOR_MODEL,
    dim: CLAP_DIM,
    valence: { weights: wV, bias: 0 },
    arousal: { weights: wA, bias: 0 },
  };
  const dataset = Array.from({ length: 40 }, (_, i) => {
    const angle = (i / 40) * Math.PI * 2;
    const emb = Array.from({ length: CLAP_DIM }, (_, j) => (j === 0 ? Math.cos(angle) : j === 1 ? Math.sin(angle) : 0.1 * ((i + j) % 3 - 1)));
    const norm = Math.hypot(...emb);
    const unit = emb.map((x) => x / norm);
    return { embedding: unit, valence: 0.9 * unit[0], arousal: 0.9 * unit[1] };
  });
  return evaluateAffectDataset(dataset, head);
}

export function runEmotionEval({ dataset = null, head = null, conditions = [CLEAN, ...DEGRADATIONS], date = dateStamp() } = {}) {
  const probes = syntheticEmotionProbes(RATE);
  const results = conditions.map((condition) => {
    const outcomes = probes.map((probe) => runProbe(probe, condition));
    return { id: condition.id, label: condition.label, metrics: scoreProbes(outcomes), outcomes };
  });
  return {
    suite: 'emotion',
    date,
    rate: RATE,
    corpus: dataset ? 'local DEAM/PMEmo held-out split' : 'generated emotion probes',
    results,
    descriptors: auditDescriptors(),
    headEvaluation: dataset && head ? evaluateAffectDataset(dataset, head) : syntheticHeadCheck(),
    usingRealDataset: Boolean(dataset && head),
  };
}
