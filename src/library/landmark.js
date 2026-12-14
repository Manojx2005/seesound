// Offline song recognition against the user's own library ("setlist mode"),
// using open-source landmark fingerprinting (the Shazam-style method:
// pairs of spectral peaks → hashes). Engine: @qgustavor/stream-audio-fingerprint (MPL-2.0).
import Fingerprinter from '@qgustavor/stream-audio-fingerprint';

export const LANDMARK_RATE = 22050; // the fingerprinter's expected sample rate
export const FRAME_SECONDS = 256 / LANDMARK_RATE; // one fingerprint time step (FFT hop 256)

export const MATCH_RULES = Object.freeze({
  minAligned: 12, // hashes that must line up at the same offset
  minRatio: 2, // best song must beat the runner-up song by this factor
});

/** Float samples (-1..1) → 16-bit little-endian PCM bytes, as the fingerprinter expects. */
export function toPcm16(samples) {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return bytes;
}

/** Keep the true clip duration because the last landmark can precede a quiet ending. */
export function fingerprint(samples) {
  const { tcodes, hcodes } = new Fingerprinter().process(toPcm16(samples));
  return { times: Uint32Array.from(tcodes), hashes: Uint32Array.from(hcodes), durationS: samples.length / LANDMARK_RATE };
}

/** Build a hash → [songIndex, time, …] lookup from library songs [{ id, times, hashes }]. */
export function buildIndex(songs) {
  const index = new Map();
  songs.forEach((song, songIndex) => {
    for (let i = 0; i < song.hashes.length; i += 1) {
      const list = index.get(song.hashes[i]);
      if (list) list.push(songIndex, song.times[i]);
      else index.set(song.hashes[i], [songIndex, song.times[i]]);
    }
  });
  return index;
}

/**
 * Find the library song a query fingerprint comes from.
 * Returns { songIndex, aligned, position (s, at the END of the query), ratio } or null.
 */
export function matchQuery(index, query, songCount, rules = MATCH_RULES) {
  if (songCount === 0 || query.hashes.length === 0) return null;
  const votes = new Map(); // "song:offset" → count
  for (let i = 0; i < query.hashes.length; i += 1) {
    const refs = index.get(query.hashes[i]);
    if (!refs) continue;
    for (let r = 0; r < refs.length; r += 2) {
      const key = `${refs[r]}:${refs[r + 1] - query.times[i]}`;
      votes.set(key, (votes.get(key) ?? 0) + 1);
    }
  }
  // Best offset per song (neighbouring offsets merged, as peak timing can jitter by a frame).
  const bestPerSong = new Map();
  for (const [key, count] of votes) {
    const [song, offset] = key.split(':').map(Number);
    const total = count + (votes.get(`${song}:${offset - 1}`) ?? 0) + (votes.get(`${song}:${offset + 1}`) ?? 0);
    const current = bestPerSong.get(song);
    if (!current || total > current.aligned) bestPerSong.set(song, { aligned: total, offset });
  }
  const ranked = [...bestPerSong.entries()].sort((a, b) => b[1].aligned - a[1].aligned);
  if (ranked.length === 0) return null;
  const [songIndex, best] = ranked[0];
  const runnerUp = ranked[1]?.[1].aligned ?? 0;
  const ratio = runnerUp > 0 ? best.aligned / runnerUp : Infinity;
  if (best.aligned < rules.minAligned || ratio < rules.minRatio) return null;
  const durationS = query.durationS ?? Math.max(...query.times) * FRAME_SECONDS;
  return { songIndex, aligned: best.aligned, ratio, position: best.offset * FRAME_SECONDS + durationS };
}

/** "Artist - Title.mp3" → { artist, title }; otherwise the file name is the title. */
export function parseSongFileName(name) {
  const base = name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();
  const parts = base.split(/\s+[-–—]\s+/);
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  return { artist: null, title: base || 'Untitled' };
}
