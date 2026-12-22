// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BeatFlashSwitch, BeatPulse, useBeatFlashSetting } from '../src/components/Harmony.jsx';
import { harmonyColor } from '../src/harmony/colors.js';

afterEach(() => { cleanup(); localStorage.clear(); });

const aMinor = { root: 9, quality: 'minor', isClear: true, label: 'A minor' };
const cMajor = { tonic: 0, mode: 'major', label: 'C major' };
const beat = (id, chord = aMinor) => ({ id, time: id / 2, chord, key: cMajor, bpm: 120, color: chord?.isClear ? harmonyColor(chord.root, chord.quality) : null });

describe('BeatFlashSwitch', () => {
  test('reports changes', () => {
    const onChange = vi.fn();
    render(<BeatFlashSwitch isOn onChange={onChange} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Flash on the beat' }));
    expect(onChange).toHaveBeenCalledWith(false);
  });
});

describe('useBeatFlashSetting', () => {
  test('is on by default and remembers being switched off', () => {
    const { result } = renderHook(() => useBeatFlashSetting());
    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(result.current[0]).toBe(false);
    expect(renderHook(() => useBeatFlashSetting()).result.current[0]).toBe(false);
  });
});

describe('BeatPulse', () => {
  test('waits for the scheduled audio clock time before flashing', () => {
    vi.useFakeTimers();
    try {
      const { container } = render(<BeatPulse beat={{ ...beat(1), flashAt: performance.now() + 50 }} />);
      expect(container.querySelector('.beat-pulse')).toBeNull();
      act(() => vi.advanceTimersByTime(60));
      expect(container.querySelector('.beat-pulse')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  test('keeps its timer and its flash through frequent re-renders of the same beat', () => {
    vi.useFakeTimers();
    let now = 1000;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    const advance = (ms) => act(() => { now += ms; vi.advanceTimersByTime(ms); });
    try {
      const scheduled = { ...beat(1), flashAt: now + 50 };
      const { container, rerender } = render(<BeatPulse beat={scheduled} />);
      for (let i = 0; i < 3; i += 1) {
        advance(16); // the app re-renders on every animation frame
        rerender(<BeatPulse beat={scheduled} />);
      }
      now += 2; // a frame renders exactly when the beat is due, before its timer has run
      rerender(<BeatPulse beat={scheduled} />);
      act(() => vi.advanceTimersByTime(2)); // the timer catches up with the clock
      const pulse = container.querySelector('.beat-pulse');
      expect(pulse).toBeTruthy();
      advance(300); // well past the old 120 ms "due" window, while the fade may still run
      rerender(<BeatPulse beat={scheduled} />);
      expect(container.querySelector('.beat-pulse')).toBe(pulse);
    } finally {
      clock.mockRestore();
      vi.useRealTimers();
    }
  });

  test('flashes immediately when already due and skips stale beats', () => {
    const due = render(<BeatPulse beat={{ ...beat(1), flashAt: performance.now() - 10 }} />);
    expect(due.container.querySelector('.beat-pulse')).toBeTruthy();
    const stale = render(<BeatPulse beat={{ ...beat(2), flashAt: performance.now() - 200 }} />);
    expect(stale.container.querySelector('.beat-pulse')).toBeNull();
  });

  test('glows in the beat colour, timed to the tempo, and restarts on every beat', () => {
    const { container, rerender } = render(<BeatPulse beat={beat(1)} />);
    const first = container.querySelector('.beat-pulse');
    expect(first.style.getPropertyValue('--c')).toBe(harmonyColor(9, 'minor'));
    expect(first.style.getPropertyValue('--d')).toBe('400ms');
    expect(first.getAttribute('aria-hidden')).toBe('true');
    rerender(<BeatPulse beat={beat(2)} />);
    expect(container.querySelector('.beat-pulse')).not.toBe(first);
  });

  test('shows nothing without a coloured beat', () => {
    const { container } = render(<BeatPulse beat={null} />);
    expect(container.innerHTML).toBe('');
    render(<BeatPulse beat={beat(3, null)} />);
    expect(document.querySelector('.beat-pulse')).toBeNull();
  });
});
