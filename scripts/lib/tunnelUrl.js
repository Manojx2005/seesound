// Finding the public address and failure signals in cloudflared's log output. Pure.
const QUICK_TUNNEL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;
const RATE_LIMITED = /status\s+429|429\s+Too\s+Many\s+Requests/i;
const FAILURE_LINE = /status\s+429|429\s+Too\s+Many\s+Requests|failed to request quick Tunnel|\bERR\b/i;

/** The quick-tunnel URL in a chunk of cloudflared output, or null. */
export const findTunnelUrl = (text) => QUICK_TUNNEL.exec(String(text ?? ''))?.[0] ?? null;

/** True when a cloudflared log chunk reports a quick-tunnel failure (e.g. 429 rate limit or ERR). */
export const isTunnelFailure = (text) => FAILURE_LINE.test(String(text ?? ''));

/** Where cloudflared lives: CLOUDFLARED, else the Windows installer's folder, else whatever is on PATH. */
export function cloudflaredCommand({ env = process.env, platform = process.platform, exists = () => false } = {}) {
  if (env.CLOUDFLARED) return env.CLOUDFLARED;
  if (platform === 'win32') {
    const installed = ['ProgramFiles(x86)', 'ProgramFiles']
      .map((name) => env[name] && `${env[name]}\\cloudflared\\cloudflared.exe`)
      .find((path) => path && exists(path));
    if (installed) return installed;
  }
  return 'cloudflared';
}

/**
 * Watches cloudflared output and lifecycle until either a public URL appears or startup fails.
 * Fires onUrl at most once, or onFail at most once if no URL has appeared yet.
 */
export function createTunnelWatcher({ onUrl, onFail }) {
  let state = 'pending'; // 'pending' | 'ready' | 'failed'

  function fail(reason) {
    if (state !== 'pending') return;
    state = 'failed';
    onFail?.(reason);
  }

  function feed(chunk) {
    const text = String(chunk ?? '');
    if (state === 'pending') {
      const url = findTunnelUrl(text);
      if (url) {
        state = 'ready';
        onUrl?.(url);
        return;
      }
      if (isTunnelFailure(text)) {
        fail(RATE_LIMITED.test(text) ? 'rate-limited' : 'error');
      }
    }
  }

  function exited(code) {
    if (state === 'pending' && code !== 0) fail('exit');
  }

  function timedOut() {
    fail('timeout');
  }

  return { feed, exited, timedOut, fail };
}
