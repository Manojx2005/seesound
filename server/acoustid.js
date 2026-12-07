// AcoustID lookup (open fingerprint database linked to MusicBrainz). Free for
// non-commercial use with a free application key: https://acoustid.org/new-application
// Runs server-side so the key stays in .env.local.

export const ACOUSTID_URL = 'https://api.acoustid.org/v2/lookup';
export const MIN_SCORE = 0.7; // AcoustID's own confidence (0–1) needed to accept a result
const MAX_FINGERPRINT_CHARS = 20000; // a 2-minute compressed fingerprint is a few thousand chars
const FINGERPRINT_PATTERN = /^[A-Za-z0-9_-]+$/; // URL-safe base64, as Chromaprint produces

/** Validate the browser's request body: { fingerprint, duration }. */
export function validateLookup(body) {
  if (!body || typeof body !== 'object') return 'Expected JSON with fingerprint and duration.';
  const { fingerprint, duration } = body;
  if (typeof fingerprint !== 'string' || !fingerprint || fingerprint.length > MAX_FINGERPRINT_CHARS || !FINGERPRINT_PATTERN.test(fingerprint)) {
    return 'Invalid fingerprint.';
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > 7200) return 'Invalid duration.';
  return null;
}

/** AcoustID JSON → { status: 'match' | 'no-match' | 'error', song?, score?, error? } */
export function parseAcoustidResponse(json) {
  if (json?.status !== 'ok') {
    const message = json?.error?.message ?? 'AcoustID returned an error.';
    return { status: 'error', error: { code: json?.error?.code ?? null, message: `AcoustID: ${message}` } };
  }
  const best = (json.results ?? [])
    .filter((r) => Number.isFinite(r.score) && r.score >= MIN_SCORE && r.recordings?.some((rec) => rec.title))
    .sort((a, b) => b.score - a.score)[0];
  if (!best) return { status: 'no-match' };
  const recording = best.recordings.find((rec) => rec.title);
  const artists = (recording.artists ?? []).map((a) => a.name).filter(Boolean);
  const album = recording.releasegroups?.find((g) => g.type === 'Album')?.title ?? recording.releasegroups?.[0]?.title ?? null;
  return {
    status: 'match',
    score: best.score,
    song: {
      title: recording.title,
      artist: artists.join(', ') || 'Unknown artist',
      album,
      releaseDate: null,
      timecode: null,
      genres: [],
      artwork: null,
      durationMs: Number.isFinite(recording.duration) ? Math.round(recording.duration * 1000) : null,
      link: recording.id ? `https://musicbrainz.org/recording/${recording.id}` : null,
    },
  };
}

/** Look up a fingerprint. fetchImpl is injectable for tests. */
export async function lookupFingerprint({ fingerprint, duration }, { key, fetchImpl = fetch }) {
  const form = new URLSearchParams({
    client: key, duration: String(Math.round(duration)), fingerprint, meta: 'recordings releasegroups compress', format: 'json',
  });
  const response = await fetchImpl(ACOUSTID_URL, { method: 'POST', body: form });
  if (!response.ok && response.status !== 400) {
    return { status: 'error', error: { code: response.status, message: `AcoustID answered HTTP ${response.status}.` } };
  }
  return parseAcoustidResponse(await response.json());
}
