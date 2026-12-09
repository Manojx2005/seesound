import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CLEAN, runHarmonyEval } from '../src/sound/eval/runHarmony.js';
import { harmonyMarkdown, harmonyVerification } from '../src/sound/eval/harmonyReport.js';

const { values } = parseArgs({ options: { out: { type: 'string' }, clean: { type: 'boolean' } } });
const report = runHarmonyEval(values.clean ? { conditions: [CLEAN] } : {});
const output = resolve(values.out ?? 'eval/sound/' + report.date);
await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(resolve(output, 'harmony.md'), harmonyMarkdown(report)),
  writeFile(resolve(output, 'harmony.json'), JSON.stringify(report, null, 2) + '\n'),
  writeFile(new URL('../src/sound/harmony/verification.json', import.meta.url), JSON.stringify(harmonyVerification(report), null, 2) + '\n'),
]);
console.log('Harmony evaluation written to ' + output);
