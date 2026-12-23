// Precision and recall of the Listen panel's instrument list on the OpenMIC-2018 test set (data/instrument_testset/).
// Runs the same code as the app, without a browser: the last 6 s every 2 s → resample → normalizeLoudness → AST →
// pickAstScores → updateInstruments → shownInstruments. A family counts as detected if it is listed when the 10 s clip ends.
// Step 1 (GPU, a few minutes; shards can run side by side):
//   node eval/instrument_eval.mjs run --audio <folder> [--shard 1/3] [--device webgpu|cpu]
// Step 2 (instant): node eval/instrument_eval.mjs report
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { parse } from 'csv-parse/sync';
import { decodeCorpusWav } from '../scripts/lib/noteCorpus.js';
import { normalizeLoudness } from '../src/audio/loudness.js';
import { resample } from '../src/audio/resample.js';
import { familyScores, initialInstruments, INSTRUMENT_FAMILIES, shownInstruments, updateInstruments } from '../src/sound/instruments.js';
import { pickAstScores } from '../src/sound/extractors/semantic.js';

const REPO = fileURLToPath(new URL('..', import.meta.url));
const DATA = join(REPO, 'data/instrument_testset');
const REPORTS = join(REPO, 'eval/reports');
const SCORES = join(REPORTS, 'instruments_scores.json');
const MODEL_ID = 'Xenova/ast-finetuned-audioset-10-10-0.4593';
const RATE = 48000;
const AST_RATE = 16000;
const WINDOW_SECONDS = 6; // FAST_WINDOW_SECONDS in useGenreListener.js
const TICKS = [2, 4, 6, 8, 10]; // seconds into the clip

/** true / false when listeners settled it for this family, null when nobody was asked about all of its instruments. */
export function familyTruth(clip, instruments) {
  if (instruments.some((name) => clip.present.includes(name))) return true;
  return instruments.length > 0 && instruments.every((name) => clip.absent.includes(name)) ? false : null;
}

/** clips: [{ present, absent, detected: [family ids] }] → one row per family with counts, precision, recall and F1. */
export function scoreFamilies(clips, map) {
  return Object.entries(map).map(([id, instruments]) => {
    const count = { tp: 0, fp: 0, fn: 0, tn: 0, unknown: 0 };
    for (const clip of clips) {
      const truth = familyTruth(clip, instruments);
      const hit = clip.detected.includes(id);
      if (truth === null) count.unknown += hit ? 1 : 0;
      else count[truth ? (hit ? 'tp' : 'fn') : (hit ? 'fp' : 'tn')] += 1;
    }
    const { tp, fp, fn } = count;
    const precision = tp + fp ? tp / (tp + fp) : null;
    const recall = tp + fn ? tp / (tp + fn) : null;
    return { id, ...count, precision, recall, f1: tp + fn ? (2 * tp) / (2 * tp + fp + fn) : null };
  });
}

/** Families from weakest to strongest F1; families without any labelled clip are left out. */
export const weakestFirst = (rows) => rows.filter(({ f1 }) => f1 !== null).sort((a, b) => a.f1 - b.f1);

/** Chance that a clip with the family scores above one without it: .5 is guessing, 1 is perfect at some threshold. */
export function rocAuc(present, absent) {
  if (!present.length || !absent.length) return null;
  const wins = present.flatMap((p) => absent.map((a) => (p > a ? 1 : p === a ? .5 : 0)));
  return wins.reduce((sum, w) => sum + w, 0) / wins.length;
}

/** How often each family lands in the weakest three when the clips are redrawn with replacement (seeded). */
export function weakestThreeStability(clips, map, rounds = 1000) {
  let seed = 2018;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const share = {};
  for (let i = 0; i < rounds; i += 1) {
    const draw = clips.map(() => clips[Math.floor(random() * clips.length)]);
    weakestFirst(scoreFamilies(draw, map)).slice(0, 3).forEach(({ id }) => { share[id] = (share[id] ?? 0) + 1 / rounds; });
  }
  return Object.entries(share).sort((a, b) => b[1] - a[1]);
}

function readManifest() {
  const split = (text) => text.split(';').filter(Boolean);
  return parse(readFileSync(join(DATA, 'manifest.csv')), { columns: true })
    .map((row) => ({ ...row, present: split(row.present), absent: split(row.absent) }));
}

async function run({ audio, shard = '1/1', device = 'webgpu' }) {
  const [index, total] = shard.split('/').map(Number);
  const { AutoModelForAudioClassification, AutoProcessor, env } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  const dtype = device === 'webgpu' ? 'q4f16' : 'q8'; // the app's own choice for each (classifier.worker.js)
  const [processor, model] = await Promise.all([
    AutoProcessor.from_pretrained(MODEL_ID), AutoModelForAudioClassification.from_pretrained(MODEL_ID, { device, dtype }),
  ]);
  const clips = [];
  for (const clip of readManifest().filter((_, i) => i % total === index - 1)) {
    const samples = decodeCorpusWav(readFileSync(join(audio, clip.file)));
    let state = initialInstruments;
    const ever = new Set();
    const ticks = [];
    for (const t of TICKS) {
      const end = Math.min(samples.length, t * RATE);
      const recent = samples.subarray(Math.max(0, end - WINDOW_SECONDS * RATE), end);
      const { logits } = await model(await processor(normalizeLoudness(resample(recent, RATE, AST_RATE)).samples));
      const { heads } = pickAstScores(logits.data, model.config.id2label);
      state = updateInstruments(state, heads, t * 1000);
      shownInstruments(state).forEach(({ id }) => ever.add(id));
      ticks.push(Object.fromEntries(Object.entries(familyScores(heads)).map(([id, p]) => [id, Number(p.toFixed(3))])));
    }
    clips.push({
      clip_id: clip.clip_id, listed: shownInstruments(state).map(({ id }) => id), over_threshold: Object.keys(state.shown),
      ever: [...ever], smoothed: Object.fromEntries(Object.entries(state.smoothed).map(([id, p]) => [id, Number(p.toFixed(3))])), ticks,
    });
  }
  writeFileSync(join(REPORTS, `instruments_scores.${index}of${total}.json`), JSON.stringify({ model: MODEL_ID, device, dtype, clips }));
  console.log(`shard ${shard}: ${clips.length} clips`);
}

function loadScores() {
  const parts = readdirSync(REPORTS).filter((name) => /^instruments_scores\.\d+of\d+\.json$/.test(name));
  if (parts.length) { // join finished shards into one file, one clip per line so diffs stay readable
    const shards = parts.map((name) => JSON.parse(readFileSync(join(REPORTS, name), 'utf8')));
    const { clips: _, ...meta } = shards[0];
    const clips = shards.flatMap((s) => s.clips).sort((a, b) => a.clip_id.localeCompare(b.clip_id));
    writeFileSync(SCORES, `{"meta":${JSON.stringify(meta)},"clips":[\n${clips.map((c) => JSON.stringify(c)).join(',\n')}\n]}\n`);
    parts.forEach((name) => unlinkSync(join(REPORTS, name)));
  }
  if (!existsSync(SCORES)) throw new Error('No scores yet: run the "run" step first');
  return JSON.parse(readFileSync(SCORES, 'utf8'));
}

const pct = (value) => (value === null ? 'n/a' : `${Math.round(value * 100)}%`);

function report() {
  const { families: map } = JSON.parse(readFileSync(join(DATA, 'openmic_map.json'), 'utf8'));
  const { meta, clips: scored } = loadScores();
  const manifest = new Map(readManifest().map((clip) => [clip.clip_id, clip]));
  if (scored.length !== manifest.size) throw new Error(`${scored.length} scored clips, ${manifest.size} in the manifest`);
  const withDetected = (key) => scored.map((s) => ({ ...manifest.get(s.clip_id), ...s, detected: s[key] }));
  const clips = withDetected('listed');
  const rows = scoreFamilies(clips, map);
  const ever = scoreFamilies(withDetected('ever'), map);
  const noCap = scoreFamilies(withDetected('over_threshold'), map);

  console.log(`${clips.length} clips, ${meta.device} ${meta.dtype}\n`);
  console.log('| Family | OpenMIC instruments | Present / absent clips | TP | FP | FN | Precision | Recall | F1 | Listed on unlabelled clips |\n|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) console.log(`| ${r.id} | ${map[r.id].join(', ') || 'none'} | ${r.tp + r.fn} / ${r.fp + r.tn} | ${r.tp} | ${r.fp} | ${r.fn} | ${pct(r.precision)} | ${pct(r.recall)} | ${r.f1?.toFixed(2) ?? 'n/a'} | ${r.unknown} |`);
  console.log(`\nWeakest first: ${weakestFirst(rows).map((r) => `${r.id} ${r.f1.toFixed(2)}`).join(', ')}`);
  console.log(`In the weakest three when clips are redrawn: ${weakestThreeStability(clips, map).map(([id, p]) => `${id} ${pct(p)}`).join(', ')}`);
  console.log(`Ranking quality of the smoothed score (ROC-AUC): ${rows.filter((r) => r.f1 !== null).map(({ id }) => {
    const side = (truth) => clips.filter((c) => familyTruth(c, map[id]) === truth).map((c) => c.smoothed[id]);
    return `${id} ${rocAuc(side(true), side(false))?.toFixed(2)}`;
  }).join(', ')}`);
  for (const [name, list] of [['Listed at any moment', ever], ['Without the 4-slot limit', noCap]]) {
    console.log(`${name}: ${list.filter((r) => r.f1 !== null).map((r) => `${r.id} P ${pct(r.precision)} R ${pct(r.recall)} F1 ${r.f1.toFixed(2)}`).join('; ')}`);
  }
  console.log('\nRecall per OpenMIC instrument, median smoothed family score when present, and what was listed on the misses:');
  for (const [family, instruments] of Object.entries(map)) for (const name of instruments) {
    const present = clips.filter((c) => c.present.includes(name));
    const misses = present.filter((c) => !c.detected.includes(family));
    const instead = {};
    misses.flatMap((c) => (c.detected.length ? c.detected : ['nothing'])).forEach((id) => { instead[id] = (instead[id] ?? 0) + 1; });
    const scores = present.map((c) => c.smoothed[family]).sort((a, b) => a - b);
    console.log(`${name} (${family}): ${present.length - misses.length}/${present.length}, median ${scores[scores.length >> 1]}, misses ${JSON.stringify(instead)}`);
  }
  console.log('\nFalse alarms (family: clip, score, what listeners confirmed):');
  for (const { id } of INSTRUMENT_FAMILIES) for (const c of clips) {
    if (c.detected.includes(id) && familyTruth(c, map[id]) === false) console.log(`${id}: ${c.clip_id} ${c.smoothed[id]} present=[${c.present}]`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { audio: { type: 'string' }, shard: { type: 'string' }, device: { type: 'string' } } });
  if (positionals[0] === 'run' && values.audio) await run(values);
  else if (positionals[0] === 'report') report();
  else throw new Error('Usage: instrument_eval.mjs run --audio <folder> [--shard i/n] [--device webgpu|cpu] | report');
}
