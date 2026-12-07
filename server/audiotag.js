// Song recognition through AudioTag (https://audiotag.info): free for
// non-commercial use, 3 hours of audio per month with a free account key.
// Runs on the server (Vite middleware) so the key never reaches the browser.
// API: POST action=identify (multipart file) → token; then poll action=get_result.

export const AUDIOTAG_URL = 'https://audiotag.info/api';
export const MAX_CLIP_BYTES = 2 * 1024 * 1024; // a 12 s, 8 kHz mono WAV is ~190 KB
export const POLL = Object.freeze({ intervalMs: 1000, maxPolls: 25 }); // results usually take a few seconds

const QUOTA_ERRORS = ['credit balance exhausted', 'credit balance insufficient or exhausted'];
const KEY_ERRORS = ['api key expired', 'api key inactive', 'api key unrecognized', 'api key invalid or empty'];

/** Map AudioTag's error text to { code, message } for the app. */
export function describeError(text) {
  const error = String(text ?? '').toLowerCase();
  if (QUOTA_ERRORS.some((e) => error.includes(e))) {
    return { code: 'quota', message: 'This month’s free AudioTag allowance (3 hours of audio) is used up.' };
  }
  if (KEY_ERRORS.some((e) => error.includes(e))) {
    return { code: 'key', message: 'The AudioTag API key is missing, inactive or wrong. Check AUDIOTAG_API_KEY in .env.local.' };
  }
  if (error.includes('too short')) return { code: 'short', message: 'The clip was too short for AudioTag (it needs at least 5 seconds).' };
  return { code: 'service', message: `AudioTag couldn’t identify the clip${error ? ` (${error})` : ''}.` };
}

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * get_result JSON → { status: 'match' | 'no-match' | 'wait' | 'error', song?, confidence?, error? }.
 * AudioTag gives candidates with a confidence and tracks as [title, artist, album, year].
 * It doesn't say where in the song the clip is, so timecode is null.
 */
export function parseResult(json) {
  if (!json || json.success !== true) return { status: 'error', error: describeError(json?.error) };
  if (json.result === 'wait') return { status: 'wait' };
  if (json.result === 'not found') return { status: 'no-match' };
  if (json.result !== 'found') return { status: 'error', error: describeError(json.result) };
  const best = (Array.isArray(json.data) ? json.data : [])
    .filter((c) => Array.isArray(c?.tracks) && Array.isArray(c.tracks[0]) && text(c.tracks[0][0]))
    .sort((a, b) => (Number(b.confidence) || 0) - (Number(a.confidence) || 0))[0];
  if (!best) return { status: 'no-match' };
  const [title, artist, album, year] = best.tracks[0];
  return {
    status: 'match',
    confidence: Number(best.confidence) || 0,
    song: {
      title: text(title),
      artist: text(artist) ?? 'Unknown artist',
      album: text(album),
      releaseDate: Number.isFinite(Number(year)) && year ? String(year) : null,
      timecode: null,
      genres: [],
      artwork: null,
      durationMs: null,
      link: null,
    },
  };
}

/** True when the bytes start like a RIFF/WAVE file (cheap input check before forwarding). */
export function isWav(bytes) {
  if (!bytes || bytes.length < 44) return false;
  const tag = (offset) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  return tag(0) === 'RIFF' && tag(8) === 'WAVE';
}

const sleepMs = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Upload a WAV clip, then poll for the result. fetchImpl / sleep are injectable for tests. */
export async function identifyClip(wavBytes, { key, fetchImpl = fetch, sleep = sleepMs, poll = POLL } = {}) {
  const form = new FormData();
  form.append('apikey', key);
  form.append('action', 'identify');
  form.append('file', new Blob([wavBytes], { type: 'audio/wav' }), 'clip.wav');
  const submitted = await (await fetchImpl(AUDIOTAG_URL, { method: 'POST', body: form })).json();
  if (!submitted?.success || !submitted.token) return { status: 'error', error: describeError(submitted?.error) };

  for (let i = 0; i < poll.maxPolls; i += 1) {
    await sleep(poll.intervalMs);
    const body = new URLSearchParams({ apikey: key, action: 'get_result', token: submitted.token });
    const result = parseResult(await (await fetchImpl(AUDIOTAG_URL, { method: 'POST', body })).json());
    if (result.status !== 'wait') return result;
  }
  return { status: 'error', error: { code: 'timeout', message: 'AudioTag took too long to answer. Try again in a moment.' } };
}
