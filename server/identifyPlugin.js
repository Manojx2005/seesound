// Vite plugin: POST /api/identify (body: a WAV clip) → AudD → parsed JSON.
// Runs inside the dev and preview servers so AUDD_API_TOKEN stays server-side.
// For a hosted deployment, the same identifyClip() can run as a serverless function.
import { MAX_CLIP_BYTES, identifyClip, isWav } from './audd.js';

const MIN_INTERVAL_MS = 4000; // protects the free quota from accidental request storms

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('Audio clip too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(chunk);
    });
    req.on('end', () => resolve(new Uint8Array(Buffer.concat(chunks))));
    req.on('error', reject);
  });
}

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
};

/** Express-style middleware (exported for tests). */
export function createIdentifyMiddleware({ token = '', identify = identifyClip, now = Date.now } = {}) {
  let lastRequestAt = 0;
  return async function identifyMiddleware(req, res, next) {
    if (req.url !== '/api/identify') return next();
    if (req.method !== 'POST') return send(res, 405, { status: 'error', error: { message: 'Use POST.' } });
    if (now() - lastRequestAt < MIN_INTERVAL_MS) {
      return send(res, 429, { status: 'error', error: { message: 'Please wait a few seconds between identifications.' } });
    }
    lastRequestAt = now();
    try {
      const bytes = await readBody(req, MAX_CLIP_BYTES);
      if (!isWav(bytes)) return send(res, 400, { status: 'error', error: { message: 'Expected a WAV audio clip.' } });
      return send(res, 200, await identify(bytes, { token }));
    } catch (error) {
      const status = error.status ?? 502;
      return send(res, status, { status: 'error', error: { message: status === 413 ? 'Audio clip too large.' : 'Could not reach the recognition service.' } });
    }
  };
}

export function identifyPlugin({ token = '' } = {}) {
  const middleware = createIdentifyMiddleware({ token });
  return {
    name: 'seesound-identify',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
