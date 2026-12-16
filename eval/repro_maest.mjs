import { readFileSync } from 'node:fs';
import { AutoModelForAudioClassification, Tensor } from '@huggingface/transformers';
import { MAEST_CONFIG, maestFeatures } from '../src/maest/features.js';
import { summarizeMaest } from '../src/maest/styles.js';
const model = await AutoModelForAudioClassification.from_pretrained('Xenova/discogs-maest-30s-pw-73e-ts', { dtype: 'q8' });
for (const f of process.argv.slice(2)) {
  const b = readFileSync(f); const audio = new Float32Array(b.buffer, b.byteOffset, b.length / 4);
  const input = new Tensor('float32', maestFeatures(audio), [1, MAEST_CONFIG.maxFrames, MAEST_CONFIG.numMelBins]);
  const { logits } = await model({ input_values: input });
  const scores = Object.fromEntries(Array.from(logits.data, (l, i) => [model.config.id2label[i], 1 / (1 + Math.exp(-l))]));
  const s = summarizeMaest(scores);
  console.log(f, '| genres:', s.genres.slice(0,3).map(g=>`${g.genre} ${g.score.toFixed(2)}`).join(', '), '| styles:', s.styles.map(x=>`${x.style} ${x.score.toFixed(2)}`).join(', '));
}
