import { mkdirSync, mkdtempSync, readFileSync, rmSync, truncateSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import AdmZip from 'adm-zip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { phoneSettings, randomPhone, TEST_CONDITIONS } from '../scripts/chord-model/augment.mjs';
import { chordTimeRight, summarize } from '../scripts/chord-model/compare.mjs';
import { OPEN_FILES, save } from '../scripts/chord-model/fetch-open.mjs';
import { settled } from '../scripts/chord-model/held-triads.mjs';
import { createNet, lossAndError, softmaxRows } from '../scripts/chord-model/net.mjs';
import { frameLabels, inputFeatures } from '../scripts/chord-model/open-features.mjs';
import { arffSegments, checkSongs, csvSegments, GUITARSET_SPLIT, performedChords, rwcPop, splitByName, winterreise } from '../scripts/chord-model/open-sets.mjs';
import { packModel } from '../scripts/chord-model/pack-model.mjs';
import { bestCandidate } from '../scripts/chord-model/select.mjs';
import { isClearGain, isNoWorse, pairedBootstrap } from '../scripts/chord-model/stats.mjs';
import { adamStep, copyWindow, createShard, moveClass } from '../scripts/chord-model/train.mjs';
import { harteOf, trialSongs } from '../scripts/chord-model/trial-set.mjs';
import { blend, flatten, layoutOf, unflatten, unpackModel } from '../scripts/chord-model/weights.mjs';
import { safeTarget, unpack, zipEntries } from '../scripts/chord-model/zip-stream.mjs';
import { seededNoise } from '../src/sound/eval/synthetic.js';
import { createChordModel } from '../src/sound/harmony/chordModel.js';
import SHIPPED from '../src/sound/harmony/chordModel.json' with { type: 'json' };
import { classOf } from '../scripts/chord-model/labels.mjs';
import { tones } from './fixtures/synth.js';

let dir;
beforeAll(() => { dir = mkdtempSync(join(tmpdir(), 'chord-training-')); });
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const randomFeatures = (frames, seed) => { const random = seededNoise(seed); return Float32Array.from({ length: frames * 61 }, () => (random() + 1) / 2); };

describe('weights', () => {
  it('unpacks and packs the shipped model back to the same file', () => {
    expect(JSON.stringify({ ...packModel(unpackModel(SHIPPED)), version: SHIPPED.version })).toBe(JSON.stringify(SHIPPED));
  });

  it('flattens, restores and blends', () => {
    const flat = flatten(SHIPPED);
    expect(flat).toHaveLength(layoutOf(SHIPPED).size);
    expect(flatten(unflatten(flat, SHIPPED))).toEqual(flat);
    const other = unflatten(flat.map((v) => v + 1), SHIPPED);
    expect(flatten(blend(SHIPPED, other, 0))).toEqual(flat);
    expect(flatten(blend(SHIPPED, other, 0.5))[10]).toBeCloseTo(flat[10] + 0.5, 5);
  });
});

describe('training network', () => {
  it('gives the same answers as the app, from the first frame on', () => {
    const features = randomFeatures(20, 5);
    const app = createChordModel(SHIPPED);
    const layout = layoutOf(SHIPPED);
    const net = createNet(layout, 20);
    const x = new Float32Array(20 * 12 * 61);
    for (let i = 0; i < 20; i += 1) copyWindow(features, i, 12, 0, x, i * 12 * 61);
    const probs = softmaxRows(net.forward(flatten(SHIPPED), x, 20), 20, 37, new Float32Array(20 * 37));
    for (let i = 0; i < 20; i += 1) {
      const expected = app.push(features.subarray(i * 61, (i + 1) * 61));
      for (let c = 0; c < 37; c += 1) expect(probs[i * 37 + c]).toBeCloseTo(expected[c], 4);
    }
  });

  it('computes the true gradient of label and distillation loss', () => {
    const random = seededNoise(11);
    const matrix = (rows, cols) => ({ w: Array.from({ length: rows }, () => Array.from({ length: cols }, () => random() * 0.5)), b: Array.from({ length: rows }, () => random() * 0.1) });
    const doc = { window: 2, layers: [matrix(5, 3), matrix(6, 10), matrix(4, 6), matrix(4, 4)] };
    const layout = layoutOf(doc);
    const params = Float64Array.from(flatten(doc));
    const x = Float32Array.from({ length: 3 * 2 * 3 }, () => random());
    const teacher = softmaxRows(Float32Array.from({ length: 12 }, () => random()), 3, 4, new Float32Array(12));
    const run = (g) => {
      const net = createNet(layout, 3);
      const probs = softmaxRows(net.forward(params, x, 3), 3, 4, new Float32Array(12));
      const d = new Float32Array(12);
      const loss = lossAndError(probs, [2, -1, 0], teacher, 3, 4, { distil: [0.7, 0.7, 0], total: 3 }, d);
      if (g) net.backward(params, g, x, 3, d);
      return loss;
    };
    const g = new Float64Array(layout.size);
    run(g);
    for (let i = 0; i < layout.size; i += 7) {
      const kept = params[i];
      params[i] = kept + 1e-3; const up = run();
      params[i] = kept - 1e-3; const down = run();
      params[i] = kept;
      expect(g[i]).toBeCloseTo((up - down) / 2e-3, 3);
    }
  });

  it('stays at the shipped model with a zero rate and learns a tiny set with a normal one', () => {
    const features = randomFeatures(12, 3);
    const labels = Int8Array.from({ length: 12 }, (_, i) => (i * 5) % 36);
    const songs = [{ id: 'a', source: 'x', views: [{ rate: 48000, isClean: true, frames: 12, features, labels }] }];
    const layout = layoutOf(SHIPPED);
    const start = flatten(SHIPPED);
    const steps = (lr, count) => {
      const params = start.slice();
      const [g, m, v] = [0, 0, 0].map(() => new Float32Array(layout.size));
      const shard = createShard({ layout, start, songs, batch: 96, options: { distil: 0, seed: 1, phone: 0 } });
      const losses = [];
      for (let t = 1; t <= count; t += 1) { losses.push(shard(params, g, t, 0)); adamStep(params, start, g, m, v, t, lr, 0); }
      return { params, losses };
    };
    expect(steps(0, 2).params).toEqual(start);
    const { losses } = steps(1e-3, 60);
    expect(losses.at(-1)).toBeLessThan(losses[0] / 2);
  });

  it('moves notes and labels by the same number of semitones', () => {
    const features = new Float32Array(61);
    features[24] = 1; features[60] = 0.5;
    const out = new Float32Array(61);
    copyWindow(features, 0, 1, 3, out, 0);
    expect([out[27], out[24], out[60]]).toEqual([1, 0, 0.5]);
    copyWindow(features, 0, 1, -5, out, 0);
    expect([out[19], out[60]]).toEqual([1, 0.5]);
    expect(moveClass(28, 3)).toBe(1); // A minor → C minor
    expect(moveClass(0, -5)).toBe(21); // C → G
    expect([moveClass(36, 4), moveClass(-1, 4)]).toEqual([36, -1]);
  });
});

describe('features and phones', () => {
  it('labels frames by the middle of their window', () => {
    expect([...frameLabels([0.1, 1.1, 1.2, 2.2], [[0, 1, 5], [1, 2, 8]])]).toEqual([-1, 5, 8, -1]);
  });

  it('keeps the exact test phone out of training, and random phones repeatable and different', () => {
    const samples = tones([57, 60, 64], 0.5, 22050);
    expect(randomPhone(samples, 22050, 4)).toEqual(randomPhone(samples, 22050, 4));
    expect(randomPhone(samples, 22050, 4)).not.toEqual(randomPhone(samples, 22050, 5));
    for (let seed = 0; seed < 200; seed += 1) {
      const { roomSeed, noiseSeed } = phoneSettings(seed);
      expect([29, 41, 83, 97]).not.toContain(roomSeed);
      expect([29, 41, 83, 97]).not.toContain(noiseSeed);
    }
    expect(Object.keys(TEST_CONDITIONS)).toEqual(['clean', 'cheap-phone', 'other-phone']);
  });

  it('takes one 61-value row per tenth of a second', () => {
    const { times, features } = inputFeatures(tones([57], 1, 48000), 48000);
    expect(features).toHaveLength(times.length * 61);
    expect(times[1] - times[0]).toBeCloseTo(0.1, 3);
  });
});

describe('open sets', () => {
  it('reads each label format', () => {
    expect(csvSegments('"start";"end";"shorthand"\n0.5;2;"D:min"\n2;3;"A:7"')).toEqual([[0.5, 2, 7], [2, 3, 27]]);
    expect(csvSegments('t_start;t_end;chord\n0.0;0.1;N\n0.1;1.8;Ab:min\n1.8;9;Gb:maj6')).toEqual([[0, 0.1, 36], [0.1, 1.8, 25], [1.8, 9, 18]]);
    expect(() => csvSegments('a;b\n1;2')).toThrow(/without/);
    const arff = "@RELATION x\n@ATTRIBUTE 'Start time in seconds' NUMERIC\n@ATTRIBUTE 'Bar count' NUMERIC\n@ATTRIBUTE 'Chord name' STRING\n@DATA\n0.0,1,'Cmaj'\n0.5,1,'A#min'\n1.0,2,'N'";
    expect(arffSegments(arff)).toEqual([[0, 0.5, 0], [0.5, 1, 31]]);
    const chord = (value) => ({ namespace: 'chord', data: [{ time: 0, duration: 1, value }] });
    expect(performedChords({ annotations: [chord('C:maj'), chord('A:min/1')] })).toEqual([[0, 1, 28]]);
  });

  it('never trains on the player of the real chord test clips', () => {
    const clips = JSON.parse(readFileSync('data/chord_testset/real_charts.json', 'utf8'));
    for (const { source } of clips) expect(GUITARSET_SPLIT[/GuitarSet (\d\d)_/.exec(source)[1]]).toBe('test');
  });

  it('refuses a song in two splits, unreadable labels and missing minors', () => {
    const song = (id, split, segments, cluster = id) => ({ id, source: 's', split, cluster, segments });
    const good = [[0, 1, 0], [1, 2, 1]];
    expect(checkSongs([song('a', 'train', good), song('b', 'test', good)]).counts.s).toEqual({ train: 1, tune: 0, test: 1 });
    expect(() => checkSongs([song('a', 'train', good, 'c'), song('b', 'test', good, 'c')])).toThrow(/two splits/);
    expect(() => checkSongs([song('a', 'train', [[0, 1, 0], [1, 2, 1], [2, 9, -1]])])).toThrow(/no usable label/);
    expect(() => checkSongs([song('a', 'train', [[0, 1, 0]])])).toThrow(/no minor/);
  });

  it('writes practice chords the labels can read', () => {
    expect([harteOf('Am7'), harteOf('F#m'), harteOf('C'), harteOf('Esus4')]).toEqual(['A:min7', 'F#:min', 'C:maj', 'E:sus4']);
    const songs = trialSongs(20, JSON.parse(readFileSync('data/chord_testset/charts.json', 'utf8')));
    const classes = songs.flatMap((s) => s.chords.map(({ label }) => classOf(label)));
    expect(classes.filter((c) => c % 3 === 1).length).toBeGreaterThan(40);
    expect(new Set(songs.map((s) => s.seed)).size).toBe(songs.length);
  });
});

describe('unpacking', () => {
  const archive = () => {
    const zip = new AdmZip();
    zip.addFile('a/one.csv', Buffer.from('start;end\n'.repeat(500)));
    zip.addFile('two.exe', Buffer.from('MZ'));
    zip.addFile('three.wav', Buffer.from(Uint8Array.from({ length: 5000 }, (_, i) => (i * 7919) % 251)));
    return zip;
  };

  it('writes data files only, and refuses a folder in use', () => {
    const path = join(dir, 'whole.zip');
    archive().writeZip(path);
    expect(unpack(path, join(dir, 'whole'))).toEqual({ written: 2, skipped: 1 });
    expect(readFileSync(join(dir, 'whole/a/one.csv'), 'utf8')).toHaveLength(5000);
    expect(existsSync(join(dir, 'whole/two.exe'))).toBe(false);
    expect(() => unpack(path, join(dir, 'whole'))).toThrow(/not empty/);
  });

  it('reads the complete files of an archive that was cut off', () => {
    const path = join(dir, 'cut.zip');
    archive().writeZip(path);
    const names = [...zipEntries(path)].map((e) => e.name);
    truncateSync(path, statSync(path).size - 1000);
    const cut = [...zipEntries(path)];
    expect(cut.length).toBeLessThan(names.length + 1);
    expect(cut.map((e) => e.name)).toEqual(names.slice(0, cut.length));
    for (const entry of cut) entry.data();
  });

  it('never leaves its folder', () => {
    for (const name of ['../x.wav', 'a/../../x.wav', '/x.wav', 'C:/x.wav', '..\\x.wav', 'x.js', 'x.wav/', 'x.wav:y.wav']) expect(safeTarget(dir, name)).toBeNull();
    expect(safeTarget(dir, 'a/x.wav')).toBe(join(dir, 'a', 'x.wav'));
  });
});

describe('downloads', () => {
  it('stops at the agreed size', async () => {
    const got = await save(Readable.from([Buffer.alloc(600), Buffer.alloc(600), Buffer.alloc(600)]), join(dir, 'part.zip'), 1000);
    expect(got.bytes).toBe(1000);
    expect(statSync(join(dir, 'part.zip')).size).toBe(1000);
  });

  it('takes files from Zenodo only, with a checksum unless cut short', () => {
    for (const f of OPEN_FILES) {
      expect(f.url).toMatch(/^https:\/\/zenodo\.org\/records\/\d+\/files\//);
      expect(Boolean(f.md5 || f.stopAt)).toBe(true);
    }
  });
});

describe('comparison', () => {
  it('scores the share of labelled chord time that is right', () => {
    expect(chordTimeRight([[0, 1, 0], [1, 2, 21]], [[0, 2, 0], [2, 3, 36]])).toBeCloseTo(0.5);
    expect(chordTimeRight([], [[0, 1, 0]])).toBe(0);
    expect(chordTimeRight([[0, 1, 0]], [[0, 1, 36]])).toBeNull();
  });

  it('gives an interval over whole clusters', () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ a: 0.5, b: 0.52 + 0.01 * (i % 3), cluster: `c${i >> 1}` }));
    const r = pairedBootstrap(rows, { rounds: 500 });
    expect(r).toMatchObject({ songs: 40, clusters: 20 });
    expect(r.low).toBeLessThanOrEqual(r.difference);
    expect(r.high).toBeGreaterThanOrEqual(r.difference);
    expect(isClearGain(r) && isNoWorse(r)).toBe(true);
    expect(isNoWorse({ difference: 0.001, low: -0.02 })).toBe(false);
    expect(pairedBootstrap([])).toBeNull();
  });

  it('keeps the shipped model when nothing gains on the tuning songs', () => {
    const row = (candidate, a, b) => ({ source: 's', condition: 'clean', mode: 'live', candidate, difference: b - a });
    expect(bestCandidate([row('x', 0.8, 0.79), row('y', 0.8, 0.8)]).best).toBeNull();
    expect(bestCandidate([row('x', 0.8, 0.82), row('y', 0.8, 0.81)]).best.candidate).toBe('x');
    const results = [{ source: 's', condition: 'clean', mode: 'live', cluster: 'a', scores: [0.5, 0.6] }];
    expect(summarize(results, ['x'])[0]).toMatchObject({ candidate: 'x', songs: 1, a: 0.5, b: 0.6 });
  });

  it('reads a held chord by what shows longest at the end', () => {
    expect(settled([[0, 1.6, 5], [1.6, 2.5, 28], [2.5, 3, 5]])).toBe(28);
  });
});

describe('Winterreise', () => {
  it('gives a pop recording the split of its own chart, whatever its number', () => {
    const root = join(dir, 'rwc');
    mkdirSync(root, { recursive: true });
    const table = (chords) => `t_start;t_end;chord\n${chords.map((c, i) => `${i};${i + 1};${c}`).join('\n')}`;
    const chart = (id, split, classes) => ({ id, split, segments: classes.map((c, i) => [i, i + 1, c]) });
    writeFileSync(join(root, 'RWC_P001.csv'), table(['C:maj', 'A:min', 'F:maj', 'G:maj', 'C:maj']));
    writeFileSync(join(root, 'RWC_P002.csv'), table(['D:maj', 'B:min', 'E:min', 'A:7', 'D:maj']));
    for (const name of ['RWC_P001.wav', 'RWC_P002.wav']) writeFileSync(join(root, name), '');
    const seen = chart('rwc-pop_1', 'train', [0, 28, 15, 21, 0]);
    const unseen = chart('rwc-pop_0', 'test', [6, 34, 13, 27, 6]);
    expect(rwcPop(root, [seen, unseen]).map(({ id, split }) => [id, split])).toEqual([['rwcpop_001', 'train'], ['rwcpop_002', 'test']]);
    expect(() => rwcPop(root, [unseen])).toThrow(/may have been in training/);
  });

  it('ignores the same-named files of other versions, and never trains on the singer whose licence forbids changes', () => {
    const root = join(dir, 'winterreise');
    const put = (path, text) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    const table = (end) => `start;end;shorthand\n0;${end};"C:min"`;
    const songs = Array.from({ length: 24 }, (_, i) => `Schubert_D911-${String(i + 1).padStart(2, '0')}`);
    for (const song of songs) {
      for (const singer of ['HU33', 'SC06']) {
        put(`01_RawData/audio_wav/${song}_${singer}.wav`, '');
        put(`02_Annotations/ann_audio_chord/${song}_${singer}.csv`, table(5));
      }
      put(`03_ExtraMaterial/HU33_original/audio_wav/${song}_HU33.wav`, '');
      put(`03_ExtraMaterial/HU33_original/ann_audio_chord/${song}_HU33.csv`, table(3));
    }
    const read = winterreise(root);
    expect(read.filter((s) => s.id.endsWith('HU33'))).toHaveLength(24);
    expect(read.every((s) => s.segments[0][1] === 5 && s.audio.includes('01_RawData'))).toBe(true);
    const other = read.filter((s) => s.id.endsWith('SC06'));
    expect(other.every((s) => s.split === 'test')).toBe(true);
    expect(other).toHaveLength(songs.filter((s) => splitByName(s) === 'test').length);
  });
});
