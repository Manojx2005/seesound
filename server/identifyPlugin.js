// Vite plugin with two server routes, so API keys stay server-side (.env.local):
//   GET  /api/identify                            → which provider and clip format to use
//   POST /api/identify  (WAV clip)              → Shazam via RapidAPI (SHAZAM_RAPIDAPI_KEY) or AudioTag (AUDIOTAG_API_KEY)
//   GET  /api/acoustid                            → { enabled }   (is ACOUSTID_CLIENT_KEY set?)
//   POST /api/acoustid  ({ fingerprint, duration }) → AcoustID     (ACOUSTID_CLIENT_KEY, required)
// For a hosted deployment, the same functions can run as serverless functions.
import { lookupFingerprint, validateLookup } from './acoustid.js';
import { MAX_CLIP_BYTES, isWav } from './audiotag.js';
import { pickProvider, publicConfig } from './providers.js';

const MAX_JSON_BYTES = 64 * 1024;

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

/**
 * Express-style middleware (exported for tests).
 * provider: { name, key, clipSeconds, clipRate, identify } from pickProvider(), or null.
 */
export function createIdentifyMiddleware({ provider = null, now = Date.now } = {}) {
  let lastRequestAt = 0;
  return async function identifyMiddleware(req, res, next) {
    if (req.url !== '/api/identify') return next();
    if (req.method === 'GET') return send(res, 200, publicConfig(provider));
    if (req.method !== 'POST') return send(res, 405, { status: 'error', error: { message: 'Use GET or POST.' } });
    if (!provider) {
      return send(res, 503, { status: 'error', error: { code: 'key', message: 'Add a free SHAZAM_RAPIDAPI_KEY (or AUDIOTAG_API_KEY) to .env.local to identify songs online (see README).' } });
    }
    if (now() - lastRequestAt < MIN_INTERVAL_MS) {
      return send(res, 429, { status: 'error', error: { message: 'Please wait a few seconds between identifications.' } });
    }
    lastRequestAt = now();
    try {
      const bytes = await readBody(req, MAX_CLIP_BYTES);
      if (!isWav(bytes)) return send(res, 400, { status: 'error', error: { message: 'Expected a WAV audio clip.' } });
      return send(res, 200, await provider.identify(bytes, { key: provider.key }));
    } catch (error) {
      const status = error.status ?? 502;
      return send(res, status, { status: 'error', error: { message: status === 413 ? 'Audio clip too large.' : 'Could not reach the recognition service.' } });
    }
  };
}

/** AcoustID route (exported for tests). Without a key it reports { enabled: false }. */
export function createAcoustidMiddleware({ key = '', lookup = lookupFingerprint } = {}) {
  return async function acoustidMiddleware(req, res, next) {
    if (req.url !== '/api/acoustid') return next();
    if (req.method === 'GET') return send(res, 200, { enabled: Boolean(key) });
    if (req.method !== 'POST') return send(res, 405, { status: 'error', error: { message: 'Use GET or POST.' } });
    if (!key) return send(res, 503, { status: 'error', error: { message: 'Add a free ACOUSTID_CLIENT_KEY to .env.local to identify files with AcoustID.' } });
    try {
      const raw = await readBody(req, MAX_JSON_BYTES);
      let body;
      try { body = JSON.parse(new TextDecoder().decode(raw)); } catch { body = null; }
      const problem = validateLookup(body);
      if (problem) return send(res, 400, { status: 'error', error: { message: problem } });
      return send(res, 200, await lookup(body, { key }));
    } catch (error) {
      const status = error.status ?? 502;
      return send(res, status, { status: 'error', error: { message: status === 413 ? 'Request too large.' : 'Could not reach AcoustID.' } });
    }
  };
}

export function identifyPlugin({ shazamKey = '', audiotagKey = '', acoustidKey = '' } = {}) {
  const identify = createIdentifyMiddleware({ provider: pickProvider({ shazamKey, audiotagKey }) });
  const acoustid = createAcoustidMiddleware({ key: acoustidKey });
  const install = (server) => { server.middlewares.use(identify); server.middlewares.use(acoustid); };
  return { name: 'seesound-identify', configureServer: install, configurePreviewServer: install };
}
