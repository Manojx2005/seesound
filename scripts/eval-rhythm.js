import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CLEAN, runRhythmEval } from '../src/sound/eval/runRhythm.js';
import { rhythmMarkdown, rhythmVerification } from '../src/sound/eval/rhythmReport.js';
import { readNoteCorpus } from './lib/noteCorpus.js';

const { values } = parseArgs({ options: { out: { type: 'string' }, corpus: { type: 'string' }, clean: { type: 'boolean' } } });
const clips = values.corpus ? await readNoteCorpus(values.corpus) : undefined;
for (const clip of clips ?? []) {
  if (!Number.isFinite(clip.bpm) || !Array.isArray(clip.beats)
      || clip.beats.some((time, i) => !Number.isFinite(time) || time < 0 || (i > 0 && time <= clip.beats[i - 1]))) {
    throw new Error('Each rhythm clip needs a finite BPM and sorted beat times in seconds');
  }
}
const report = runRhythmEval({
  clips, corpus: clips ? 'local annotated rhythm corpus' : undefined, conditions: values.clean ? [CLEAN] : undefined,
});
const output = resolve(values.out ?? 'eval/sound/' + report.date);
await mkdir(output, { recursive: true });
await Promise.all([
  writeFile(resolve(output, clips ? 'rhythm-corpus.md' : 'rhythm.md'), rhythmMarkdown(report)),
  writeFile(resolve(output, clips ? 'rhythm-corpus.json' : 'rhythm.json'), JSON.stringify(report, null, 2) + '\n'),
  clips ? Promise.resolve() : writeFile(new URL('../src/sound/verificationRhythm.json', import.meta.url),
    JSON.stringify(rhythmVerification(report), null, 2) + '\n'),
]);
console.log('Rhythm evaluation written to ' + output);
