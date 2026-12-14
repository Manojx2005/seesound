import { describe, expect, it } from 'vitest';
import { cloudflaredCommand, findTunnelUrl } from '../scripts/lib/tunnelUrl.js';

describe('findTunnelUrl', () => {
  it('picks the quick-tunnel address out of cloudflared logs', () => {
    const log = '2026-12-14T00:00:00Z INF |  https://brave-otter-sky-moon.trycloudflare.com                    |';
    expect(findTunnelUrl(log)).toBe('https://brave-otter-sky-moon.trycloudflare.com');
  });

  it('ignores other lines', () => {
    expect(findTunnelUrl('INF Requesting new quick Tunnel on trycloudflare.com...')).toBeNull();
    expect(findTunnelUrl(undefined)).toBeNull();
  });
});

describe('cloudflaredCommand', () => {
  it('prefers an explicit path', () => {
    expect(cloudflaredCommand({ env: { CLOUDFLARED: '/opt/cf' }, platform: 'linux' })).toBe('/opt/cf');
  });

  it('finds the Windows install folder even before PATH is refreshed', () => {
    const env = { 'ProgramFiles(x86)': 'C:\\Program Files (x86)', ProgramFiles: 'C:\\Program Files' };
    const exists = (path) => path.startsWith('C:\\Program Files (x86)');
    expect(cloudflaredCommand({ env, platform: 'win32', exists })).toBe('C:\\Program Files (x86)\\cloudflared\\cloudflared.exe');
    expect(cloudflaredCommand({ env, platform: 'win32', exists: () => false })).toBe('cloudflared');
  });

  it('falls back to PATH elsewhere', () => {
    expect(cloudflaredCommand({ env: {}, platform: 'darwin' })).toBe('cloudflared');
  });
});
