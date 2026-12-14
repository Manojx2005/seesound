import { describe, expect, it, vi } from 'vitest';
import { pickLanAddress, phoneUrls } from '../scripts/lib/lanAddress.js';
import { certificateSteps, lanBanner, qrText } from '../scripts/lib/phoneHelp.js';
import { createTunnelWatcher, isTunnelFailure } from '../scripts/lib/tunnelUrl.js';

describe('pickLanAddress', () => {
  it('prefers 192.168.x.x over 10.x.x.x over 172.16-31.x.x and skips virtual/internal/link-local interfaces', () => {
    const interfaces = {
      Loopback: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
      'vEthernet (WSL)': [{ family: 'IPv4', internal: false, address: '192.168.100.1' }],
      Tailscale: [{ family: 'IPv4', internal: false, address: '100.64.0.1' }],
      Docker0: [{ family: 'IPv4', internal: false, address: '172.17.0.1' }],
      Ethernet: [
        { family: 'IPv6', internal: false, address: 'fe80::1' },
        { family: 'IPv4', internal: false, address: '169.254.12.34' },
        { family: 'IPv4', internal: false, address: '172.20.10.2' },
      ],
      'Wi-Fi': [{ family: 4, internal: false, address: '10.0.0.42' }],
    };
    expect(pickLanAddress(interfaces)).toBe('10.0.0.42');

    interfaces['Wi-Fi 2'] = [{ family: 'IPv4', internal: false, address: '192.168.1.25' }];
    expect(pickLanAddress(interfaces)).toBe('192.168.1.25');
  });

  it('falls back to 172.16-31.x.x or other public IPv4 and returns null when none exist', () => {
    expect(pickLanAddress({ eth0: [{ family: 'IPv4', internal: false, address: '172.16.5.9' }] })).toBe('172.16.5.9');
    expect(pickLanAddress({ eth0: [{ family: 'IPv4', internal: false, address: '172.32.0.1' }] })).toBe('172.32.0.1');
    expect(pickLanAddress({ lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }] })).toBeNull();
    expect(pickLanAddress(null)).toBeNull();
  });

  it('builds app and AR URLs', () => {
    expect(phoneUrls('192.168.1.25', 5173, 'https')).toEqual({
      app: 'https://192.168.1.25:5173/',
      ar: 'https://192.168.1.25:5173/ar.html',
    });
  });
});

describe('tunnel failure detection and watcher', () => {
  it('detects 429 rate limits and tunnel errors', () => {
    expect(isTunnelFailure('ERR failed to unmarshal quick Tunnel: status 429')).toBe(true);
    expect(isTunnelFailure('429 Too Many Requests')).toBe(true);
    expect(isTunnelFailure('failed to request quick Tunnel on trycloudflare.com')).toBe(true);
    expect(isTunnelFailure('INF Requesting new quick Tunnel...')).toBe(false);
  });

  it('fires onUrl once and ignores subsequent error lines once ready', () => {
    const onUrl = vi.fn();
    const onFail = vi.fn();
    const watcher = createTunnelWatcher({ onUrl, onFail });
    watcher.feed('INF |  https://warm-light-stage.trycloudflare.com  |');
    watcher.feed('INF |  https://second-url.trycloudflare.com  |');
    watcher.feed('ERR temporary disconnect');
    watcher.timedOut();
    watcher.exited(1);
    expect(onUrl).toHaveBeenCalledTimes(1);
    expect(onUrl).toHaveBeenCalledWith('https://warm-light-stage.trycloudflare.com');
    expect(onFail).not.toHaveBeenCalled();
  });

  it('fires onFail once with the right reason on 429, generic ERR, exit or timeout', () => {
    const onFail429 = vi.fn();
    const w1 = createTunnelWatcher({ onUrl: vi.fn(), onFail: onFail429 });
    w1.feed('ERR failed: status 429');
    w1.feed('ERR another error');
    expect(onFail429).toHaveBeenCalledTimes(1);
    expect(onFail429).toHaveBeenCalledWith('rate-limited');

    const onFailErr = vi.fn();
    const w2 = createTunnelWatcher({ onUrl: vi.fn(), onFail: onFailErr });
    w2.feed('ERR connection refused');
    expect(onFailErr).toHaveBeenCalledWith('error');

    const onFailTimeout = vi.fn();
    const w3 = createTunnelWatcher({ onUrl: vi.fn(), onFail: onFailTimeout });
    w3.timedOut();
    expect(onFailTimeout).toHaveBeenCalledWith('timeout');

    const onFailExit = vi.fn();
    const w4 = createTunnelWatcher({ onUrl: vi.fn(), onFail: onFailExit });
    w4.exited(0);
    expect(onFailExit).not.toHaveBeenCalled();
    w4.exited(1);
    expect(onFailExit).toHaveBeenCalledWith('exit');
  });
});

describe('phoneHelp', () => {
  it('prints iPhone Safari and Android Chrome certificate steps and a multi-line Unicode QR', () => {
    const steps = certificateSteps('192.168.1.25');
    expect(steps).toContain('iPhone (Safari)');
    expect(steps).toContain('visit this website');
    expect(steps).toContain('Android (Chrome)');
    expect(steps).toContain('Proceed to 192.168.1.25 (unsafe)');

    const qr = qrText('https://192.168.1.25:5173/ar.html');
    const lines = qr.trim().split('\n');
    expect(lines.length).toBeGreaterThan(8);
    expect(qr).toMatch(/[█▀▄]/);

    const banner = lanBanner({
      ar: 'https://192.168.1.25:5173/ar.html',
      app: 'https://192.168.1.25:5173/',
      qr,
      host: '192.168.1.25',
    });
    expect(banner).toContain('https://192.168.1.25:5173/ar.html');
    expect(banner).toContain('Show Details');
  });
});
