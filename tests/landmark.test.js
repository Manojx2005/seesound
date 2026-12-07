import { describe, expect, test } from 'vitest';
import {
  FRAME_SECONDS, LANDMARK_RATE, buildIndex, fingerprint, matchQuery, parseSongFileName, toPcm16,
} from '../src/library/landmark.js';

// Deterministic "songs": melodies of decaying tones over a light noise bed, each
// with its own seed, so every song has different notes at different times.
function makeSong(seed, seconds) {
  let s = seed;
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const n = Math.floor(LANDMARK_RATE * seconds);
  const out = new Float32Array(n);
  const noteLength = 0.25;
  for (let k = 0; k * noteLength < seconds; k += 1) {
    const freqs = [220 + rand() * 1500, 300 + rand() * 2500];
    const start = Math.floor(k * noteLength * LANDMARK_RATE);
    for (let i = 0; i < noteLength * LANDMARK_RATE * 2 && start + i < n; i += 1) {
      const t = i / LANDMARK_RATE;
      const env = Math.exp(-t * 6);
      out[start + i] += env * 0.25 * (Math.sin(2 * Math.PI * freqs[0] * t) + 0.6 * Math.sin(2 * Math.PI * freqs[1] * t));
    }
  }
  for (let i = 0; i < n; i += 1) out[i] += (rand() * 2 - 1) * 0.01;
  return out;
}

const excerpt = (song, fromSeconds, seconds, { gain = 1, noise = 0, seed = 7 } = {}) => {
  let s = seed;
  const rand = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const start = Math.floor(fromSeconds * LANDMARK_RATE);
  return Float32Array.from(song.subarray(start, start + Math.floor(seconds * LANDMARK_RATE)), (v) => v * gain + (rand() * 2 - 1) * noise);
};

describe('toPcm16', () => {
  test('writes clamped little-endian 16-bit samples', () => {
    const view = new DataView(toPcm16(new Float32Array([0, 1, -1, 3])).buffer);
    expect([0, 1, 2, 3].map((i) => view.getInt16(i * 2, true))).toEqual([0, 32767, -32768, 32767]);
  });
});

describe('landmark matching', () => {
  const songs = [101, 202, 303].map((seed) => ({ seed, audio: makeSong(seed, 40) }));
  const library = songs.map((song, i) => ({ id: `s${i}`, ...fingerprint(song.audio) }));
  const index = buildIndex(library);

  test('fingerprints produce aligned time and hash arrays', () => {
    expect(library[0].hashes.length).toBeGreaterThan(500);
    expect(library[0].times.length).toBe(library[0].hashes.length);
  });

  test('recognises a quiet, noisy 8 s excerpt and where it is in the song', () => {
    const query = fingerprint(excerpt(songs[1].audio, 20, 8, { gain: 0.3, noise: 0.02 }));
    const result = matchQuery(index, query, library.length);
    expect(result).not.toBeNull();
    expect(result.songIndex).toBe(1);
    expect(Math.abs(result.position - 28)).toBeLessThan(1.5); // the excerpt ended at 20 + 8 s
  });

  test('works for every song in the library', () => {
    songs.forEach((song, i) => {
      const result = matchQuery(index, fingerprint(excerpt(song.audio, 10, 8, { noise: 0.01 })), library.length);
      expect(result?.songIndex).toBe(i);
    });
  });

  test('does not claim a match for music that is not in the library', () => {
    const stranger = makeSong(999, 12);
    expect(matchQuery(index, fingerprint(stranger), library.length)).toBeNull();
  });

  test('handles an empty library or query', () => {
    expect(matchQuery(new Map(), { times: new Uint32Array(), hashes: new Uint32Array() }, 0)).toBeNull();
    expect(matchQuery(index, { times: new Uint32Array(), hashes: new Uint32Array() }, 3)).toBeNull();
    expect(FRAME_SECONDS).toBeCloseTo(0.0116, 4);
  });
});

describe('parseSongFileName', () => {
  test('splits "Artist - Title" and strips the extension', () => {
    expect(parseSongFileName('Mariya Takeuchi - Plastic Love.mp3')).toEqual({ artist: 'Mariya Takeuchi', title: 'Plastic Love' });
    expect(parseSongFileName('YOASOBI – アイドル.flac')).toEqual({ artist: 'YOASOBI', title: 'アイドル' });
    expect(parseSongFileName('A - B - C.wav')).toEqual({ artist: 'A', title: 'B - C' });
  });

  test('uses the file name as the title otherwise', () => {
    expect(parseSongFileName('track_01.mp3')).toEqual({ artist: null, title: 'track 01' });
    expect(parseSongFileName('.mp3')).toEqual({ artist: null, title: 'Untitled' });
  });
});
