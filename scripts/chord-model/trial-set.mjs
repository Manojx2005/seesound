// Rendered songs. By default a small practice set that proves the training pipeline end to end without any recordings:
// the hand-written clips of data/chord_testset/charts.json and common progressions; its scores say nothing about real
// music. With --choco (fetch-open.mjs), 40 s of each ChoCo chart instead, in the splits of npm run eval:songs.
//   node scripts/chord-model/trial-set.mjs <out dir> [--songs 60] [--held 12] [--choco <dir>]
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { renderSong } from '../../src/sound/eval/songRender.js';
import { midiHz, seededNoise } from '../../src/sound/eval/synthetic.js';
import { parseJams } from '../progressions/international.js';
import { BENCH_SOURCES, benchSong, splitOf } from '../lib/songBench.js';
import { classOf } from './labels.mjs';
import { checkSongs, splitByName } from './open-sets.mjs';

const RATE = 48000;
const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const PROGRESSIONS = ['0:maj 7:maj 9:min 5:maj', '9:min 5:maj 0:maj 7:maj', '2:min7 7:7 0:maj7 9:min7', '0:min 8:maj 3:maj 10:maj', '0:min 5:min 7:7 0:min',
  '5:maj 7:maj 4:min7 9:min', '0:maj 4:min 5:maj 5:min', '0:maj 5:maj 7:7 5:maj', '9:min 7:maj 5:maj 4:maj', '0:maj 11:dim 9:min 2:min'];

/** "Am7", "F#dim", "Dsus2" → Harte ("A:min7"), which the renderer and the labels read. */
export function harteOf(symbol) {
  const [, root, rest] = /^([A-G][#b]?)(.*)$/.exec(symbol);
  const quality = { '': 'maj', m: 'min', m7: 'min7', m7b5: 'hdim7' }[rest] ?? rest;
  return `${root}:${quality}`;
}

const seedOf = (id) => createHash('sha1').update(id).digest().readUInt32LE(4);

export function trialSongs(count, charts) {
  const written = charts.map(({ id, bpm, chart }) => ({ id: `chart_${id}`, beat: 60 / bpm, chords: chart.map(({ chord, start, end }) => ({ start, end, label: harteOf(chord) })) }));
  const made = Array.from({ length: count }, (_, n) => {
    const id = `made_${n}`;
    const random = seededNoise(seedOf(id));
    const unit = () => (random() + 1) / 2;
    const beat = 60 / (70 + 70 * unit());
    const steps = PROGRESSIONS[n % PROGRESSIONS.length].split(' ');
    const key = Math.floor(unit() * 12);
    const chords = [];
    for (let t = 0, k = 0; t < 30; t += 4 * beat, k += 1) {
      const [degree, quality] = steps[k % steps.length].split(':');
      chords.push({ start: t, end: t + 4 * beat, label: `${ROOTS[(Number(degree) + key) % 12]}:${quality}` });
    }
    return { id, beat, chords };
  });
  return [...written, ...made].map((song) => ({ ...song, seed: seedOf(song.id) }));
}

/**
 * Held triads in random voicings and tones, one after another: what a person plays to try the app. Every one of the 24
 * chords once per song. No voicing of held-triads.mjs is used on purpose, but simple ones can coincide.
 */
export function heldSong(n, rate) {
  const id = `held_${n}`;
  const random = seededNoise(seedOf(id));
  const unit = () => Math.min(0.999999, (random() + 1) / 2);
  const order = Array.from({ length: 24 }, (_, c) => ({ c, at: unit() })).sort((a, b) => a.at - b.at).map(({ c }) => c);
  const seconds = 2.2;
  const out = new Float32Array(Math.round(24 * seconds * rate));
  const segments = order.map((c, k) => {
    const root = c >> 1;
    const steps = [0, c % 2 ? 3 : 4, 7];
    const base = 40 + ((root - 40 % 12 + 12) % 12) + (unit() < 0.5 ? 12 : 0); // E2 upwards, as on a guitar
    const turned = Math.floor(unit() * 3);
    const notes = [...steps.map((s, i) => base + 12 + s + (i < turned ? 12 : 0)), ...(unit() < 0.7 ? [base] : []), ...(unit() < 0.3 ? [base + 24] : [])];
    const roll = 0.8 * unit(); // from nearly pure tones to bright ones
    const from = Math.round(k * seconds * rate);
    const to = Math.round((k + 1) * seconds * rate);
    const decay = 0.6 + 4 * unit();
    for (const midi of notes) for (let h = 1; h <= 8; h += 1) {
      const w = 2 * Math.PI * midiHz(midi) * h / rate;
      const level = 0.08 * roll ** (h - 1);
      if (w > 3 || level < 1e-4) break;
      for (let i = from; i < to; i += 1) { const t = (i - from) / rate; out[i] += level * Math.min(1, t / 0.01, (to - i) / rate / 0.02) * Math.exp(-t / decay) * Math.sin(w * (i - from)); }
    }
    return [k * seconds, (k + 1) * seconds, root * 3 + c % 2];
  });
  return { id, samples: out, segments };
}

/** ChoCo charts as renderable songs. The benchmark's held-out test songs stay test; its dev songs train and tune. */
export function chocoSongs(dir) {
  return BENCH_SOURCES.flatMap((source) => readdirSync(join(dir, source)).filter((f) => f.endsWith('.jams')).sort().flatMap((file) => {
    const id = file.replace('.jams', '');
    const song = benchSong(parseJams(readFileSync(join(dir, source, file), 'utf8')), id);
    return song ? [{ ...song, split: splitOf(id) === 'test' ? 'test' : splitByName(id) === 'tune' ? 'tune' : 'train' }] : [];
  }));
}

function wav(samples, rate) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + samples.length * 2, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(samples.length * 2, 40);
  return Buffer.concat([head, Buffer.from(Int16Array.from(samples, (x) => Math.round(32767 * Math.max(-1, Math.min(1, x)))).buffer)]);
}

if (process.argv[1]?.endsWith('trial-set.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { songs: { type: 'string', default: '60' }, held: { type: 'string', default: '12' }, choco: { type: 'string' } } });
  const outDir = resolve(positionals[0]);
  mkdirSync(outDir, { recursive: true });
  const charts = values.choco ? chocoSongs(values.choco) : trialSongs(Number(values.songs), JSON.parse(readFileSync('data/chord_testset/charts.json', 'utf8')));
  const songs = charts.map((song) => {
    const audio = join(outDir, `${song.id}.wav`);
    writeFileSync(audio, wav(renderSong(song, RATE).samples, RATE));
    return { id: song.id, source: 'rendered', split: song.split ?? splitByName(song.id), cluster: song.id, audio, segments: song.chords.map(({ start, end, label }) => [start, end, classOf(label)]) };
  });
  for (let n = 0; n < Number(values.held); n += 1) {
    const { id, samples, segments } = heldSong(n, RATE);
    const audio = join(outDir, `${id}.wav`);
    writeFileSync(audio, wav(samples, RATE));
    songs.push({ id, source: 'held', split: splitByName(id), cluster: id, audio, segments });
  }
  console.log(JSON.stringify(checkSongs(songs)));
  writeFileSync(join(outDir, 'songs.json'), JSON.stringify(songs));
}
