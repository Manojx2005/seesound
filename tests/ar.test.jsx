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
  localStorage.setItem('seesound.ar.effect', 'prism'); // the ribbons; the looks without them are in arVision.test.jsx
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

  it('shows the opening demo colours before detection, even with no camera or performer', () => {
    listener.current = makeListener({ session: { status: 'listening', source: 'demo' }, isMusic: false });
    render(<ArView />);
    expect(document.querySelector('.chord-wash').dataset.on).toBe('true');
    expect(document.querySelectorAll('.chord-wash span')).toHaveLength(3);
    expect(document.querySelector('.chord-wash span').style.color).toBe('rgb(255, 17, 107)');
    expect(document.querySelector('.stage-beam')).toBeNull();
  });

  it('lights each chord note as a beam, shows now and next, and stops both sources', () => {
    localStorage.setItem('seesound.ar.target', 'band');
    const chord = { isClear: true, root: 7, quality: 'major', label: 'G' };
    const key = { tonic: 0, mode: 'major', label: 'C major' };
    listener.current = makeListener({
      session: { status: 'listening', source: 'microphone', error: null },
      harmony: {
        ...initialHarmony, chord, key, bpm: 120, beats: [{ id: 1, color: '#ff7f00', chord, key, bpm: 120, isChange: true }],
        changes: [{ id: 1, root: 7, quality: 'major', color: '#ff7f00', time: 0 }],
      },
      isMusic: true,
    });
    localStorage.setItem('seesound.ar.showScore', 'true'); // the staff and chord cards are a setting, off by default
    render(<ArView />);
    expect(document.querySelectorAll('.stage-beams polygon')).toHaveLength(0); // no people detected
    expect([...document.querySelectorAll('.stage-lamps li')].map((li) => li.textContent)).toEqual(['G', 'B', 'D']);
    expect(document.querySelectorAll('.stage-haze')).toHaveLength(0);
    const cards = document.querySelector('.ar-cards').textContent;
    expect(cards).toContain('G');
    expect(cards).toContain('V · tension, leads home (dominant)');
    expect(cards).toContain('C?'); // V usually resolves home
    expect([...document.querySelectorAll('.staff-label')].map((l) => l.textContent)).toEqual(['G', 'C?']);
    expect(screen.getByRole('status').textContent).toBe('G'); // one reading at a glance: the chord now

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Colour chart' }));
    expect(screen.getByRole('table')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('table')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(listener.current.stop).toHaveBeenCalled();
  });

  it('pulses the floor on the beat, brighter on a chord change, and can switch it off', async () => {
    localStorage.setItem('seesound.ar.target', 'band');
    vi.useFakeTimers();
    const chord = { isClear: true, root: 0, quality: 'major', label: 'C' };
    listener.current = makeListener({
      session: { status: 'listening', source: 'microphone', error: null },
      harmony: { ...initialHarmony, chord, beats: [{ id: 3, chord, isChange: true, flashAt: performance.now() + 50 }], changes: [{ id: 1, root: 0, quality: 'major' }] },
      isMusic: true,
    });
    render(<ArView />);
    expect(document.querySelector('.stage-floor')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(60); });
    expect(document.querySelector('.stage-floor').style.getPropertyValue('--peak')).toBe('0.95');
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Beat flash' }));
    expect(document.querySelector('.stage-floor')).toBeNull();
    vi.useRealTimers();
  });

  it('turns the light and effects on only while music plays, fading out after a short silence', () => {
    localStorage.setItem('seesound.ar.target', 'band');
    vi.useFakeTimers();
    const chord = { isClear: true, root: 0, quality: 'major', label: 'C' };
    const harmony = { ...initialHarmony, chord, changes: [{ id: 1, root: 0, quality: 'major' }] };
    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null }, harmony, isMusic: false });
    const { rerender } = render(<ArView />);
    expect(document.querySelector('.ar-light').dataset.on).toBe('false'); // talk or a fan, however loud, is not music
    expect(screen.getByRole('status').textContent).toBe('Waiting for music');

    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null }, harmony, isMusic: true });
    rerender(<ArView />);
    expect(document.querySelector('.ar-light').dataset.on).toBe('true');
    expect(document.querySelector('.fx-overlays').dataset.on).toBe('true');

    listener.current = makeListener({ session: { status: 'silent', source: 'microphone', error: null }, harmony, isMusic: false });
    rerender(<ArView />);
    expect(document.querySelector('.ar-light').dataset.on).toBe('true'); // a short pause keeps it lit
    act(() => { vi.advanceTimersByTime(1600); });
    expect(document.querySelector('.ar-light').dataset.on).toBe('false');
    expect(document.querySelector('.fx-overlays').dataset.on).toBe('false');
    vi.useRealTimers();
  });

  it('keeps the camera screen to the design, with everything else in the settings', () => {
    localStorage.setItem('seesound.ar.target', 'band');
    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null } });
    render(<ArView />);
    // On the camera screen: the status, the effect's name, the effect bar, the stop button. Nothing else.
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Colour chart' })).toBeNull();
    expect(document.querySelector('.ar-cards')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dream' }));
    expect(screen.getByRole('button', { name: 'Dream' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(localStorage.getItem('seesound.ar.effect')).toBe('dream');

    // The audience line is adjusted from the settings, then put away.
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Adjust the audience line' }));
    expect(screen.queryByRole('region', { name: 'Settings' })).toBeNull();
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Stage and audience line' }), { key: 'ArrowUp' });
    expect(Number(localStorage.getItem('seesound.ar.crowdLine'))).toBeCloseTo(0.68);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('slider')).toBeNull();

    // Around me: the whole view, and no audience line to adjust.
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    fireEvent.click(screen.getByRole('button', { name: 'Around me' }));
    expect(localStorage.getItem('seesound.ar.target')).toBe('speaker');
    expect(screen.queryByRole('button', { name: 'Adjust the audience line' })).toBeNull();
    expect(document.querySelector('.screen-fx').dataset.mask).toBe('2');

    // Effects off and back on brings back the last effect; the staff and cards can be shown.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Screen effect' }));
    expect(document.querySelector('.screen-fx')).toBeNull();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Screen effect' }));
    expect(localStorage.getItem('seesound.ar.effect')).toBe('dream');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Staff and chord cards' }));
    expect(document.querySelector('.ar-cards')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: 'Settings' })).toBeNull();
  });

  it('plays the effects over the whole view with no spotlights for music on this device', () => {
    const chord = { isClear: true, root: 0, quality: 'major', label: 'C' };
    localStorage.setItem('seesound.ar.target', 'device');
    listener.current = makeListener({
      session: { status: 'listening', source: 'microphone', error: null }, isMusic: true,
      harmony: { ...initialHarmony, chord, changes: [{ id: 1, root: 0, quality: 'major' }] },
    });
    render(<ArView />);
    expect(document.querySelector('.stage-light')).toBeNull();
    expect(document.querySelector('.screen-fx').dataset.mask).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('button', { name: 'This device' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Adjust the audience line' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Band' }));
    expect(document.querySelector('.stage-light')).toBeTruthy(); // a band gets its spotlights back
  });

  it('starts in everyday mode: ribbons over the whole view and no stage lights', async () => {
    mockCamera(vi.fn().mockResolvedValue(fakeStream()));
    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null } });
    render(<ArView />);
    expect(document.querySelector('.screen-fx').dataset.mask).toBe('2');
    expect(document.querySelector('.stage-light')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('button', { name: 'Around me' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('checkbox', { name: /spotlights/ })).toBeNull(); // only a band has them
  });

  it('starts listening in device mode from the start screen', async () => {
    mockCamera(vi.fn().mockResolvedValue(fakeStream()));
    render(<ArView />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try with music playing on this device' })));
    expect(listener.current.startMicrophone).toHaveBeenCalled();
    expect(localStorage.getItem('seesound.ar.target')).toBe('device');
  });

  it('keeps the colours going and says why when the camera fails', async () => {
    localStorage.setItem('seesound.ar.target', 'band');
    mockCamera(vi.fn().mockRejectedValue(Object.assign(new Error('busy'), { name: 'NotReadableError' })));
    listener.current = makeListener({ session: { status: 'listening', source: 'microphone', error: null } });
    render(<ArView />);
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Switch camera' })));
    expect(screen.getByRole('alert').textContent).toContain('in use by another app');
    expect(document.querySelector('.stage-light')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Beat flash' }));
    expect(localStorage.getItem('seesound.beatFlash')).toBe('off');
  });
});
