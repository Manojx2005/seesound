import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import {
  artworkUrl, buildAuddForm, identifyClip, isWav, parseAuddResponse, parseTimecode,
} from '../server/audd.js';
import { createIdentifyMiddleware } from '../server/identifyPlugin.js';
import { encodeWav } from '../src/song/wav.js';

const sampleMatch = {
  status: 'success',
  result: {
    artist: 'Mariya Takeuchi', title: 'Plastic Love', album: 'Variety', release_date: '1984-04-25', timecode: '01:05',
    song_link: 'https://lis.tn/example',
    apple_music: { genreNames: ['J-Pop', 'Music'], durationInMillis: 293000, artwork: { url: 'https://is1-ssl.mzstatic.com/image/{w}x{h}bb.jpg' } },
  },
};

describe('parsing helpers', () => {
  test('parseTimecode handles mm:ss and h:mm:ss and rejects junk', () => {
    expect(parseTimecode('02:32')).toBe(152);
    expect(parseTimecode('1:02:03')).toBe(3723);
    expect(parseTimecode('abc')).toBeNull();
    expect(parseTimecode(null)).toBeNull();
  });

  test('artworkUrl fills the size template and requires https', () => {
    expect(artworkUrl({ url: 'https://x/{w}x{h}bb.jpg' }, 300)).toBe('https://x/300x300bb.jpg');
    expect(artworkUrl({ url: 'http://x/{w}x{h}.jpg' })).toBeNull();
    expect(artworkUrl(null)).toBeNull();
  });

  test('isWav checks the RIFF/WAVE header', () => {
    expect(isWav(encodeWav(new Float32Array(100), 16000))).toBe(true);
    expect(isWav(new Uint8Array(60))).toBe(false);
    expect(isWav(null)).toBe(false);
  });
});

describe('parseAuddResponse', () => {
  test('extracts the song, dropping the generic "Music" genre', () => {
    expect(parseAuddResponse(sampleMatch)).toEqual({
      status: 'match',
      song: {
        title: 'Plastic Love', artist: 'Mariya Takeuchi', album: 'Variety', releaseDate: '1984-04-25', timecode: 65,
        genres: ['J-Pop'], artwork: 'https://is1-ssl.mzstatic.com/image/600x600bb.jpg', durationMs: 293000, link: 'https://lis.tn/example',
      },
    });
  });

  test('handles no match, missing Apple data and errors', () => {
    expect(parseAuddResponse({ status: 'success', result: null })).toEqual({ status: 'no-match' });
    expect(parseAuddResponse({ status: 'success', result: [] })).toEqual({ status: 'no-match' });
    const bare = parseAuddResponse({ status: 'success', result: { title: 'X', artist: 'Y', song_link: 'javascript:alert(1)' } });
    expect(bare.song).toMatchObject({ title: 'X', genres: [], artwork: null, link: null, timecode: null });
    expect(parseAuddResponse({ status: 'error', error: { error_code: 901 } }).error.message).toMatch(/free AudD limit/);
    expect(parseAuddResponse({ status: 'error', error: { error_code: 900 } }).error.message).toMatch(/invalid/);
    expect(parseAuddResponse({ status: 'error', error: { error_code: 300 } }).error.message).toMatch(/#300/);
    expect(parseAuddResponse(null).status).toBe('error');
  });
});

describe('identifyClip', () => {
  test('sends the clip (and token when given) and parses the answer', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => sampleMatch }));
    const result = await identifyClip(encodeWav(new Float32Array(10), 16000), { token: 'abc', fetchImpl });
    expect(result.status).toBe('match');
    const form = fetchImpl.mock.calls[0][1].body;
    expect(form.get('api_token')).toBe('abc');
    expect(form.get('return')).toBe('apple_music');
    expect(buildAuddForm(new Uint8Array(4), '').get('api_token')).toBeNull();
  });

  test('reports HTTP failures', async () => {
    const result = await identifyClip(new Uint8Array(4), { fetchImpl: async () => ({ ok: false, status: 503 }) });
    expect(result).toMatchObject({ status: 'error', error: { code: 503 } });
  });
});

describe('identify middleware', () => {
  const call = async (middleware, { url = '/api/identify', method = 'POST', body = new Uint8Array(0) } = {}) => {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { url, method });
    const res = { statusCode: 0, headers: {}, body: '', setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
    const next = vi.fn();
    await middleware(req, res, next);
    return { res, next, json: res.body ? JSON.parse(res.body) : null };
  };

  test('passes other URLs through and rejects non-POST', async () => {
    const mw = createIdentifyMiddleware({ identify: vi.fn() });
    expect((await call(mw, { url: '/other' })).next).toHaveBeenCalled();
    expect((await call(mw, { method: 'GET' })).res.statusCode).toBe(405);
  });

  test('forwards a WAV with the server-side token, rejects non-WAV and rate-limits', async () => {
    let clock = 0;
    const identify = vi.fn(async () => ({ status: 'no-match' }));
    const mw = createIdentifyMiddleware({ token: 'secret', identify, now: () => clock });
    clock = 10000;
    const ok = await call(mw, { body: encodeWav(new Float32Array(50), 16000) });
    expect(ok.json).toEqual({ status: 'no-match' });
    expect(identify.mock.calls[0][1]).toEqual({ token: 'secret' });
    expect((await call(mw, { body: encodeWav(new Float32Array(50), 16000) })).res.statusCode).toBe(429);
    clock = 20000;
    expect((await call(mw, { body: new Uint8Array(80) })).res.statusCode).toBe(400);
  });

  test('turns upstream failures into a friendly 502', async () => {
    const mw = createIdentifyMiddleware({ identify: async () => { throw new Error('down'); }, now: () => 99999 });
    const { res, json } = await call(mw, { body: encodeWav(new Float32Array(50), 16000) });
    expect(res.statusCode).toBe(502);
    expect(json.error.message).toMatch(/Could not reach/);
  });
});
