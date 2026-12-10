import { createHarmonyTracker } from '../../harmony/tracker.js';
import { dateStamp } from '../review.js';
import { DEGRADATIONS } from './degrade.js';
import { rhythmCases } from './rhythmCases.js';

const RATE = 48000;
export const CLEAN = { id: 'clean', label: 'Clean', apply: (samples) => samples };
const START = 3.2;
const mean = (samples) => samples.length > 0 ? samples.reduce((sum, x) => sum + x, 0) / samples.length : null;
const matches = (ratio, target) => Number.isFinite(ratio) && Math.abs(ratio / target - 1) <= .04;

export function tempoAccuracy(reference, observed) {
  if (reference === null) return { acc1: null, acc2: null, cause: observed === null ? null : 'False pulse' };
  const ratio = observed === null ? NaN : observed / reference;
  const acc1 = Number(matches(ratio, 1));
  const acc2 = Number(acc1 || [1 / 3, .5, 2, 3].some((factor) => matches(ratio, factor)));
  const cause = acc1 ? null : observed === null ? 'Pulse unavailable' : matches(ratio, .5) ? 'Half time'
    : matches(ratio, 2) ? 'Double time' : acc2 ? 'Triple or third time' : 'Unrelated tempo';
  return { acc1, acc2, cause };
}

/** Earliest feasible one-to-one alignment is optimal for sorted beat times. */
export function beatAccuracy(reference, observed, tolerance = .07, onMatch = null) {
  let i = 0;
  let j = 0;
  let matched = 0;
  while (i < reference.length && j < observed.length) {
    const delta = observed[j] - reference[i];
    if (delta < -tolerance) j += 1;
    else if (delta > tolerance) i += 1;
    else { onMatch?.(i, j); i += 1; j += 1; matched += 1; }
  }
  return { matched, expected: reference.length, predicted: observed.length,
    f1: reference.length + observed.length ? 2 * matched / (reference.length + observed.length) : 1 };
}

export function compareBeatPredictions(clips, predictions) {
  const byId = new Map(predictions.map((prediction) => [prediction.id, prediction]));
  const rows = clips.map((clip) => {
    const prediction = byId.get(clip.id);
    if (!Array.isArray(prediction?.beats)) throw new Error('Missing beat predictions for ' + clip.id);
    const times = (values) => values.filter((t) => t >= START && t < clip.seconds).sort((a, b) => a - b);
    return { id: clip.id, beats: beatAccuracy(times(clip.beats), times(prediction.beats)),
      downbeats: clip.downbeats && prediction.downbeats ? beatAccuracy(times(clip.downbeats), times(prediction.downbeats)) : null,
      inferenceMs: prediction.inferenceMs };
  });
  return { model: predictions[0].model, rows, beatF1: mean(rows.map(({ beats }) => beats.f1)),
    downbeatF1: mean(rows.flatMap(({ downbeats }) => downbeats ? [downbeats.f1] : [])) };
}

function correlation(points) {
  if (points.length < 3) return null;
  const x = mean(points.map(([expected]) => expected));
  const y = mean(points.map(([, observed]) => observed));
  const numerator = points.reduce((sum, [a, b]) => sum + (a - x) * (b - y), 0);
  const denominator = Math.hypot(...points.map(([a]) => a - x)) * Math.hypot(...points.map(([, b]) => b - y));
  return denominator > 0 ? numerator / denominator : null;
}

function strengthMatches(clip, events) {
  if (!clip.accents) return [];
  const strengths = events.filter(({ type, time }) => type === 'beat-strength' && time >= START);
  return clip.beats.flatMap((t, i) => {
    if (t < START) return [];
    const recorded = strengths.find(({ time }) => Math.abs(time - t) <= .07);
    return recorded ? [[clip.accentEnergy?.[i] ?? clip.accents[i % clip.accents.length], recorded.strength]] : [];
  });
}

function clipScore(clip, samples) {
  const costs = {};
  const tracker = createHarmonyTracker({ sampleRate: RATE, measure(id, task) {
    const start = performance.now();
    const value = task();
    costs[id] = (costs[id] ?? 0) + 1000 * (performance.now() - start);
    return value;
  } });
  const events = [];
  let micros = 0;
  let chunks = 0;
  for (let i = 0; i < samples.length; i += 2048) {
    const start = performance.now();
    const issuedAt = Math.min(i + 2048, samples.length) / RATE;
    for (const event of tracker.push(samples.subarray(i, i + 2048))) {
      events.push(event.type === 'beat' ? { ...event, issuedAt } : event);
    }
    micros += 1000 * (performance.now() - start);
    chunks += 1;
  }
  const end = samples.length / RATE;
  const beatEvents = events.filter((e) => e.type === 'beat' && e.time >= START && e.time < end);
  const observed = beatEvents.map(({ time }) => time);
  const expected = clip.beats.filter((time) => time >= START && time < end);
  const flashErrorsMs = [];
  const beats = beatAccuracy(expected, observed, .07, (i, j) => {
    const event = beatEvents[j];
    flashErrorsMs.push(1000 * (Math.max(event.time, event.issuedAt) - expected[i]));
  });
  const last = events.findLast(({ type }) => type === 'tick');
  const tempo = last?.bpm ?? null;
  const pulse = last?.pulse;
  return {
    id: clip.id, expectedBpm: clip.bpm, bpm: tempo, alternatives: pulse?.alternatives ?? [],
    accuracy: tempoAccuracy(clip.bpm, tempo), beats, flashErrorsMs,
    expectedTimes: expected, observedTimes: observed, pulseClarity: pulse?.clarity ?? 0,
    syncopation: pulse?.syncopation ?? null, strengthPairs: strengthMatches(clip, events),
    micros, chunks, costs,
  };
}

function summarize(details) {
  const eligible = details.filter(({ expectedBpm }) => expectedBpm !== null);
  const named = (id) => details.find((item) => item.id === id);
  const click = named('click-120');
  const pad = named('pad');
  const straight = named('straight-drums');
  const sync = named('syncopated-drums');
  const chunks = details.reduce((sum, clip) => sum + clip.chunks, 0);
  const perChunk = (key) => chunks ? details.reduce((sum, clip) => sum + (clip.costs[key] ?? 0), 0) / chunks : null;
  const flashErrors = details.flatMap(({ flashErrorsMs }) => flashErrorsMs.map(Math.abs)).sort((a, b) => a - b);
  return {
    acc1: mean(eligible.map(({ accuracy }) => accuracy.acc1)), acc2: mean(eligible.map(({ accuracy }) => accuracy.acc2)),
    beatF1: mean(eligible.map(({ beats }) => beats.f1)),
    clarityOrder: click && straight && pad ? Number(click.pulseClarity > straight.pulseClarity && straight.pulseClarity > pad.pulseClarity) : null,
    syncopationOrder: straight?.syncopation != null && sync?.syncopation != null ? Number(straight.syncopation < sync.syncopation) : null,
    strengthCorrelation: correlation(details.flatMap(({ strengthPairs }) => strengthPairs)),
    microsPerChunk: chunks ? details.reduce((sum, clip) => sum + clip.micros, 0) / chunks : null,
    tempoGridMicros: perChunk('tempo and grid'), beatStrengthMicros: perChunk('beat strength'),
    flashP95Ms: flashErrors.length ? flashErrors[Math.ceil(.95 * flashErrors.length) - 1] : null,
  };
}

export function runRhythmEval({ clips = rhythmCases(RATE), conditions = [CLEAN, ...DEGRADATIONS],
  date = dateStamp(), corpus = 'generated rhythm fixtures' } = {}) {
  const results = conditions.map(({ id, label, apply }) => {
    const details = clips.map((clip) => clipScore(clip, apply(clip.samples, RATE)));
    return { id, label, metrics: summarize(details), details };
  });
  return { date, corpus, rate: RATE, results };
}
