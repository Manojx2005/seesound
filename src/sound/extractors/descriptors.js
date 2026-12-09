import { CLAP_DESCRIPTOR_MODEL, CLAP_DIM, DESCRIPTOR_PROMPTS } from './descriptorPrompts.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/** Normalize an array-like vector of length `dim` to unit length, or return null if invalid. */
export function unitVector(values, dim = CLAP_DIM) {
  if (!values || typeof values.length !== 'number' || values.length !== dim) return null;
  let normSq = 0;
  const out = new Array(dim);
  for (let i = 0; i < dim; i += 1) {
    const v = values[i];
    if (!Number.isFinite(v)) return null;
    out[i] = v;
    normSq += v * v;
  }
  if (!(normSq > 0)) return null;
  const inv = 1 / Math.sqrt(normSq);
  for (let i = 0; i < dim; i += 1) out[i] *= inv;
  return out;
}

/** Validate and normalize stored descriptor text embeddings into unit vectors. */
export function loadDescriptorVectors(stored) {
  if (!stored || stored.model !== CLAP_DESCRIPTOR_MODEL || stored.dim !== CLAP_DIM || !Array.isArray(stored.prompts)) {
    throw new Error('Invalid descriptor embeddings artifact');
  }
  const byId = new Map(stored.prompts.map((item) => [item?.id, item?.embedding]));
  return Object.freeze(DESCRIPTOR_PROMPTS.map(({ id, label }) => {
    const vector = unitVector(byId.get(id), CLAP_DIM);
    if (!vector) throw new Error(`Missing or invalid descriptor embedding for "${id}"`);
    return Object.freeze({ id, label, vector: Object.freeze(vector) });
  }));
}

/** Score an audio CLAP embedding against descriptor unit vectors via cosine similarity. */
export function scoreDescriptors(embedding, vectors) {
  const audio = unitVector(embedding, CLAP_DIM);
  if (!audio || !Array.isArray(vectors)) return {};
  const result = {};
  for (const item of vectors) {
    const target = unitVector(item?.vector, CLAP_DIM);
    if (!target || typeof item?.id !== 'string') continue;
    let sim = 0;
    for (let i = 0; i < CLAP_DIM; i += 1) sim += audio[i] * target[i];
    result['descriptor.' + item.id] = { raw: clamp(sim, -1, 1), conf: 0.5 };
  }
  return result;
}
