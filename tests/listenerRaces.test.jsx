// @vitest-environment jsdom
// What the screen says about listening is always what the microphone does.
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createAudioEngine } from '../src/audio/audioEngine.js';
import { mayBeAudio, startErrorText, useGenreListener } from '../src/hooks/useGenreListener.js';
import { setMemorySaver } from '../src/hooks/memorySaver.js';
import SoundLab from '../src/sound-lab/SoundLab.jsx';
import App from '../src/App.jsx';
import { statusLine } from '../src/ui/copy.js';
import { t } from '../src/ui/i18n/index.js';

let workers;
let openings; // each getUserMedia call waiting for an answer
const makeStream = () => {
  const track = { stop: vi.fn(), label: 'Mic', getSettings: () => ({}) };
  return { track, getTracks: () => [track], getAudioTracks: () => [track] };
};
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0); }); });
const loads = () => workers.flatMap((w) => w.posted).filter((m) => m.type === 'load').length;

beforeEach(() => {
  workers = [];
  openings = [];
  const node = () => ({ port: {}, gain: { value: 1 }, connect: vi.fn((to) => to), disconnect: vi.fn() });
  vi.stubGlobal('Worker', class {
    constructor(url) { this.url = String(url); this.posted = []; workers.push(this); }
    postMessage(message) { this.posted.push(message); }
    terminate() { this.isClosed = true; }
  });
  vi.stubGlobal('AudioWorkletNode', function AudioWorkletNode() { return node(); });
  vi.stubGlobal('AudioContext', function AudioContext() {
    return {
      sampleRate: 48000, currentTime: 0, destination: {}, audioWorklet: { addModule: async () => {} },
      createGain: node, createMediaStreamSource: node, createMediaElementSource: node, resume: async () => {}, close: async () => {},
    };
  });
  vi.stubGlobal('navigator', {
    language: 'ja',
    mediaDevices: {
      getUserMedia: () => new Promise((resolve, reject) => { openings.push({ resolve, reject }); }),
      enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {},
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('the audio engine', () => {
  test('lets go of a microphone that opens after stop', async () => {
    const engine = await createAudioEngine({ onChunk: vi.fn() });
    const opening = engine.useMicrophone();
    await settle();
    engine.stop();
    const stream = makeStream();
    openings[0].resolve(stream);
    await expect(opening).rejects.toMatchObject({ name: 'AbortError' });
    expect(stream.track.stop).toHaveBeenCalled();
  });
});

describe('starting and stopping', () => {
  const startMic = async (result) => { act(() => { result.current.startMicrophone(); }); await settle(); };

  test('stop during the permission question stays stopped', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await startMic(result);
    act(() => result.current.stop());
    const stream = makeStream();
    openings[0].resolve(stream);
    await settle();
    expect(result.current.session.status).toBe('stopped');
    expect(stream.track.stop).toHaveBeenCalled();
  });

  test('a file that is not sound closes the microphone it replaces', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await startMic(result);
    const stream = makeStream();
    openings[0].resolve(stream);
    await settle();
    expect(result.current.session.status).toBe('listening');
    act(() => { result.current.startFile(new File(['x'], 'notes.txt', { type: 'text/plain' })); });
    expect(result.current.session).toMatchObject({ status: 'error', error: t('error.notAudio') });
    expect(stream.track.stop).toHaveBeenCalled();
  });

  test('a refused microphone can be asked for again', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await startMic(result);
    openings[0].reject(new DOMException('no', 'NotAllowedError'));
    await settle();
    expect(result.current.session).toMatchObject({ status: 'error', error: t('error.micBlocked') });
    await startMic(result);
    openings[1].resolve(makeStream());
    await settle();
    expect(result.current.session).toMatchObject({ status: 'listening', error: null });
  });

  test('a failed model download is tried again when the connection returns, once per failure', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await startMic(result);
    const [fast] = workers;
    expect(loads()).toBe(1);
    act(() => fast.onmessage({ data: { type: 'error', message: 'Could not load the model: Failed to fetch' } }));
    expect(result.current.model).toMatchObject({ status: 'error', error: t('error.modelLoad') });
    act(() => { globalThis.dispatchEvent(new Event('online')); });
    act(() => { globalThis.dispatchEvent(new Event('online')); });
    expect(loads()).toBe(2);
    expect(result.current.model.status).toBe('loading');
  });

  test('when the classifier fails on a sound, the microphone closes with the message', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await startMic(result);
    const stream = makeStream();
    openings[0].resolve(stream);
    await settle();
    act(() => workers[0].onmessage({ data: { type: 'error', id: 3, message: 'failed' } }));
    expect(result.current.session.status).toBe('error');
    expect(stream.track.stop).toHaveBeenCalled();
  });
});

describe('the style models', () => {
  const listen = async (result) => { act(() => { result.current.startMicrophone(); }); await settle(); openings.at(-1).resolve(makeStream()); await settle(); };
  const open = () => workers.filter((w) => !w.isClosed);
  afterEach(() => { vi.useRealTimers(); cleanup(); setMemorySaver(false); });

  test('are never loaded while memory is saved, and listening works', async () => {
    setMemorySaver(true);
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await listen(result);
    expect(result.current.session.status).toBe('listening');
    expect(workers).toHaveLength(0);
    expect(result.current.model.status).toBe('idle');
  });

  test('go at once when memory saving is switched on, with what they heard, and come back when it is switched off', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await listen(result);
    act(() => setMemorySaver(true));
    expect(open()).toHaveLength(0);
    expect(result.current.display).toBeNull();
    expect(result.current.session.status).toBe('listening');
    act(() => setMemorySaver(false));
    expect(open()).toHaveLength(1);
    expect(result.current.model.status).toBe('loading');
  });

  test('are not loaded before a sound, and their memory is given back a while after it', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    expect(workers).toHaveLength(0);
    expect(result.current.model.status).toBe('idle');
    await listen(result);
    expect(open()).toHaveLength(1);
    vi.useFakeTimers();
    act(() => result.current.stop());
    act(() => { vi.advanceTimersByTime(19000); });
    expect(open()).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(open()).toHaveLength(0);
    expect(result.current.model.status).toBe('idle');
    vi.useRealTimers();
    await listen(result);
    expect(open()).toHaveLength(1);
    expect(loads()).toBe(2);
  });

  test('stay for a press that follows soon', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await listen(result);
    act(() => result.current.stop());
    await listen(result);
    expect(workers).toHaveLength(1);
    expect(loads()).toBe(1);
  });

  test('come back with the next sound after their worker was ended, as a memory limit does', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await listen(result);
    act(() => workers[0].onerror({ message: 'out of memory' }));
    expect(result.current.session.status).toBe('listening');
    expect(result.current.model.status).toBe('error');
    act(() => result.current.stop());
    await listen(result);
    expect(open()).toHaveLength(1);
    expect(result.current.model.status).toBe('loading');
  });
});

describe('music on this device', () => {
  const share = (getDisplayMedia) => { navigator.mediaDevices.getDisplayMedia = getDisplayMedia; };
  const makeShared = (hasAudio = true) => {
    const audio = Object.assign(new EventTarget(), { stop: vi.fn(), label: 'Tab' });
    const video = { stop: vi.fn() };
    const audios = hasAudio ? [audio] : [];
    return { audio, video, getTracks: () => audios, getAudioTracks: () => audios, getVideoTracks: () => [video] };
  };
  const press = async (result) => { act(() => { result.current.startDevice(); }); await settle(); };

  test('a computer shares its own sound, and "Stop sharing" stops the listening', async () => {
    const shared = makeShared();
    share(async () => shared);
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await press(result);
    expect(result.current.session).toMatchObject({ status: 'listening', source: 'computer' });
    expect(result.current.player).toBeNull();
    expect(openings).toHaveLength(0); // no microphone
    expect(shared.video.stop).toHaveBeenCalled();
    act(() => { shared.audio.dispatchEvent(new Event('ended')); });
    expect(result.current.session.status).toBe('stopped');
  });

  test('closing the question changes nothing; sharing without sound says how to share it', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    share(async () => { throw new DOMException('no', 'NotAllowedError'); });
    await press(result);
    expect(result.current.session.status).toBe('idle');
    share(async () => makeShared(false));
    await press(result);
    expect(result.current.session).toMatchObject({ status: 'error', error: t('ar.computer.noAudio') });
  });

  test('sound shared after another source was pressed is let go', async () => {
    let answer;
    share(() => new Promise((resolve) => { answer = resolve; }));
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await press(result);
    act(() => { result.current.startMicrophone(); });
    await settle();
    const shared = makeShared();
    answer(shared);
    await settle();
    expect(shared.audio.stop).toHaveBeenCalled();
    expect(result.current.session.source).toBe('microphone');
  });

  test('a phone, which cannot share sound, listens through the microphone', async () => {
    const { result } = renderHook(() => useGenreListener(vi.fn()));
    await press(result);
    openings[0].resolve(makeStream());
    await settle();
    expect(result.current.session).toMatchObject({ status: 'listening', source: 'device' });
    expect(statusLine({ status: 'ready' }, { status: 'silent', source: 'device' }).text).toBe(t('status.silentDevice'));
  });
});

describe('the pages', () => {
  const click = (element) => act(() => { element.click(); });

  test('the app still listens when the models failed, and holds the screen awake only meanwhile', async () => {
    const release = vi.fn(async () => {});
    const request = vi.fn(async () => ({ release, addEventListener() {} }));
    navigator.wakeLock = { request };
    const { container } = render(<App />);
    const hero = container.querySelector('.listen-hero');
    expect(hero.disabled).toBe(false);
    expect(container.querySelector('.start input[type=file]').disabled).toBe(false);
    expect(request).not.toHaveBeenCalled();
    click(hero);
    await settle();
    openings[0].resolve(makeStream());
    await settle();
    act(() => workers.find((w) => w.url.includes('classifier')).onmessage({ data: { type: 'error', message: 'offline' } }));
    expect(container.querySelector('.dock .status').textContent).toBe(t('status.listening'));
    expect(request).toHaveBeenCalledTimes(1);
    click(container.querySelector('.dock .listen-button'));
    await settle();
    expect(release).toHaveBeenCalled();
  });

  test('the name in the header leads home from any page, and closes the microphone on the way', async () => {
    const { container } = render(<App />);
    click(container.querySelector('.listen-hero'));
    await settle();
    const stream = makeStream();
    openings[0].resolve(stream);
    await settle();
    click(container.querySelector('#tab-songs'));
    await settle();
    expect(container.querySelector('.start')).toBeNull();
    click(container.querySelector('button.brand'));
    await settle();
    expect(container.querySelector('.start')).toBeTruthy();
    expect(stream.track.stop).toHaveBeenCalled();
  });

  test('the sound lab has one listen button', () => {
    expect(render(<SoundLab />).container.querySelectorAll('.listen-button')).toHaveLength(1);
  });
});

describe('what the line in the dock says', () => {
  const failed = { status: 'error', error: 'model' };
  test('an open microphone is never hidden behind a model error', () => {
    expect(statusLine(failed, { status: 'listening' })).toEqual({ text: t('status.listening'), tone: 'live' });
    expect(statusLine(failed, { status: 'idle' })).toEqual({ text: 'model', tone: 'error' });
  });
  test('a refused microphone is said even while the models load', () => {
    expect(statusLine({ status: 'loading' }, { status: 'error', error: 'mic' })).toEqual({ text: 'mic', tone: 'error' });
  });
});

describe('what went wrong, in words', () => {
  test('never shows the browser’s own message for a cause the person can act on', () => {
    const text = (name, options) => startErrorText(new DOMException('Raw English', name), options);
    expect(text('NotFoundError')).toBe(t('error.noMic'));
    expect(text('NotReadableError')).toBe(t('error.micBusy'));
    expect(text('NotSupportedError', { isFile: true })).toBe(t('error.notAudio'));
  });

  test('tries a file whose type the system does not know', () => {
    expect(mayBeAudio({ type: '' })).toBe(true);
    expect(mayBeAudio({ type: 'video/mp4' })).toBe(true);
    expect(mayBeAudio({ type: 'text/plain' })).toBe(false);
  });
});
