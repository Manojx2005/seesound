// The model's input features for the songs of open-sets.mjs, clean and through random phones.
//   node scripts/chord-model/open-features.mjs <songs.json> <out dir> [--phones 2] [--workers n]
// Training needs both rates the app hears: 48000 Hz (microphone) and 22050 Hz (opened files) are analysed at 12000 and
// 11025 Hz, so the features differ a little. Every view is <out>/<id>@<rate>-<name>.json|.f32|.i8 (labels per frame).
// The test split is never written here: it is only heard by compare.mjs, through the app's own tracker.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread } from 'node:worker_threads';
import { createHarmonyAnalysis } from '../../src/sound/harmony/analysis.js';
import { decode } from '../chord-features.mjs';
import { randomPhone } from './augment.mjs';
import { IGNORE } from './labels.mjs';
import { defaultWorkers, runPool } from './pool.mjs';

export const RATES = Object.freeze([48000, 22050]);
export const WIDTH = 61;
const CENTRE_LAG = 0.12; // a frame's analysis window ends at its time; its middle is this much earlier (train.py)
const CHUNK = 4096;

/** { times, features } of mono samples; no chord model runs, only its input is taken. */
export function inputFeatures(samples, rate) {
  const analysis = createHarmonyAnalysis(rate, { learned: null });
  const frames = [];
  for (let at = 0; at < samples.length; at += CHUNK) {
    for (const { time, pitchSpectrum } of analysis.push(samples.subarray(at, at + CHUNK))) frames.push({ time, pitchSpectrum });
  }
  const features = new Float32Array(frames.length * WIDTH);
  frames.forEach(({ pitchSpectrum }, i) => features.set(pitchSpectrum, i * WIDTH));
  return { times: frames.map(({ time }) => time), features };
}

/** Class of each frame from timed segments, IGNORE outside them. */
export function frameLabels(times, segments, lag = CENTRE_LAG) {
  const sorted = [...segments].sort((a, b) => a[0] - b[0]);
  let i = 0;
  return Int8Array.from(times, (time) => {
    const t = time - lag;
    while (i + 1 < sorted.length && sorted[i + 1][0] <= t) i += 1;
    const hit = sorted[i];
    return hit && t >= hit[0] && t < hit[1] ? hit[2] : IGNORE;
  });
}

export function runTask({ song, outDir, phones }) {
  const views = [];
  for (const rate of RATES) {
    let samples = null;
    for (let p = 0; p <= phones; p += 1) {
      const view = `${rate}-${p === 0 ? 'clean' : `phone${p}`}`;
      const base = join(outDir, `${song.id}@${view}`);
      if (!existsSync(`${base}.json`)) {
        samples ??= decode(song.audio, rate);
        const seed = createHash('sha1').update(`${song.id} ${view}`).digest().readUInt32LE(0) % 1_000_000;
        const { times, features } = inputFeatures(p === 0 ? samples : randomPhone(samples, rate, seed), rate);
        writeFileSync(`${base}.f32`, Buffer.from(features.buffer));
        writeFileSync(`${base}.i8`, Buffer.from(frameLabels(times, song.segments).buffer));
        writeFileSync(`${base}.json`, JSON.stringify({ frames: times.length })); // last: marks the view complete
      }
      views.push({ rate, isClean: p === 0, base, frames: JSON.parse(readFileSync(`${base}.json`, 'utf8')).frames });
    }
  }
  return { id: song.id, source: song.source, split: song.split, views };
}

if (isMainThread && process.argv[1]?.endsWith('open-features.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { phones: { type: 'string', default: '2' }, workers: { type: 'string' } } });
  const [list, outDir] = positionals;
  mkdirSync(outDir, { recursive: true });
  const songs = JSON.parse(readFileSync(list, 'utf8')).filter((song) => song.split !== 'test');
  const started = performance.now();
  const index = await runPool(import.meta.url, songs.map((song) => ({ song, outDir, phones: Number(values.phones) })), {
    workers: Number(values.workers ?? defaultWorkers()), onResult: (r, n, all) => { if (n % 10 === 0 || n === all) console.log(`${n}/${all}`); } });
  writeFileSync(join(outDir, 'index.json'), JSON.stringify(index));
  console.log(`${index.length} songs in ${((performance.now() - started) / 1000).toFixed(0)} s`);
}
