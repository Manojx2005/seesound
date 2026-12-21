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

export const TUNNEL_TIMEOUT_MS = 30_000;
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
  timeoutMs = TUNNEL_TIMEOUT_MS, schedule = setTimeout, cancel = clearTimeout,
}) {
  let state = { state: 'off', phone: null, reason: null };
  let child = null;

  function status() {
    const recorded = readRecorded();
    return recorded ? { state: 'ready', phone: recorded, reason: null } : state;
  }

  function stop() {
    child?.kill();
    child = null;
    if (state.state !== 'failed') state = { state: 'off', phone: null, reason: null };
  }

  function start() {
    if (readRecorded() || state.state === 'starting' || state.state === 'ready') return status();
    state = { state: 'starting', phone: null, reason: null };
    let timer = null;
    const watcher = createTunnelWatcher({
      onUrl(url) {
        cancel(timer);
        state = { state: 'ready', phone: phoneRecord('tunnel', url), reason: null };
      },
      onFail(reason) {
        cancel(timer);
        state = { state: 'failed', phone: null, reason };
        child?.kill();
        child = null;
      },
    });
    try {
      child = spawn(cloudflaredCommand({ exists }), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${port()}`]);
    } catch {
      watcher.fail('missing');
      return status();
    }
    const tunnel = child;
    timer = schedule(() => watcher.timedOut(), timeoutMs);
    tunnel.stdout?.on('data', (chunk) => watcher.feed(chunk));
    tunnel.stderr?.on('data', (chunk) => watcher.feed(chunk));
    tunnel.on('error', () => watcher.fail('missing'));
    tunnel.on('exit', (code) => {
      watcher.exited(code);
      if (child === tunnel) child = null;
      if (state.state === 'ready' || state.state === 'starting') state = { state: 'off', phone: null, reason: null };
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
