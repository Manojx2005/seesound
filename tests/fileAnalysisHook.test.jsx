// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('../src/audio/decode.js', () => ({
  decodeFile: vi.fn(),
}));

import { decodeFile } from '../src/audio/decode.js';
import { useFileAnalysis, useFileBeat } from '../src/hooks/useFileAnalysis.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useFileAnalysis', () => {
  test('checks availability, preserves piano and beats results, and handles length/failure errors', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).endsWith('api/file-analysis')) {
        return { ok: true, json: async () => ({ enabled: true }) };
      }
      if (String(url).includes('mode=piano')) {
        return { ok: true, json: async () => ({ seconds: 12, inferenceMs: 100, notes: [], pedal: [] }) };
      }
      if (String(url).includes('mode=beats')) {
        return { ok: true, json: async () => ({ beats: [1, 1.5], downbeats: [1] }) };
      }
      return { ok: false, json: async () => ({ error: 'analysis' }) };
    });
    decodeFile.mockResolvedValue({ samples: new Float32Array(480), seconds: 12 });

    const file = new File(['abc'], 'piece.wav', { type: 'audio/wav' });
    const { result } = renderHook(() => useFileAnalysis(file));
    await waitFor(() => expect(result.current.enabled).toBe(true));

    await act(async () => { await result.current.analyze('piano'); });
    await act(async () => { await result.current.analyze('beats'); });
    expect(result.current.results.piano).toBeTruthy();
    expect(result.current.results.beats.beats).toEqual([1, 1.5]);

    decodeFile.mockResolvedValueOnce({ samples: new Float32Array(480), seconds: 301 });
    await act(async () => { await result.current.analyze('piano'); });
    expect(result.current.error).toBe('length');
    expect(result.current.results.beats.beats).toEqual([1, 1.5]);

    decodeFile.mockResolvedValueOnce({ samples: new Float32Array(480), seconds: 10 });
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'analysis' }) });
    await act(async () => { await result.current.analyze('piano'); });
    expect(result.current.error).toBe('failed');
  });
});

describe('useFileBeat', () => {
  test('emits beats across playback, computes final-beat BPM fallback, and respects seeks', () => {
    const listeners = new Map();
    const player = {
      currentTime: 0.4,
      paused: false,
      seeking: false,
      addEventListener(name, fn) { listeners.set(name, fn); },
      removeEventListener(name) { listeners.delete(name); },
    };
    let rafCallback = null;
    vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((fn) => { rafCallback = fn; return 1; });
    vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => {});

    const harmony = { chord: { root: 0, quality: 'major', isClear: true }, key: null };
    const beats = [0.5, 1.0];
    const { result } = renderHook(() => useFileBeat(player, beats, harmony, true));

    // Cross first beat (0.5 s) -> interval 0.5 s -> 120 BPM
    player.currentTime = 0.55;
    act(() => { rafCallback?.(); });
    expect(result.current?.bpm).toBeCloseTo(120, 4);

    // Seek over the second beat without flashing
    player.seeking = true;
    player.currentTime = 0.85;
    act(() => { rafCallback?.(); });
    player.seeking = false;
    act(() => { listeners.get('seeked')?.(); });

    // Cross the final beat (1.0 s) after a 0.35 s hiccup -> falls back to previous interval (0.5 s -> 120 BPM)
    player.currentTime = 1.2;
    act(() => { rafCallback?.(); });
    expect(result.current?.bpm).toBeCloseTo(120, 4);
  });
});
