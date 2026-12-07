// Store genres (Apple Music / iTunes) → our colour families and the Japanese verdict.
import { FAMILIES } from '../genre/taxonomy.js';

const FAMILY_BY_ID = new Map(FAMILIES.map((f) => [f.id, f]));

// Lowercase keyword → family id. The first keyword found in the genre name wins.
const KEYWORDS = Object.freeze([
  ['ambient', 'ambient'], ['new age', 'ambient'],
  ['hip-hop', 'urban'], ['hip hop', 'urban'], ['rap', 'urban'], ['r&b', 'urban'], ['soul', 'urban'], ['funk', 'urban'],
  ['electronic', 'electronic'], ['dance', 'electronic'], ['house', 'electronic'], ['techno', 'electronic'], ['edm', 'electronic'],
  ['metal', 'rock'], ['rock', 'rock'], ['punk', 'rock'], ['alternative', 'rock'],
  ['jazz', 'jazz'], ['blues', 'jazz'],
  ['classical', 'classical'], ['soundtrack', 'classical'], ['opera', 'classical'],
  ['country', 'folk'], ['folk', 'folk'], ['singer/songwriter', 'folk'],
  ['reggae', 'world'], ['latin', 'world'], ['world', 'world'], ['k-pop', 'pop'], ['anime', 'pop'],
  ['enka', 'vocal'], ['gospel', 'vocal'], ['christian', 'vocal'], ['vocal', 'vocal'],
  ['pop', 'pop'], ["children", 'pop'],
]);

// Genre names that mean the song is Japanese music.
const JAPANESE = Object.freeze(['j-pop', 'j-rock', 'j-hip-hop', 'j-hip hop', 'anime', 'enka', 'kayokyoku', 'kayōkyoku', 'japanese', 'city pop', 'vocaloid', 'idol']);

/**
 * genres: e.g. ["J-Pop"] from the identified song.
 * Returns { label, family, isJapanese } (family may be null if nothing matches), or null for no genres.
 */
export function songGenreInfo(genres) {
  const list = (genres ?? []).filter((g) => typeof g === 'string' && g.trim());
  if (list.length === 0) return null;
  const lower = list.map((g) => g.toLowerCase());
  let familyId = null;
  for (const name of lower) {
    const hit = KEYWORDS.find(([keyword]) => name.includes(keyword));
    if (hit) { [, familyId] = hit; break; }
  }
  return {
    label: list[0],
    family: familyId ? FAMILY_BY_ID.get(familyId) : null,
    isJapanese: lower.some((name) => JAPANESE.some((j) => name.includes(j))),
  };
}
