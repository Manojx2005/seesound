import { describe, expect, test, vi } from 'vitest';
import { PROVIDERS, pickProvider, publicConfig } from '../server/providers.js';
import { MAX_PCM_BYTES, SHAZAM_HOST, describeStatus, identifyClip, parseShazamResponse, readWav } from '../server/shazam.js';
import { DEFAULT_ONLINE, fetchOnlineConfig } from '../src/song/api.js';
import { encodeWav } from '../src/song/wav.js';

// Shape of a songs/v2/detect answer (trimmed).
const detected = {
  matches: [{ id: '1', offset: 61.24, timeskew: 0, frequencyskew: 0 }],
  track: {
    title: 'Plastic Love',
    subtitle: 'Mariya Takeuchi',
    url: 'https://www.shazam.com/track/1/plastic-love',
    genres: { primary: 'J-Pop' },
    images: { coverart: 'https://is1.example/cover.jpg', coverarthq: 'https://is1.example/cover-hq.jpg' },
    sections: [{ type: 'SONG', metadata: [{ title: 'Album', text: 'Variety' }, { title: 'Released', text: '1984' }] }],
  },
};

const wav44k = (seconds = 5) => encodeWav(new Float32Array(Math.round(44100 * seconds)), 44100);

describe('readWav', () => {
  test('reads the format and PCM data of our own WAV encoder', () => {
    const wav = readWav(encodeWav(new Float32Array(100), 44100));
    expect(wav).toMatchObject({ sampleRate: 44100, channels: 1, bitsPerSample: 16 });
    expect(wav.pcm.length).toBe(200);
  });

  test('rejects non-WAV and too-short input', () => {
    expect(readWav(new Uint8Array(60))).toBeNull();
    expect(readWav(new Uint8Array(10))).toBeNull();
    expect(readWav(null)).toBeNull();
  });
});

describe('parseShazamResponse', () => {
  test('turns a detection into the app song shape, with the position in the song', () => {
    expect(parseShazamResponse(detected)).toEqual({
      status: 'match',
      song: {
        title: 'Plastic Love', artist: 'Mariya Takeuchi', album: 'Variety', releaseDate: '1984', timecode: 61.24,
        genres: ['J-Pop'], artwork: 'https://is1.example/cover-hq.jpg', durationMs: null, link: 'https://www.shazam.com/track/1/plastic-love',
      },
    });
  });

  test('no track means no match; non-https links are dropped', () => {
    expect(parseShazamResponse({ matches: [], tagid: 'x' })).toEqual({ status: 'no-match' });
    expect(parseShazamResponse(null)).toEqual({ status: 'no-match' });
    const odd = parseShazamResponse({ track: { title: 'T', url: 'javascript:alert(1)', images: { coverart: 'http://x/y.jpg' } } });
    expect(odd.song).toMatchObject({ artist: 'Unknown artist', link: null, artwork: null, timecode: null, album: null, genres: [] });
  });
});

describe('describeStatus', () => {
  test('maps key, quota and format problems to blocking or friendly codes', () => {
    expect(describeStatus(403).code).toBe('key');
    expect(describeStatus(401).code).toBe('key');
    expect(describeStatus(429).code).toBe('quota');
    expect(describeStatus(204).code).toBe('format');
    expect(describeStatus(500)).toEqual({ code: 'service', message: 'Shazam answered HTTP 500.' });
  });
});

describe('Shazam identifyClip', () => {
  test('sends base64 raw PCM with the RapidAPI headers and parses the answer', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => detected }));
    const result = await identifyClip(wav44k(1), { key: 'secret', fetchImpl });
    expect(result.status).toBe('match');
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toMatch(/^https:\/\/shazam\.p\.rapidapi\.com\/songs\/v2\/detect\?/);
    expect(init.headers).toMatchObject({ 'X-RapidAPI-Key': 'secret', 'X-RapidAPI-Host': SHAZAM_HOST, 'Content-Type': 'text/plain' });
    expect(Buffer.from(init.body, 'base64').length).toBe(44100 * 2);
  });

  test('caps the upload at the API limit', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({}) }));
    await identifyClip(wav44k(8), { key: 'k', fetchImpl });
    expect(Buffer.from(fetchImpl.mock.calls[0][1].body, 'base64').length).toBeLessThanOrEqual(MAX_PCM_BYTES);
  });

  test('refuses other formats without calling the API, and reports HTTP errors', async () => {
    const fetchImpl = vi.fn();
    expect((await identifyClip(encodeWav(new Float32Array(8000), 8000), { key: 'k', fetchImpl })).error.code).toBe('format');
    expect(fetchImpl).not.toHaveBeenCalled();
    const denied = await identifyClip(wav44k(1), { key: 'k', fetchImpl: async () => ({ ok: false, status: 403 }) });
    expect(denied).toMatchObject({ status: 'error', error: { code: 'key' } });
    const empty = await identifyClip(wav44k(1), { key: 'k', fetchImpl: async () => ({ ok: true, status: 204 }) });
    expect(empty.error.code).toBe('format');
  });
});

describe('providers', () => {
  test('Shazam wins when its key is set, then AudioTag, else none', () => {
    expect(pickProvider({ shazamKey: 's', audiotagKey: 'a' })).toMatchObject({ id: 'shazam', key: 's' });
    expect(pickProvider({ audiotagKey: 'a' })).toMatchObject({ id: 'audiotag', key: 'a' });
    expect(pickProvider({})).toBeNull();
  });

  test('a Shazam clip fits the API limit', () => {
    const { clipSeconds, clipRate } = PROVIDERS.shazam;
    expect(clipSeconds * clipRate * 2).toBeLessThanOrEqual(MAX_PCM_BYTES);
  });

  test('the public config never contains the key', () => {
    const config = publicConfig(pickProvider({ shazamKey: 'secret' }));
    expect(config).toEqual({ enabled: true, provider: 'Shazam', clipSeconds: 5, clipRate: 44100 });
    expect(publicConfig(null)).toEqual({ enabled: false, provider: null });
  });
});

describe('fetchOnlineConfig (browser)', () => {
  test('uses the server answer', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true, provider: 'Shazam', clipSeconds: 5, clipRate: 44100 }) }));
    expect(await fetchOnlineConfig(fetchImpl)).toEqual({ enabled: true, provider: 'Shazam', clipSeconds: 5, clipRate: 44100 });
    expect(fetchImpl).toHaveBeenCalledWith('/api/identify');
  });

  test('falls back to the AudioTag format when disabled, broken or offline', async () => {
    expect(await fetchOnlineConfig(async () => ({ ok: true, json: async () => ({ enabled: false, provider: null }) })))
      .toEqual({ ...DEFAULT_ONLINE, enabled: false });
    expect(await fetchOnlineConfig(async () => ({ ok: false }))).toBe(DEFAULT_ONLINE);
    expect(await fetchOnlineConfig(async () => { throw new Error('offline'); })).toBe(DEFAULT_ONLINE);
    expect((await fetchOnlineConfig(async () => ({ ok: true, json: async () => ({ clipSeconds: -1, clipRate: 'x' }) }))).clipRate).toBe(8000);
  });
});
