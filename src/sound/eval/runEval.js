import { createHarmonyTracker } from '../../harmony/tracker.js';
import { RELEVANT_LABELS } from '../../genre/taxonomy.js';
import { stereoStats } from '../extractors/space.js';
import { AST_HEADS, pickAstScores } from '../extractors/semantic.js';
import { CLAP_DIM } from '../extractors/descriptorPrompts.js';
import { loadDescriptorVectors, scoreDescriptors } from '../extractors/descriptors.js';
import descriptorEmbeddings from '../extractors/descriptorEmbeddings.json' with { type: 'json' };
import { createLensEngine } from '../lensEngine.js';
import { PARAMETERS } from '../registry.js';
import { dateStamp } from '../review.js';
import { METRICS, RATE, syntheticCases } from './cases.js';
import { DEGRADATIONS } from './degrade.js';
import { aggregate, scoreCase } from './metrics.js';

const clean = { id: 'clean', label: 'Clean', apply: (samples) => samples };

function runClip(samples, profile, stereoChannels = null) {
  const engine = createLensEngine({ sampleRate: RATE, profile });
  const tracker = createHarmonyTracker({ sampleRate: RATE });
  const trace = [];
  let trackerMicros = 0;
  const started = performance.now();
  for (let i = 0; i < samples.length; i += 2048) {
    const chunk = samples.subarray(i, i + 2048);
    const stereo = stereoChannels
      ? stereoStats([stereoChannels[0].subarray(i, i + 2048), stereoChannels[1].subarray(i, i + 2048)], false)
      : null;
    const trackerStart = performance.now();
    const events = tracker.push(chunk);
    trackerMicros += 1000 * (performance.now() - trackerStart);
    for (const item of engine.push(chunk, { events, stereo })) trace.push(item);
  }
  const wallMicros = 1000 * (performance.now() - started);
  profile('tracker (shared)', trackerMicros);
  profile('lens total', wallMicros - trackerMicros);
  return trace;
}

function rowFor({ id, source }, result, conditions, costs) {
  const metric = METRICS[id];
  if (source === 'notes') return { id, metric: 'See the note evaluation', results: {},
    cpuMicros: id === 'pitch.height' ? costs['pitch.height spectral'] ?? null : null, status: 'separate report' };
  if (!metric && (id.startsWith('harmony.') || id === 'pitch.bass')) {
    return { id, metric: 'See the harmony evaluation', results: {}, cpuMicros: costs[id] ?? null, status: 'separate report' };
  }
  if (!metric && id.startsWith('rhythm.')) {
    return { id, metric: 'See the rhythm evaluation', results: {}, cpuMicros: costs['tracker (shared)'] ?? null, status: 'separate report' };
  }
  if (source === 'affect-head') {
    return { id, metric: 'See the emotion evaluation', results: {}, cpuMicros: costs['affect estimate'] ?? null, status: 'separate report' };
  }
  if (source === 'clap') {
    return { id, metric: 'Requires expert/synesthete ratings', results: {}, cpuMicros: costs['descriptor mapping'] ?? null, status: 'unverified' };
  }
  if (!metric) return {
    id, metric: 'Requires annotated audio', results: {}, cpuMicros: costs['ast mapping'] ?? null, status: 'unverified',
  };
  const cases = Object.fromEntries(conditions.map(({ id: condition }) =>
    [condition, result[condition].filter((entry) => entry.id === id)]));
  const results = Object.fromEntries(Object.entries(cases).map(([condition, entries]) => [condition, aggregate(entries, metric)]));
  const available = Object.fromEntries(Object.entries(cases).map(([condition, entries]) =>
    [condition, { observed: entries.filter(({ observed }) => observed !== null).length, total: entries.length }]));
  const hitsTarget = results.clean != null && (metric.higher ? results.clean >= metric.target : results.clean <= metric.target);
  const complete = available.clean?.observed === available.clean?.total;
  const withinTolerance = metric.higher || cases.clean?.every(({ value }) => value !== null && value <= metric.target);
  const singleClassesCorrect = id !== 'pitch.classes[12]'
    || cases.clean?.filter(({ expected }) => expected.length === 1).every(({ value }) => value === 1);
  const passed = hitsTarget && complete && withinTolerance && singleClassesCorrect;
  const periodCost = ['timbre.harmonicity', 'timbre.richness'].includes(id) ? costs.periodicity ?? 0 : 0;
  return { id, metric: metric.label, target: metric.target, results, available, cpuMicros: (costs[metric.cost] ?? 0) + periodCost,
    costSource: metric.cost, status: passed ? 'tested' : 'unverified', source };
}

export function runSynthetic({ clips = syntheticCases(), conditions = [clean, ...DEGRADATIONS], date = dateStamp() } = {}) {
  const timings = new Map();
  const profile = (id, microseconds) => timings.set(id, (timings.get(id) ?? 0) + microseconds);
  let hops = 0;
  const result = Object.fromEntries(conditions.map((condition) => {
    const details = clips.flatMap((clip) => {
      const audio = condition.apply(clip.samples, RATE);
      const stereoChannels = clip.stereo ? clip.stereo.map((ch) => condition.apply(ch, RATE)) : null;
      const trace = runClip(audio, profile, stereoChannels);
      hops += trace.length;
      return scoreCase({ ...clip, samples: audio }, trace, METRICS);
    });
    return [condition.id, details];
  }));
  const costs = Object.fromEntries([...timings].map(([id, time]) => [id, time / hops]));
  const names = [...new Set([...RELEVANT_LABELS, ...AST_HEADS.flatMap(({ labels }) => labels)])];
  const logits = names.map(() => 0);
  const probe = createLensEngine({ sampleRate: RATE });
  const modelStarted = performance.now();
  for (let i = 0; i < 200; i += 1) probe.receiveModel(pickAstScores(logits, names));
  costs['ast mapping per result'] = (performance.now() - modelStarted) * 5;
  costs['ast mapping'] = costs['ast mapping per result'] / (RATE / 1024);
  const descriptors = loadDescriptorVectors(descriptorEmbeddings);
  const descProbe = Array.from({ length: CLAP_DIM }, (_, i) => Math.sin(i + 1));
  const descStarted = performance.now();
  for (let i = 0; i < 200; i += 1) scoreDescriptors(descProbe, descriptors);
  costs['descriptor mapping per result'] = (performance.now() - descStarted) * 5;
  costs['descriptor mapping'] = costs['descriptor mapping per result'] / (RATE / 1024);
  return { suite: 'synthetic', date, rate: RATE, conditions: conditions.map(({ id, label }) => ({ id, label })),
    hops, costs, rows: PARAMETERS.map((param) => rowFor(param, result, conditions, costs)), details: result };
}
