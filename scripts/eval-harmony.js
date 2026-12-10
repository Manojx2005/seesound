import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CLEAN, runHarmonyEval } from '../src/sound/eval/runHarmony.js';
import { harmonyMarkdown, harmonyVerification } from '../src/sound/eval/harmonyReport.js';
import { readRecordingCorpus } from './lib/noteCorpus.js';

const { values } = parseArgs({ options: { out: { type: 'string' }, clean: { type: 'boolean' }, corpus: { type: 'string' } } });
const { clips, corpus } = values.corpus ? await readRecordingCorpus(values.corpus) : {};
if (clips?.some(({ blocks }) => !Array.isArray(blocks) || blocks.length === 0)) throw new Error('Each recording needs chord segments');
const report = runHarmonyEval({ clips, corpus, conditions: values.clean ? [CLEAN] : undefined });
const output = resolve(values.out ?? 'eval/sound/' + report.date);
await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(resolve(output, 'harmony.md'), harmonyMarkdown(report)),
  writeFile(resolve(output, 'harmony.json'), JSON.stringify(report, null, 2) + '\n'),
  clips ? Promise.resolve() : writeFile(new URL('../src/sound/harmony/verification.json', import.meta.url),
    JSON.stringify(harmonyVerification(report), null, 2) + '\n'),
]);
console.log('Harmony evaluation written to ' + output);
