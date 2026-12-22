// Compare chord models on held-out songs exactly as the app hears them: the live tracker at a microphone's rate and
// the Learn tab's file chart, clean and through cheap phones, song by song, with a paired bootstrap interval.
//   node scripts/chord-model/compare.mjs <songs.json> <candidate.json> [more candidates] [--split test]
//     [--conditions clean,cheap-phone,other-phone] [--modes live,file] [--source guitarset] [--json out.json] [--workers n]
// Each candidate is compared with the shipped model. The shipped file is only read.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread } from 'node:worker_threads';
import { createHarmonyTracker } from '../../src/harmony/tracker.js';
import { chartFromEvents, trackFile } from '../../src/learn/chart.js';
import { decode } from '../chord-features.mjs';
import { TEST_CONDITIONS } from './augment.mjs';
import { defaultWorkers, runPool } from './pool.mjs';
import { pairedBootstrap } from './stats.mjs';

export const SHIPPED = 'src/sound/harmony/chordModel.json';
const RATE = Object.freeze({ live: 48000, file: 22050 });
const CHUNK = 2048;
const STEP = 0.1;

/** The class of a chord the app shows (the shape of tracker.js trackerChord and chart.js segments). */
export const shownClass = (chord) => (chord ? chord.root * 3 + (chord.kind === 'dim' ? 2 : chord.quality === 'minor' ? 1 : 0) : -1);

/** What is on screen over time as [start, end, class]: each reading lasts until the next one. */
export function liveSpans(samples, rate, learned) {
  const tracker = createHarmonyTracker({ sampleRate: rate, learned });
  const events = [];
  for (let at = 0; at < samples.length; at += CHUNK) {
    for (const event of tracker.push(samples.subarray(at, at + CHUNK))) if (event.type === 'chord') events.push({ time: event.time, shown: event.chord?.isClear ? shownClass(event.chord) : -1 });
  }
  return events.map(({ time, shown }, i) => [time, events[i + 1]?.time ?? samples.length / rate, shown]);
}

export const fileSpans = (samples, rate, learned) =>
  chartFromEvents(trackFile(samples, rate, { learned })).segments.map((s) => [s.start, s.end, shownClass(s)]);

/** Share of the labelled chord time (major, minor, diminished) on which the right chord is shown. */
export function chordTimeRight(spans, segments) {
  let right = 0;
  let total = 0;
  let i = 0;
  for (const [start, end, label] of segments) {
    if (label < 0 || label >= 36) continue;
    for (let t = start + STEP / 2; t < end; t += STEP) {
      while (i > 0 && spans[i]?.[0] > t) i -= 1;
      while (i + 1 < spans.length && spans[i + 1][0] <= t) i += 1;
      total += 1;
      if (spans[i] && spans[i][0] <= t && t < spans[i][1] && spans[i][2] === label) right += 1;
    }
  }
  return total ? right / total : null;
}

const loaded = new Map();
const model = (path) => { if (!loaded.has(path)) loaded.set(path, JSON.parse(readFileSync(path, 'utf8'))); return loaded.get(path); };

export function runTask({ song, condition, mode, models }) {
  const rate = RATE[mode];
  const samples = TEST_CONDITIONS[condition](decode(song.audio, rate), rate);
  const read = mode === 'live' ? liveSpans : fileSpans;
  return { id: song.id, source: song.source, cluster: song.cluster, condition, mode, scores: models.map((path) => chordTimeRight(read(samples, rate, model(path)), song.segments)) };
}

/** Rows of { source, condition, mode, candidate, songs, clusters, a (shipped), b, difference, low, high }. */
export function summarize(results, candidates) {
  return Object.values(Object.groupBy(results, (r) => `${r.source}|${r.condition}|${r.mode}`)).flatMap((group) => candidates.map((candidate, k) => {
    const rows = group.filter((r) => r.scores[0] !== null).map((r) => ({ a: r.scores[0], b: r.scores[k + 1], cluster: r.cluster }));
    const { source, condition, mode } = group[0];
    return { source, condition, mode, candidate, ...pairedBootstrap(rows) };
  }));
}

export async function compare(songs, candidates, { conditions, modes, workers = defaultWorkers(), onResult } = {}) {
  const models = [SHIPPED, ...candidates];
  const tasks = songs.flatMap((song) => conditions.flatMap((condition) => modes.map((mode) => ({ song, condition, mode, models }))));
  return runPool(import.meta.url, tasks, { workers, onResult });
}

if (isMainThread && process.argv[1]?.endsWith('compare.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    split: { type: 'string', default: 'test' }, conditions: { type: 'string', default: 'clean,cheap-phone,other-phone' }, modes: { type: 'string', default: 'live,file' },
    source: { type: 'string' }, json: { type: 'string' }, workers: { type: 'string' } } });
  const [list, ...candidates] = positionals;
  const songs = JSON.parse(readFileSync(list, 'utf8')).filter((s) => s.split === values.split && (!values.source || s.source === values.source));
  if (!songs.length || !candidates.length) throw new Error('usage: node scripts/chord-model/compare.mjs <songs.json> <candidate.json> (and at least one song in the split)');
  const results = await compare(songs, candidates, { conditions: values.conditions.split(','), modes: values.modes.split(','), workers: Number(values.workers ?? defaultWorkers()),
    onResult: (r, n, all) => { if (n % 20 === 0) console.error(`${n}/${all}`); } });
  const summary = summarize(results, candidates);
  const points = (x) => (100 * x).toFixed(1);
  console.log('| Set | Condition | Mode | Model | Songs | Shipped | Candidate | Difference (95 % interval) |\n|---|---|---|---|---:|---:|---:|---|');
  for (const r of summary) {
    console.log(`| ${r.source} | ${r.condition} | ${r.mode} | ${basename(r.candidate, '.json')} | ${r.songs} | ${points(r.a)}% | ${points(r.b)}% | ${r.difference >= 0 ? '+' : ''}${points(r.difference)} (${points(r.low)} to ${points(r.high)}) |`);
  }
  if (values.json) writeFileSync(values.json, JSON.stringify({ split: values.split, candidates, summary, results }, null, 1));
}
