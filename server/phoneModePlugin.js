// Vite plugin: phone access from the AR page, with no terminal step. Opening ar.html on the computer asks it to start
// a Cloudflare quick tunnel to this dev server, and the page shows a QR code for the tunnel's https address.
//   GET  /api/phone-url → { state: 'off'|'starting'|'ready'|'failed', phone: { kind, app, ar } | null, reason }
//   POST /api/phone-url → starts the tunnel (if it isn't running) and answers like GET. Only from this computer.
// When `npm run dev:phone` is running instead, its address (scripts/lib/phoneUrlFile.js) is used and nothing starts.
// A tunnel makes the dev server reachable from the internet, so requests that come through it (any Host other than
// this computer) can't start or stop tunnels and can't reach the checklist API, which writes files.
import { spawn as nodeSpawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { phoneRecord, readPhoneUrl } from '../scripts/lib/phoneUrlFile.js';
import { cloudflaredCommand, createTunnelWatcher } from '../scripts/lib/tunnelUrl.js';

export const TUNNEL_TIMEOUT_MS = 90_000;

// A Quick Tunnel can print its URL before connecting, or lose registration without exiting.
export async function checkPhonePage(url) {
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(4500), cache: 'no-store' });
    return response.ok && (await response.text()).includes('<title>SeeSound AR</title>');
  } catch {
    return false;
  }
}
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
/** APIs that change files on this computer: never reachable through a tunnel. */
const LOCAL_ONLY_APIS = ['/api/checklist'];

/** True when a request was addressed to this computer (not arriving through a tunnel). */
export function isLocalRequest(req) {
  const host = String(req.headers?.host ?? '').toLowerCase();
  const name = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
  return LOCAL_HOSTS.has(name);
}

/**
 * The tunnel's lifecycle. spawn, exists, setTimeout and readRecorded are injectable for tests.
 * @param {{ port: () => number }} options port: the dev server's port, read when the tunnel starts
 */
export function createPhoneMode({
  port, spawn = nodeSpawn, exists = existsSync, readRecorded = () => readPhoneUrl(),
  probe = checkPhonePage, timeoutMs = TUNNEL_TIMEOUT_MS, schedule = setTimeout, cancel = clearTimeout,
}) {
  let state = { state: 'off', phone: null, reason: null };
  let child = null;
  let timer;
  let healthTimer;
  let generation = 0;

  function status() {
    const recorded = readRecorded();
    return recorded ? { state: 'ready', phone: recorded, reason: null } : state;
  }

  function stop() {
    generation++;
    cancel(timer);
    cancel(healthTimer);
    const old = child;
    child = null;
    old?.kill();
    if (state.state !== 'failed') state = { state: 'off', phone: null, reason: null };
  }

  function start() {
    if (readRecorded() || state.state === 'starting' || state.state === 'ready') return status();
    state = { state: 'starting', phone: null, reason: null };
    const current = ++generation;
    function fail(reason) {
      if (current !== generation) return;
      stop();
      state = { state: 'failed', phone: null, reason };
    }
    async function verify(phone, misses = 0) {
      const ok = await probe(phone.ar);
      if (current !== generation) return;
      if (ok) {
        cancel(timer);
        state = { state: 'ready', phone, reason: null };
      } else if (state.state === 'ready' && misses >= 2) {
        stop();
        start();
        return;
      }
      healthTimer = schedule(() => verify(phone, ok ? 0 : misses + 1), ok ? 20000 : 2000);
    }
    const watcher = createTunnelWatcher({
      onUrl(url) {
        if (current !== generation) return;
        const phone = phoneRecord('tunnel', url);
        // Avoid caching a negative DNS answer while the new hostname is being published.
        if (probe) {
          healthTimer = schedule(() => verify(phone), 12000);
          return;
        }
        cancel(timer);
        state = { state: 'ready', phone, reason: null };
      },
      onFail: fail,
    });
    try {
      child = spawn(cloudflaredCommand({ exists }), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port()}`]);
    } catch {
      watcher.fail('missing');
      return status();
    }
    const tunnel = child;
    timer = schedule(() => fail('timeout'), timeoutMs);
    tunnel.stdout?.on('data', (chunk) => watcher.feed(chunk));
    tunnel.stderr?.on('data', (chunk) => watcher.feed(chunk));
    tunnel.on('error', () => watcher.fail('missing'));
    tunnel.on('exit', (code) => {
      if (current !== generation) return;
      watcher.exited(code);
      if (current === generation) stop();
    });
    return status();
  }

  return { start, stop, status };
}

const send = (res, status, body) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
};

/** Middleware (exported for tests). */
export function createPhoneModeMiddleware(mode) {
  return function phoneModeMiddleware(req, res, next) {
    const path = String(req.url ?? '').split('?')[0];
    if (LOCAL_ONLY_APIS.some((api) => path.startsWith(api)) && !isLocalRequest(req)) {
      return send(res, 403, { error: 'Only available on the computer running SeeSound.' });
    }
    if (path !== '/api/phone-url') return next();
    if (req.method === 'GET') return send(res, 200, mode.status());
    if (req.method !== 'POST') return send(res, 405, { error: 'Use GET or POST.' });
    if (!isLocalRequest(req)) return send(res, 403, { error: 'Phone access can only be started on the computer running SeeSound.' });
    return send(res, 200, mode.start());
  };
}

export function phoneModePlugin() {
  return {
    name: 'seesound-phone-mode',
    configureServer(server) {
      const mode = createPhoneMode({ port: () => server.httpServer?.address()?.port ?? server.config.server.port ?? 5173 });
      server.middlewares.use(createPhoneModeMiddleware(mode));
      server.httpServer?.once('close', mode.stop);
      process.once('exit', mode.stop);
    },
  };
}
