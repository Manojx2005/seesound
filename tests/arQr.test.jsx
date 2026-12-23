// @vitest-environment jsdom
import { EventEmitter } from 'node:events';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isOnThisComputer, isTouchDevice, phoneAccess, phoneArAddress, qrPath } from '../src/ar/phoneAddress.js';
import { PhoneQr } from '../src/ar/PhoneQr.jsx';
import { MAX_POLLS, POLL_MS } from '../src/ar/usePhoneAccess.js';
import { PhoneSheet } from '../src/components/PhoneSheet.jsx';
import { createPhoneMode, createPhoneModeMiddleware, isLocalRequest } from '../server/phoneModePlugin.js';
import { PHONE_URL_FILE, clearPhoneUrl, isPhoneUrl, phoneRecord, readPhoneUrl, writePhoneUrl } from '../scripts/lib/phoneUrlFile.js';

const TUNNEL_URL = 'https://quiet-river.trycloudflare.com';
const TUNNEL = { kind: 'tunnel', app: `${TUNNEL_URL}/`, ar: `${TUNNEL_URL}/ar.html` };
const LOCAL = { protocol: 'http:', hostname: 'localhost', origin: 'http://localhost:5173' };

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('which address the phone gets', () => {
  it('uses the page itself when it is already on a reachable https address', () => {
    const here = { protocol: 'https:', hostname: 'quiet-river.trycloudflare.com', origin: TUNNEL_URL };
    expect(phoneArAddress(here, '/', null)).toEqual({ url: TUNNEL.ar, kind: 'here' });
    expect(phoneArAddress(LOCAL, '/', TUNNEL)).toEqual({ url: TUNNEL.ar, kind: 'tunnel' });
    expect(phoneArAddress(LOCAL, '/', null)).toBeNull();
    expect(phoneArAddress({ protocol: 'https:', hostname: '127.0.0.1', origin: 'https://127.0.0.1' }, '/', null)).toBeNull();
  });

  it('tells phones from computers, and this computer from other addresses', () => {
    expect(isTouchDevice({ matchMedia: () => ({ matches: true }) })).toBe(true);
    expect(isTouchDevice({})).toBe(false);
    expect(isOnThisComputer(LOCAL)).toBe(true);
    expect(isOnThisComputer({ hostname: 'quiet-river.trycloudflare.com' })).toBe(false);
  });

  it('asks the dev server, starting the tunnel on request, and copes without the API', async () => {
    const ok = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ state: 'ready', phone: TUNNEL, reason: null }) });
    expect(await phoneAccess(ok, { start: true })).toMatchObject({ state: 'ready', phone: TUNNEL });
    expect(ok).toHaveBeenCalledWith('/api/phone-url', { method: 'POST', cache: 'no-store' });
    expect((await phoneAccess(vi.fn().mockResolvedValue({ ok: false }))).state).toBe('unavailable');
    expect((await phoneAccess(vi.fn().mockRejectedValue(new Error('offline')))).state).toBe('unavailable');
    expect((await phoneAccess(vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) }))).state).toBe('unavailable');
  });

  it('draws the QR code as unit squares', () => {
    const { d, size } = qrPath(TUNNEL.ar);
    expect(size).toBeGreaterThan(20);
    expect(d).toMatch(/^M\d+ \d+h1v1h-1z/);
  });
});

function fakeCloudflared() {
  const child = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.kill = vi.fn(() => child.emit('exit', null));
  return child;
}

describe('phone mode on the dev server', () => {
  const makeMode = (overrides = {}) => {
    const child = fakeCloudflared();
    const spawn = vi.fn(() => child);
    const timers = [];
    const mode = createPhoneMode({
      port: () => 5173, probe: null, spawn, exists: () => false, readRecorded: () => null,
      schedule: (fn) => { timers.push(fn); return timers.length; }, cancel: vi.fn(), ...overrides,
    });
    return { mode, child, spawn, timers };
  };

  it('starts one tunnel to this server and reports its address', () => {
    const { mode, child, spawn } = makeMode();
    expect(mode.status().state).toBe('off');
    expect(mode.start().state).toBe('starting');
    expect(spawn).toHaveBeenCalledWith('cloudflared', ['tunnel', '--no-autoupdate', '--url', 'http://localhost:5173']);
    mode.start(); // already starting: no second tunnel
    expect(spawn).toHaveBeenCalledTimes(1);
    child.stderr.emit('data', `INF |  ${TUNNEL_URL}  |`);
    expect(mode.status()).toEqual({ state: 'ready', phone: TUNNEL, reason: null });
    mode.stop();
    expect(child.kill).toHaveBeenCalled();
    expect(mode.status().state).toBe('off');
  });

  it('waits for the public page and replaces an unresponsive tunnel even if the process is alive', async () => {
    const probe = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValue(false);
    const { mode, child, timers, spawn } = makeMode({ probe });
    mode.start();
    child.stderr.emit('data', TUNNEL_URL);
    expect(mode.status().state).toBe('starting');
    await timers[1]();
    expect(mode.status().state).toBe('starting');
    await timers[2]();
    expect(mode.status().state).toBe('ready');
    await timers[3]();
    await timers[4]();
    expect(mode.status().state).toBe('ready');
    await timers[5]();
    expect(child.kill).toHaveBeenCalledOnce();
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(mode.status().state).toBe('starting');
  });

  it('reports why the tunnel failed, and can start again after', () => {
    const { mode, child, timers } = makeMode();
    mode.start();
    child.stderr.emit('data', 'ERR failed to request quick Tunnel: status 429 Too Many Requests');
    expect(mode.status()).toEqual({ state: 'failed', phone: null, reason: 'rate-limited' });
    const second = makeMode();
    second.mode.start();
    second.timers[0](); // 30 s with no address
    expect(second.mode.status().reason).toBe('timeout');
    expect(timers).toHaveLength(1);
  });

  it('says cloudflared is missing when it cannot be started', () => {
    const { mode } = makeMode({ spawn: () => { throw new Error('ENOENT'); } });
    expect(mode.start()).toEqual({ state: 'failed', phone: null, reason: 'missing' });
    const errored = makeMode();
    errored.mode.start();
    errored.child.emit('error', new Error('spawn cloudflared ENOENT'));
    expect(errored.mode.status().reason).toBe('missing');
  });

  it('goes back to off when a running tunnel stops', () => {
    const { mode, child } = makeMode();
    mode.start();
    child.stdout.emit('data', TUNNEL_URL);
    child.emit('exit', 1);
    expect(mode.status().state).toBe('off');
  });

  it('uses the npm run dev:phone address when that is running, starting nothing', () => {
    const { mode, spawn } = makeMode({ readRecorded: () => TUNNEL });
    expect(mode.start()).toEqual({ state: 'ready', phone: TUNNEL, reason: null });
    expect(spawn).not.toHaveBeenCalled();
  });

  it('answers only this computer for starting, and keeps file-writing APIs off the tunnel', () => {
    const mode = { status: vi.fn(() => ({ state: 'off' })), start: vi.fn(() => ({ state: 'starting' })) };
    const middleware = createPhoneModeMiddleware(mode);
    const call = (url, method, host) => {
      const res = { setHeader: vi.fn(), end: vi.fn() };
      const next = vi.fn();
      middleware({ url, method, headers: { host } }, res, next);
      return { status: res.statusCode, body: res.end.mock.calls[0] ? JSON.parse(res.end.mock.calls[0][0]) : null, next };
    };
    expect(call('/api/phone-url', 'GET', 'localhost:5173').body).toEqual({ state: 'off' });
    expect(call('/api/phone-url', 'POST', 'localhost:5173').body).toEqual({ state: 'starting' });
    expect(call('/api/phone-url', 'POST', 'quiet-river.trycloudflare.com').status).toBe(403);
    expect(call('/api/phone-url', 'DELETE', 'localhost:5173').status).toBe(405);
    expect(call('/api/checklist', 'POST', 'quiet-river.trycloudflare.com').status).toBe(403);
    expect(call('/api/checklist', 'POST', '127.0.0.1:5173').next).toHaveBeenCalled();
    expect(call('/ar.html', 'GET', 'quiet-river.trycloudflare.com').next).toHaveBeenCalled();
    expect(mode.start).toHaveBeenCalledTimes(1);
    expect(isLocalRequest({ headers: { host: '[::1]:5173' } })).toBe(true);
    expect(isLocalRequest({ headers: {} })).toBe(false);
  });
});

describe('phone address file (written by npm run dev:phone)', () => {
  it('accepts only https addresses a phone can use', () => {
    expect(isPhoneUrl('https://192.168.1.20:5173/')).toBe(true);
    expect(isPhoneUrl('http://192.168.1.20:5173/')).toBe(false);
    expect(isPhoneUrl('not a url')).toBe(false);
    expect(phoneRecord('lan', 'https://192.168.1.20:5173')).toEqual({ kind: 'lan', app: 'https://192.168.1.20:5173/', ar: 'https://192.168.1.20:5173/ar.html' });
    expect(() => phoneRecord('lan', 'http://192.168.1.20:5173')).toThrow(/https/);
    expect(() => phoneRecord('bluetooth', 'https://x.y')).toThrow(/unknown/);
  });

  it('writes, reads back and clears the record, ignoring anything invalid', () => {
    const files = new Map();
    writePhoneUrl(TUNNEL, '/repo', { mkdirSync: vi.fn(), writeFileSync: (file, text) => files.set(file, text) });
    const [[file, text]] = [...files];
    expect(file.replace(/\\/g, '/')).toBe(`/repo/${PHONE_URL_FILE.replace(/\\/g, '/')}`);
    expect(readPhoneUrl('/repo', () => text)).toEqual(TUNNEL);
    expect(readPhoneUrl('/repo', () => JSON.stringify({ kind: 'lan', app: 'http://x/', ar: 'http://x/ar.html' }))).toBeNull();
    expect(readPhoneUrl('/repo', () => { throw new Error('missing'); })).toBeNull();
    const remove = vi.fn();
    clearPhoneUrl('/repo', remove);
    expect(remove).toHaveBeenCalledWith(expect.stringContaining('phone-url.json'), { force: true });
  });
});

const answer = (body) => ({ ok: true, json: async () => body });
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

describe('PhoneQr on the AR start screen', () => {
  it('starts phone access, waits for the tunnel, then shows the QR code', async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn()
      .mockResolvedValueOnce(answer({ state: 'starting', phone: null, reason: null }))
      .mockResolvedValueOnce(answer({ state: 'ready', phone: TUNNEL, reason: null }));
    render(<PhoneQr fetcher={fetcher} location={LOCAL} />);
    await flush();
    expect(screen.getByRole('status').textContent).toContain('Opening phone access');
    expect(fetcher).toHaveBeenNthCalledWith(1, '/api/phone-url', { method: 'POST', cache: 'no-store' });
    await act(async () => { vi.advanceTimersByTime(POLL_MS); });
    await flush();
    expect(screen.getByRole('img', { name: 'QR code for the AR camera on your phone' })).toBeTruthy();
    expect(screen.getByRole('link', { name: TUNNEL.ar })).toBeTruthy();
    expect(fetcher).toHaveBeenNthCalledWith(2, '/api/phone-url', { method: 'GET', cache: 'no-store' });
  });

  it('shows why it failed, and tries again on request', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(answer({ state: 'failed', phone: null, reason: 'missing' }))
      .mockResolvedValueOnce(answer({ state: 'ready', phone: TUNNEL, reason: null }));
    render(<PhoneQr fetcher={fetcher} location={LOCAL} />);
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('winget install --id Cloudflare.cloudflared');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    await flush();
    expect(screen.getByRole('img')).toBeTruthy();
  });

  it('counts a tunnel that stops, or never answers, as failed', async () => {
    render(<PhoneQr fetcher={vi.fn().mockResolvedValue(answer({ state: 'off', phone: null, reason: null }))} location={LOCAL} />);
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('could not start');
    cleanup();

    vi.useFakeTimers();
    render(<PhoneQr fetcher={vi.fn().mockResolvedValue(answer({ state: 'starting', phone: null, reason: null }))} location={LOCAL} />);
    for (let i = 0; i <= MAX_POLLS; i += 1) {
      await flush();
      await act(async () => { vi.advanceTimersByTime(POLL_MS); });
    }
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('could not start');
  });

  it('shows the page\'s own address when it is already reachable, and says when phone access is unavailable', async () => {
    const fetcher = vi.fn();
    render(<PhoneQr fetcher={fetcher} location={{ protocol: 'https:', hostname: 'quiet-river.trycloudflare.com', origin: TUNNEL_URL }} />);
    await flush();
    expect(screen.getByRole('link', { name: TUNNEL.ar })).toBeTruthy();
    expect(fetcher).not.toHaveBeenCalled();
    cleanup();
    render(<PhoneQr fetcher={vi.fn().mockResolvedValue({ ok: false })} location={LOCAL} />);
    await flush();
    expect(screen.getByText(/npm run dev/)).toBeTruthy();
  });
});

describe('PhoneSheet on the home screen', () => {
  it('links to the app, not the AR camera, and says the link is public', async () => {
    const fetcher = vi.fn().mockResolvedValue(answer({ state: 'ready', phone: TUNNEL, reason: null }));
    render(<PhoneSheet onClose={vi.fn()} fetcher={fetcher} location={LOCAL} />);
    expect(screen.getByRole('status').textContent).toContain('Opening phone access');
    await flush();
    expect(screen.getByRole('img', { name: 'QR code for SeeSound on your phone' })).toBeTruthy();
    expect(screen.getByRole('link', { name: TUNNEL.app }).getAttribute('href')).toBe(TUNNEL.app);
    expect(screen.getByText(/Anyone with this link/)).toBeTruthy();
  });

  it('uses the page\'s own address when phones can reach it, and offers another try after a failure', async () => {
    const unused = vi.fn();
    render(<PhoneSheet onClose={vi.fn()} fetcher={unused} location={{ protocol: 'https:', hostname: 'quiet-river.trycloudflare.com', origin: TUNNEL_URL }} />);
    expect(screen.getByRole('link', { name: TUNNEL.app })).toBeTruthy();
    expect(unused).not.toHaveBeenCalled();
    cleanup();
    const fetcher = vi.fn()
      .mockResolvedValueOnce(answer({ state: 'failed', phone: null, reason: 'rate-limited' }))
      .mockResolvedValue(answer({ state: 'ready', phone: TUNNEL, reason: null }));
    render(<PhoneSheet onClose={vi.fn()} fetcher={fetcher} location={LOCAL} />);
    await flush();
    expect(screen.getByRole('alert').textContent).toContain('Cloudflare is busy');
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
    await flush();
    expect(screen.getByRole('link', { name: TUNNEL.app })).toBeTruthy();
  });
});
