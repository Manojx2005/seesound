// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HudBottom, HudTop } from '../src/ar/ArHud.jsx';
import { ClipSheet } from '../src/ar/recording/ClipSheet.jsx';
import { MAX_SECONDS, clipColours, clipName, clipSize, clipTime, clipType } from '../src/ar/recording/clip.js';
import { coverCrop, drawClipFrame, withAlpha } from '../src/ar/recording/clipFrame.js';
import { useRecorder } from '../src/ar/recording/useRecorder.js';

const typesOf = (...known) => ({ isTypeSupported: (type) => known.includes(type) });

describe('clip', () => {
  it('prefers MP4, falls back to WebM, and is null where nothing can be recorded', () => {
    expect(clipType(typesOf('video/webm', 'video/mp4;codecs=avc1.42E028,mp4a.40.2'))).toMatch(/^video\/mp4/);
    expect(clipType(typesOf('video/webm;codecs=vp8,opus', 'video/webm'))).toBe('video/webm;codecs=vp8,opus');
    expect(clipType(typesOf())).toBeNull();
    expect(clipType(undefined)).toBeNull();
  });

  it('keeps the shape of the screen in blocks the encoder accepts', () => {
    expect(clipSize({ width: 390, height: 844 })).toEqual({ width: 592, height: 1280 });
    expect(clipSize({ width: 1920, height: 1080 })).toEqual({ width: 1280, height: 720 });
  });

  it('names the file by date and format, without characters Windows forbids', () => {
    const at = new Date(2026, 11, 2, 9, 5, 7);
    expect(clipName('video/mp4;codecs=avc1', at)).toBe('SeeSound 2026-12-02 09-05-07.mp4');
    expect(clipName('video/webm', at)).toMatch(/\.webm$/);
  });

  it('writes lengths the way a video player does', () => {
    expect([0, 84.9, 600, 3725].map(clipTime)).toEqual(['0:00', '1:24', '10:00', '1:02:05']);
  });

  it('turns chord marks into coloured stretches as long as each chord lasted', () => {
    expect(clipColours([{ at: 0, color: 'red' }, { at: 2, color: 'blue' }], 5)).toEqual([{ color: 'red', seconds: 2 }, { color: 'blue', seconds: 3 }]);
    expect(clipColours([], 5)).toEqual([]);
  });
});

describe('a frame of the recording', () => {
  const makeContext = () => {
    const calls = [];
    const gradient = { addColorStop: vi.fn() };
    const ctx = new Proxy({ canvas: { width: 592, height: 1280 } }, {
      get: (target, name) => target[name] ?? ((...args) => { calls.push([name, ...args]); return gradient; }),
      set: (target, name, value) => { target[name] = value; return true; },
    });
    return { ctx, named: (name) => calls.filter(([n]) => n === name), order: () => calls.map(([n, first]) => [n, first]) };
  };
  const view = { width: 390, height: 844 };
  const video = { videoWidth: 1280, videoHeight: 720 };
  const base = { view, video: null, isMirrored: false, light: null, root: null, chord: null, color: null };

  it('crops the camera like object-fit: cover', () => {
    expect(coverCrop({ width: 200, height: 100 }, { width: 50, height: 50 })).toEqual({ x: 50, y: 0, width: 100, height: 100 });
  });

  it('draws the camera, then the ribbons, then the chord name', () => {
    const { ctx, order } = makeContext();
    const light = { id: 'light' };
    drawClipFrame(ctx, { ...base, video, light, chord: { root: 9, quality: 'minor' }, color: '#6670e4' });
    const drawn = order().filter(([name]) => name === 'drawImage' || name === 'fillText').map(([, what]) => what);
    expect(drawn).toEqual([video, light, 'Am', 'Am']);
  });

  it('mirrors only the front camera, as the screen does', () => {
    const mirrored = makeContext();
    drawClipFrame(mirrored.ctx, { ...base, video, isMirrored: true });
    expect(mirrored.named('scale')).toContainEqual(['scale', -1, 1]);
    const plain = makeContext();
    drawClipFrame(plain.ctx, { ...base, video });
    expect(plain.named('scale')).toHaveLength(0);
  });

  it('reads colours from computed styles', () => {
    expect(withAlpha('rgb(1, 2, 3)', 0.5)).toBe('rgba(1, 2, 3, 0.5)');
    expect(withAlpha('', 1)).toBe('rgba(0, 0, 0, 0)');
  });
});

describe('useRecorder', () => {
  let recorders;
  const track = () => ({ stop: vi.fn() });
  const audioClose = vi.fn();
  const openAudio = () => ({ stream: { getAudioTracks: () => [track()] }, close: audioClose });
  const readScene = () => ({ video: null, isMirrored: false, root: null, chord: null, color: null });

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    recorders = [];
    audioClose.mockClear();
    vi.stubGlobal('MediaRecorder', class {
      static isTypeSupported = (type) => type === 'video/webm';
      constructor(stream) { this.stream = stream; this.state = 'inactive'; recorders.push(this); }
      start() { this.state = 'recording'; }
      stop() {
        this.state = 'inactive';
        this.ondataavailable({ data: new Blob(['clip']) });
        this.onstop();
      }
    });
    vi.stubGlobal('MediaStream', class { constructor(tracks) { this.tracks = tracks; } });
    HTMLCanvasElement.prototype.captureStream = () => { const video = track(); return { getVideoTracks: () => [video], getTracks: () => [video] }; };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ canvas: {}, setTransform() {}, fillRect() {}, clearRect() {}, drawImage() {} });
    URL.createObjectURL = vi.fn(() => 'blob:clip');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete HTMLCanvasElement.prototype.captureStream;
  });

  it('records picture and sound, counts the time and hands over one file', () => {
    const { result } = renderHook(() => useRecorder({ readScene, openAudio }));
    expect(result.current.isSupported).toBe(true);
    act(() => result.current.start());
    act(() => result.current.markColour('#ff116b'));
    expect(recorders[0].stream.tracks).toHaveLength(2);
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current).toMatchObject({ status: 'recording', seconds: 3 });
    act(() => result.current.stop());
    expect(result.current.status).toBe('done');
    expect(result.current.clip.file.name).toMatch(/^SeeSound .*\.webm$/);
    expect(result.current.clip.colours).toEqual([{ color: '#ff116b', seconds: 3 }]);
    expect(audioClose).toHaveBeenCalledOnce();
    act(() => result.current.close());
    expect(result.current.status).toBe('idle');
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:clip');
  });

  it('records the picture alone when there is no sound', () => {
    const { result } = renderHook(() => useRecorder({ readScene, openAudio: () => null }));
    act(() => result.current.start());
    expect(recorders[0].stream.tracks).toHaveLength(1);
  });

  it('finishes by itself at the limit, and when the app is left', () => {
    const { result } = renderHook(() => useRecorder({ readScene, openAudio }));
    act(() => result.current.start());
    act(() => vi.advanceTimersByTime(MAX_SECONDS * 1000));
    expect(result.current.status).toBe('done');
    act(() => result.current.start());
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(result.current.status).toBe('done');
  });

  it('says so when recording cannot start, and lets go of the sound', () => {
    vi.stubGlobal('MediaStream', class { constructor() { throw new Error('no'); } });
    const { result } = renderHook(() => useRecorder({ readScene, openAudio }));
    act(() => result.current.start());
    expect(result.current.status).toBe('error');
    expect(audioClose).toHaveBeenCalledOnce();
  });

  it('stops without keeping anything when the view closes', () => {
    const { result, unmount } = renderHook(() => useRecorder({ readScene, openAudio }));
    act(() => result.current.start());
    unmount();
    expect(recorders[0].state).toBe('inactive');
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });
});

describe('recording controls', () => {
  const recorder = { isSupported: true, status: 'idle', start: vi.fn(), stop: vi.fn() };
  const bottom = (props) => <HudBottom effect="prism" onEffect={() => {}} onStop={() => {}} {...props} />;

  it('shows Record beside Stop, and only Stop recording while recording', () => {
    const { rerender } = render(bottom({ recorder }));
    fireEvent.click(screen.getByRole('button', { name: 'Record' }));
    expect(recorder.start).toHaveBeenCalledOnce();
    rerender(bottom({ recorder: { ...recorder, status: 'recording' } }));
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Stop recording' }));
    expect(recorder.stop).toHaveBeenCalledOnce();
  });

  it('has no Record button where the browser cannot record', () => {
    render(bottom({ recorder: { ...recorder, isSupported: false } }));
    expect(screen.queryByRole('button', { name: 'Record' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();
  });

  it('puts the time where the settings were', () => {
    render(<HudTop chord={null} isMusicOn={false} fallback="…" onSettings={() => {}} recordedSeconds={84} />);
    expect(screen.getByRole('timer').textContent).toBe('1:24');
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
  });
});

describe('ClipSheet', () => {
  const clip = { url: 'blob:clip', seconds: 84, colours: [], file: new File(['x'], 'SeeSound.mp4', { type: 'video/mp4' }) };
  afterEach(() => { delete navigator.share; delete navigator.canShare; });

  it('asks before an unsaved clip is deleted, and closes at once after saving', () => {
    const onClose = vi.fn();
    render(<ClipSheet clip={clip} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    const save = screen.getByRole('link', { name: 'Save' });
    expect(save.getAttribute('download')).toBe('SeeSound.mp4');
    save.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(save);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('offers Share only where files can be shared, and explains a failure', async () => {
    const { unmount } = render(<ClipSheet clip={clip} onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    unmount();
    navigator.canShare = () => true;
    navigator.share = vi.fn(() => Promise.reject(new Error('no')));
    render(<ClipSheet clip={clip} onClose={() => {}} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Share' })); });
    expect(screen.getByRole('alert').textContent).toMatch(/Save the clip/);
  });
});
