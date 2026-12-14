// Finding the public address in cloudflared's log output. Pure.
const QUICK_TUNNEL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

/** The quick-tunnel URL in a chunk of cloudflared output, or null. */
export const findTunnelUrl = (text) => QUICK_TUNNEL.exec(String(text ?? ''))?.[0] ?? null;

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
