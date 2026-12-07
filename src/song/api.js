// Browser side of song identification and metadata lookups.
import { encodeWav } from './wav.js';

export const ITUNES_URL = 'https://itunes.apple.com/search';

/** Send a clip to our own server route (/api/identify), which adds the AudioTag key. */
export async function identifySamples(samples, sampleRate, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl('/api/identify', { method: 'POST', headers: { 'Content-Type': 'audio/wav' }, body: encodeWav(samples, sampleRate) });
  } catch {
    return { status: 'error', error: { code: 'offline', message: 'Couldn’t reach the identification service. Are you online?' } };
  }
  try {
    return await response.json();
  } catch {
    return { status: 'error', error: { code: response.status, message: `Identification failed (HTTP ${response.status}).` } };
  }
}

/** Lowercase, without punctuation, brackets ("(feat. …)", "[Remix]") or extra spaces. */
export function normalizeName(text) {
  return String(text ?? '').toLowerCase().replace(/[([{].*?[)\]}]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Do two names refer to the same thing? (one contains the other, after normalising) */
export function namesMatch(a, b) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  return Boolean(x && y) && (x.includes(y) || y.includes(x));
}

/**
 * Fill in missing artwork or genre from the free iTunes Search API (no key).
 * Only accepts a result whose artist and title really match, so a vague search
 * can't attach some other song's cover. Returns { artwork, genres } (either may be null/empty).
 */
export async function lookupItunes({ artist, title }, fetchImpl = fetch) {
  try {
    const params = new URLSearchParams({ term: `${artist} ${title}`, entity: 'song', limit: '5' });
    const response = await fetchImpl(`${ITUNES_URL}?${params}`);
    if (!response.ok) return { artwork: null, genres: [] };
    const hit = (await response.json()).results?.find((r) => namesMatch(r.artistName, artist) && namesMatch(r.trackName, title));
    const art = typeof hit?.artworkUrl100 === 'string' && hit.artworkUrl100.startsWith('https://')
      ? hit.artworkUrl100.replace('100x100', '600x600') : null;
    return { artwork: art, genres: typeof hit?.primaryGenreName === 'string' ? [hit.primaryGenreName] : [] };
  } catch {
    return { artwork: null, genres: [] };
  }
}
