import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import { POLL, describeError, identifyClip, isWav, parseResult } from '../server/audiotag.js';
import { createIdentifyMiddleware } from '../server/identifyPlugin.js';
import { PROVIDERS } from '../server/providers.js';
import { encodeWav } from '../src/song/wav.js';

// Shapes from AudioTag's API document (rev 2.5).
const found = {
  success: true, error: null, result: 'found',
  data: [
    { tracks: [['Hello Mr. Monkey', 'Arabesque', 'Arabesque-II (City Cats)', 1979]], confidence: 285, time: '100 - 170' },
    { tracks: [['Hello Mr. Monkey', 'Arabesque', 'Grand Collection', 2001], ['Arabesque - Hello Mr. Monkey', 'Various', 'All Stars Disco', 2001]], confidence: 321, time: '100 - 200' },
  ],
};

describe('parseResult', () => {
  test('picks the most confident candidate and its first track', () => {
    expect(parseResult(found)).toEqual({
      status: 'match', confidence: 321,
      song: { title: 'Hello Mr. Monkey', artist: 'Arabesque', album: 'Grand Collection', releaseDate: '2001', timecode: null, genres: [], artwork: null, durationMs: null, link: null },
    });
  });

  test('handles wait, not found, empty data and errors', () => {
    expect(parseResult({ success: true, result: 'wait' })).toEqual({ status: 'wait' });
    expect(parseResult({ success: true, result: 'not found' })).toEqual({ status: 'no-match' });
    expect(parseResult({ success: true, result: 'found', data: [{ tracks: [[]] }] })).toEqual({ status: 'no-match' });
    expect(parseResult({ success: true, result: 'invalid token or no recognition results found for the token' }).status).toBe('error');
    expect(parseResult({ success: false, error: 'api key unrecognized' }).error.code).toBe('key');
    expect(parseResult(null).status).toBe('error');
    const sparse = parseResult({ success: true, result: 'found', data: [{ tracks: [['T', '', null, 0]], confidence: 'x' }] });
    expect(sparse).toMatchObject({ confidence: 0, song: { title: 'T', artist: 'Unknown artist', album: null, releaseDate: null } });
  });
});

describe('describeError', () => {
  test('recognises quota, key, short-clip and other errors', () => {
    expect(describeError('credit balance exhausted').code).toBe('quota');
    expect(describeError('credit balance insufficient or exhausted').code).toBe('quota');
    expect(describeError('api key inactive').code).toBe('key');
    expect(describeError('audio duration is too short').code).toBe('short');
    expect(describeError('service temporarily not available')).toMatchObject({ code: 'service', message: expect.stringContaining('temporarily') });
    expect(describeError(undefined).message).toBe('AudioTag couldn’t identify the clip.');
  });
});

describe('identifyClip (async upload, then polling)', () => {
  const reply = (body) => ({ json: async () => body });

  test('uploads the WAV with the key, then polls get_result until found', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(reply({ success: true, token: 'tok123', job_status: 'wait' }))
      .mockResolvedValueOnce(reply({ success: true, result: 'wait' }))
      .mockResolvedValueOnce(reply(found));
    const sleep = vi.fn(async () => {});
    const result = await identifyClip(encodeWav(new Float32Array(8000 * 6), 8000), { key: 'k', fetchImpl, sleep });
    expect(result.status).toBe('match');
    const upload = fetchImpl.mock.calls[0][1].body;
    expect(upload.get('apikey')).toBe('k');
    expect(upload.get('action')).toBe('identify');
    expect(upload.get('file').name).toBe('clip.wav');
    const pollBody = fetchImpl.mock.calls[1][1].body;
    expect(Object.fromEntries(pollBody)).toEqual({ apikey: 'k', action: 'get_result', token: 'tok123' });
    expect(sleep).toHaveBeenCalledWith(POLL.intervalMs);
  });

  test('reports upload errors and gives up after the poll limit', async () => {
    const rejected = await identifyClip(new Uint8Array(4), { key: 'k', fetchImpl: async () => reply({ success: false, error: 'credit balance exhausted' }) });
    expect(rejected.error.code).toBe('quota');
    const waiting = vi.fn().mockResolvedValueOnce(reply({ success: true, token: 't' })).mockResolvedValue(reply({ success: true, result: 'wait' }));
    const timedOut = await identifyClip(new Uint8Array(4), { key: 'k', fetchImpl: waiting, sleep: async () => {}, poll: { intervalMs: 0, maxPolls: 3 } });
    expect(timedOut.error.code).toBe('timeout');
    expect(waiting).toHaveBeenCalledTimes(4);
  });
});

describe('isWav', () => {
  test('checks the RIFF/WAVE header', () => {
    expect(isWav(encodeWav(new Float32Array(100), 8000))).toBe(true);
    expect(isWav(new Uint8Array(60))).toBe(false);
    expect(isWav(null)).toBe(false);
  });
});

describe('identify route', () => {
  const call = async (mw, { url = '/api/identify', method = 'POST', body = new Uint8Array(0) } = {}) => {
    const req = Object.assign(Readable.from([Buffer.from(body)]), { url, method });
    const res = { statusCode: 0, setHeader() {}, end(b) { this.body = b; } };
    const next = vi.fn();
    await mw(req, res, next);
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null, next };
  };
  const wav = () => encodeWav(new Float32Array(8000 * 6), 8000);

  const provider = (overrides = {}) => ({ ...PROVIDERS.audiotag, key: 'k', ...overrides });

  test('explains a missing key, rejects other methods and passes other URLs through', async () => {
    const noKey = await call(createIdentifyMiddleware({ provider: null }), { body: wav() });
    expect(noKey.status).toBe(503);
    expect(noKey.json.error.message).toMatch(/SHAZAM_RAPIDAPI_KEY.*AUDIOTAG_API_KEY/);
    expect((await call(createIdentifyMiddleware({ provider: provider() }), { method: 'PUT' })).status).toBe(405);
    expect((await call(createIdentifyMiddleware({ provider: provider() }), { url: '/x' })).next).toHaveBeenCalled();
  });

  test('GET tells the browser the provider and clip format, never the key', async () => {
    const on = await call(createIdentifyMiddleware({ provider: provider({ key: 'secret' }) }), { method: 'GET' });
    expect(on.json).toEqual({ enabled: true, provider: 'AudioTag', clipSeconds: 12, clipRate: 8000 });
    expect(JSON.stringify(on.json)).not.toMatch(/secret/);
    expect((await call(createIdentifyMiddleware({ provider: null }), { method: 'GET' })).json).toEqual({ enabled: false, provider: null });
  });

  test('forwards a WAV with the server-side key, rejects non-WAV and rate-limits', async () => {
    let clock = 10000;
    const identify = vi.fn(async () => ({ status: 'no-match' }));
    const mw = createIdentifyMiddleware({ provider: provider({ key: 'secret', identify }), now: () => clock });
    expect((await call(mw, { body: wav() })).json).toEqual({ status: 'no-match' });
    expect(identify.mock.calls[0][1]).toEqual({ key: 'secret' });
    expect((await call(mw, { body: wav() })).status).toBe(429);
    clock = 20000;
    expect((await call(mw, { body: new Uint8Array(80) })).status).toBe(400);
  });

  test('turns failures into a friendly 502', async () => {
    const mw = createIdentifyMiddleware({ provider: provider({ identify: async () => { throw new Error('down'); } }), now: () => 99999 });
    const { status, json } = await call(mw, { body: wav() });
    expect(status).toBe(502);
    expect(json.error.message).toMatch(/Could not reach/);
  });
});
