import { DEGRADATIONS } from './degrade.js';
import { makePhrase, noteCases, noteScores } from './noteCases.js';
import { createNoteStream } from '../notes/noteStream.js';
import { createNoteTracker } from '../notes/noteTracker.js';
import { noteReadings } from '../notes/noteValues.js';
import { dateStamp } from '../review.js';

const RATE = 48000;
export const CLEAN = { id: 'clean', label: 'Clean', apply: (audio) => audio };

function extendWithPedal(events, pedal) {
  const nextAttack = new Map();
  return [...events].sort((a, b) => b.t0 - a.t0).map((note) => {
    const interval = pedal.find(({ t0, t1 }) => t0 <= note.t1 && note.t1 < t1);
    const until = Math.min(interval?.t1 ?? note.t1, nextAttack.get(note.midi) ?? Infinity);
    nextAttack.set(note.midi, note.t0);
    return { ...note, t1: Math.max(note.t1, until) };
  });
}

export function scoreNoteEvents(events, clip, pedal = []) {
  const sustained = clip.notes.map((note) => ({ ...note, t1: note.sustainEnd ?? note.t1 }));
  return {
    onset: noteScores(events, clip.notes),
    offset: noteScores(events, clip.notes, true),
    sustainOffset: clip.notes.some(({ sustainEnd }) => Number.isFinite(sustainEnd))
      ? noteScores(pedal.length ? extendWithPedal(events, pedal) : events, sustained, true) : null,
  };
}

function pitchSamples(events, reference) {
  const probeTimes = [...new Set(reference.map(({ t0, t1 }) => (t0 + t1) / 2))];
  const activeAt = (notes, time) => notes.filter(({ t0, t1 }) => t0 <= time && (t1 === null || t1 > time));
  return probeTimes.map((t) => {
    const expected = activeAt(reference, t);
    const weight = (note) => Math.max(.05, (note.strength ?? .22) * 4 / Math.SQRT2) ** 2;
    const target = expected.reduce((sum, note) => sum + note.midi * weight(note), 0)
      / expected.reduce((sum, note) => sum + weight(note), 0);
    const active = activeAt(events, t).map((note) => ({ ...note, t1: null }));
    const { raw } = noteReadings(active, null, { raw: null, conf: 0 })['pitch.height'];
    return { t, target, measured: raw, error: raw === null ? null : Math.abs(raw - target) };
  });
}

export async function evaluateNoteClip(clip, condition, predict) {
  const known = clip.samples ?? makePhrase(clip.notes, clip.seconds, RATE, clip.cents);
  const audio = condition.apply(known, RATE);
  const stream = createNoteStream(RATE);
  const events = [];
  const tracker = createNoteTracker((event) => events.push(event));
  const delays = [];
  const seen = new Set();
  let computeMs = 0;
  let windows = 0;

  async function processWindows() {
    for (let window = stream.take(); window; window = stream.take()) {
      const before = performance.now();
      const readings = await predict(window, clip.cents ?? 0);
      const took = performance.now() - before;
      tracker.consume(readings, clip.key);
      if (window.final) tracker.finish(window.commitEnd);
      windows += 1;
      computeMs += took;
      for (const note of tracker.snapshot(stream.time(), 12000)) {
        if (seen.has(note.id)) continue;
        seen.add(note.id);
        delays.push({ id: note.id, ms: stream.time() + took - note.t0 });
      }
    }
  }

  for (let i = 0; i < audio.length; i += 2048) {
    const chunk = audio.subarray(i, i + 2048);
    stream.push(chunk, (i + chunk.length) * 1000 / RATE);
    await processWindows();
  }
  stream.finish();
  await processWindows();
  tracker.finish(stream.time());
  events.sort((a, b) => a.t0 - b.t0 || a.midi - b.midi);
  return {
    clip: clip.id, audioSeconds: audio.length / RATE, computeMs, windows, delays,
    expected: clip.notes, events, ...scoreNoteEvents(events, clip),
    pitch: pitchSamples(events, clip.notes),
  };
}

function countScores(cases, measure) {
  const score = cases.map((result) => result[measure]).filter(Boolean);
  if (!score.length) return null;
  const totals = score.reduce((acc, row) => ({
    matches: acc.matches + row.truePositives, predicted: acc.predicted + row.predicted, expected: acc.expected + row.expected,
  }), { matches: 0, predicted: 0, expected: 0 });
  return {
    ...totals, precision: totals.predicted ? totals.matches / totals.predicted : Number(totals.expected === 0),
    recall: totals.expected ? totals.matches / totals.expected : 1,
    f1: totals.predicted + totals.expected ? 2 * totals.matches / (totals.predicted + totals.expected) : 1,
  };
}

export function compareNotePredictions(clips, predictions) {
  const byId = new Map(predictions.map((prediction) => [prediction.id, prediction]));
  const cases = clips.map((clip) => {
    const prediction = byId.get(clip.id);
    if (!Array.isArray(prediction?.notes)) throw new Error('Missing note predictions for ' + clip.id);
    return { clip: clip.id, ...scoreNoteEvents(prediction.notes, clip, prediction.pedal), inferenceMs: prediction.inferenceMs };
  });
  return { model: predictions[0].model, cases, onset: countScores(cases, 'onset'), offset: countScores(cases, 'offset'),
    sustainOffset: countScores(cases, 'sustainOffset') };
}

function summarize(cases) {
  const pitch = cases.flatMap((row) => row.pitch);
  const errors = pitch.map((point) => point.error).filter(Number.isFinite);
  const named = cases.map(({ onset }) => onset).filter(({ nameAccuracy }) => nameAccuracy !== null);
  const count = named.reduce((sum, row) => sum + row.truePositives, 0);
  const lag = cases.flatMap(({ delays }) => delays.map(({ ms }) => ms)).sort((a, b) => a - b);
  const windows = cases.reduce((sum, clip) => sum + clip.windows, 0);
  const cpu = cases.reduce((sum, clip) => sum + clip.computeMs, 0);
  const seconds = cases.reduce((sum, clip) => sum + clip.audioSeconds, 0);
  return {
    onset: countScores(cases, 'onset'), offset: countScores(cases, 'offset'), sustainOffset: countScores(cases, 'sustainOffset'),
    spellingAccuracy: count ? named.reduce((sum, row) => sum + row.truePositives * row.nameAccuracy, 0) / count : null,
    spellingMatches: count, pitchMae: errors.length ? errors.reduce((sum, error) => sum + error, 0) / errors.length : null,
    pitchMeasured: errors.length, pitchExpected: pitch.length, windows, msPerWindow: cpu / windows,
    corePercent: cpu / (10 * seconds), p50LatencyMs: lag[Math.floor(lag.length / 2)] ?? null,
  };
}

export async function runNoteEvaluation({ clips = noteCases(), conditions = [CLEAN, ...DEGRADATIONS],
  date = dateStamp(), predict, source, corpus = 'generated scores' }) {
  const results = [];
  for (const { id, label, apply } of conditions) {
    const cases = [];
    for (const clip of clips) cases.push(await evaluateNoteClip(clip, { apply }, predict));
    results.push({ id, label, ...summarize(cases), cases });
  }
  return { version: 1, date, source, corpus, rate: RATE, results };
}

const num = (value) => Number.isFinite(value) ? value.toFixed(3) : '—';

export function notesMarkdown(report) {
  return [
    '# SeeSound note evaluation · ' + report.date,
    'Transcriber: ' + report.source + '. Audio: ' + report.corpus + ' at ' + report.rate + ' Hz.',
    '| Condition | Precision | Recall | Onset F1 | Onset + key-up F1 | Onset + sustained end F1 | Spelling on matches | Pitch height MAE (semitones) | Pitch coverage | ms/window | Core % | Median latency (ms) |',
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...report.results.map((result) => '| ' + [result.label, num(result.onset.precision), num(result.onset.recall),
      num(result.onset.f1), num(result.offset.f1), num(result.sustainOffset?.f1), num(result.spellingAccuracy), num(result.pitchMae),
      result.pitchMeasured + '/' + result.pitchExpected, num(result.msPerWindow), num(result.corePercent),
      num(result.p50LatencyMs)].join(' | ') + ' |'),
    '',
    'Matching uses one-to-one onset ±50 ms and pitch ±50 cents. Offset scoring also requires the larger of ±50 ms or 20% of reference duration. Spelling uses matched notes and authored key context. Pitch error excludes unavailable samples and shows coverage separately. The detuned clip supplies its authored offset to isolate note rounding. Timing excludes browser scheduling, model download and model initialization.',
    '',
    report.corpus === 'generated scores'
      ? 'The fixtures are original symbolic phrases rendered with generated partials. SoundFont and real-instrument recordings remain separate validation work.'
      : 'The note annotations define onset and release ground truth. Sustained-end scoring uses pedal annotations where available.',
    ...(report.comparison ? ['', '| Clean audio | Onset F1 | Onset + key-up F1 | Onset + sustained end F1 |',
      '|---|---:|---:|---:|',
      ...[report.results[0], report.comparison].map((result) => '| ' + [result.model ?? report.source, num(result.onset.f1),
        num(result.offset.f1), num(result.sustainOffset?.f1)].join(' | ') + ' |')] : []),
  ].join('\n') + '\n';
}

export function notesVerification(report) {
  if (report.source !== 'Basic Pitch ONNX') return {};
  const clean = report.results.find(({ id }) => id === 'clean');
  const noise = report.results.find(({ id }) => id === 'crowd-10');
  if (!clean) return {};
  const checks = {};
  if (clean.onset.f1 >= .8 && noise?.onset.f1 >= .6) checks['notes.events'] = { status: 'tested', checks: ['Synthetic onset F1 ' + num(clean.onset.f1)] };
  if (clean.spellingAccuracy >= .95 && clean.spellingMatches > 0) checks['notes.name'] = { status: 'tested', checks: ['Matched spelling ' + num(clean.spellingAccuracy)] };
  if (clean.pitchMeasured === clean.pitchExpected && clean.pitchMae !== null && clean.pitchMae <= 1) {
    checks['pitch.height'] = { status: 'tested', checks: ['Synthetic error ' + num(clean.pitchMae) + ' semitones'] };
  }
  return checks;
}
