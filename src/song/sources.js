// Turning each recognition source's answer into one "hit" shape:
// { song, source, identifiedAt, clipStartedAt, getPosition? }
import { lookupItunes } from './api.js';
import { chromaprintOf } from './chromaprint.js';

export const SOURCES = Object.freeze({ library: 'Your library', acoustid: 'AcoustID', audiotag: 'AudioTag', shazam: 'Shazam' });

/** A library match (position = where the clip ENDED in the song) → hit. */
export function libraryHit(result, clipSeconds, now) {
  return {
    source: SOURCES.library,
    libraryId: result.id,
    chart: result.chart,
    position: result.position,
    identifiedAt: now,
    clipStartedAt: now - clipSeconds * 1000,
    song: {
      title: result.title,
      artist: result.artist ?? '',
      album: null,
      releaseDate: null,
      timecode: Math.max(0, result.position - clipSeconds),
      genres: [],
      artwork: null,
      durationMs: Math.round(result.durationS * 1000),
      link: null,
    },
  };
}

/** Fill in artwork and genre from iTunes when the source didn't provide them (needs an artist). */
export async function enrichSong(song, lookup = lookupItunes) {
  if ((song.artwork && song.genres.length > 0) || !song.artist) return song;
  const extra = await lookup(song);
  return { ...song, artwork: song.artwork ?? extra.artwork, genres: song.genres.length > 0 ? song.genres : extra.genres };
}

/** Is AcoustID configured on the server? */
export async function acoustidEnabled(fetchImpl = fetch) {
  try {
    const response = await fetchImpl('/api/acoustid');
    return response.ok && (await response.json()).enabled === true;
  } catch {
    return false;
  }
}

/**
 * Identify a decoded audio file with Chromaprint + AcoustID.
 * decoded: { samples, sampleRate, seconds }. Returns the parsed AcoustID result.
 */
export async function identifyWithAcoustid(decoded, fetchImpl = fetch) {
  const { fingerprint } = await chromaprintOf(decoded.samples, decoded.sampleRate);
  try {
    const response = await fetchImpl('/api/acoustid', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fingerprint, duration: decoded.seconds }),
    });
    return await response.json();
  } catch {
    return { status: 'error', error: { code: 'offline', message: 'Couldn’t reach AcoustID. Are you online?' } };
  }
}
