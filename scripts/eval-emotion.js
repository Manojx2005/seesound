import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CLEAN, runEmotionEval } from '../src/sound/eval/runEmotion.js';
import { emotionMarkdown } from '../src/sound/eval/emotionReport.js';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    dataset: { type: 'string' },
    head: { type: 'string' },
    clean: { type: 'boolean' },
  },
});

if ((values.dataset && !values.head) || (!values.dataset && values.head)) {
  throw new Error('Provide both --dataset and --head when evaluating a fitted affect model');
}

const dataset = values.dataset ? JSON.parse(await readFile(resolve(values.dataset), 'utf8')) : null;
const head = values.head ? JSON.parse(await readFile(resolve(values.head), 'utf8')) : null;
const report = runEmotionEval({
  dataset,
  head,
  conditions: values.clean ? [CLEAN] : undefined,
});

const output = resolve(values.out ?? 'eval/sound/' + report.date);
await mkdir(output, { recursive: true });
const stem = dataset ? 'emotion-dataset' : 'emotion';
await Promise.all([
  writeFile(resolve(output, stem + '.md'), emotionMarkdown(report)),
  writeFile(resolve(output, stem + '.json'), JSON.stringify(report, null, 2) + '\n'),
]);
console.log('Emotion evaluation written to ' + output);
