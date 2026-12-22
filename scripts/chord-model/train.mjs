// Fine-tune the chord model on open-features.mjs output, starting from the shipped weights, in plain JavaScript.
//   node scripts/chord-model/train.mjs <features dir> <out dir> [--from src/sound/harmony/chordModel.json]
//     [--epochs 6] [--lr 0.0001] [--distil 1] [--pull 1] [--phone 0.5] [--weights guitarset=1,aam=1] [--no-distil held] [--workers n]
// The starting model learned real pop songs that are not in this data, so three things hold it back from forgetting them:
//   distil  stay close to the starting model's answers. It hears the clean recording while the new model hears the phone
//           version of the same moment, so the new model learns to hear through the phone what it already knew
//           (not for the sources in --no-distil: there the starting model is known to be wrong)
//   pull    weight decay towards the starting weights instead of towards zero
//   weights how often each source is drawn, whatever its size, so rendered music cannot outvote recordings
// Each epoch is written to <out dir>/epoch-<n>.json (float weights). Choose one with select.mjs, on the tuning songs.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { isMainThread, Worker, workerData } from 'node:worker_threads';
import { seededNoise } from '../../src/sound/eval/synthetic.js';
import { createNet, lossAndError, softmaxRows } from './net.mjs';
import { defaultWorkers } from './pool.mjs';
import { flatten, layoutOf, unflatten } from './weights.mjs';

const SHARDS = 6; // a batch is always cut in this many parts, so the result does not depend on the number of workers
const WIDTH = 61;
const BINS = 60;
const NO_CHORD = 36;
const ADAM = { b1: 0.9, b2: 0.999, eps: 1e-8 };

/** One window ending at frame i, moved up by `shift` semitones (the bins at the edge become silent), into out. */
export function copyWindow(features, i, window, shift, out, at) {
  out.fill(0, at, at + window * WIDTH);
  for (let k = Math.max(0, window - 1 - i); k < window; k += 1) {
    const from = (i - window + 1 + k) * WIDTH;
    const to = at + k * WIDTH;
    for (let b = Math.max(0, shift); b < Math.min(BINS, BINS + shift); b += 1) out[to + b] = features[from + b - shift];
    out[to + BINS] = features[from + BINS];
  }
}

export const moveClass = (label, shift) => (label < 0 || label === NO_CHORD ? label : ((Math.floor(label / 3) + shift + 12) % 12) * 3 + label % 3);

/** Songs by source, each with its views' features and labels, in shared memory so the workers need no copies. */
export function loadSongs(index, split) {
  const shared = (path, Type) => {
    const bytes = readFileSync(path);
    const buffer = new SharedArrayBuffer(bytes.length);
    new Uint8Array(buffer).set(bytes);
    return new Type(buffer);
  };
  return index.filter((song) => song.split === split).map((song) => {
    const views = song.views.map((v) => ({ rate: v.rate, isClean: v.isClean, frames: v.frames, features: shared(`${v.base}.f32`, Float32Array), labels: shared(`${v.base}.i8`, Int8Array) }));
    return { id: song.id, source: song.source, views };
  });
}

/** Draws training windows: source by weight, then song, view and frame evenly; the teacher's window is the clean one. */
export function createSampler(songs, { weights = {}, phone = 0.5, window }) {
  const groups = Object.values(Object.groupBy(songs, (s) => s.source)).map((list) => ({ list, weight: weights[list[0].source] ?? 1 })).filter((g) => g.weight > 0);
  const totalWeight = groups.reduce((sum, g) => sum + g.weight, 0);
  return function fill(random, n, x, clean, labels, sources = []) {
    const unit = () => Math.min(0.999999, (random() + 1) / 2);
    const pick = (list) => list[Math.floor(unit() * list.length)];
    for (let s = 0; s < n; s += 1) {
      let left = unit() * totalWeight;
      const { list } = groups.find((g) => (left -= g.weight) < 0) ?? groups.at(-1);
      const song = pick(list);
      const isPhone = unit() < phone;
      const cleans = song.views.filter((v) => v.isClean);
      const phones = song.views.filter((v) => !v.isClean);
      const view = pick(isPhone && phones.length ? phones : cleans);
      const teacherView = cleans.find((v) => v.rate === view.rate);
      const i = Math.floor(unit() * Math.min(view.frames, teacherView.frames));
      const shift = Math.floor(unit() * 12) - 5;
      copyWindow(view.features, i, window, shift, x, s * window * WIDTH);
      copyWindow(teacherView.features, i, window, shift, clean, s * window * WIDTH);
      labels[s] = moveClass(view.labels[i], shift);
      sources[s] = song.source;
    }
  };
}

function shardSeed(seed, step, shard) {
  return (Math.imul(seed * 1_000_003 + step * SHARDS + shard + 1, 2654435761) >>> 0) || 1;
}

/** Gradient of one shard of one step, written into g (cleared first). Returns the loss. */
export function createShard({ layout, start, songs, batch, options }) {
  const n = Math.ceil(batch / SHARDS);
  const net = createNet(layout, n);
  const teacherNet = createNet(layout, n);
  const x = new Float32Array(n * layout.window * WIDTH);
  const clean = new Float32Array(x.length);
  const labels = new Int8Array(n);
  const probs = new Float32Array(n * net.classes);
  const teacher = new Float32Array(probs.length);
  const d = new Float32Array(probs.length);
  const sources = new Array(n);
  const distil = new Float32Array(n);
  const fill = createSampler(songs, { ...options, window: layout.window });
  return (params, g, step, shard) => {
    g.fill(0);
    fill(seededNoise(shardSeed(options.seed, step, shard)), n, x, clean, labels, sources);
    sources.forEach((source, s) => { distil[s] = options.noDistil?.includes(source) ? 0 : options.distil; });
    if (options.distil) softmaxRows(teacherNet.forward(start, clean, n), n, net.classes, teacher);
    softmaxRows(net.forward(params, x, n), n, net.classes, probs);
    const loss = lossAndError(probs, labels, teacher, n, net.classes, { distil, total: n * SHARDS }, d);
    net.backward(params, g, x, n, d);
    return loss;
  };
}

/** One AdamW step on params with decay towards `start`. */
export function adamStep(params, start, g, m, v, t, lr, pull) {
  const { b1, b2, eps } = ADAM;
  const c1 = 1 - b1 ** t;
  const c2 = 1 - b2 ** t;
  for (let i = 0; i < params.length; i += 1) {
    m[i] = b1 * m[i] + (1 - b1) * g[i];
    v[i] = b2 * v[i] + (1 - b2) * g[i] * g[i];
    params[i] -= lr * (m[i] / c1 / (Math.sqrt(v[i] / c2) + eps) + pull * (params[i] - start[i]));
  }
}

const sharedFloats = (length) => new Float32Array(new SharedArrayBuffer(length * 4));
/** Warm up over the first 5 %, then a cosine down to a twentieth. */
const rateAt = (step, steps, lr) => lr * Math.min(1, (step + 1) / Math.max(1, steps * 0.05)) * (0.05 + 0.95 * 0.5 * (1 + Math.cos(Math.PI * step / steps)));

/** Trains and calls onEpoch(doc, { epoch, loss, seconds }) after each epoch. */
export async function train(songs, doc, options, onEpoch) {
  const { epochs, lr, pull, batch, workers } = options;
  if (!songs.length) throw new Error('no training songs');
  const layout = layoutOf(doc);
  const params = sharedFloats(layout.size);
  flatten(doc, params);
  const start = sharedFloats(layout.size);
  start.set(params);
  const grads = Array.from({ length: SHARDS }, () => sharedFloats(layout.size));
  const losses = new Float64Array(new SharedArrayBuffer(SHARDS * 8));
  const control = new Int32Array(new SharedArrayBuffer(8)); // [step + 1 (−1 = stop), shards finished]
  const count = Math.min(workers, SHARDS);
  let failed = null;
  const threads = Array.from({ length: count }, (_, id) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { trainShard: { id, count, layout, start, params, grads, losses, control, songs, batch, options } } });
    worker.on('error', (error) => { failed = error; Atomics.store(control, 1, SHARDS); Atomics.notify(control, 1); });
    return worker;
  });
  const frames = songs.reduce((sum, s) => sum + s.views.filter((v) => v.isClean).reduce((n, v) => n + v.frames, 0) / 2, 0);
  const stepsPerEpoch = options.stepsPerEpoch ?? Math.max(1, Math.round(frames / batch));
  const steps = stepsPerEpoch * epochs;
  const [m, v, g] = [0, 0, 0].map(() => new Float32Array(layout.size));
  try {
    for (let epoch = 1, step = 0; epoch <= epochs; epoch += 1) {
      const began = performance.now();
      let loss = 0;
      for (let k = 0; k < stepsPerEpoch; k += 1, step += 1) {
        Atomics.store(control, 1, 0);
        Atomics.store(control, 0, step + 1);
        Atomics.notify(control, 0);
        for (let done = 0; done < SHARDS; done = Atomics.load(control, 1)) await Atomics.waitAsync(control, 1, done).value;
        if (failed) throw failed;
        g.fill(0);
        for (const part of grads) for (let i = 0; i < g.length; i += 1) g[i] += part[i];
        loss += losses.reduce((a, b) => a + b, 0);
        adamStep(params, start, g, m, v, step + 1, rateAt(step, steps, lr), pull);
      }
      const seconds = (performance.now() - began) / 1000;
      await onEpoch(unflatten(params, doc), { epoch, loss: loss / stepsPerEpoch, seconds, windows: stepsPerEpoch * SHARDS * Math.ceil(batch / SHARDS) });
    }
  } finally {
    Atomics.store(control, 0, -1);
    Atomics.notify(control, 0);
    await Promise.all(threads.map((t) => t.terminate()));
  }
}

function shardWorker({ id, count, layout, start, params, grads, losses, control, songs, batch, options }) {
  const run = createShard({ layout, start, songs, batch, options });
  for (let seen = 0; ;) {
    Atomics.wait(control, 0, seen);
    const now = Atomics.load(control, 0);
    if (now < 0) return;
    if (now === seen) continue;
    seen = now;
    for (let shard = id; shard < SHARDS; shard += count) {
      losses[shard] = run(params, grads[shard], now - 1, shard);
      Atomics.add(control, 1, 1);
      Atomics.notify(control, 1);
    }
  }
}

if (!isMainThread && workerData?.trainShard) shardWorker(workerData.trainShard);

if (isMainThread && process.argv[1]?.endsWith('train.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    from: { type: 'string', default: 'src/sound/harmony/chordModel.json' }, epochs: { type: 'string', default: '6' }, lr: { type: 'string', default: '0.0001' },
    distil: { type: 'string', default: '1' }, pull: { type: 'string', default: '1' }, phone: { type: 'string', default: '0.5' }, batch: { type: 'string', default: '510' },
    weights: { type: 'string', default: '' }, 'no-distil': { type: 'string', default: 'held' }, workers: { type: 'string' }, seed: { type: 'string', default: '7' },
  } });
  const [features, outDir] = positionals;
  if (!features || !outDir) throw new Error('usage: node scripts/chord-model/train.mjs <features dir> <out dir>');
  mkdirSync(outDir, { recursive: true });
  const songs = loadSongs(JSON.parse(readFileSync(join(features, 'index.json'), 'utf8')), 'train');
  const options = {
    epochs: Number(values.epochs), lr: Number(values.lr), distil: Number(values.distil), pull: Number(values.pull), phone: Number(values.phone), batch: Number(values.batch),
    seed: Number(values.seed), workers: Number(values.workers ?? defaultWorkers()),
    noDistil: values['no-distil'].split(','),
    weights: Object.fromEntries(values.weights.split(',').filter(Boolean).map((pair) => [pair.split('=')[0], Number(pair.split('=')[1])])),
  };
  console.log(`${songs.length} training songs`, options);
  await train(songs, JSON.parse(readFileSync(values.from, 'utf8')), options, (doc, { epoch, loss, seconds, windows }) => {
    writeFileSync(join(outDir, `epoch-${epoch}.json`), JSON.stringify(doc));
    console.log(`epoch ${epoch}: loss ${loss.toFixed(4)}  ${seconds.toFixed(1)} s, ${(windows / seconds).toFixed(0)} windows a second`);
  });
}
