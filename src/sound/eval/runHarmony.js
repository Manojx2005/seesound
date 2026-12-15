import { createHarmonyAnalysis } from '../harmony/analysis.js';
import { chordSymbol } from '../harmony/chord.js';
import { chordTension, harmonyChangeRate } from '../harmony/features.js';
import { DEFAULT_KEY_PROFILE, KEY_PROFILE_SETS, tonalKey } from '../harmony/key.js';
import { dateStamp } from '../review.js';
import { DEGRADATIONS } from './degrade.js';
import { harmonyCases } from './harmonyCases.js';

const RATE = 48000;
export const CLEAN = { id: 'clean', label: 'Clean', apply: (samples) => samples };
const PROFILE_NAMES = Object.keys(KEY_PROFILE_SETS);
const REDUCED = { major: 'major', minor: 'minor', 7: 'major', maj7: 'major', m7: 'minor' };
const intervalOrder = [0, 12, 7, 4, 2, 1];

export function keyAgreement(expected, actual) {
  if (!actual) return { value: 0, cause: 'Key unavailable' };
  const difference = (actual.tonic - expected.tonic + 12) % 12;
  if (actual.mode === expected.mode) {
    if (difference === 0) return { value: 1, cause: null };
    if (difference === 7) return { value: .5, cause: 'Dominant' };
  } else {
    if (difference === (expected.mode === 'major' ? 9 : 3)) return { value: .3, cause: 'Relative' };
    if (difference === 0) return { value: .2, cause: 'Parallel' };
  }
  return { value: 0, cause: 'Different key' };
}

const ratio = (correct, total) => total > 0 ? correct / total : null;
const average = (arr) => ratio(arr.reduce((sum, x) => sum + x, 0), arr.length);
const nearestBefore = (frames, time) => frames.findLast((frame) => frame.time <= time);
const sameRoot = (a, b) => a?.root === b.root;
const chordCause = (reference, chord, bass) => {
  if (!chord) return 'Chord unavailable';
  if (!sameRoot(chord, reference)) return 'Wrong root or transition lag';
  if (chord.quality !== reference.quality) return 'Wrong template quality';
  return bass?.pc === reference.bass ? null : 'Wrong or missing bass';
};

function chordScores(clip, frames) {
  return (clip.blocks ?? []).flatMap((block) => {
    const bins = [];
    for (let t = Math.ceil(block.start * 10) / 10; t < block.end - .00001; t += .1) {
      const row = nearestBefore(frames, t + .00001);
      const chord = row?.chord;
      const bass = row?.bass;
      const exact = sameRoot(chord, block) && chord.quality === block.quality;
      const duration = Math.min(.1, block.end - t);
      bins.push({
        t: Number(t.toFixed(3)), duration, expected: chordSymbol(block), observed: chordSymbol(chord),
        cause: chordCause(block, chord, bass),
        majmin: REDUCED[block.quality] ? Number(sameRoot(chord, block) && REDUCED[chord.quality] === REDUCED[block.quality]) : null,
        sevenths: REDUCED[block.quality] ? Number(exact) : null,
        vocabulary: Number(exact), shown: Number(Boolean(chord)), shownAccuracy: chord ? Number(exact) : null,
        inversion: Number.isInteger(block.bass) ? Number(exact && chord.bass === block.bass) : null,
        bass: Number.isInteger(block.bassMidi) ? Number(bass != null && Math.round(bass.midi) === block.bassMidi) : null,
      });
    }
    return bins;
  });
}

function scoreTension(clip, frames) {
  if (!clip.tensionReference) return null;
  const [tonic, dominant, substitute] = [0, 2, 4].map((index) => {
    const block = clip.blocks[index];
    const observation = nearestBefore(frames, block.end - .15);
    return chordTension(observation?.chord, clip.tensionReference);
  });
  return { values: [tonic, dominant, substitute], ordered: [tonic, dominant, substitute].every(Number.isFinite)
    ? Number(tonic < dominant && dominant < substitute) : 0 };
}

function scoreClip(clip, samples, measure, analysisOptions) {
  const analysis = createHarmonyAnalysis(RATE, { ...analysisOptions, measure });
  const frames = [];
  const started = performance.now();
  for (let i = 0; i < samples.length; i += 2048) {
    frames.push(...analysis.push(samples.subarray(i, i + 2048), clip.cents ?? 0));
  }
  measure.record('harmony total', performance.now() - started);
  const finale = nearestBefore(frames, clip.keyAt ?? samples.length / RATE - .27);
  const chords = chordScores(clip, frames);
  const key = clip.key && finale ? Object.fromEntries(PROFILE_NAMES.map((name) => {
    const result = tonalKey(finale.keyChroma, name);
    return [name, { ...keyAgreement(clip.key, result.key), actual: result.key, expected: clip.key,
      mode: Number(Math.sign(result.mode) === (clip.key.mode === 'major' ? 1 : -1)) }];
  })) : null;
  const interval = clip.interval > 0 ? Number(finale?.intervals?.intervals[0]?.semitones === clip.interval) : null;
  const expectedChanges = clip.sampleRateAt ? clip.blocks.slice(1).map((block) => block.start) : [];
  const time = clip.sampleRateAt;
  const expectedRate = time ? harmonyChangeRate(expectedChanges, time) : null;
  const observedRate = time ? nearestBefore(frames, time + .00001)?.changeRate : null;
  return {
    id: clip.id, chords, key, interval, consonance: clip.interval !== undefined ? finale?.consonance ?? null : null,
    tension: scoreTension(clip, frames), changeRate: observedRate == null ? null : Math.abs(observedRate / expectedRate - 1),
    harmonicFrames: frames.length, pcmHops: samples.length / 1024,
  };
}

function weightedChordScore(rows, metric) {
  const values = rows.filter((row) => row[metric] !== null);
  return ratio(values.reduce((total, row) => total + row[metric] * row.duration, 0),
    values.reduce((total, row) => total + row.duration, 0));
}

function chordSegments(chords) {
  const segments = [];
  for (const { t, duration, expected, observed, cause } of chords) {
    const previous = segments.at(-1);
    const end = Number((t + duration).toFixed(3));
    if (previous?.expected === expected && previous.observed === observed && previous.cause === cause
      && Math.abs(previous.end - t) < .001) previous.end = end;
    else segments.push({ start: t, end, expected, observed, cause });
  }
  return segments;
}

function summarize(clips) {
  const bins = clips.flatMap(({ chords }) => chords);
  const keys = clips.map(({ key }) => key).filter(Boolean);
  const dyads = intervalOrder.map((interval) => clips.find(({ id }) => id === 'dyad-' + interval)?.consonance);
  let correct = 0;
  let total = 0;
  for (let i = 0; i < dyads.length; i += 1) for (let j = i + 1; j < dyads.length; j += 1) {
    if (!Number.isFinite(dyads[i]) || !Number.isFinite(dyads[j])) continue;
    total += 1;
    if (dyads[i] > dyads[j]) correct += 1;
  }
  return {
    majmin: weightedChordScore(bins, 'majmin'), sevenths: weightedChordScore(bins, 'sevenths'),
    vocabulary: weightedChordScore(bins, 'vocabulary'), inversion: weightedChordScore(bins, 'inversion'),
    shown: weightedChordScore(bins, 'shown'), shownAccuracy: weightedChordScore(bins, 'shownAccuracy'),
    bass: weightedChordScore(bins, 'bass'), interval: average(clips.map(({ interval }) => interval).filter(Number.isFinite)),
    consonance: ratio(correct, total), tension: average(clips.flatMap(({ tension }) => tension ? [tension.ordered] : [])),
    changeRate: average(clips.map(({ changeRate }) => changeRate).filter(Number.isFinite)),
    keyProfiles: Object.fromEntries(PROFILE_NAMES.map((profile) => [profile, {
      key: average(keys.map((key) => key[profile].value)), mode: average(keys.map((key) => key[profile].mode)),
    }])),
  };
}

export function runHarmonyEval({ clips = harmonyCases(RATE), conditions = [CLEAN, ...DEGRADATIONS], date = dateStamp(),
  corpus = 'generated harmony fixtures', analysisOptions = {} } = {}) {
  const costs = new Map();
  let totalHops = 0;
  const measure = (id, task) => {
    const start = performance.now();
    const value = task();
    measure.record(id, performance.now() - start);
    return value;
  };
  measure.record = (id, elapsed) => costs.set(id, (costs.get(id) ?? 0) + elapsed);
  const results = conditions.map(({ id, label, apply }) => {
    const details = clips.map((clip) => scoreClip(clip, apply(clip.samples, RATE), measure, analysisOptions));
    totalHops += details.reduce((sum, clip) => sum + clip.pcmHops, 0);
    return { id, label, metrics: summarize(details),
      details: details.map(({ chords, ...clip }) => ({ ...clip, chordSegments: chordSegments(chords) })) };
  });
  return { date, corpus, rate: RATE, defaultProfile: DEFAULT_KEY_PROFILE, results,
    microsecondsPerHop: Object.fromEntries([...costs].map(([id, ms]) => [id, 1000 * ms / totalHops])) };
}
