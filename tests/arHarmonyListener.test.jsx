// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const engineMock = vi.hoisted(() => ({ create: null }));
vi.mock('../src/audio/audioEngine.js', () => ({
  createAudioEngine: (...args) => engineMock.create(...args),
}));

const { useHarmonyListener } = await import('../src/ar/useHarmonyListener.js');

function makeFakeContext() {
  return {
    state: 'suspended',
    sampleRate: 48000,
    resume: vi.fn(function resume() {
      this.state = 'running';
      return Promise.resolve();
    }),
    suspend: vi.fn(function suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    }),
    close: vi.fn(() => Promise.resolve()),
  };
}

function makeFakeEngine(onChunk, context) {
  return {
    sampleRate: context?.sampleRate ?? 48000,
    context,
    onChunk,
    useMicrophone: vi.fn(() => Promise.resolve('Built-in Mic')),
    useBuffer: vi.fn(() => Promise.resolve()),
    stop: vi.fn(),
    close: vi.fn(() => Promise.resolve()),
  };
}

describe('useHarmonyListener', () => {
  const origAudioContext = globalThis.AudioContext;
  let contexts;
  let engines;

  beforeEach(() => {
    contexts = [];
    engines = [];
    globalThis.AudioContext = vi.fn(function AudioContext() {
      const ctx = makeFakeContext();
      contexts.push(ctx);
      return ctx;
    });
    engineMock.create = vi.fn(async ({ onChunk, context }) => {
      const eng = makeFakeEngine(onChunk, context);
      engines.push(eng);
      return eng;
    });
  });

  afterEach(() => {
    globalThis.AudioContext = origAudioContext;
  });

  it('unlocks AudioContext synchronously during startMicrophone, processes chunks and stops cleanly', async () => {
    const { result, unmount } = renderHook(() => useHarmonyListener());
    let promise;
    act(() => {
      promise = result.current.startMicrophone();
      // AudioContext must be constructed and resumed synchronously inside the click handler (iOS requirement).
      expect(contexts).toHaveLength(1);
      expect(contexts[0].resume).toHaveBeenCalledTimes(1);
    });
    await act(async () => { await promise; });
    expect(result.current.session).toEqual({ status: 'listening', source: 'microphone', error: null });
    expect(engines[0].useMicrophone).toHaveBeenCalledWith(null);

    // Feed > 1 s of silence to transition to silent, then sound to return to listening.
    const quiet = new Float32Array(2048);
    act(() => {
      for (let i = 0; i < 25; i += 1) engines[0].onChunk(quiet, { presentAt: performance.now() });
    });
    expect(result.current.session.status).toBe('silent');

    const tone = Float32Array.from({ length: 2048 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 261.63 * i) / 48000));
    act(() => { engines[0].onChunk(tone, { presentAt: performance.now() }); });
    expect(result.current.session.status).toBe('listening');
    expect(result.current.getStats().chunks).toBe(26);
    expect(result.current.getStats().source).toBe('microphone');

    act(() => result.current.stop());
    expect(engines[0].stop).toHaveBeenCalled();
    expect(result.current.session.status).toBe('stopped');

    unmount();
    expect(contexts[0].close).toHaveBeenCalled();
  });

  it('plays and loops demo audio via useBuffer and stops looping once stopped', async () => {
    let onEndedCallback = null;
    engineMock.create = vi.fn(async ({ onChunk, context }) => {
      const eng = makeFakeEngine(onChunk, context);
      eng.useBuffer = vi.fn(async (_samples, _isCurrent, onEnded) => {
        onEndedCallback = onEnded;
      });
      engines.push(eng);
      return eng;
    });
    const { result } = renderHook(() => useHarmonyListener());
    await act(() => result.current.startDemo());
    expect(result.current.session).toEqual({ status: 'listening', source: 'demo', error: null });
    expect(engines[0].useBuffer).toHaveBeenCalledTimes(1);

    await act(async () => { onEndedCallback(); });
    expect(engines[0].useBuffer).toHaveBeenCalledTimes(2);

    act(() => result.current.stop());
    await act(async () => { onEndedCallback(); });
    expect(engines[0].useBuffer).toHaveBeenCalledTimes(2); // did not restart after stop
  });

  it('pauses and resumes cleanly, and sets blocked when AudioContext cannot resume without a tap', async () => {
    const { result } = renderHook(() => useHarmonyListener());
    await act(() => result.current.startMicrophone());
    expect(result.current.session.status).toBe('listening');

    act(() => result.current.pause());
    expect(result.current.session).toEqual({ status: 'paused', source: 'microphone', error: null });
    expect(contexts[0].suspend).toHaveBeenCalledTimes(1);

    // Resume succeeds when AudioContext enters running state.
    await act(() => result.current.resume());
    expect(result.current.session).toEqual({ status: 'listening', source: 'microphone', error: null });
    expect(engines[0].useMicrophone).toHaveBeenCalledTimes(2);

    // Pause again, then simulate iOS refusing resume() without a tap (context stays suspended).
    act(() => result.current.pause());
    contexts[0].resume = vi.fn(() => Promise.resolve()); // leaves state === 'suspended'
    await act(() => result.current.resume());
    expect(result.current.session).toEqual({ status: 'paused', source: 'microphone', error: null, blocked: true });
    expect(engines[0].useMicrophone).toHaveBeenCalledTimes(2); // did not hang calling useMicrophone
  });

  it('maps NotAllowedError, missing Web Audio, and generic errors to user-facing messages', async () => {
    engineMock.create = vi.fn(async ({ onChunk, context }) => {
      const eng = makeFakeEngine(onChunk, context);
      eng.useMicrophone = vi.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
      return eng;
    });
    const { result } = renderHook(() => useHarmonyListener());
    await act(() => result.current.startMicrophone());
    expect(result.current.session.status).toBe('error');
    expect(result.current.session.error).toContain('Microphone access was blocked');

    engineMock.create = vi.fn().mockRejectedValue(new Error('worklet failed'));
    const { result: res2 } = renderHook(() => useHarmonyListener());
    await act(() => res2.current.startMicrophone());
    expect(res2.current.session.status).toBe('error');
    expect(res2.current.session.error).toContain('worklet failed');

    globalThis.AudioContext = undefined;
    const { result: res3 } = renderHook(() => useHarmonyListener());
    await act(() => res3.current.startMicrophone());
    expect(res3.current.session.status).toBe('error');
    expect(res3.current.session.error).toContain('no Web Audio');
  });

  it('ignores a stale start if stop() is called while getUserMedia is pending', async () => {
    let resolveMic;
    engineMock.create = vi.fn(async ({ onChunk, context }) => {
      const eng = makeFakeEngine(onChunk, context);
      eng.useMicrophone = vi.fn(() => new Promise((resolve) => { resolveMic = resolve; }));
      engines.push(eng);
      return eng;
    });
    const { result } = renderHook(() => useHarmonyListener());
    let pending;
    act(() => { pending = result.current.startMicrophone(); });
    await act(async () => { await Promise.resolve(); });
    act(() => result.current.stop());
    await act(async () => {
      resolveMic('Mic');
      await pending;
    });
    expect(result.current.session.status).toBe('stopped');
    expect(engines[0].stop).toHaveBeenCalled();
  });
});
