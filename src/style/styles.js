// Japanese-music detection with CLAP (audio ↔ text matching).
//
// AudioSet has no J-pop / anime / enka labels, so we describe those styles in
// words. CLAP embeds audio and text into the same space; a clip "is" a style
// when its audio embedding points the same way as that style's text.
// Text embeddings are computed once offline (npm run build:styles) and stored
// in styleEmbeddings.json, so the browser only needs CLAP's audio model.
//
// "contrast" prompts describe other music, so a clip only scores as Japanese
// when it matches the Japanese descriptions better than the alternatives.

export const STYLE_PROMPTS = Object.freeze([
  { id: 'jpop', group: 'japanese', label: 'J-pop', text: 'J-pop, Japanese pop music with Japanese vocals' },
  { id: 'anime', group: 'japanese', label: 'Anime song', text: 'anime theme song, energetic Japanese anime opening music' },
  { id: 'idol', group: 'japanese', label: 'Idol pop', text: 'Japanese idol pop group singing' },
  { id: 'jrock', group: 'japanese', label: 'J-rock', text: 'J-rock, Japanese rock band with Japanese vocals' },
  { id: 'citypop', group: 'japanese', label: 'City pop', text: 'Japanese city pop from the 1980s' },
  { id: 'vocaloid', group: 'japanese', label: 'Vocaloid', text: 'Vocaloid song with a synthesized Japanese singing voice' },
  { id: 'enka', group: 'japanese', label: 'Enka', text: 'enka, traditional Japanese ballad singing with vibrato' },
  { id: 'hogaku', group: 'japanese', label: 'Traditional (hōgaku)', text: 'traditional Japanese music with koto, shamisen and shakuhachi' },
  { id: 'taiko', group: 'japanese', label: 'Taiko', text: 'Japanese taiko drumming ensemble' },
  { id: 'western-pop', group: 'contrast', label: 'Western pop', text: 'Western pop music with English vocals' },
  { id: 'western-rock', group: 'contrast', label: 'Western rock', text: 'Western rock music with English vocals' },
  { id: 'hiphop', group: 'contrast', label: 'Hip hop', text: 'American hip hop and rap' },
  { id: 'edm', group: 'contrast', label: 'Electronic', text: 'electronic dance music, techno' },
  { id: 'kpop', group: 'contrast', label: 'K-pop', text: 'K-pop, Korean pop music with Korean vocals' },
  { id: 'cpop', group: 'contrast', label: 'Chinese', text: 'Chinese traditional music with guzheng and erhu' },
  { id: 'indian', group: 'contrast', label: 'Indian', text: 'Indian classical music with sitar and tabla' },
  { id: 'latin', group: 'contrast', label: 'Latin', text: 'Latin music, salsa and reggaeton' },
  { id: 'classical', group: 'contrast', label: 'Classical', text: 'Western classical orchestral music' },
  { id: 'jazz', group: 'contrast', label: 'Jazz', text: 'jazz with saxophone and piano' },
].map(Object.freeze));

/** Sharpness of the softmax over prompts (CLAP-style logit scale). */
export const DEFAULT_LOGIT_SCALE = 30;
export const JAPANESE_THRESHOLD = 0.5;

const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
export const unit = (v) => {
  const norm = Math.sqrt(dot(v, v));
  return norm > 0 ? v.map((x) => x / norm) : v.map(() => 0);
};

/**
 * Probability per prompt from one audio embedding.
 * styleVectors: [{ id, group, label, vector }] with unit-length vectors.
 * Returns { probs: { id: p }, japanese: total p of Japanese prompts }.
 */
export function scoreStyles(audioEmbedding, styleVectors, scale = DEFAULT_LOGIT_SCALE) {
  const audio = unit(Array.from(audioEmbedding));
  const logits = styleVectors.map((s) => scale * dot(audio, s.vector));
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const total = exps.reduce((a, b) => a + b, 0);
  const probs = Object.fromEntries(styleVectors.map((s, i) => [s.id, exps[i] / total]));
  const japanese = styleVectors.filter((s) => s.group === 'japanese').reduce((sum, s) => sum + probs[s.id], 0);
  return { probs, japanese };
}

/**
 * What the UI shows. probs may be smoothed. Japanese styles are ranked among
 * themselves (renormalised), so "Anime song 62%" means 62% of the Japanese share.
 */
export function japaneseSummary(probs, styleVectors, threshold = JAPANESE_THRESHOLD) {
  const japaneseStyles = styleVectors.filter((s) => s.group === 'japanese');
  const japanese = japaneseStyles.reduce((sum, s) => sum + (probs[s.id] ?? 0), 0);
  const ranked = japaneseStyles
    .map(({ id, label }) => ({ id, label, share: japanese > 0 ? (probs[id] ?? 0) / japanese : 0 }))
    .sort((a, b) => b.share - a.share);
  return { japanese, isJapanese: japanese >= threshold, top: ranked[0] ?? null, ranked };
}

/** Load stored text embeddings into unit vectors with their prompt metadata. */
export function loadStyleVectors(stored) {
  const byId = new Map(stored.prompts.map((p) => [p.id, p.embedding]));
  return STYLE_PROMPTS
    .filter((p) => byId.has(p.id))
    .map((p) => ({ id: p.id, group: p.group, label: p.label, vector: unit(byId.get(p.id)) }));
}
