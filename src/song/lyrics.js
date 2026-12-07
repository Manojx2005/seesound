// Synced lyrics from LRCLIB (https://lrclib.net), a free and open lyrics
// database with CORS enabled. No API key.

export const LRCLIB_URL = 'https://lrclib.net/api';

/**
 * Parse LRC text ("[01:05.32] line") into [{ time (s), text }] sorted by time.
 * Lines with several timestamps are repeated; metadata tags ([ar:…]) are skipped.
 */
export function parseLrc(lrc) {
  if (typeof lrc !== 'string') return [];
  const lines = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (stamps.length === 0) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const [, min, sec, frac = '0'] of stamps) {
      lines.push({ time: Number(min) * 60 + Number(sec) + Number(`0.${frac}`), text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

/** Index of the line being sung at `seconds` (-1 before the first line). */
export function lineIndexAt(lines, seconds) {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= seconds) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found;
}

/** Plain lyrics (no timestamps) as untimed lines. */
export function plainLines(text) {
  return typeof text === 'string' ? text.split(/\r?\n/).map((t) => t.trim()).filter(Boolean).map((t) => ({ time: null, text: t })) : [];
}

/**
 * Look up lyrics. Tries an exact match first (artist + title [+ album, duration]),
 * then a search. Returns { synced: [{time,text}], plain: [{time:null,text}], instrumental } or null.
 */
export async function fetchLyrics({ artist, title, album, durationMs }, fetchImpl = fetch) {
  const toResult = (item) => (item ? {
    synced: parseLrc(item.syncedLyrics),
    plain: plainLines(item.plainLyrics),
    instrumental: Boolean(item.instrumental),
  } : null);
  const params = new URLSearchParams({ artist_name: artist, track_name: title });
  if (album) params.set('album_name', album);
  if (durationMs) params.set('duration', String(Math.round(durationMs / 1000)));
  const exact = await fetchImpl(`${LRCLIB_URL}/get?${params}`);
  if (exact.ok) return toResult(await exact.json());
  const search = await fetchImpl(`${LRCLIB_URL}/search?${new URLSearchParams({ q: `${artist} ${title}` })}`);
  if (!search.ok) return null;
  const items = await search.json();
  const best = Array.isArray(items) ? (items.find((i) => i.syncedLyrics) ?? items[0]) : null;
  return toResult(best);
}
