import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable } from 'node:stream';
import { describe, expect, test, vi } from 'vitest';
import { createFileAnalysisMiddleware, fileAnalysisPlugin } from '../server/fileAnalysisPlugin.js';
import { encodeWav } from '../src/song/wav.js';

const validWav = () => Buffer.from(encodeWav(new Float32Array(480), 48000));

function makeReq({
  url = '/api/file-analysis',
  method = 'GET',
  remoteAddress = '127.0.0.1',
  headers = { host: 'localhost:5173', 'sec-fetch-site': 'same-origin' },
  body = Buffer.alloc(0),
} = {}) {
  const chunks = Array.isArray(body) ? body : (body.length ? [body] : []);
  return Object.assign(Readable.from(chunks), {
    url,
    method,
    headers,
    socket: { remoteAddress },
  });
}

function makeRes() {
  const res = Object.assign(new EventEmitter(), {
    statusCode: 0,
    destroyed: false,
    headers: {},
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(payload) {
      this.body = payload;
      this.emit('close');
    },
  });
  return res;
}

async function call(mw, opts) {
  const req = makeReq(opts);
  const res = makeRes();
  const next = vi.fn();
  await mw(req, res, next);
  return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null, next };
}

describe('fileAnalysisPlugin middleware', () => {
  test('passes unrelated routes through and wires Vite server hooks', async () => {
    const mw = createFileAnalysisMiddleware({ python: '/usr/bin/python3' });
    const skipped = await call(mw, { url: '/api/other' });
    expect(skipped.next).toHaveBeenCalledOnce();

    const plugin = fileAnalysisPlugin({ python: '' });
    const use = vi.fn();
    plugin.configureServer({ middlewares: { use } });
    plugin.configurePreviewServer({ middlewares: { use } });
    expect(use).toHaveBeenCalledTimes(2);
  });

  test('reports enabled only for configured python on loopback localhost same-origin requests', async () => {
    const enabled = createFileAnalysisMiddleware({ python: 'python' });
    expect((await call(enabled, { remoteAddress: '127.0.0.1' })).json).toEqual({ enabled: true });
    expect((await call(enabled, { remoteAddress: '::1', headers: { host: '[::1]:4173' } })).json).toEqual({ enabled: true });
    expect((await call(enabled, { remoteAddress: '10.0.0.5' })).json).toEqual({ enabled: false });
    expect((await call(enabled, { headers: { host: 'example.com' } })).json).toEqual({ enabled: false });
    expect((await call(enabled, { headers: { host: 'localhost:5173', 'sec-fetch-site': 'cross-site' } })).json).toEqual({ enabled: false });

    const disabled = createFileAnalysisMiddleware({ python: '' });
    expect((await call(disabled)).json).toEqual({ enabled: false });
  });

  test('rejects invalid methods, disabled POST, bad formats, and oversized payloads', async () => {
    const disabled = createFileAnalysisMiddleware({ python: '' });
    expect((await call(disabled, { method: 'DELETE' })).status).toBe(405);
    expect((await call(disabled, { method: 'POST' })).status).toBe(404);

    const mw = createFileAnalysisMiddleware({ python: 'python' });
    const wavHeaders = { host: 'localhost:5173', 'content-type': 'audio/wav' };
    expect((await call(mw, { method: 'POST', url: '/api/file-analysis?mode=other', headers: wavHeaders })).status).toBe(400);
    expect((await call(mw, { method: 'POST', url: '/api/file-analysis?mode=piano', headers: { host: 'localhost:5173', 'content-type': 'text/plain' } })).status).toBe(400);
    expect((await call(mw, { method: 'POST', url: '/api/file-analysis?mode=piano', headers: wavHeaders, body: Buffer.from('not-a-wav-file') })).status).toBe(400);
    expect((await call(mw, {
      method: 'POST',
      url: '/api/file-analysis?mode=beats',
      headers: { ...wavHeaders, 'content-length': String(48000 * 2 * 5 * 60 + 100) },
    })).status).toBe(413);
    expect((await call(mw, {
      method: 'POST',
      url: '/api/file-analysis?mode=beats',
      headers: wavHeaders,
      body: [Buffer.alloc(15_000_000), Buffer.alloc(15_000_000)],
    })).status).toBe(413);
  });

  test('runs the analyzer on valid WAV, cleans up scratch files, guards busy, and maps errors to 500', async () => {
    let release;
    let scratchDir = '';
    const run = vi.fn(async (_py, args) => {
      const outPath = args[args.indexOf('--out') + 1];
      scratchDir = dirname(outPath);
      await new Promise((resolve) => { release = resolve; });
      await writeFile(outPath, JSON.stringify({ model: 'Beat This! small0', beats: [0.5, 1.0], downbeats: [0.5] }));
    });
    const mw = createFileAnalysisMiddleware({ python: 'python', run });
    const headers = { host: 'localhost:5173', 'content-type': 'audio/wav' };

    const firstPromise = call(mw, { method: 'POST', url: '/api/file-analysis?mode=beats', headers, body: validWav() });
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    const busy = await call(mw, { method: 'POST', url: '/api/file-analysis?mode=piano', headers, body: validWav() });
    expect(busy.status).toBe(409);
    expect(busy.json).toEqual({ error: 'busy' });

    release();
    const first = await firstPromise;
    expect(first.status).toBe(200);
    expect(first.json.beats).toEqual([0.5, 1.0]);
    expect(existsSync(scratchDir)).toBe(false);

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const failing = createFileAnalysisMiddleware({ python: 'python', run: vi.fn(async () => { throw new Error('boom'); }) });
      const failed = await call(failing, { method: 'POST', url: '/api/file-analysis?mode=piano', headers, body: validWav() });
      expect(failed.status).toBe(500);
      expect(failed.json).toEqual({ error: 'analysis' });
    } finally {
      errSpy.mockRestore();
    }
  });
});
