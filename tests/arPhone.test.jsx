// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialHarmony } from '../src/harmony/state.js';
import { FACING } from '../src/ar/camera.js';
import { isDebug, isMelodyOff } from '../src/ar/phone.js';
import { useCamera } from '../src/ar/useCamera.js';
import { useWakeLock } from '../src/ar/useWakeLock.js';

const listener = vi.hoisted(() => ({ current: null }));
vi.mock('../src/ar/useHarmonyListener.js', () => ({ useHarmonyListener: () => listener.current }));
const { default: ArView } = await import('../src/ar/ArView.jsx');

function setVisibility(state) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

function makeSentinel() {
  const listeners = new Map();
  return {
    release: vi.fn(() => {
      for (const fn of listeners.get('release') ?? []) fn();
      return Promise.resolve();
    }),
    addEventListener: vi.fn((type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    }),
    fireRelease() {
      for (const fn of listeners.get('release') ?? []) fn();
    },
  };
}

function fakeStream() {
  const track = { stop: vi.fn() };
  return { track, getTracks: () => [track] };
}

function makeListener(overrides = {}) {
  return {
    session: { status: 'idle', source: null, error: null },
    harmony: initialHarmony,
    startMicrophone: vi.fn(),
    startDemo: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    stop: vi.fn(),
    getStats: vi.fn(() => ({ levelDb: -Infinity, processMs: 0, chunks: 0, leadMs: null })),
    ...overrides,
  };
}

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  listener.current = makeListener();
});

afterEach(() => {
  cleanup();
  delete navigator.wakeLock;
});

describe('phone helpers', () => {
  it('leaves the orientation free, so the view follows the phone into landscape', async () => {
    const lock = vi.fn(() => Promise.resolve());
    Object.defineProperty(window.screen, 'orientation', { configurable: true, value: { lock } });
    render(<ArView />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start camera and microphone' })));
    expect(lock).not.toHaveBeenCalled();
    delete window.screen.orientation;
  });

  it('parses debug and melody URL flags', () => {
    expect(isDebug('?debug')).toBe(true);
    expect(isDebug('?foo=1&debug=1')).toBe(true);
    expect(isDebug('')).toBe(false);
    expect(isMelodyOff('?melody=off')).toBe(true);
    expect(isMelodyOff('?melody=on')).toBe(false);
  });
});

describe('useWakeLock', () => {
  it('acquires wake lock, releases when hidden, re-acquires when visible, and releases on stop', async () => {
    const s1 = makeSentinel();
    const s2 = makeSentinel();
    const nav = { wakeLock: { request: vi.fn().mockResolvedValueOnce(s1).mockResolvedValueOnce(s2) } };

    const { result, rerender } = renderHook(({ on }) => useWakeLock(on, { nav }), { initialProps: { on: true } });
    await act(async () => { await Promise.resolve(); });
    expect(result.current).toEqual({ supported: true, held: true, error: null });

    await act(async () => { setVisibility('hidden'); });
    expect(s1.release).toHaveBeenCalledTimes(1);
    expect(result.current.held).toBe(false);

    await act(async () => { setVisibility('visible'); await Promise.resolve(); });
    expect(nav.wakeLock.request).toHaveBeenCalledTimes(2);
    expect(result.current.held).toBe(true);

    act(() => s2.fireRelease());
    expect(result.current.held).toBe(false);

    rerender({ on: false });
    expect(result.current.held).toBe(false);
  });

  it('records error when wake lock request rejects and handles unsupported browsers', async () => {
    const nav = { wakeLock: { request: vi.fn().mockRejectedValue(Object.assign(new Error('low battery'), { name: 'NotAllowedError' })) } };
    const { result } = renderHook(() => useWakeLock(true, { nav }));
    await act(async () => { await Promise.resolve(); });
    expect(result.current).toEqual({ supported: true, held: false, error: 'NotAllowedError' });

    const { result: res2 } = renderHook(() => useWakeLock(true, { nav: {} }));
    expect(res2.current).toEqual({ supported: false, held: false, error: null });
  });
});

describe('useCamera pause and resume', () => {
  it('stops camera tracks on pause and reopens the same facing camera on resume', async () => {
    const streams = [fakeStream(), fakeStream()];
    const getUserMedia = vi.fn().mockResolvedValueOnce(streams[0]).mockResolvedValueOnce(streams[1]);
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });

    const { result } = renderHook(() => useCamera());
    await act(() => result.current.start(FACING.front));
    expect(result.current.status).toBe('on');

    act(() => result.current.pause());
    expect(result.current.status).toBe('paused');
    expect(streams[0].track.stop).toHaveBeenCalled();

    await act(() => result.current.resume());
    expect(result.current.status).toBe('on');
    expect(getUserMedia.mock.calls[1][0].video.facingMode).toEqual({ ideal: FACING.front });
  });
});

describe('ArView phone lifecycle', () => {
  it('pauses audio and camera when hidden and resumes on return', async () => {
    const streams = [fakeStream(), fakeStream()];
    const getUserMedia = vi.fn().mockResolvedValueOnce(streams[0]).mockResolvedValueOnce(streams[1]);
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });

    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null } });
    render(<ArView />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await act(() => fireEvent.click(screen.getByRole('button', { name: 'Switch camera' })));
    expect(streams[0].track.stop).not.toHaveBeenCalled();

    await act(async () => { setVisibility('hidden'); });
    expect(listener.current.pause).toHaveBeenCalledTimes(1);
    expect(streams[0].track.stop).toHaveBeenCalledTimes(1);

    await act(async () => { setVisibility('visible'); });
    expect(listener.current.resume).toHaveBeenCalledTimes(1);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });

  it('keeps listening to this computer\'s sound while the person looks at another tab', async () => {
    listener.current = makeListener({ session: { status: 'listening', source: 'computer', error: null } });
    render(<ArView />);
    await act(async () => { setVisibility('hidden'); });
    expect(listener.current.pause).not.toHaveBeenCalled();
    await act(async () => { setVisibility('visible'); });
    expect(listener.current.resume).not.toHaveBeenCalled();
  });

  it('shows a Resume button when audio resume is blocked and a note when wake lock fails', async () => {
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: vi.fn().mockRejectedValue(Object.assign(new Error('blocked'), { name: 'NotAllowedError' })) },
    });
    listener.current = makeListener({
      session: { status: 'paused', source: 'microphone', error: null, blocked: true },
    });
    const { rerender } = render(<ArView />);
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(listener.current.resume).toHaveBeenCalledTimes(1);

    listener.current = makeListener({
      session: { status: 'listening', source: 'microphone', error: null },
    });
    rerender(<ArView />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText(/screen may dim or lock/i)).toBeNull(); // not on the camera screen…
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByText(/screen may dim or lock/i)).toBeTruthy(); // …but in the settings
  });
});
