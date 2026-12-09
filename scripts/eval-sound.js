import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runSynthetic } from '../src/sound/eval/runEval.js';
import { markdownReport, verificationFor } from '../src/sound/eval/report.js';

const { values } = parseArgs({ options: { suite: { type: 'string', default: 'synthetic' }, out: { type: 'string' },
  degrade: { type: 'string', default: 'all' } } });
if (values.suite !== 'synthetic' || values.degrade !== 'all') {
  throw new Error('Supported flags: --suite synthetic --degrade all [--out directory]');
}

const report = runSynthetic();
const directory = resolve(values.out ?? 'eval/sound/' + report.date);
await mkdir(directory, { recursive: true });
await Promise.all([
  writeFile(resolve(directory, 'report.md'), markdownReport(report)),
  writeFile(resolve(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n'),
  writeFile(new URL('../src/sound/verification.json', import.meta.url), JSON.stringify(verificationFor(report.rows), null, 2) + '\n'),
]);
console.log('Synthetic evaluation written to ' + directory);
