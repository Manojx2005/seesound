import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import { MIN_SCORE, lookupFingerprint, parseAcoustidResponse, validateLookup } from '../server/acoustid.js';
import { createAcoustidMiddleware } from '../server/identifyPlugin.js';
import { MAX_FINGERPRINT_SECONDS, chromaprintOf, initChromaprint, toInt16 } from '../src/song/chromaprint.js';

const okResponse = {
  status: 'ok',
  results: [
    { score: 0.4, recordings: [{ title: 'Wrong' }] },
    { score: 0.93, recordings: [{ id: 'abc-123', title: 'Plastic Love', duration: 293, artists: [{ name: 'Mariya Takeuchi' }], releasegroups: [{ type: 'Single', title: 'Plastic Love' }, { type: 'Album', title: 'Variety' }] }] },
  ],
};

describe('Chromaprint (real WASM)', () => {
  test('fingerprints audio in AcoustID format', async () => {
    await initChromaprint(readFileSync('node_modules/rusty-chromaprint-wasm/dist/rusty_chromaprint_wasm_bg.wasm'));
    const rate = 11025;
    const samples = Float32Array.from({ length: rate * 20 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * (440 + 200 * Math.sin(i / rate)) * i) / rate));
    const { fingerprint, seconds } = await chromaprintOf(samples, rate);
    expect(seconds).toBe(20);
    expect(fingerprint).toMatch(/^AQ[A-Za-z0-9_-]+$/);
    expect(validateLookup({ fingerprint, duration: seconds })).toBeNull();
    expect(MAX_FINGERPRINT_SECONDS).toBe(120);
  });

  test('toInt16 clamps', () => {
    expect(Array.from(toInt16(new Float32Array([0, 1, -1, 2])))).toEqual([0, 32767, -32768, 32767]);
  });
});

describe('validateLookup', () => {
  test('rejects bad input', () => {
    expect(validateLookup(null)).toMatch(/Expected JSON/);
    expect(validateLookup({ fingerprint: 'has spaces!', duration: 10 })).toMatch(/fingerprint/);
    expect(validateLookup({ fingerprint: 'x'.repeat(30000), duration: 10 })).toMatch(/fingerprint/);
    expect(validateLookup({ fingerprint: 'AQAA', duration: -1 })).toMatch(/duration/);
    expect(validateLookup({ fingerprint: 'AQAA', duration: 'long' })).toMatch(/duration/);
  });
});

describe('parseAcoustidResponse', () => {
  test('picks the best confident result with artist, album and MusicBrainz link', () => {
    expect(parseAcoustidResponse(okResponse)).toMatchObject({
      status: 'match', score: 0.93,
      song: { title: 'Plastic Love', artist: 'Mariya Takeuchi', album: 'Variety', durationMs: 293000, link: 'https://musicbrainz.org/recording/abc-123', timecode: null },
    });
  });

  test('no confident result is no match; errors are reported', () => {
    expect(parseAcoustidResponse({ status: 'ok', results: [{ score: MIN_SCORE - 0.1, recordings: [{ title: 'X' }] }] })).toEqual({ status: 'no-match' });
    expect(parseAcoustidResponse({ status: 'ok' })).toEqual({ status: 'no-match' });
    expect(parseAcoustidResponse({ status: 'error', error: { code: 4, message: 'invalid API key' } }).error.message).toBe('AcoustID: invalid API key');
    expect(parseAcoustidResponse(null).status).toBe('error');
    const bare = parseAcoustidResponse({ status: 'ok', results: [{ score: 0.9, recordings: [{ title: 'T' }] }] });
    expect(bare.song).toMatchObject({ artist: 'Unknown artist', album: null, durationMs: null, link: null });
  });
});

describe('lookupFingerprint', () => {
  test('posts the key, duration and fingerprint', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => okResponse }));
    const result = await lookupFingerprint({ fingerprint: 'AQAA', duration: 293.4 }, { key: 'k', fetchImpl });
    expect(result.status).toBe('match');
    const body = fetchImpl.mock.calls[0][1].body;
    expect(body.get('client')).toBe('k');
    expect(body.get('duration')).toBe('293');
    expect(body.get('meta')).toBe('recordings releasegroups compress');
  });

  test('reports HTTP errors, but parses AcoustID 400 error bodies', async () => {
    expect((await lookupFingerprint({ fingerprint: 'A', duration: 1 }, { key: 'k', fetchImpl: async () => ({ ok: false, status: 503 }) })).error.code).toBe(503);
    const bad = await lookupFingerprint({ fingerprint: 'A', duration: 1 }, { key: 'k', fetchImpl: async () => ({ ok: false, status: 400, json: async () => ({ status: 'error', error: { message: 'invalid fingerprint' } }) }) });
    expect(bad.error.message).toBe('AcoustID: invalid fingerprint');
  });
});

describe('AcoustID route', () => {
  const call = async (mw, { method = 'POST', body = '', url = '/api/acoustid' } = {}) => {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { url, method });
    const res = { statusCode: 0, setHeader() {}, end(b) { this.body = b; } };
    const next = vi.fn();
    await mw(req, res, next);
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null, next };
  };

  test('reports whether a key is configured and refuses lookups without one', async () => {
    expect((await call(createAcoustidMiddleware({ key: '' }), { method: 'GET' })).json).toEqual({ enabled: false });
    expect((await call(createAcoustidMiddleware({ key: 'k' }), { method: 'GET' })).json).toEqual({ enabled: true });
    expect((await call(createAcoustidMiddleware({ key: '' }), { body: '{}' })).status).toBe(503);
    expect((await call(createAcoustidMiddleware({ key: 'k' }), { method: 'PUT' })).status).toBe(405);
    expect((await call(createAcoustidMiddleware({ key: 'k' }), { url: '/x' })).next).toHaveBeenCalled();
  });

  test('validates the body and forwards with the server key', async () => {
    const lookup = vi.fn(async () => ({ status: 'no-match' }));
    const mw = createAcoustidMiddleware({ key: 'secret', lookup });
    expect((await call(mw, { body: 'not json' })).status).toBe(400);
    const ok = await call(mw, { body: JSON.stringify({ fingerprint: 'AQAA', duration: 200 }) });
    expect(ok.json).toEqual({ status: 'no-match' });
    expect(lookup.mock.calls[0][1]).toEqual({ key: 'secret' });
    const failing = createAcoustidMiddleware({ key: 'k', lookup: async () => { throw new Error('down'); } });
    expect((await call(failing, { body: JSON.stringify({ fingerprint: 'AQAA', duration: 5 }) })).status).toBe(502);
  });
});
