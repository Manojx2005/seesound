// Computes CLAP text embeddings for the research descriptor words and writes
// src/sound/extractors/descriptorEmbeddings.json. Run after changing prompt text:
//   npm run build:descriptors
import { writeFileSync } from 'node:fs';
import { AutoTokenizer, ClapTextModelWithProjection } from '@huggingface/transformers';
import { CLAP_DESCRIPTOR_MODEL, DESCRIPTOR_PROMPTS } from '../src/sound/extractors/descriptorPrompts.js';

const OUT = new URL('../src/sound/extractors/descriptorEmbeddings.json', import.meta.url);
const DECIMALS = 5;
const allowRemote = process.argv.includes('--remote');

async function loadTextModel() {
  try {
    return await Promise.all([
      AutoTokenizer.from_pretrained(CLAP_DESCRIPTOR_MODEL, { local_files_only: true }),
      ClapTextModelWithProjection.from_pretrained(CLAP_DESCRIPTOR_MODEL, { dtype: 'q8', local_files_only: true }),
    ]);
  } catch (error) {
    if (!allowRemote) throw error;
    return Promise.all([
      AutoTokenizer.from_pretrained(CLAP_DESCRIPTOR_MODEL),
      ClapTextModelWithProjection.from_pretrained(CLAP_DESCRIPTOR_MODEL, { dtype: 'q8' }),
    ]);
  }
}

const [tokenizer, model] = await loadTextModel();
const { text_embeds: embeds } = await model(tokenizer(DESCRIPTOR_PROMPTS.map((p) => p.text), { padding: true, truncation: true }));
const dim = embeds.dims[1];

const prompts = DESCRIPTOR_PROMPTS.map((p, i) => ({
  id: p.id,
  text: p.text,
  embedding: Array.from(embeds.data.slice(i * dim, (i + 1) * dim), (v) => Number(v.toFixed(DECIMALS))),
}));
writeFileSync(OUT, `${JSON.stringify({ model: CLAP_DESCRIPTOR_MODEL, dtype: 'q8', dim, prompts })}\n`);
process.stdout.write(`Wrote ${prompts.length} descriptor embeddings (${dim}-d) to src/sound/extractors/descriptorEmbeddings.json\n`);
