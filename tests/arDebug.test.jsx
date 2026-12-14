// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DebugOverlay } from '../src/ar/DebugOverlay.jsx';
import { debugRows } from '../src/ar/debugStats.js';
import { StageLight } from '../src/ar/StageLight.jsx';
import { useFrameRate } from '../src/ar/useFrameRate.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('debugRows', () => {
  it('formats populated telemetry rows and falls back to dashes for missing values', () => {
    const populated = debugRows({
      fps: 60,
      stats: { levelDb: -18.45, leadMs: 42.3, processMs: 0.876, chunks: 10, source: 'demo' },
      harmony: { chord: { root: 0, quality: 'major', score: 0.91, isClear: true }, bpm: 120.4, count: 16 },
      lightMs: 12.2,
      wakeLock: { supported: true, held: true, error: null },
      isolated: true,
    });
    const map = Object.fromEntries(populated.map((r) => [r.id, r.value]));
    expect(map.fps).toBe('60 fps');
    expect(map.level).toBe('-18.4 dBFS');
    expect(map.chord).toBe('C (91%)');
    expect(map.bpm).toBe('120');
    expect(map.beats).toBe('16');
    expect(map.latency).toBe('12 ms');
    expect(map.lead).toBe('42 ms');
    expect(map.cpu).toBe('0.88 ms');
    expect(map.source).toBe('Demo');
    expect(map.isolated).toBe('Yes');
    expect(map.wakeLock).toBe('Yes');

    const empty = debugRows({
      stats: { source: 'microphone' },
      harmony: { chord: { root: 9, quality: 'minor', score: 0.5, isClear: false } },
      wakeLock: { supported: true, held: false, error: 'NotAllowedError' },
      isolated: false,
    });
    const emptyMap = Object.fromEntries(empty.map((r) => [r.id, r.value]));
    expect(emptyMap.fps).toBe('—');
    expect(emptyMap.chord).toBe('Am (50%) ?');
    expect(emptyMap.source).toBe('Microphone');
    expect(emptyMap.wakeLock).toBe('No (NotAllowedError)');
    expect(emptyMap.isolated).toBe('No');
  });
});

describe('useFrameRate and DebugOverlay', () => {
  it('computes fps over 1-second rAF windows when enabled and null when disabled', () => {
    const callbacks = [];
    const origRaf = globalThis.requestAnimationFrame;
    const origCancel = globalThis.cancelAnimationFrame;
    globalThis.requestAnimationFrame = vi.fn((cb) => { callbacks.push(cb); return callbacks.length; });
    globalThis.cancelAnimationFrame = vi.fn();

    try {
      const { result: off } = renderHook(() => useFrameRate(false));
      expect(off.current).toBeNull();

      const { result, unmount } = renderHook(() => useFrameRate(true));
      act(() => {
        for (let i = 0; i <= 60; i += 1) {
          callbacks.shift()((i * 1000) / 60);
        }
      });
      expect(result.current).toBe(60);
      unmount();
      expect(globalThis.cancelAnimationFrame).toHaveBeenCalled();
    } finally {
      globalThis.requestAnimationFrame = origRaf;
      globalThis.cancelAnimationFrame = origCancel;
    }
  });

  it('polls getStats and renders debug rows', () => {
    vi.useFakeTimers();
    const getStats = vi.fn()
      .mockReturnValueOnce({ levelDb: -24, leadMs: 30, processMs: 0.5, chunks: 5, source: 'demo' })
      .mockReturnValue({ levelDb: -12, leadMs: 25, processMs: 0.4, chunks: 10, source: 'demo' });

    render(
      <DebugOverlay
        getStats={getStats}
        harmony={{ chord: { root: 7, quality: 'major', score: 0.88, isClear: true }, bpm: 120, count: 8 }}
        lightMs={14}
        wakeLock={{ supported: false, held: false, error: null }}
      />,
    );
    expect(screen.getByLabelText('Debug')).toBeTruthy();
    expect(document.querySelector('[data-debug="bpm"] dd').textContent).toBe('120');
    expect(document.querySelector('[data-debug="beats"] dd').textContent).toBe('8');

    act(() => { vi.advanceTimersByTime(550); });
    expect(getStats.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(document.querySelector('[data-debug="level"] dd').textContent).toBe('-12.0 dBFS');
  });

  it('invokes StageLight onPulse with paint timestamp after floor pulse renders', () => {
    vi.useFakeTimers();
    const origRaf = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = vi.fn((cb) => { cb(1234.5); return 1; });
    try {
      const onPulse = vi.fn();
      const beat = { id: 7, isChange: false, flashAt: performance.now() + 20 };
      render(<StageLight chord={{ root: 0, quality: 'major' }} musicalKey={null} beat={beat} onPulse={onPulse} />);
      act(() => { vi.advanceTimersByTime(30); });
      expect(onPulse).toHaveBeenCalledWith(beat, 1234.5);
    } finally {
      globalThis.requestAnimationFrame = origRaf;
    }
  });
});
