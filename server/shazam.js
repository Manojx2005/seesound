// Song recognition through the "Shazam" API by apidojo on RapidAPI
// (https://rapidapi.com/apidojo/api/shazam). Unofficial wrapper around Shazam's
// recognition; the free Basic plan allows about 500 requests a month.
// Runs on the server so the RapidAPI key never reaches the browser.
// Input: base64 of raw PCM, 44,100 Hz, mono, signed 16-bit little-endian, < 500 KB.

export const SHAZAM_URL = 'https://shazam.p.rapidapi.com/songs/v2/detect';
export const SHAZAM_HOST = 'shazam.p.rapidapi.com';
export const SHAZAM_FORMAT = Object.freeze({ sampleRate: 44100, channels: 1, bitsPerSample: 16 });
export const MAX_PCM_BYTES = 500 * 1000; // the API's limit (≈ 5.6 s at 44.1 kHz mono 16-bit)

/**
 * Read a PCM WAV: returns { sampleRate, channels, bitsPerSample, pcm: Uint8Array } or null.
 * Walks the RIFF chunks, so extra chunks (LIST etc.) are skipped.
 */
export function readWav(bytes) {
  if (!bytes || bytes.length < 44) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let format = null;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = { audioFormat: view.getUint16(body, true), channels: view.getUint16(body + 2, true), sampleRate: view.getUint32(body + 4, true), bitsPerSample: view.getUint16(body + 14, true) };
    } else if (id === 'data' && format) {
      if (format.audioFormat !== 1) return null; // PCM only
      return { sampleRate: format.sampleRate, channels: format.channels, bitsPerSample: format.bitsPerSample, pcm: bytes.subarray(body, Math.min(bytes.length, body + size)) };
    }
    offset = body + size + (size % 2);
  }
  return null;
}

const httpsOrNull = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : null);
const metadataValue = (track, title) => track.sections
  ?.flatMap((s) => (Array.isArray(s.metadata) ? s.metadata : []))
  .find((m) => m.title === title)?.text ?? null;

/** Shazam's detect JSON → { status: 'match' | 'no-match', song? }. */
export function parseShazamResponse(json) {
  const track = json?.track;
  if (!track?.title) return { status: 'no-match' };
  const offset = Number(json.matches?.[0]?.offset);
  return {
    status: 'match',
    song: {
      title: track.title,
      artist: typeof track.subtitle === 'string' && track.subtitle ? track.subtitle : 'Unknown artist',
      album: metadataValue(track, 'Album'),
      releaseDate: metadataValue(track, 'Released'),
      timecode: Number.isFinite(offset) ? offset : null,
      genres: typeof track.genres?.primary === 'string' ? [track.genres.primary] : [],
      artwork: httpsOrNull(track.images?.coverarthq) ?? httpsOrNull(track.images?.coverart),
      durationMs: null,
      link: httpsOrNull(track.url),
    },
  };
}

/** HTTP status → app error. */
export function describeStatus(status) {
  if (status === 401 || status === 403) return { code: 'key', message: 'The Shazam (RapidAPI) key is missing or not subscribed to the free plan. Check SHAZAM_RAPIDAPI_KEY in .env.local.' };
  if (status === 429) return { code: 'quota', message: 'The free Shazam allowance (about 500 requests a month) is used up, or requests came too fast.' };
  if (status === 204 || status === 415) return { code: 'format', message: 'Shazam couldn’t read the audio clip format.' };
  return { code: 'service', message: `Shazam answered HTTP ${status}.` };
}

/** Send a 44.1 kHz mono 16-bit WAV clip to Shazam. fetchImpl is injectable for tests. */
export async function identifyClip(wavBytes, { key, fetchImpl = fetch } = {}) {
  const wav = readWav(wavBytes);
  const { sampleRate, channels, bitsPerSample } = SHAZAM_FORMAT;
  if (!wav || wav.sampleRate !== sampleRate || wav.channels !== channels || wav.bitsPerSample !== bitsPerSample) {
    return { status: 'error', error: { code: 'format', message: 'Shazam needs 44.1 kHz mono 16-bit audio.' } };
  }
  const pcm = wav.pcm.subarray(0, MAX_PCM_BYTES - (MAX_PCM_BYTES % 2));
  const response = await fetchImpl(`${SHAZAM_URL}?timezone=Asia%2FTokyo&locale=en-US`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', 'X-RapidAPI-Key': key, 'X-RapidAPI-Host': SHAZAM_HOST },
    body: Buffer.from(pcm).toString('base64'),
  });
  if (!response.ok || response.status === 204) return { status: 'error', error: describeStatus(response.status) };
  return parseShazamResponse(await response.json());
}
