// Computes CLAP text embeddings for the style prompts in src/style/styles.js and
// writes src/style/styleEmbeddings.json. Run after changing any prompt text:
//   npm run build:styles
// (downloads CLAP's text model, about 127 MB, the first time)
import { writeFileSync } from 'node:fs';
import { AutoTokenizer, ClapTextModelWithProjection } from '@huggingface/transformers';
import { STYLE_PROMPTS } from '../src/style/styles.js';

export const CLAP_MODEL_ID = 'Xenova/clap-htsat-unfused';
const OUT = new URL('../src/style/styleEmbeddings.json', import.meta.url);
const DECIMALS = 5; // keeps the file small without changing results

const tokenizer = await AutoTokenizer.from_pretrained(CLAP_MODEL_ID);
const model = await ClapTextModelWithProjection.from_pretrained(CLAP_MODEL_ID, { dtype: 'q8' });
const { text_embeds: embeds } = await model(tokenizer(STYLE_PROMPTS.map((p) => p.text), { padding: true, truncation: true }));
const dim = embeds.dims[1];

const prompts = STYLE_PROMPTS.map((p, i) => ({
  id: p.id,
  text: p.text,
  embedding: Array.from(embeds.data.slice(i * dim, (i + 1) * dim), (v) => Number(v.toFixed(DECIMALS))),
}));
writeFileSync(OUT, `${JSON.stringify({ model: CLAP_MODEL_ID, dtype: 'q8', dim, prompts })}\n`);
process.stdout.write(`Wrote ${prompts.length} style embeddings (${dim}-d) to src/style/styleEmbeddings.json\n`);
