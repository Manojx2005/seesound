import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execute = promisify(execFile);
const SCRIPT = fileURLToPath(new URL('../eval/sound_bench/offline_models.py', import.meta.url));
const MAX_BYTES = 48000 * 2 * 5 * 60 + 44;
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOCAL_HOST = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

function json(res, status, data) {
  if (res.destroyed) return;
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

function isAnalysisWav(bytes) {
  return bytes.length > 44 && bytes.length % 2 === 0
    && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.readUInt32LE(4) === bytes.length - 8
    && bytes.toString('ascii', 8, 16) === 'WAVEfmt ' && bytes.readUInt32LE(16) === 16
    && bytes.readUInt16LE(20) === 1 && bytes.readUInt16LE(22) === 1
    && bytes.readUInt32LE(24) === 48000 && bytes.readUInt16LE(34) === 16
    && bytes.toString('ascii', 36, 40) === 'data' && bytes.readUInt32LE(40) === bytes.length - 44;
}

export function createFileAnalysisMiddleware({ python = '', run = execute } = {}) {
  let busy = false;
  return async (req, res, next) => {
    const [path, query] = (req.url ?? '').split('?', 2);
    if (path !== '/api/file-analysis') return next();
    const enabled = Boolean(python) && LOOPBACK.has(req.socket.remoteAddress) && LOCAL_HOST.test(req.headers.host ?? '')
      && !['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']);
    if (req.method === 'GET') return json(res, 200, { enabled });
    if (req.method !== 'POST') return json(res, 405, { error: 'method' });
    if (!enabled) return json(res, 404, { error: 'unavailable' });
    const mode = new URLSearchParams(query).get('mode');
    if (!['piano', 'beats'].includes(mode) || req.headers['content-type'] !== 'audio/wav') {
      return json(res, 400, { error: 'format' });
    }
    if (Number(req.headers['content-length']) > MAX_BYTES) return json(res, 413, { error: 'length' });
    if (busy) return json(res, 409, { error: 'busy' });

    busy = true;
    const abort = new AbortController();
    const cancel = () => abort.abort();
    res.once('close', cancel);
    let scratch;
    try {
      let size = 0;
      const chunks = [];
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > MAX_BYTES) return json(res, 413, { error: 'length' });
        chunks.push(chunk);
      }
      const wav = Buffer.concat(chunks);
      if (!isAnalysisWav(wav)) return json(res, 400, { error: 'format' });
      scratch = await mkdtemp(join(tmpdir(), 'seesound-file-'));
      const audio = join(scratch, 'input.wav');
      const output = join(scratch, 'result.json');
      await writeFile(audio, wav);
      await run(python, [SCRIPT, mode, '--audio', audio, '--out', output], {
        timeout: 10 * 60 * 1000, signal: abort.signal, windowsHide: true,
      });
      json(res, 200, JSON.parse(await readFile(output, 'utf8')));
    } catch (error) {
      if (!abort.signal.aborted) {
        console.error('SeeSound file analysis failed', error.stderr || error.message);
        json(res, 500, { error: 'analysis' });
      }
    } finally {
      res.removeListener('close', cancel);
      try {
        if (scratch) await Promise.all(['input.wav', 'result.json'].map((name) => rm(join(scratch, name), { force: true })));
        if (scratch) await rmdir(scratch);
      } catch {
        // An interrupted child can briefly retain its output file on Windows.
      } finally {
        busy = false;
      }
    }
  };
}

export function fileAnalysisPlugin(options) {
  const install = (server) => { server.middlewares.use(createFileAnalysisMiddleware(options)); };
  return { name: 'seesound-file-analysis', configureServer: install, configurePreviewServer: install };
}
