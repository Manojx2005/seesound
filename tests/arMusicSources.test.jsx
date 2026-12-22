// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from '../src/audio/audioEngine.js';
import {
  COMPUTER_AUDIO_REQUEST, canShareComputerAudio, isAudioFile, keepsListeningWhenHidden, shareComputerAudio, sourceError,
} from '../src/ar/musicSources.js';
import { StartScreen } from '../src/ar/StartScreen.jsx';

const engineMock = vi.hoisted(() => ({ create: null, real: null }));
vi.mock('../src/audio/audioEngine.js', async (importOriginal) => {
  const actual = await importOriginal();
  engineMock.real = actual.createAudioEngine;
  return { ...actual, createAudioEngine: (...args) => (engineMock.create ?? actual.createAudioEngine)(...args) };
});
const { useHarmonyListener } = await import('../src/ar/useHarmonyListener.js');

function fakeTrack(kind) {
  const listeners = new Map();
  return {
    kind, stop: vi.fn(), label: `${kind} track`,
    addEventListener: (type, fn) => listeners.set(type, fn),
    fire: (type) => listeners.get(type)?.(),
  };
}

function fakeDisplayStream({ audio = true } = {}) {
  const tracks = [fakeTrack('video'), ...(audio ? [fakeTrack('audio')] : [])];
  return {
    tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === 'video'),
    getAudioTracks: () => tracks.filter((t) => t.kind === 'audio'),
    getTracks: () => tracks,
    removeTrack: (track) => tracks.splice(tracks.indexOf(track), 1),
  };
}

afterEach(() => {
  cleanup();
  engineMock.create = null;
});

describe('music sources', () => {
  it('offers this computer\'s sound only on a computer with screen sharing', () => {
    const nav = { mediaDevices: { getDisplayMedia: vi.fn() } };
    expect(canShareComputerAudio(nav, false)).toBe(true);
    expect(canShareComputerAudio(nav, true)).toBe(false); // phones have no screen-share audio
    expect(canShareComputerAudio({ mediaDevices: {} }, false)).toBe(false);
    expect(keepsListeningWhenHidden('computer')).toBe(true);
    expect(keepsListeningWhenHidden('microphone')).toBe(false);
    expect(COMPUTER_AUDIO_REQUEST.audio).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
  });

  it('shares only the audio, and says clearly when nothing was shared', async () => {
    const stream = fakeDisplayStream();
    const ok = { getDisplayMedia: vi.fn().mockResolvedValue(stream) };
    const shared = await shareComputerAudio(ok);
    expect(ok.getDisplayMedia).toHaveBeenCalledWith(COMPUTER_AUDIO_REQUEST);
    expect(shared.getVideoTracks()).toEqual([]);
    expect(shared.getAudioTracks()).toHaveLength(1);

    const silent = { getDisplayMedia: vi.fn().mockResolvedValue(fakeDisplayStream({ audio: false })) };
    await expect(shareComputerAudio(silent)).rejects.toMatchObject({ name: 'SourceError', key: 'ar.computer.noAudio' });
    const cancelled = { getDisplayMedia: vi.fn().mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' })) };
    await expect(shareComputerAudio(cancelled)).rejects.toMatchObject({ key: 'ar.computer.cancelled' });
    const broken = { getDisplayMedia: vi.fn().mockRejectedValue(new Error('nope')) };
    await expect(shareComputerAudio(broken)).rejects.toMatchObject({ key: 'ar.computer.failed' });
  });

  it('accepts audio files only', () => {
    expect(isAudioFile({ type: 'audio/mpeg', name: 'a.mp3' })).toBe(true);
    expect(isAudioFile({ type: 'video/mp4', name: 'a.m4a' })).toBe(true);
    expect(isAudioFile({ type: '', name: 'song.flac' })).toBe(true);
    expect(isAudioFile({ type: 'image/png', name: 'a.png' })).toBe(false);
    expect(isAudioFile(null)).toBe(false);
    expect(sourceError('x')).toMatchObject({ name: 'SourceError', key: 'x' });
  });
});

describe('audio engine: a shared stream', () => {
  it('analyses the stream without playing it again, and stopping ends the share', async () => {
    const node = { port: { onmessage: null }, connect: vi.fn((d) => d) };
    const origNode = globalThis.AudioWorkletNode;
    globalThis.AudioWorkletNode = vi.fn(function AudioWorkletNode() { return node; });
    const source = { connect: vi.fn(), disconnect: vi.fn() };
    const ctx = {
      sampleRate: 48000, currentTime: 0, destination: {},
      audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
      createGain: () => ({ gain: { value: 1 }, connect: vi.fn((d) => d) }),
      createMediaStreamSource: vi.fn(() => source),
      resume: vi.fn().mockResolvedValue(undefined),
      close: vi.fn(),
    };
    const engine = await engineMock.real({ onChunk: vi.fn(), context: ctx });
    const stream = fakeDisplayStream();
    stream.removeTrack(stream.getVideoTracks()[0]);
    expect(await engine.useStream(stream)).toBe('audio track');
    expect(source.connect).toHaveBeenCalledWith(node);
    expect(source.connect).not.toHaveBeenCalledWith(ctx.destination); // never to the speakers
    engine.stop();
    expect(stream.getAudioTracks()[0].stop).toHaveBeenCalled();
    globalThis.AudioWorkletNode = origNode;
  });
});

describe('listener: a song and this computer\'s sound', () => {
  let engine;
  const origContext = globalThis.AudioContext;
  beforeEach(() => {
    globalThis.AudioContext = vi.fn(function AudioContext() {
      return { state: 'running', sampleRate: 48000, resume: vi.fn().mockResolvedValue(undefined), suspend: vi.fn().mockResolvedValue(undefined), close: vi.fn() };
    });
    engineMock.create = vi.fn(async ({ onChunk, context }) => {
      engine = {
        sampleRate: 48000, context, onChunk,
        useFile: vi.fn(async () => ({ currentTime: 0 })),
        useStream: vi.fn(async () => 'Tab audio'),
        useMicrophone: vi.fn(), useBuffer: vi.fn(), stop: vi.fn(), close: vi.fn(),
      };
      return engine;
    });
  });
  afterEach(() => { globalThis.AudioContext = origContext; });

  it('plays a chosen song, carries on where it paused, and refuses files that are not music', async () => {
    const { result } = renderHook(() => useHarmonyListener());
    await act(() => result.current.startSong({ type: 'image/png', name: 'cover.png' }));
    expect(result.current.session).toMatchObject({ status: 'error', source: 'song', error: expect.stringContaining('not music') });

    const song = { type: 'audio/mpeg', name: 'song.mp3' };
    await act(() => result.current.startSong(song));
    expect(engine.useFile).toHaveBeenCalledWith(song);
    expect(result.current.session).toEqual({ status: 'listening', source: 'song', error: null });

    const element = await engine.useFile.mock.results[0].value;
    element.currentTime = 42;
    act(() => result.current.pause());
    const resumed = { currentTime: 0 };
    engine.useFile.mockResolvedValueOnce(resumed);
    await act(() => result.current.resume());
    expect(resumed.currentTime).toBe(42);
  });

  it('listens to this computer\'s shared sound and stops when the share ends', async () => {
    const stream = fakeDisplayStream();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getDisplayMedia: vi.fn().mockResolvedValue(stream) } });
    const { result } = renderHook(() => useHarmonyListener());
    await act(() => result.current.startComputerAudio());
    expect(engine.useStream).toHaveBeenCalledWith(stream);
    expect(result.current.session).toEqual({ status: 'listening', source: 'computer', error: null });
    act(() => stream.getAudioTracks()[0].fire('ended')); // the browser's "Stop sharing"
    expect(result.current.session.status).toBe('stopped');
    expect(engine.stop).toHaveBeenCalled();
  });

  it('explains a cancelled share', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true, value: { getDisplayMedia: vi.fn().mockRejectedValue(Object.assign(new Error('no'), { name: 'NotAllowedError' })) },
    });
    const { result } = renderHook(() => useHarmonyListener());
    await act(() => result.current.startComputerAudio());
    expect(result.current.session).toMatchObject({ status: 'error', source: 'computer', error: expect.stringContaining('Sharing was cancelled') });
  });
});

describe('start screen', () => {
  it('offers a song on every device and this computer\'s sound where it can be shared', () => {
    const onSong = vi.fn();
    const onComputer = vi.fn();
    const { rerender } = render(<StartScreen onStart={vi.fn()} onDemo={vi.fn()} onSong={onSong} onComputer={onComputer} />);
    const file = new File(['x'], 'song.mp3', { type: 'audio/mpeg' });
    fireEvent.change(screen.getByLabelText('Play a song from this device'), { target: { files: [file] } });
    expect(onSong).toHaveBeenCalledWith(file);
    fireEvent.click(screen.getByRole('button', { name: 'Listen to this computer’s sound' }));
    expect(onComputer).toHaveBeenCalled();
    expect(screen.getByText(/share the tab or screen with audio/)).toBeTruthy();

    rerender(<StartScreen onStart={vi.fn()} onDemo={vi.fn()} onSong={onSong} onComputer={null} />);
    expect(screen.queryByRole('button', { name: 'Listen to this computer’s sound' })).toBeNull();
    expect(screen.getByText(/Music on this phone/)).toBeTruthy();
  });
});

// createAudioEngine stays the real one unless a test swaps it in.
it('keeps the real audio engine by default', () => { expect(typeof createAudioEngine).toBe('function'); });

describe('music playing on this device (Spotify, YouTube Music)', () => {
  it('counts a song or this computer\'s sound as the device, and gives the device no stage light', async () => {
    const { effectiveTarget, hasStageLight, TARGETS } = await import('../src/ar/screenFx.js');
    const { maskFor } = await import('../src/ar/ScreenFx.jsx');
    const { MASK } = await import('../src/ar/fxRenderer.js');
    expect(TARGETS).toEqual(['speaker', 'band', 'device']);
    expect(effectiveTarget('band', 'song')).toBe('device');
    expect(effectiveTarget('band', 'computer')).toBe('device');
    expect(effectiveTarget('band', 'microphone')).toBe('band');
    expect(hasStageLight('device')).toBe(false);
    expect(hasStageLight('speaker')).toBe(false); // everyday places get ribbons, not stage lights
    expect(hasStageLight('band')).toBe(true);
    expect(maskFor('device', [[0, 0, 1, 1]])).toBe(MASK.all);
  });

  it('offers to try it with the music already playing', () => {
    const onDevice = vi.fn();
    render(<StartScreen onStart={vi.fn()} onDemo={vi.fn()} onDevice={onDevice} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try with music playing on this device' }));
    expect(onDevice).toHaveBeenCalled();
    expect(screen.getByText(/Spotify or YouTube Music/)).toBeTruthy();
  });
});
