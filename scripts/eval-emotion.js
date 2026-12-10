import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { CLEAN, evaluateRatedRecordings, runEmotionEval } from '../src/sound/eval/runEmotion.js';
import { emotionMarkdown } from '../src/sound/eval/emotionReport.js';
import { readRecordingCorpus } from './lib/noteCorpus.js';
import { normalizeLoudness } from '../src/audio/loudness.js';
import { resample } from '../src/audio/resample.js';
import { pickAstScores } from '../src/sound/extractors/semantic.js';

const { values } = parseArgs({
  options: {
    out: { type: 'string' },
    dataset: { type: 'string' },
    head: { type: 'string' },
    clean: { type: 'boolean' },
    corpus: { type: 'string' },
    ast: { type: 'boolean' },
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

if (values.corpus) {
  const { clips, corpus } = await readRecordingCorpus(values.corpus);
  if (clips.some(({ valence, arousal }) => ![valence, arousal].every((value) =>
    Number.isFinite(value) && value >= -1 && value <= 1))) throw new Error('Use listener ratings scaled to [-1, 1]');
  const testClips = clips.filter(({ split }) => split === 'test' || split === 'heldout');
  if (!testClips.length) throw new Error('Mark held-out recordings with split test or heldout');
  let inferHeads = null;
  if (values.ast) {
    const { AutoModelForAudioClassification, AutoProcessor, env } = await import('@huggingface/transformers');
    env.allowLocalModels = false;
    const modelId = 'Xenova/ast-finetuned-audioset-10-10-0.4593';
    const [model, processor] = await Promise.all([AutoModelForAudioClassification.from_pretrained(modelId, {
      dtype: 'q8', session_options: { intraOpNumThreads: 4, interOpNumThreads: 1 },
    }),
      AutoProcessor.from_pretrained(modelId)]);
    inferHeads = async (samples) => {
      const audio = normalizeLoudness(resample(samples, 48000, 16000)).samples;
      const { logits } = await model(await processor(audio));
      return pickAstScores(logits.data, model.config.id2label).heads;
    };
  }
  report.listenerEvaluation = { corpus, ...await evaluateRatedRecordings(testClips, inferHeads) };
}

const output = resolve(values.out ?? 'eval/sound/' + report.date);
await mkdir(output, { recursive: true });
const stem = values.corpus ? 'emotion-listeners' : dataset ? 'emotion-dataset' : 'emotion';
await Promise.all([
  writeFile(resolve(output, stem + '.md'), emotionMarkdown(report)),
  writeFile(resolve(output, stem + '.json'), JSON.stringify(report, null, 2) + '\n'),
]);
console.log('Emotion evaluation written to ' + output);
