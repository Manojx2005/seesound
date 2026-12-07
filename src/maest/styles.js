// Turns MAEST's 400 Discogs labels ("Genre---Style") into what the UI shows.
import { FAMILIES } from '../genre/taxonomy.js';

const SEPARATOR = '---';
export const JAPANESE_STYLES = Object.freeze(['Pop---J-pop', 'Pop---City Pop', 'Pop---Kayōkyoku']);
export const MIN_STYLE_SCORE = 0.1; // a style below this isn't worth showing

/** Discogs top-level genre → our colour family (for the aura and headline colour). */
const GENRE_TO_FAMILY = Object.freeze({
  Blues: 'jazz',
  'Brass & Military': 'classical',
  "Children's": 'pop',
  Classical: 'classical',
  Electronic: 'electronic',
  'Folk, World, & Country': 'folk',
  'Funk / Soul': 'urban',
  'Hip Hop': 'urban',
  Jazz: 'jazz',
  Latin: 'world',
  'Non-Music': null,
  Pop: 'pop',
  Reggae: 'world',
  Rock: 'rock',
  'Stage & Screen': 'classical',
});
const STYLE_TO_FAMILY = Object.freeze({ 'Electronic---Ambient': 'ambient', 'Electronic---New Age': 'ambient' });
const FAMILY_BY_ID = new Map(FAMILIES.map((f) => [f.id, f]));

export function parseLabel(label) {
  const [genre, style = genre] = label.split(SEPARATOR);
  return { genre, style };
}

export function familyForLabel(label) {
  const id = STYLE_TO_FAMILY[label] ?? GENRE_TO_FAMILY[parseLabel(label).genre] ?? null;
  return id ? FAMILY_BY_ID.get(id) : null;
}

const byScoreDesc = (a, b) => b.score - a.score;

/**
 * scores: { "Genre---Style": probability } (sigmoid, multi-label).
 * Returns the top styles, Discogs genres ranked by their strongest style,
 * and the strongest Japanese style.
 */
export function summarizeMaest(scores, topN = 5) {
  const styles = Object.entries(scores)
    .map(([label, score]) => ({ label, ...parseLabel(label), score, family: familyForLabel(label) }))
    .sort(byScoreDesc);

  const genreMap = new Map();
  for (const s of styles) {
    if (!genreMap.has(s.genre)) genreMap.set(s.genre, { genre: s.genre, score: s.score, family: familyForLabel(s.label) });
  }
  const genres = [...genreMap.values()].sort(byScoreDesc);

  const japaneseStyles = styles.filter((s) => JAPANESE_STYLES.includes(s.label));
  const topJapanese = japaneseStyles[0] ?? null;
  const top = styles[0] ?? null;

  return {
    styles: styles.slice(0, topN).filter((s) => s.score >= MIN_STYLE_SCORE),
    genres,
    top,
    isMusic: top ? top.genre !== 'Non-Music' : false,
    japanese: topJapanese ? { label: topJapanese.style, score: topJapanese.score } : null,
  };
}
