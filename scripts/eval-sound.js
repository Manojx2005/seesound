import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runSynthetic } from '../src/sound/eval/runEval.js';
import { markdownReport, verificationFor } from '../src/sound/eval/report.js';
import { dateStamp } from '../src/sound/review.js';
import { readSoundReviews } from './lib/soundReviews.js';

const { values } = parseArgs({ options: { suite: { type: 'string' }, out: { type: 'string' },
  degrade: { type: 'string', default: 'all' }, reviews: { type: 'string' } } });
if ((values.suite ?? 'synthetic') !== 'synthetic' || values.degrade !== 'all') {
  throw new Error('Supported flags: --suite synthetic --degrade all [--reviews directory] [--out directory]');
}

const directory = resolve(values.out ?? 'eval/sound/' + dateStamp());
const reviews = values.reviews ? await readSoundReviews(values.reviews) : null;
let saved;
if (reviews && !values.suite) {
  try {
    const previous = JSON.parse(await readFile(resolve(directory, 'report.json'), 'utf8'));
    if (previous.suite === 'synthetic' && Array.isArray(previous.rows)) saved = previous;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
const report = saved ?? runSynthetic();
if (reviews) report.reviews = reviews;
await mkdir(directory, { recursive: true });
await Promise.all([
  writeFile(resolve(directory, 'report.md'), markdownReport(report)),
  writeFile(resolve(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n'),
  saved ? Promise.resolve() : writeFile(new URL('../src/sound/verification.json', import.meta.url),
    JSON.stringify(verificationFor(report.rows), null, 2) + '\n'),
]);
console.log('Synthetic evaluation written to ' + directory);
