import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { initChromaprint } from '../src/song/chromaprint.js';
import { SOURCES, acoustidEnabled, enrichSong, identifyWithAcoustid, libraryHit } from '../src/song/sources.js';

const song = { title: 'T', artist: 'A', artwork: null, genres: [] };

describe('libraryHit', () => {
  test('converts a library match into a hit whose clip started clipSeconds ago', () => {
    const hit = libraryHit({ title: 'Plastic Love', artist: 'Mariya Takeuchi', durationS: 293.4, position: 40 }, 8, 100000);
    expect(hit).toMatchObject({ source: SOURCES.library, identifiedAt: 100000, clipStartedAt: 92000 });
    expect(hit.song).toMatchObject({ title: 'Plastic Love', artist: 'Mariya Takeuchi', timecode: 32, durationMs: 293400, genres: [] });
    expect(libraryHit({ title: 'X', artist: null, durationS: 10, position: 3 }, 8, 0).song).toMatchObject({ artist: '', timecode: 0 });
  });
});

describe('enrichSong', () => {
  test('adds iTunes art and genre only when missing and an artist is known', async () => {
    const lookup = vi.fn(async () => ({ artwork: 'https://a/600.jpg', genres: ['J-Pop'] }));
    expect(await enrichSong(song, lookup)).toMatchObject({ artwork: 'https://a/600.jpg', genres: ['J-Pop'] });
    const complete = { ...song, artwork: 'https://x', genres: ['Rock'] };
    expect(await enrichSong(complete, lookup)).toBe(complete);
    const noArtist = { ...song, artist: '' };
    expect(await enrichSong(noArtist, lookup)).toBe(noArtist);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(await enrichSong({ ...song, artwork: 'https://keep' }, async () => ({ artwork: null, genres: [] }))).toMatchObject({ artwork: 'https://keep', genres: [] });
  });
});

describe('acoustidEnabled', () => {
  test('reads the server flag and treats failures as off', async () => {
    expect(await acoustidEnabled(async () => ({ ok: true, json: async () => ({ enabled: true }) }))).toBe(true);
    expect(await acoustidEnabled(async () => ({ ok: true, json: async () => ({ enabled: false }) }))).toBe(false);
    expect(await acoustidEnabled(async () => ({ ok: false }))).toBe(false);
    expect(await acoustidEnabled(async () => { throw new Error('x'); })).toBe(false);
  });
});

describe('identifyWithAcoustid', () => {
  test('fingerprints the file and posts it to our route', async () => {
    await initChromaprint(readFileSync('node_modules/rusty-chromaprint-wasm/dist/rusty_chromaprint_wasm_bg.wasm'));
    const rate = 11025;
    const decoded = { samples: Float32Array.from({ length: rate * 15 }, (_, i) => 0.3 * Math.sin(i * 0.2 + Math.sin(i / 3000))), sampleRate: rate, seconds: 15 };
    const fetchImpl = vi.fn(async () => ({ json: async () => ({ status: 'no-match' }) }));
    expect(await identifyWithAcoustid(decoded, fetchImpl)).toEqual({ status: 'no-match' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('/api/acoustid');
    expect(JSON.parse(init.body)).toMatchObject({ duration: 15, fingerprint: expect.stringMatching(/^AQ/) });
    expect((await identifyWithAcoustid(decoded, async () => { throw new Error('x'); })).error.code).toBe('offline');
  });
});
