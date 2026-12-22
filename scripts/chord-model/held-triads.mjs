// Plain held major and minor triads in all twelve keys, live and as a file, clean and through a cheap phone. An earlier
// model mix read a held A minor as F major, which the song scores did not show.
//   node scripts/chord-model/held-triads.mjs [model.json] [--json out.json]
// With a model it is compared with the shipped one: a new failure means it must not ship.
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { isMainThread } from 'node:worker_threads';
import { midiHz } from '../../src/sound/eval/synthetic.js';
import { TEST_CONDITIONS } from './augment.mjs';
import { fileSpans, liveSpans, SHIPPED } from './compare.mjs';
import { runPool } from './pool.mjs';

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const RATE = { live: 48000, file: 22050 };
const SECONDS = 3;
const TIMBRES = { sine: [1], harmonics: [1, 0.5, 0.33, 0.25, 0.2] };
// Notes above the root's octave: the voicing of tests/harmonyHeld.test.js, the same an octave down, and without a bass.
const VOICINGS = { held: (root, third) => [36 + root, 48 + root, 48 + root + third, 55 + root], low: (root, third) => [24 + root, 36 + root, 36 + root + third, 43 + root],
  close: (root, third) => [60 + root, 60 + root + third, 67 + root] };

/** Notes start with C at octave 3 up to B, as the root (A minor = 45, 57, 60, 64 in the held voicing). */
export function heldTriad(root, minor, voicing, timbre, rate) {
  const out = new Float32Array(SECONDS * rate);
  for (const midi of VOICINGS[voicing](root, minor ? 3 : 4).map((m) => (voicing === 'held' || voicing === 'low' ? m + (root < 4 ? 12 : 0) : m))) {
    TIMBRES[timbre].forEach((level, k) => {
      const w = 2 * Math.PI * midiHz(midi) * (k + 1) / rate;
      if (w < Math.PI) for (let i = 0; i < out.length; i += 1) out[i] += 0.1 * level * Math.sin(w * i);
    });
  }
  return out;
}

/** The class shown for longest during the last 1.5 seconds. */
export function settled(spans) {
  const time = new Map();
  for (const [start, end, shown] of spans) {
    const seconds = Math.min(end, SECONDS) - Math.max(start, SECONDS - 1.5);
    if (seconds > 0) time.set(shown, (time.get(shown) ?? 0) + seconds);
  }
  return [...time].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
}

const nameOf = (c) => (c < 0 ? 'nothing' : c === 36 ? 'no chord' : NAMES[Math.floor(c / 3)] + ['', 'm', 'dim'][c % 3]);

export function runTask({ root, condition, models }) {
  const docs = models.map((path) => JSON.parse(readFileSync(path, 'utf8')));
  const rows = [];
  for (const mode of ['live', 'file']) for (const voicing of Object.keys(VOICINGS)) for (const timbre of Object.keys(TIMBRES)) for (const minor of [0, 1]) {
    const samples = TEST_CONDITIONS[condition](heldTriad(root, minor, voicing, timbre, RATE[mode]), RATE[mode]);
    const expected = root * 3 + minor;
    rows.push({ mode, condition, voicing, timbre, expected, shown: docs.map((learned) => settled((mode === 'live' ? liveSpans : fileSpans)(samples, RATE[mode], learned))) });
  }
  return rows;
}

export async function heldTriads(models, options) {
  const tasks = ['clean', 'cheap-phone'].flatMap((condition) => NAMES.map((_, root) => ({ root, condition, models })));
  return (await runPool(import.meta.url, tasks, options)).flat();
}

if (isMainThread && process.argv[1]?.endsWith('held-triads.mjs')) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { json: { type: 'string' } } });
  const models = [SHIPPED, ...positionals];
  const rows = await heldTriads(models);
  for (const [i, path] of models.entries()) {
    console.log(`\n${path}`);
    for (const [name, group] of Object.entries(Object.groupBy(rows, (r) => `${r.condition}, ${r.mode}, ${r.voicing}, ${r.timbre}`))) {
      const wrong = group.filter((r) => r.shown[i] !== r.expected);
      console.log(`  ${name}: ${group.length - wrong.length}/${group.length}${wrong.length ? '  ' + wrong.map((r) => `${nameOf(r.expected)}→${nameOf(r.shown[i])}`).join(' ') : ''}`);
    }
    if (i > 0) {
      const broken = rows.filter((r) => r.shown[0] === r.expected && r.shown[i] !== r.expected);
      console.log(`  newly wrong against the shipped model: ${broken.length}`);
      if (broken.length) process.exitCode = 1;
    }
  }
  if (values.json) writeFileSync(values.json, JSON.stringify(rows));
}
