// Song recognition through AudD (https://docs.audd.io). Runs on the server
// (Vite dev/preview middleware) so an API token never reaches the browser.

export const AUDD_URL = 'https://api.audd.io/';
export const MAX_CLIP_BYTES = 2 * 1024 * 1024; // a 12 s mono WAV is ~0.5 MB; AudD's own limit is 10 MB

/** "02:32" or "1:02:32" → seconds; anything else → null. */
export function parseTimecode(text) {
  if (typeof text !== 'string' || !/^\d+(:\d{1,2}){1,2}$/.test(text)) return null;
  return text.split(':').map(Number).reduce((total, part) => total * 60 + part, 0);
}

/** Apple Music artwork URLs are templates ("…/{w}x{h}bb.jpg"). */
export function artworkUrl(artwork, size = 600) {
  if (!artwork?.url || typeof artwork.url !== 'string') return null;
  const url = artwork.url.replace('{w}', String(size)).replace('{h}', String(size));
  return url.startsWith('https://') ? url : null;
}

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * AudD's JSON → { status: 'match' | 'no-match' | 'error', song?, error? }.
 * song: { title, artist, album, releaseDate, timecode (s), genres, artwork, durationMs, link }
 */
export function parseAuddResponse(json) {
  if (!json || typeof json !== 'object') return { status: 'error', error: { code: null, message: 'Empty response from the recognition service.' } };
  if (json.status === 'error') {
    const code = json.error?.error_code ?? null;
    const message = code === 901
      ? 'The free AudD limit was reached. Add a free AudD API token to .env.local to keep identifying songs.'
      : code === 900 ? 'The AudD API token is invalid. Check AUDD_API_TOKEN in .env.local.'
        : `The recognition service returned an error${code ? ` (#${code})` : ''}.`;
    return { status: 'error', error: { code, message } };
  }
  const result = json.result;
  if (!result || (Array.isArray(result) && result.length === 0)) return { status: 'no-match' };
  const apple = result.apple_music ?? {};
  return {
    status: 'match',
    song: {
      title: text(result.title) ?? 'Unknown title',
      artist: text(result.artist) ?? 'Unknown artist',
      album: text(result.album) ?? text(apple.albumName),
      releaseDate: text(result.release_date),
      timecode: parseTimecode(result.timecode),
      genres: Array.isArray(apple.genreNames) ? apple.genreNames.filter((g) => typeof g === 'string' && g !== 'Music') : [],
      artwork: artworkUrl(apple.artwork),
      durationMs: Number.isFinite(apple.durationInMillis) ? apple.durationInMillis : null,
      link: typeof result.song_link === 'string' && result.song_link.startsWith('https://') ? result.song_link : null,
    },
  };
}

/** Build the multipart request for AudD. Token is optional (AudD allows a few requests without one). */
export function buildAuddForm(wavBytes, token) {
  const form = new FormData();
  if (token) form.append('api_token', token);
  form.append('return', 'apple_music');
  form.append('file', new Blob([wavBytes], { type: 'audio/wav' }), 'clip.wav');
  return form;
}

/** True when the bytes start like a RIFF/WAVE file (cheap input check before forwarding). */
export function isWav(bytes) {
  if (!bytes || bytes.length < 44) return false;
  const tag = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  return tag(0) === 'RIFF' && tag(8) === 'WAVE';
}

/** Send a WAV clip to AudD and return the parsed result. fetchImpl is injectable for tests. */
export async function identifyClip(wavBytes, { token = '', fetchImpl = fetch } = {}) {
  const response = await fetchImpl(AUDD_URL, { method: 'POST', body: buildAuddForm(wavBytes, token) });
  if (!response.ok) return { status: 'error', error: { code: response.status, message: `The recognition service answered HTTP ${response.status}.` } };
  return parseAuddResponse(await response.json());
}
