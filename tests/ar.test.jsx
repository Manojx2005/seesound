// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FACING, cameraConstraints, cameraErrorKey, cameraSupport, otherFacing } from '../src/ar/camera.js';
import { useCamera } from '../src/ar/useCamera.js';
import { initialHarmony } from '../src/harmony/state.js';

const listener = vi.hoisted(() => ({ current: null }));
vi.mock('../src/ar/useHarmonyListener.js', () => ({ useHarmonyListener: () => listener.current }));
const { default: ArView } = await import('../src/ar/ArView.jsx');

function fakeStream() {
  const track = { stop: vi.fn() };
  return { track, getTracks: () => [track] };
}

function mockCamera(getUserMedia) {
  Object.defineProperty(window, 'isSecureContext', { configurable: true, value: true });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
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
  listener.current = makeListener();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('camera helpers', () => {
  it('asks for the back camera without audio by default', () => {
    expect(cameraConstraints()).toEqual({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
    expect(cameraConstraints(FACING.front).video.facingMode).toEqual({ ideal: 'user' });
  });

  it('flips between the back and front cameras', () => {
    expect(otherFacing(FACING.back)).toBe(FACING.front);
    expect(otherFacing(FACING.front)).toBe(FACING.back);
  });

  it('needs a secure page and the camera API', () => {
    expect(cameraSupport({ isSecureContext: false })).toBe('insecure');
    expect(cameraSupport({ isSecureContext: true, navigator: {} })).toBe('unsupported');
    expect(cameraSupport({ isSecureContext: true, navigator: { mediaDevices: { getUserMedia() {} } } })).toBe('ok');
    expect(cameraSupport(undefined)).toBe('insecure');
  });

  it('maps failures to a message the person can act on', () => {
    expect(cameraErrorKey('insecure')).toBe('ar.insecurePhone');
    expect(cameraErrorKey('unsupported')).toBe('ar.noCamera');
    expect(cameraErrorKey({ name: 'NotAllowedError' })).toBe('ar.cameraDenied');
    expect(cameraErrorKey({ name: 'NotFoundError' })).toBe('ar.noCamera');
    expect(cameraErrorKey({ name: 'NotReadableError' })).toBe('ar.cameraBusy');
    expect(cameraErrorKey(new Error('boom'))).toBe('ar.cameraUnknown');
    expect(cameraErrorKey(null)).toBe('ar.cameraUnknown');
  });
});

describe('useCamera', () => {
  it('opens the back camera, flips to the front one and stops every track', async () => {
    const streams = [fakeStream(), fakeStream()];
    const getUserMedia = vi.fn().mockResolvedValueOnce(streams[0]).mockResolvedValueOnce(streams[1]);
    mockCamera(getUserMedia);
    const { result, unmount } = renderHook(() => useCamera());
    result.current.videoRef.current = document.createElement('video');

    await act(() => result.current.start());
    expect(result.current.status).toBe('on');
    expect(result.current.videoRef.current.srcObject).toBe(streams[0]);

    await act(() => result.current.flip());
    expect(getUserMedia.mock.calls[1][0].video.facingMode).toEqual({ ideal: 'user' });
    expect(streams[0].track.stop).toHaveBeenCalled();
    expect(result.current.facing).toBe(FACING.front);

    act(() => result.current.stop());
    expect(result.current.status).toBe('off');
    expect(streams[1].track.stop).toHaveBeenCalled();
    unmount();
  });

  it('reports a blocked camera', async () => {
    mockCamera(vi.fn().mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' })));
    const { result } = renderHook(() => useCamera());
    await act(() => result.current.start());
    expect(result.current).toMatchObject({ status: 'error', errorKey: 'ar.cameraDenied' });
  });

  it('explains when the page is not secure (plain http on a phone)', async () => {
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });
    const { result } = renderHook(() => useCamera());
    await act(() => result.current.start());
    expect(result.current.errorKey).toBe('ar.insecurePhone');
  });

  it('drops a camera that arrives after a newer request', async () => {
    let resolveFirst;
    const late = fakeStream();
    mockCamera(vi.fn().mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; })).mockResolvedValueOnce(fakeStream()));
    const { result } = renderHook(() => useCamera());
    let first;
    act(() => { first = result.current.start(); });
    await act(() => result.current.start(FACING.front));
    await act(async () => { resolveFirst(late); await first; });
    expect(late.track.stop).toHaveBeenCalled();
    expect(result.current.facing).toBe(FACING.front);
  });

  it('stops the camera when the view goes away', async () => {
    const stream = fakeStream();
    mockCamera(vi.fn().mockResolvedValue(stream));
    const { result, unmount } = renderHook(() => useCamera());
    await act(() => result.current.start());
    unmount();
    expect(stream.track.stop).toHaveBeenCalled();
  });
});

describe('ArView', () => {
  it('starts the microphone and the camera from one tap', async () => {
    mockCamera(vi.fn().mockResolvedValue(fakeStream()));
    render(<ArView />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Start camera and microphone' })));
    expect(listener.current.startMicrophone).toHaveBeenCalled();
    expect(document.querySelector('.ar-root').classList.contains('has-camera')).toBe(true);
  });

  it('lights each chord note as a beam, shows now and next, and stops both sources', () => {
    const chord = { isClear: true, root: 7, quality: 'major', label: 'G' };
    const key = { tonic: 0, mode: 'major', label: 'C major' };
    listener.current = makeListener({
      session: { status: 'listening', source: 'microphone', error: null },
      harmony: {
        ...initialHarmony, chord, key, bpm: 120, beats: [{ id: 1, color: '#ff7f00', chord, key, bpm: 120, isChange: true }],
        changes: [{ id: 1, root: 7, quality: 'major', color: '#ff7f00', time: 0 }],
      },
    });
    render(<ArView />);
    expect(document.querySelectorAll('.stage-beams polygon')).toHaveLength(4); // G, B, D and the key's beam
    expect([...document.querySelectorAll('.stage-lamps li')].map((li) => li.textContent)).toEqual(['G', 'B', 'D']);
    expect(document.querySelectorAll('.stage-haze')).toHaveLength(3);
    const cards = document.querySelector('.ar-cards').textContent;
    expect(cards).toContain('G');
    expect(cards).toContain('V · tension, leads home (dominant)');
    expect(cards).toContain('C?'); // V usually resolves home
    expect([...document.querySelectorAll('.staff-label')].map((l) => l.textContent)).toEqual(['G', 'C?']);
    expect(screen.getByRole('status').textContent).toContain('C major');

    fireEvent.click(screen.getByRole('button', { name: 'Colour chart' }));
    expect(screen.getByRole('table')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('table')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(listener.current.stop).toHaveBeenCalled();
  });

  it('pulses the floor on the beat, brighter on a chord change, and can switch it off', async () => {
    vi.useFakeTimers();
    const chord = { isClear: true, root: 0, quality: 'major', label: 'C' };
    listener.current = makeListener({
      session: { status: 'listening', source: 'microphone', error: null },
      harmony: { ...initialHarmony, chord, beats: [{ id: 3, chord, isChange: true, flashAt: performance.now() + 50 }], changes: [{ id: 1, root: 0, quality: 'major' }] },
    });
    render(<ArView />);
    expect(document.querySelector('.stage-floor')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(60); });
    expect(document.querySelector('.stage-floor').style.getPropertyValue('--peak')).toBe('0.95');
    fireEvent.click(screen.getByRole('checkbox'));
    expect(document.querySelector('.stage-floor')).toBeNull();
    vi.useRealTimers();
  });

  it('turns the light and effects on only while music plays, fading out after a short silence', () => {
    vi.useFakeTimers();
    const chord = { isClear: true, root: 0, quality: 'major', label: 'C' };
    const harmony = { ...initialHarmony, chord, changes: [{ id: 1, root: 0, quality: 'major' }] };
    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null }, harmony });
    const { rerender } = render(<ArView />);
    expect(document.querySelector('.ar-light').dataset.on).toBe('true');
    expect(document.querySelector('.fx-overlays').dataset.on).toBe('true');

    listener.current = makeListener({ session: { status: 'silent', source: 'microphone', error: null }, harmony });
    rerender(<ArView />);
    expect(document.querySelector('.ar-light').dataset.on).toBe('true'); // a short pause keeps it lit
    act(() => { vi.advanceTimersByTime(1600); });
    expect(document.querySelector('.ar-light').dataset.on).toBe('false');
    expect(document.querySelector('.fx-overlays').dataset.on).toBe('false');
    vi.useRealTimers();
  });

  it('remembers the effect, keeps band effects above the crowd line, and covers the whole view for a speaker', () => {
    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null } });
    render(<ArView />);
    expect(screen.getByRole('slider', { name: 'Stage and audience line' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dream' }));
    expect(screen.getByRole('button', { name: 'Dream' }).getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('seesound.ar.effect')).toBe('dream');
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowUp' });
    expect(Number(localStorage.getItem('seesound.ar.crowdLine'))).toBeCloseTo(0.68);

    fireEvent.click(screen.getByRole('button', { name: 'Speaker' }));
    expect(localStorage.getItem('seesound.ar.target')).toBe('speaker');
    expect(screen.queryByRole('slider')).toBeNull(); // no crowd to keep clear
    expect(document.querySelector('.screen-fx').dataset.mask).toBe('2');

    fireEvent.click(screen.getByRole('button', { name: 'Off' }));
    expect(document.querySelector('.screen-fx')).toBeNull();
  });

  it('keeps the colours going and says why when the camera fails', async () => {
    mockCamera(vi.fn().mockRejectedValue(Object.assign(new Error('busy'), { name: 'NotReadableError' })));
    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null } });
    render(<ArView />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Switch camera' })));
    expect(screen.getByRole('alert').textContent).toContain('in use by another app');
    expect(document.querySelector('.stage-light')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox'));
    expect(localStorage.getItem('seesound.beatFlash')).toBe('off');
  });
});
