import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runNoteEvaluation, notesMarkdown, notesVerification } from '../src/sound/eval/runNotes.js';
import { fallbackActivations } from '../src/sound/notes/fallback.js';
import { createBasicPitch } from '../src/sound/notes/transcriber.js';
import { noteCases } from '../src/sound/eval/noteCases.js';
import { readNoteCorpus } from './lib/noteCorpus.js';

const { values } = parseArgs({ options: {
  model: { type: 'string' }, out: { type: 'string' }, verification: { type: 'boolean' },
  score: { type: 'string' }, corpus: { type: 'string' },
} });
if (values.score) {
  await writeFile(values.score, JSON.stringify({ clips: noteCases() }, null, 2) + '\n');
  console.log('Exported note scores to ' + resolve(values.score));
  process.exit(0);
}
let predict = fallbackActivations;
let source = 'Spectral estimate';
if (values.model) {
  const ort = await import('onnxruntime-web');
  ort.env.wasm.numThreads = 1;
  predict = await createBasicPitch(ort, new Uint8Array(await readFile(values.model)));
  source = 'Basic Pitch ONNX';
}
const clips = values.corpus ? await readNoteCorpus(values.corpus) : undefined;
const report = await runNoteEvaluation({ predict, source, clips, corpus: values.corpus ? 'local SoundFont renders' : undefined });
const directory = resolve(values.out ?? 'eval/sound/' + report.date);
await mkdir(directory, { recursive: true });
await Promise.all([
  writeFile(resolve(directory, values.model ? 'notes.md' : 'notes-spectral.md'), notesMarkdown(report)),
  writeFile(resolve(directory, values.model ? 'notes.json' : 'notes-spectral.json'), JSON.stringify(report, null, 2) + '\n'),
]);
if (values.verification && values.model && !values.corpus) {
  await writeFile(new URL('../src/sound/notes/verification.json', import.meta.url), JSON.stringify(notesVerification(report), null, 2) + '\n');
}
console.log('Note evaluation written to ' + directory);
